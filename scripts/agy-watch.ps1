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

function Invoke-WatchPass {
    $gitCmd = Get-Command git -ErrorAction SilentlyContinue
    if ($null -eq $gitCmd) {
        Write-Log 'ERROR: git not found on PATH'
        return 1
    }

    & git -C $RepoRoot fetch origin | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-Log "ERROR: git fetch origin failed (exit code $LASTEXITCODE)"
        return 1
    }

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

    $remoteHeads = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::Ordinal)
    foreach ($rawLine in $lsRemoteOutput) {
        if ([string]::IsNullOrWhiteSpace($rawLine)) {
            continue
        }
        $trimmed = $rawLine.Trim()
        if ($trimmed -match '^\S+\s+(refs/heads/.+)$') {
            [void]$remoteHeads.Add($Matches[1])
        }
    }

    $selectedTask = $null
    foreach ($task in $agyTasks) {
        $branchRef = "refs/heads/task/$($task.Id)"
        if (-not $remoteHeads.Contains($branchRef)) {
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

    $lockTimeUtc = $null
    if (-not [string]::IsNullOrWhiteSpace($rawLock)) {
        $parsed = [DateTime]::MinValue
        $styles = [System.Globalization.DateTimeStyles]::RoundtripKind
        if ([DateTime]::TryParse($rawLock.Trim(), [System.Globalization.CultureInfo]::InvariantCulture, $styles, [ref]$parsed)) {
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
            $writer.WriteLine((Get-Date).ToUniversalTime().ToString('o'))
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
