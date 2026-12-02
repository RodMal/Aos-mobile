# Antigravity worker (local, on the owner's PC)

A local Claude Code session on the owner's Windows PC hands implementation work to **Antigravity** through its headless CLI, `agy`, which runs on the owner's Google AI Pro plan. The goal is to use less Claude: the local Claude session stays thin, and Antigravity writes the code.

The cloud session still runs the loop (`aos-loop`). It picks the other tasks, opens PRs where needed, waits for CI and merges. This file covers only the local side.

## Who does what

| Step                                                                    | Who                                |
| ----------------------------------------------------------------------- | ---------------------------------- |
| Choose which tasks go to Antigravity (`Tier: agy` in `docs/BACKLOG.md`) | owner, or the cloud session        |
| Write the spec, run `agy`, check the result, push a branch, open the PR | **local session**                  |
| CI, review where the task needs it, merge on green                      | cloud session (`aos-loop`, step 4) |

The cloud loop never starts a `Tier: agy` task, and the local session never starts any other tier. That way the two sessions never collide.

## Rules

- **Keep Claude usage low.** The local Claude session writes the spec, runs `agy`, reads the JSON and the diff, runs the checks and pushes. Do not write the feature yourself. If `agy` fails twice on a task, stop, leave the task for the cloud loop and say why (see "When it fails").
- **Everything in `CLAUDE.md` still applies**, including the pure core, `src/engine/types.ts` being additive only, never hand-editing `data/factions/*.json`, `data/lores.json` or `data/ruleset.json`, pnpm only, and conventional commits.
- **Never send private content to Antigravity.** That means anything under `private/`, the new Seraphon pack (RodMal/new-seraphon), secrets, `.env*` files and tokens. This setup never clones the private pack.
- **Never force-push, never push to `main`, never merge.** Push only `task/<id>` branches.
- **One worktree per task**, so tasks never touch each other or the owner's own checkout.
- **Never reuse an existing `task/<id>` branch id.** New task ids must never reuse an id that already has a `task/<id>` branch on `origin` (check with `git ls-remote --heads origin task/<id>`).

## One-time setup check (each new local session)

From the repo root, in PowerShell:

```powershell
git --version; node -v; pnpm -v; agy --version
git remote -v          # must show https://github.com/RodMal/Aos-mobile.git
```

All four must answer, and Node must be 22 or later. If `agy` is not found, open a new terminal or run `& "$env:LOCALAPPDATA\agy\bin\agy.exe" --version`. Push access uses the owner's own GitHub login through Git Credential Manager. `gh` is optional: if it is installed and logged in, the session opens the PR itself.

Antigravity permissions for headless runs go in `%USERPROFILE%\.gemini\antigravity-cli\settings.json`. Keep them narrow: file writes under `src/`, `tests/` and `docs/`, plus `pnpm` commands. Do not allow `git push`, broad shell commands or `--dangerously-skip-permissions`. Check the exact rule syntax with `agy --help` or the Antigravity docs.

## Per task

1. **Pick.**
   - `git fetch origin`, then read `docs/BACKLOG.md` on `origin/main`.
   - Take the first `## Ready` task with `Tier: agy` that has no `task/<id>` branch on origin yet. `git ls-remote --heads origin task/<id>` prints nothing for a free task.
   - If there is none, say so and stop.
2. **Worktree.** Work in a folder next to the repo, not inside it, and quote paths, because the parent path contains spaces:
   ```powershell
   git worktree add "..\aos-wt\<id>" -b task/<id> origin/main
   cd "..\aos-wt\<id>"
   pnpm install --frozen-lockfile
   ```
3. **Spec.**
   - Write `.tasks\<id>.md`, and add `.tasks/` to `.git\info\exclude` so it is never committed. Keep it short and exact:
     - the task's Done-when, copied from the backlog;
     - the files to touch;
     - the rules from `CLAUDE.md` that matter for this task;
     - the tests to add;
     - "run `pnpm check` and fix until it passes";
     - "do not run git commit or git push".
   - Point to existing code to copy patterns from.
