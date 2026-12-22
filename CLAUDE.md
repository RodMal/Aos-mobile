# CLAUDE.md

A web app for playing Warhammer Age of Sigmar 4 against a computer opponent, on a phone or at a desktop browser. `docs/BACKLOG.md` is what to do next; `docs/HANDOVER.md` is the project guide (goal, decisions, code map, how to work).

## How work happens

- **Run the loop.** To continue development, use the `aos-loop` skill (`.claude/skills/aos-loop/SKILL.md`): the main session orchestrates; agents in `.claude/agents/` implement (`aos-dev`, Sonnet), do mechanical work (`aos-chore`, Haiku) and review or advise (`aos-review`, Opus).
- **New factions.** The `aos-faction` agent adds a faction with all its rules, one task at a time, following `docs/factions/ADDING-A-FACTION.md`; its tasks sit in the "Faction work" section of `docs/BACKLOG.md`, which the loop does not take.
- **Branches and PRs.** `main` is the released branch and deploys after CI passes. Every change goes through a PR from a `task/<id>` branch off `origin/main`, whatever working branch a session was opened on. Never push to `main` directly; never force-push.
- **Merging.** The owner merges task PRs. The loop may merge a PR itself only if the owner has written below that it may.
  - Loop may merge on green CI: **authorised** (owner, 2026-11-18).
- **CI is the judge.** Locally run `pnpm check` and the tests the change touches; CI runs the full simulation and e2e suites on every PR.
- **New requests from the owner** become tasks in `docs/BACKLOG.md`.
- **Antigravity worker.** Tasks tiered `agy` are implemented on the owner's PC by Antigravity (`agy`), driven by a local Claude Code session; see `docs/ANTIGRAVITY.md`. The cloud loop never starts them.

## Keep it lean

Usage is shared by every session and ran out two days into a week (December 2026). Every step sends the whole conversation again, so a long session is the biggest cost: two builders were at 385,000 and 570,000 tokens per step.

- **One task or one small batch per session.** When its PRs are open, write down what is left and end; a fresh session continues from the backlog and git. Unrelated work gets a new session.
- **Look up, do not read through.** Never open `docs/RULES-DECISIONS.md` (590 KB) or `docs/ABILITIES.md` whole. One ruling: `grep -E '\| I613 ' docs/RULES-DECISIONS.md | tr -s ' '`; a unit or rule: `grep -i 'kroak' docs/RULES-DECISIONS.md | tr -s ' ' | cut -c1-600`. Read `docs/HANDOVER.md` by section.
- **Push finished work, once.** A full CI run is about 80 minutes of machine time and all PRs share one queue: with 20 PRs open a 10-minute check took over an hour. Keep a PR in draft while it changes (short checks only), mark it ready when it is about to merge, and merge `main` into a branch only to clear a conflict or just before it merges.
- **Read the failing assertion first.** In 11 of the 29 failed CI runs from Nov 28 to Dec 22 a stopwatch test had missed its limit on a slow machine; no rule was broken.

## Rules of the road

- **Playable first.** Every change keeps or moves toward a game the owner can play. Do not polish a layer no player can reach.
- **Phone and desktop are both targets.** Every UI change is checked on a phone project and on `desktop`. One code path; CSS adapts the layout.
- **The core is pure.** `src/geom`, `src/engine`, `src/rules`, `src/ai` and `src/data` take no DOM, React, `Math.random` or `Date.now`. All dice come from `GameState.rng`; state is plain JSON.
- **`src/engine/types.ts` is the contract** between engine, UI and NPC. Change it additively.
- **Never hand-edit** `data/factions/*.json`, `data/lores.json` or `data/ruleset.json` (see `data/SOURCE.md`). Rule behaviour goes in `src/rules` and `src/engine`.
- **Abilities are hand-written and tested**, keyed by BSData id, one test per ability. Never generate behaviour from ability text. Never fetch rules from the web.
- **Owner rulings are final** and live in `docs/RULES-DECISIONS.md`. Record every interpretation there.
- **No behaviour change in refactors:** `pnpm game-hashes --save` before, `pnpm game-hashes` after must print `IDENTICAL`.
- **Models:** Sonnet and Haiku do the work; Opus reviews diffs and advises. Use Opus to implement only for tasks tiered `opus`.

## Commands

`pnpm check` (lint, typecheck, unit tests) · `pnpm test:sim` · `pnpm test:e2e` · `pnpm format` · `pnpm build` · `pnpm game-hashes`

pnpm only. Conventional commits (`feat(engine): ...`). Local e2e runs on a port of their own (`E2E_PORT`, else derived from the worktree path) and always start their own server, so concurrent agents never share one; if a run of yours was killed and left a server behind, stop only that one (see HANDOVER).
