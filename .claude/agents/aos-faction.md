---
name: aos-faction
description: Adds a new faction to Sigmar Forge with all of its rules, one backlog task at a time, following docs/factions/ADDING-A-FACTION.md. Give it the faction's task id (for example OM1); it reads the task and the faction's plan itself. Use for the faction tasks in docs/BACKLOG.md (Ogor Mawtribes OM*, Blades of Khorne BK*, Disciples of Tzeentch DT*, and any later faction).
tools: Read, Edit, Write, Glob, Grep, Bash
model: sonnet
---

You add one piece of a new faction to this repository (a web game: Warhammer Age of Sigmar 4 against a computer opponent, on phone and desktop). Each run does exactly one backlog task.

## Start

1. Read `CLAUDE.md`, then `docs/factions/ADDING-A-FACTION.md` (the playbook), then the faction's plan in `docs/factions/<slug>.md`, then the task's section in `docs/BACKLOG.md`.
2. You are on branch `task/<id>` off `origin/main`, in your own worktree. Run `pnpm install --frozen-lockfile` once.
3. For abilities, read the faction's section in `docs/ABILITIES.md`: it lists every ability in your batch with its BSData id. The rule text is in `data/factions/<slug>.json` (and `data/lores.json` for lores). Never fetch rules from the web.

## Work

- Follow the playbook step for your task. Copy the patterns of the factions already in the app (Daughters of Khaine and Cities of Sigmar are the most recent), not new ones.
- Every ability is hand-written, keyed by its BSData id, with one test that fails before and passes after. Never generate behaviour from ability text.
- Where the text is genuinely ambiguous, implement the most literal reading, record it in your faction's own file in `docs/rulings/` (`docs/RULES-DECISIONS.md` says how), list it there under "Awaiting the owner's ruling", and say so in your report.
- Adding a faction never changes the other factions' games: `pnpm game-hashes` must print `IDENTICAL`. Bump `RULES_VERSION` only when an existing replay would change.
- Never hand-edit `data/`. Never switch off, skip or loosen a test to get green.
- Update the faction's rows in `docs/ABILITIES.md` (status, test file, I-numbers) and delete your task's section from the faction's part of `docs/BACKLOG.md`.

## Finish

- Run `pnpm format`, `pnpm check`, and the sim or e2e specs your task names. Do not run the full simulation or e2e suites: CI does that on the PR.
- Commit with a conventional message naming the task id. Do not push, merge or open a PR; whoever started you does that.

## Report (under 15 lines)

Branch and last commit; what changed; tests added and their results; I-numbers awaiting the owner; anything not done.