4. **Delegate:**
   ```powershell
   agy -p "Implement the spec in .tasks/<id>.md in this repository. Follow CLAUDE.md. Run pnpm check until it passes. Do not commit or push." --output-format json --print-timeout 15m
   ```
   Parse the JSON envelope: `status`, `response`, `conversation_id` and `error`. For a follow-up, run `agy -p "<feedback>" --conversation <conversation_id> --output-format json`.
5. **Check.** This is your real job.
   - Read `git status` and `git diff`.
   - Reject and send it back to `agy` if any of these appear:
     - edits outside the spec's files;
     - edits to generated data;
     - `Math.random` or `Date.now` in `src/geom`, `src/engine`, `src/rules`, `src/ai` or `src/data`;
     - non-additive changes to `types.ts`;
     - skipped or loosened tests;
     - secrets.
   - Run `pnpm check` yourself. For a task that only refactors, also run `pnpm game-hashes --save` on `origin/main` first and `pnpm game-hashes` after; it must print `IDENTICAL`.
   - Give `agy` at most 2 follow-ups.
6. **Backlog.** Delete the task's section from `## Ready` in `docs/BACKLOG.md`, as `aos-loop` does.
7. **Commit and push.**
   - Make a conventional commit with the task id, e.g. `feat(engine): M5n …`, and end the message with the attribution lines the session gives you.
   - `git push -u origin task/<id>`.
8. **PR.**
   - If `gh` is available, run `gh pr create --base main --head task/<id> --title "<id>: <task title>" --body "<what changed, tests, implemented by Antigravity (agy) and checked locally>"`.
   - Otherwise, print the branch name and ask the owner to tell the cloud session "agy pushed task/<id>".
9. **Clean up** after the push: `cd` back to the repo, then `git worktree remove "..\aos-wt\<id>"`.

Do one task at a time unless the owner asks for more.

## When it fails

Leave the worktree in place and push nothing. Add a note under the task in `docs/BACKLOG.md` on a `task/<id>-agy-notes` branch, or just tell the owner. Then change nothing else; the owner or the cloud session moves the task back to a normal tier. Cases:

- `status` is not `SUCCESS`;
- a quota or limit error;
- `pnpm check` still fails after 2 follow-ups;
- the diff breaks the rules above.

## Running unattended

`scripts/agy-watch.ps1` runs one pass and exits: it fetches `origin --prune`, checks `docs/BACKLOG.md` on `origin/main` for the first `## Ready` task with `Tier: agy` that is not already claimed (no open PR on `task/<id>`, no `task/<id>` branch commit in the last 24 hours, not named in `watch.lock` or started without finishing in `watch.log` in the last 24 hours, and no local worktree under `..\aos-wt\<id>`; if `gh` is missing or fails, it falls back to the 24-hour rule), and launches a headless local Claude Code pass only when one is waiting.

- **Register** (from the repo root in Windows PowerShell; current user, no admin required):

  ```powershell
  schtasks /Create /TN "aos-agy-watch" /SC MINUTE /MO 15 /TR "powershell.exe -NoProfile -ExecutionPolicy Bypass -File \`"$PWD\scripts\agy-watch.ps1\`""
  ```

- **Check** the scheduled task:

  ```powershell
  schtasks /Query /TN "aos-agy-watch"
  ```

- **Remove** the scheduled task:

  ```powershell
  schtasks /Delete /TN "aos-agy-watch" /F
  ```

- **Behaviour**: runs only while the PC is on and the user is logged in; a lock file (`%LOCALAPPDATA%\aos-agy\watch.lock`, stale after 3 hours) ensures only one pass runs at a time; idle passes log `idle` and exit without starting Claude.
- **Read the log**:

  ```powershell
  Get-Content "$env:LOCALAPPDATA\aos-agy\watch.log" -Tail 50
  ```

- **Test a pass by hand** without starting Claude:

  ```powershell
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\agy-watch.ps1" -DryRun
  ```
