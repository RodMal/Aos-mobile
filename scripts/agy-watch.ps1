#Requires -Version 5.1
[CmdletBinding()]
param(
    [switch]$DryRun,
    [string]$BacklogPath
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$RepoRoot = Split-Path -Parent $PSScriptRoot
$RepoParent = Split-Path -Parent $RepoRoot
$WorktreeRoot = Join-Path $RepoParent 'aos-wt'

if ([string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
    [Console]::Error.WriteLine('ERROR: LOCALAPPDATA environment variable is not set.')
    exit 1
}

$StateDir = Join-Path $env:LOCALAPPDATA 'aos-agy'
$LogFile = Join-Path $StateDir 'watch.log'
$LockFile = Join-Path $StateDir 'watch.lock'
$StaleLockHours = 3
$ClaimWindowHours = 24

$script:RemoteHeads = New-Object 'System.Collections.Generic.Dictionary[string,string]' ([System.StringComparer]::Ordinal)
$script:OwnerRepo = ''
$script:GhUnavailable = $false
$script:GhUnavailableLogged = $false
$script:LockTimestampLine = ''

if (-not (Test-Path -LiteralPath $StateDir)) {
    New-Item -ItemType Directory -Path $StateDir -Force | Out-Null
}

function Write-Log {
    param([string]$Message)
    $ts = Get-Date -Format 'yyyy-MM-ddTHH:mm:sszzz'
    Add-Content -LiteralPath $LogFile -Value "[$ts] $Message" -Encoding utf8
}

function Format-CommandLine {
    param(
        [string]$Executable,
        [string[]]$Arguments
    )
    $parts = New-Object System.Collections.Generic.List[string]
    if ($Executable -match '\s') {
        $parts.Add('"' + $Executable + '"')
    } else {
        $parts.Add($Executable)
    }
    foreach ($arg in $Arguments) {
        if ($arg -match '[\s"]') {
            $parts.Add('"' + ($arg -replace '"', '\"') + '"')
        } else {
            $parts.Add($arg)
        }
    }
    return ($parts -join ' ')
}

function Get-ReadyAgyTasks {
    param(
        [AllowEmptyCollection()]
        [string[]]$Lines
    )

    $inReady = $false
    $currentTask = $null
    $results = New-Object System.Collections.Generic.List[object]

    foreach ($rawLine in $Lines) {
        if ($null -eq $rawLine) {
            continue
        }
        $line = $rawLine.TrimEnd("`r")

        if ($line -match '^##\s+(.+?)\s*$') {
            $inReady = ($Matches[1] -eq 'Ready')
            $currentTask = $null
            continue
        }

        if (-not $inReady) {
            continue
        }

        if ($line -match '^###\s+(\S+)(?:\s+(.*))?$') {
            $taskTitle = ''
            if ($Matches.ContainsKey(2) -and $Matches[2]) {
                $taskTitle = $Matches[2].Trim()
            }
            $currentTask = [PSCustomObject]@{
                Id    = $Matches[1]
                Title = $taskTitle
                IsAgy = $false
            }
            continue
        }

        if ($null -ne $currentTask -and (-not $currentTask.IsAgy)) {
            if ($line -match '^\s*-\s+\*\*Tier\*\*:\s*agy\s*$') {
                $currentTask.IsAgy = $true
                $results.Add($currentTask)
            }
        }
    }

    return $results
}

function Build-TaskBrief {
    param(
        [string]$TaskId,
        [string]$TaskTitle
    )

    $safeId = $TaskId -replace '"', "'"
    $safeTitle = $TaskTitle -replace '"', "'"
    $taskLabel = $safeId
    if (-not [string]::IsNullOrWhiteSpace($safeTitle)) {
        $taskLabel = "$safeId ($safeTitle)"
    }

    $briefTemplate = @'
Implement backlog task __TASK_LABEL__ in this repository, following docs/ANTIGRAVITY.md 'Per task' and CLAUDE.md exactly.
1. Create a git worktree under ..\aos-wt\__TASK_ID__ on branch task/__TASK_ID__ off origin/main (quote every path because the repo path contains spaces) and run pnpm install --frozen-lockfile inside it.
2. Write .tasks\__TASK_ID__.md (adding .tasks/ to .git\info\exclude so it is never committed) with the task Done-when from docs/BACKLOG.md, files to touch, relevant CLAUDE.md rules, tests to add, run pnpm check until it passes, and do not commit or push.
3. Delegate implementation to Antigravity via agy -p '...' --output-format json --print-timeout 15m so agy writes the code rather than writing the feature yourself.
4. Inspect git status and git diff against the spec and CLAUDE.md rules, and run pnpm check yourself (plus pnpm game-hashes for refactor-only tasks). Give agy at most 2 follow-ups.
5. If agy fails (non-SUCCESS status, quota or limit error, rule violations, or pnpm check still failing after 2 follow-ups), stop and report why, leaving the worktree in place and pushing nothing.
6. When checks pass, remove task __TASK_ID__ from ## Ready in docs/BACKLOG.md, make a conventional commit including __TASK_ID__ and the attribution lines, and push only task/__TASK_ID__ (git push -u origin task/__TASK_ID__).
7. Open a PR with gh pr create --base main --head task/__TASK_ID__ if gh is available; otherwise print the pushed branch name task/__TASK_ID__.
8. After pushing, remove the worktree ..\aos-wt\__TASK_ID__.
Hard rules: never push to main, never force-push, never merge; never send private/, RodMal/new-seraphon, secrets, tokens, or .env* files to agy.
'@

    $populated = $briefTemplate.Replace('__TASK_LABEL__', $taskLabel).Replace('__TASK_ID__', $safeId)
    $singleLine = (($populated -split '\r?\n') | ForEach-Object { $_.Trim() } | Where-Object { $_.Length -gt 0 }) -join ' '
    return $singleLine
}

function Get-OriginOwnerRepo {
    $fallback = 'RodMal/Aos-mobile'
    $urlLines = @()
    $gitExit = 0
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $urlLines = @(& git -C $RepoRoot remote get-url origin 2>$null)
        $gitExit = $LASTEXITCODE
    } catch {
        $gitExit = 1
    } finally {
        $ErrorActionPreference = $prevEap
    }

    if ($gitExit -ne 0 -or $urlLines.Count -eq 0 -or $null -eq $urlLines[0]) {
        return $fallback
    }

    $url = $urlLines[0].ToString().Trim()
    if ([string]::IsNullOrWhiteSpace($url)) {
        return $fallback
    }

    if ($url -match '^(?:https?|ssh)://[^/]+/([^/\s]+)/([^/\s]+?)(?:\.git)?/?$') {
        return "$($Matches[1])/$($Matches[2])"
    }
    if ($url -match '^[^@:/\s]+@[^:/\s]+:([^/\s]+)/([^/\s]+?)(?:\.git)?/?$') {
        return "$($Matches[1])/$($Matches[2])"
    }

    return $fallback
}

function Set-LockTask {
    param([string]$TaskId)

    $tsLine = $script:LockTimestampLine
    if ([string]::IsNullOrWhiteSpace($tsLine) -and (Test-Path -LiteralPath $LockFile)) {
        try {
            $existingLines = @(Get-Content -LiteralPath $LockFile -Encoding UTF8)
            if ($existingLines.Count -gt 0 -and $null -ne $existingLines[0] -and (-not [string]::IsNullOrWhiteSpace($existingLines[0]))) {
                $tsLine = $existingLines[0].Trim()
            }
        } catch {
            $tsLine = ''
        }
    }
    if ([string]::IsNullOrWhiteSpace($tsLine)) {
        $tsLine = (Get-Date).ToUniversalTime().ToString('o')
    }

    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllLines($LockFile, [string[]]@($tsLine, "task=$TaskId"), $utf8NoBom)
}

function Get-TaskClaim {
    param(
        [Parameter(Mandatory = $true)]
        [string]$TaskId
    )

    $nowUtc = (Get-Date).ToUniversalTime()
    $window = [TimeSpan]::FromHours($ClaimWindowHours)

    # a. Open PR via gh api
    $ghCheckedOk = $false
    if (-not $script:GhUnavailable) {
        $ghCmd = Get-Command gh -ErrorAction SilentlyContinue
        if ($null -eq $ghCmd) {
            $script:GhUnavailable = $true
            if (-not $script:GhUnavailableLogged) {
                Write-Log 'gh unavailable, using 24-hour rule'
                $script:GhUnavailableLogged = $true
            }
        } else {
            $ghExe = $ghCmd.Source
            if ([string]::IsNullOrWhiteSpace($ghExe)) {
                $ghExe = $ghCmd.Name
            }

            $ownerRepo = $script:OwnerRepo
            if ([string]::IsNullOrWhiteSpace($ownerRepo)) {
                $ownerRepo = Get-OriginOwnerRepo
                $script:OwnerRepo = $ownerRepo
            }
            $ownerParts = $ownerRepo -split '/', 2
            $owner = $ownerParts[0]
            $escapedTaskId = [System.Uri]::EscapeDataString($TaskId)
            $apiPath = "repos/$ownerRepo/pulls?head=${owner}:task/$escapedTaskId&state=open"

            $ghOutput = @()
            $ghExit = 0
            $prevEap = $ErrorActionPreference
            $ErrorActionPreference = 'Continue'
            try {
                $ghOutput = @(& $ghExe api $apiPath --jq length 2>$null)
                $ghExit = $LASTEXITCODE
            } catch {
                $ghExit = 1
            } finally {
                $ErrorActionPreference = $prevEap
            }

            $prCount = 0
            $ghText = ($ghOutput -join '').Trim()
            if ($ghExit -eq 0 -and [int]::TryParse($ghText, [ref]$prCount)) {
                $ghCheckedOk = $true
                if ($prCount -gt 0) {
                    return [PSCustomObject]@{
                        Claimed = $true
                        Reason  = 'open PR'
                    }
                }
            } else {
                $script:GhUnavailable = $true
                if (-not $script:GhUnavailableLogged) {
                    Write-Log 'gh unavailable, using 24-hour rule'
                    $script:GhUnavailableLogged = $true
                }
            }
        }
    }

    # b. Fresh branch (tip commit committer date within last 24 hours)
    $branchRef = "refs/heads/task/$TaskId"
    $hasBranch = ($null -ne $script:RemoteHeads) -and $script:RemoteHeads.ContainsKey($branchRef)
    $branchAge = $null
    if ($hasBranch) {
        $sha = $script:RemoteHeads[$branchRef]
        $showOutput = @()
        $showExit = 0
        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try {
            $showOutput = @(& git -C $RepoRoot show -s --format=%ct $sha 2>$null)
            $showExit = $LASTEXITCODE
        } catch {
            $showExit = 1
        } finally {
            $ErrorActionPreference = $prevEap
        }

        $commitEpoch = [long]0
        $showText = ($showOutput -join '').Trim()
        if ($showExit -ne 0 -or (-not [long]::TryParse($showText, [ref]$commitEpoch))) {
            return [PSCustomObject]@{
                Claimed = $true
                Reason  = 'branch sha unreadable, treated as fresh'
            }
        }

        $epochOrigin = New-Object System.DateTime(1970, 1, 1, 0, 0, 0, [System.DateTimeKind]::Utc)
        $commitTimeUtc = $epochOrigin.AddSeconds($commitEpoch)
        $branchAge = $nowUtc - $commitTimeUtc
        if ($branchAge -le $window) {
            if ($branchAge.TotalHours -lt 1) {
                $mins = [int][Math]::Max(0, [Math]::Floor($branchAge.TotalMinutes))
                $ageText = "${mins}m old"
            } else {
                $hrs = [int][Math]::Floor($branchAge.TotalHours)
                $ageText = "${hrs}h old"
            }
            return [PSCustomObject]@{
                Claimed = $true
                Reason  = "branch $ageText"
            }
        }
    }

    # c. Own lock (watch.lock names the task)
    if (Test-Path -LiteralPath $LockFile) {
        $lockContentLines = @()
        try {
            $lockContentLines = @(Get-Content -LiteralPath $LockFile -Encoding UTF8)
        } catch {
            $lockContentLines = @()
        }
        foreach ($lockLine in $lockContentLines) {
            if ($null -ne $lockLine -and $lockLine.Trim() -ceq "task=$TaskId") {
                return [PSCustomObject]@{
                    Claimed = $true
                    Reason  = 'in watch.lock'
                }
            }
        }
    }

    # d. Own log (starting task <id> within last 24h without later finished/error)
    if (Test-Path -LiteralPath $LogFile) {
        $logLines = @()
        try {
            $logLines = @(Get-Content -LiteralPath $LogFile -Encoding UTF8)
        } catch {
            $logLines = @()
        }

        $escapedId = [regex]::Escape($TaskId)
        $startPattern = "^\[([^\]]+)\]\s+starting task\s+$escapedId\s*$"
        $endPattern = "^\[([^\]]+)\]\s+(?:finished task\s+$escapedId|ERROR:\s+claude exited\b.*\bfor task\s+$escapedId)\s*$"

        $activeStartUtc = $null
        foreach ($rawLogLine in $logLines) {
            if ($null -eq $rawLogLine) {
                continue
            }
            $logLine = $rawLogLine.TrimEnd("`r")
            if ($logLine -cmatch $startPattern) {
                $parsedDto = [DateTimeOffset]::MinValue
                $styles = [System.Globalization.DateTimeStyles]::RoundtripKind
                if ([DateTimeOffset]::TryParse($Matches[1].Trim(), [System.Globalization.CultureInfo]::InvariantCulture, $styles, [ref]$parsedDto)) {
                    $activeStartUtc = $parsedDto.UtcDateTime
                }
            } elseif ($logLine -cmatch $endPattern) {
                $activeStartUtc = $null
            }
        }

        if ($null -ne $activeStartUtc -and ($nowUtc - $activeStartUtc) -le $window) {
            return [PSCustomObject]@{
                Claimed = $true
                Reason  = 'started in watch.log within 24h'
            }
        }
    }

    # e. Local worktree ($WorktreeRoot\<id> exists)
    $taskWorktree = Join-Path $WorktreeRoot $TaskId
    if (Test-Path -LiteralPath $taskWorktree -PathType Container) {
        return [PSCustomObject]@{
            Claimed = $true
            Reason  = 'local worktree exists'
        }
    }

    # Free
    if (-not $hasBranch) {
        return [PSCustomObject]@{
            Claimed = $false
            Reason  = 'no branch'
        }
    }

    $days = [int][Math]::Max(1, [Math]::Floor($branchAge.TotalDays))
    $dayUnit = 'days'
    if ($days -eq 1) {
        $dayUnit = 'day'
    }
    if ($ghCheckedOk) {
        $freeReason = "branch $days $dayUnit old, no open PR"
    } else {
        $freeReason = "branch $days $dayUnit old, gh unavailable"
    }

    return [PSCustomObject]@{
        Claimed = $false
        Reason  = $freeReason
    }
}

function Invoke-WatchPass {
    $script:RemoteHeads = New-Object 'System.Collections.Generic.Dictionary[string,string]' ([System.StringComparer]::Ordinal)
    $script:OwnerRepo = ''
    $script:GhUnavailable = $false
    $script:GhUnavailableLogged = $false

    $gitCmd = Get-Command git -ErrorAction SilentlyContinue
    if ($null -eq $gitCmd) {
        Write-Log 'ERROR: git not found on PATH'
        return 1
    }

    & git -C $RepoRoot fetch origin --prune | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-Log "ERROR: git fetch origin --prune failed (exit code $LASTEXITCODE)"
        return 1
    }

    $script:OwnerRepo = Get-OriginOwnerRepo

    $backlogLines = @()
    if (-not [string]::IsNullOrWhiteSpace($BacklogPath)) {
        if (-not (Test-Path -LiteralPath $BacklogPath)) {
            Write-Log "ERROR: backlog file not found: $BacklogPath"
            return 1
        }
        $backlogLines = @(Get-Content -LiteralPath $BacklogPath -Encoding UTF8)
    } else {
        $backlogLines = @(& git -C $RepoRoot show 'origin/main:docs/BACKLOG.md')
        if ($LASTEXITCODE -ne 0) {
            Write-Log "ERROR: git show origin/main:docs/BACKLOG.md failed (exit code $LASTEXITCODE)"
            return 1
        }
    }

    $agyTasks = @(Get-ReadyAgyTasks -Lines $backlogLines)
    if ($agyTasks.Count -eq 0) {
        Write-Log 'idle'
        return 0
    }

    $lsRemoteOutput = @(& git -C $RepoRoot ls-remote --heads origin)
    if ($LASTEXITCODE -ne 0) {
        Write-Log "ERROR: git ls-remote --heads origin failed (exit code $LASTEXITCODE)"
        return 1
    }

    foreach ($rawLine in $lsRemoteOutput) {
        if ([string]::IsNullOrWhiteSpace($rawLine)) {
            continue
        }
        $trimmed = $rawLine.Trim()
        if ($trimmed -match '^(\S+)\s+(refs/heads/.+)$') {
            $script:RemoteHeads[$Matches[2]] = $Matches[1]
        }
    }

    $selectedTask = $null
    foreach ($task in $agyTasks) {
        $claim = Get-TaskClaim -TaskId $task.Id
        if ($claim.Claimed) {
            $statusLine = "$($task.Id): claimed ($($claim.Reason))"
            Write-Log $statusLine
            Write-Host $statusLine
        } else {
            $statusLine = "$($task.Id): free ($($claim.Reason))"
            Write-Log $statusLine
            Write-Host $statusLine
            $selectedTask = $task
            break
        }
    }

    if ($null -eq $selectedTask) {
        Write-Log 'idle'
        return 0
    }

    $claudeCmd = Get-Command claude -ErrorAction SilentlyContinue
    if ($null -eq $claudeCmd) {
        Write-Log 'ERROR: claude CLI not found on PATH'
        return 1
    }
    $claudeExe = $claudeCmd.Source
    if ([string]::IsNullOrWhiteSpace($claudeExe)) {
        $claudeExe = $claudeCmd.Name
    }

    if (-not (Test-Path -LiteralPath $WorktreeRoot)) {
        New-Item -ItemType Directory -Path $WorktreeRoot -Force | Out-Null
    }

    $brief = Build-TaskBrief -TaskId $selectedTask.Id -TaskTitle $selectedTask.Title

    $allowedTools = @(
        'Read',
        'Edit',
        'Write',
        'Glob',
        'Grep',
        'Bash(git:*)',
        'Bash(pnpm:*)',
        'Bash(agy:*)',
        'Bash(gh pr create:*)',
        'PowerShell(git:*)',
        'PowerShell(pnpm:*)',
        'PowerShell(agy:*)',
        'PowerShell(gh pr create:*)'
    )

    $disallowedTools = @(
        'Bash(git push --force:*)',
        'Bash(git push -f:*)',
        'Bash(git push origin main:*)',
        'PowerShell(git push --force:*)',
        'PowerShell(git push -f:*)',
        'PowerShell(git push origin main:*)'
    )

    $claudeArgs = New-Object System.Collections.Generic.List[string]
    $claudeArgs.Add('-p')
    $claudeArgs.Add($brief)
    $claudeArgs.Add('--output-format')
    $claudeArgs.Add('json')
    $claudeArgs.Add('--add-dir')
    $claudeArgs.Add($WorktreeRoot)
    $claudeArgs.Add('--allowedTools')
    foreach ($tool in $allowedTools) {
        $claudeArgs.Add($tool)
    }
    $claudeArgs.Add('--disallowedTools')
    foreach ($tool in $disallowedTools) {
        $claudeArgs.Add($tool)
    }
    $claudeArgArray = $claudeArgs.ToArray()

    if ($DryRun) {
        $cmdLine = Format-CommandLine -Executable $claudeExe -Arguments $claudeArgArray
        Write-Log "dry-run task=$($selectedTask.Id) cmd=$cmdLine"
        Write-Host $cmdLine
        return 0
    }

    Set-LockTask -TaskId $selectedTask.Id
    Write-Log "starting task $($selectedTask.Id)"
    Push-Location -LiteralPath $RepoRoot
    try {
        $claudeOutput = @(& $claudeExe @claudeArgArray)
        $claudeExit = $LASTEXITCODE
    } finally {
        Pop-Location
    }

    if ($claudeOutput.Count -gt 0) {
        $jsonText = ($claudeOutput -join [Environment]::NewLine).Trim()
        if ($jsonText.Length -gt 0) {
            Write-Log "claude-json: $jsonText"
        }
    }

    if ($claudeExit -ne 0) {
        Write-Log "ERROR: claude exited with code $claudeExit for task $($selectedTask.Id)"
        return $claudeExit
    }

    Write-Log "finished task $($selectedTask.Id)"
    return 0
}

if (Test-Path -LiteralPath $LockFile) {
    $rawLock = ''
    try {
        $rawLock = Get-Content -LiteralPath $LockFile -Raw -Encoding utf8
    } catch {
        $rawLock = ''
    }

    $firstLockLine = ''
    if (-not [string]::IsNullOrWhiteSpace($rawLock)) {
        $lockLines = $rawLock -split '\r?\n'
        if ($lockLines.Count -gt 0) {
            $firstLockLine = $lockLines[0].Trim()
        }
    }

    $lockTimeUtc = $null
    if (-not [string]::IsNullOrWhiteSpace($firstLockLine)) {
        $parsed = [DateTime]::MinValue
        $styles = [System.Globalization.DateTimeStyles]::RoundtripKind
        if ([DateTime]::TryParse($firstLockLine, [System.Globalization.CultureInfo]::InvariantCulture, $styles, [ref]$parsed)) {
            $lockTimeUtc = $parsed.ToUniversalTime()
        }
    }
    if ($null -eq $lockTimeUtc) {
        $lockTimeUtc = (Get-Item -LiteralPath $LockFile).LastWriteTimeUtc
    }

    $lockAge = (Get-Date).ToUniversalTime() - $lockTimeUtc
    if ($lockAge -lt [TimeSpan]::FromHours($StaleLockHours)) {
        Write-Log 'locked, skipping'
        exit 0
    }

    Remove-Item -LiteralPath $LockFile -Force
    Write-Log 'stale lock removed'
}

$lockAcquired = $false
try {
    $stream = [System.IO.File]::Open(
        $LockFile,
        [System.IO.FileMode]::CreateNew,
        [System.IO.FileAccess]::Write,
        [System.IO.FileShare]::None
    )
    try {
        $writer = New-Object System.IO.StreamWriter($stream, (New-Object System.Text.UTF8Encoding($false)))
        try {
            $script:LockTimestampLine = (Get-Date).ToUniversalTime().ToString('o')
            $writer.WriteLine($script:LockTimestampLine)
        } finally {
            $writer.Dispose()
        }
    } finally {
        $stream.Dispose()
    }
    $lockAcquired = $true
} catch [System.IO.IOException] {
    Write-Log 'locked, skipping'
    exit 0
}

$exitCode = 0
try {
    $exitCode = Invoke-WatchPass
} catch {
    Write-Log "ERROR: $($_.Exception.Message)"
    $exitCode = 1
} finally {
    if ($lockAcquired -and (Test-Path -LiteralPath $LockFile)) {
        Remove-Item -LiteralPath $LockFile -Force -ErrorAction SilentlyContinue
    }
}

exit $exitCode
