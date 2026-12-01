# Backlog

The loop (`.claude/skills/aos-loop/SKILL.md`) takes the **first task under "Ready"**, does it as one PR, then deletes its section from "Ready" in that PR (and nothing else in this file, so parallel PRs do not conflict). The merged PR, titled `<id>: <title>`, is the record of completion. Keep each task small enough for one PR and one agent.

Task fields:

- **Tier**: who does it. `haiku` (mechanical: docs, renames, test expectations), `sonnet` (most features and fixes), `sonnet+review` (rules or engine changes: Sonnet implements, Opus reviews the diff before the PR), `opus` (only when the task needs design across many modules).
- **Read**: the files to start from, so the agent does not explore.
- **Touches**: short area tags (`engine`, `rules`, `ai`, `ui/prompts`, `ui/board`, `ui/sheet`, `ui/drawers`, `ui/npc` (`src/worker`, `src/ui/npc`), `data` (`src/data`, `data/`), `e2e`, `ci`, `docs`, `infra` (`services/`)) derived from Read. The loop runs Ready tasks in parallel only when their Touches do not overlap.
- **Done when**: the tests that must exist and pass.
- **Ruling**: the owner's words, where a rule is involved. Rulings are final; record them in `docs/RULES-DECISIONS.md` when implemented.

Rules for every task are in `CLAUDE.md`; agents read it, so tasks do not repeat them.

## Ready

### B0 Bridge watcher (automatic agy pickup)

- **Tier**: agy
- **Touches**: scripts, docs
- **Done when**: `scripts/agy-watch.ps1` (Windows PowerShell 5.1 compatible) does one pass and exits:
  - Takes a lock file so that two runs never overlap, and removes a stale lock after 3 hours.
  - Runs `git fetch origin`, then reads `docs/BACKLOG.md` from `origin/main`.
  - Finds the first `## Ready` task with `Tier: agy` whose `task/<id>` branch does not exist on origin (`git ls-remote --heads`). If none exists, it logs "idle" and exits WITHOUT starting Claude.
  - Otherwise, from the repo root, it runs the local Claude Code CLI headless: `claude -p "<brief>"`. The brief tells it to implement task <id> exactly as `docs/ANTIGRAVITY.md` describes, finishing with a pushed `task/<id>` branch and a PR (or the printed branch name if `gh` is missing).
  - Uses a narrow tool allowlist (`--allowedTools`) covering Read/Edit/Write plus Bash for `git`, `pnpm`, `agy` and `gh pr create`. No `--dangerously-skip-permissions`. Check the exact CLI flags with `claude --help`.
  - Logs each run with a timestamp to `%LOCALAPPDATA%\aos-agy\watch.log`.

  `docs/ANTIGRAVITY.md` gains a "Running unattended" section, which covers:
  - the one-line `schtasks /Create … /SC MINUTE /MO 15` command that registers the script for the current user (no admin), plus how to remove it;
  - that it runs only while the PC is on and the user is logged in;
  - how to read the log.

  The script contains no secrets. Test it by hand: one idle pass, and one pass on a dummy branch name that you then delete.

- **Notes**: The owner asked (2026-12-01) for the cloud session to delegate to the bridge without the owner in the middle. GitHub is the mailbox: the cloud session queues `Tier: agy` tasks by merging backlog PRs, and merges the bridge's PRs on green.

### L4 List import (paste a list)

- **Tier**: agy
- **Touches**: data, ui/drawers
- **Done when**:
  - The list builder has an "Import list" action. It takes pasted text in the GW app's share format, and New Recruit's text export if it is easy to support. It resolves units, regiments, the general, enhancements, the formation, lores, battle tactics and terrain to BSData ids from `data/factions/*.json`. The result is a saved list (`aos.lists`) that `checkList` (`src/rules/army/legality.ts`) checks; legality problems show as they do for built lists.
  - Anything it can't match is listed for the user, never silently dropped.
  - The parser is pure (`src/data/`) and has unit tests. The test fixtures are the OTTD list from `docs/research/horton-ottd-list.md`, saved as a fixture, plus one Sylvaneth list. It must import to exactly the built-in "Seraphon – Sunclaw Starhost (Kroak)" list, at 2000 points.
  - It works on a phone and on `desktop`, with an e2e test for paste → import → legal list.
  - Never fetch anything from the web, and don't put real player names in `src/` or `data/` (`playerNames.test.ts`).

### M5l Learned search order and the opponent's reply

- **Tier**: opus
- **Touches**: ai
- **Read**: `src/ai/search.ts`, `src/ai/train/`, `src/engine/turns.ts`
- **Done when**: `pnpm train` also fits search-order priors (how often each kind of candidate, by phase and option type, is the one the search picks), and the search tries likely candidates first. Behind the `reply` switch, plans made at the end of movement and charge are scored after the opponent's next shooting and fight, with the opponent's choices from `opponentModel` (baseline by default), over K forked samples. Max time per decision and per turn stays within the M5g budget. Passes the gate as the next champion version.
- **M5h result**: trained weights alone gave no gain: 41-49% vs baseline at the CI budget for every switch set but one (hand-set 46-50%). Player 0 (Sylvaneth) wins 31/40 baseline games, and re-rolled dice move results around without improving them. The charges-only trained config reached 55% on gate seeds 1-40 but 47.5% on 41-80, so it was not shipped. Look-ahead (the reply) is where the next gain should come from.

### M5o Game store service (Cloudflare Worker + D1)

- **Tier**: opus
- **Touches**: infra, ai
- **Read**: `src/engine/engine.ts`, `src/ai/train/`, `.github/workflows/ci.yml`, `package.json`
- **Done when**: a Worker under `services/games/`, written in TypeScript, sits in front of a D1 database; `POST /games` takes `{ schemaVersion, rulesVersion, npcVersion, deviceId (random UUID, no personal data), record }` and validates it with zod; size cap of 200 KB; rate limit per IP and per deviceId; the Worker replays the action log through the pure engine and rejects any record that does not replay legally or does not match its stored result; records are deduplicated by a hash of the record; `GET /games?since=` returns the stored games and requires a read secret (a bearer token held as a Worker secret), used only by training; CORS allows only `https://rodmal.github.io`; deploy goes through a GitHub Actions workflow that runs only on changes to `services/games/**` on main, using the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repo secrets, with D1 migrations checked in; `pnpm train` gains `GAMES=remote` (fetches with the read secret) alongside `GAMES=<file>` for fixtures. Tests run the Worker against a local D1 or miniflare and never call the live service: a valid record is stored, a forged record is rejected, a duplicate is ignored, a read without the secret is refused, and an oversize record is refused.

### M5m Learns from the owner's games

- **Tier**: opus
- **Touches**: ai, ui/npc, ui/drawers
- **Read**: `src/ai/params/schema.ts`, `src/ai/train/`, `src/ui/game/session.ts`, `src/ui/game/store.ts`, `src/ui/drawers/Menu.tsx`, `src/worker/npc.worker.ts`
- **Done when**: plain JSON in localStorage under `aos.npc.memory` holds `{ npcVersion, rulesVersion, games, opponentModel, weightDelta }`. At game end the worker updates, outside any game, an opponent model of the owner (charge rate by distance, which targets the owner attacks, how the owner spends commands), used by `resolve` for the owner's replies, and a small weight adjustment fitted from the game's positions. Bounds: the adjustment is clamped to ±15% of each champion weight and pulled back toward the champion; only the last 50 games count (decaying counts); the stored memory is under 20 KB. The memory is read when a new game starts and stays fixed for that game; the memory is never reset or discarded, and the app has no reset control. When a new champion ships (`npcVersion` changes), the memory is migrated: the opponent model is kept, and `weightDelta` is re-fitted against the new champion's weights from the stored game positions (or kept as a relative adjustment, still clamped to ±15%). When `rulesVersion` changes, the memory is migrated the same way; parts that cannot be carried over are re-derived, not wiped. Add a test: memory written under champion vN still loads and is applied under vN+1. The game record gets an optional `npc: { version, memoryHash }`; replays never consult the NPC, and a test replays a save after the memory has changed. Offline test: against a scripted owner stand-in (the baseline with a quirk, e.g. it always charges) the adapted NPC wins more over 20 seeds than the champion, and does not fall more than 5 points below the champion against the plain baseline. e2e on a phone and desktop: finish a game, memory exists.

### M5x NPC uses Seraphon reactions and Carnosaur abilities

- **Tier**: sonnet+review
- **Touches**: ai
- **Done when**: the NPC uses Blood Frenzy (the `bloodFrenzy` reaction, M5u). It also covers M5t's deferred Carnosaur patterns: spend the maximum rage dice on a doomed hammer; Power Through to tag shooters; tempo counter-charges. The per-army win rate on the gate seeds does not drop.
- **Notes**: behaviours that lose games are dropped, per owner ruling I127.

### M5z Remaining Seraphon game-plan patterns

- **Tier**: opus
- **Touches**: ai
- **Done when**: the NPC follows the remaining Seraphon game-plan patterns: Realmshaper Engine and Purple Sun placement, Burning for Vengeance heroes, and sacrificial pins. Sources are `docs/research/seraphon-horton.md` and the M5t notes in I127 (`docs/RULES-DECISIONS.md`). Per I127, anything that loses games is dropped.

### D1 BSData data sync

- **Blocked until the new Seraphon battletome's data lands in BSData**
- **Tier**: opus
- **Touches**: data, rules, engine, ai
- **Done when**:
  - `data/` is re-extracted at the new BSData commit, and the commit and its date are recorded in `data/SOURCE.md`;
  - every hand-written Seraphon ability (keyed by BSData id) is re-checked against the new text, with changed or removed ids fixed and tested;
  - the built-in Seraphon list is re-checked for legality, and changes are reported for owner approval;
  - the NPC's Seraphon game plan (`seraphonPlan.ts`, `seraphonMagic.ts`) is re-checked and the strength gate re-run;
  - `RULES_VERSION` is bumped.
- **Notes**: Owner (2026-11-30): points have not changed since the project started, so the current pin `28ca9405` is up to date and no check is needed now. A new Seraphon battletome is due in about two weeks, mid-December 2026. Once BSData publishes it, sync the data. The owner has approved attaching `BSData/age-of-sigmar-4th` read-only to the session (add_repo) for that sync. The new book will likely change warscrolls, abilities and points.

### B1 Battleplan framework and picker (3 battleplans)

- **Tier**: agy
- **Touches**: rules, data, ui/drawers
- **Read**: `docs/research/ghb-2026-27-battleplans.md` (the spec for every plan: twist, scoring, layout, and the BSData-parser comparison), `src/rules/battleplans/index.ts`, `src/rules/battleplans/intoTheFire.test.ts`, `src/data/battlefield.ts`, `src/engine/scenario.ts`, `data/SOURCE.md`
- **Notes**: Behaviour is hand-written and tested: one test per twist ability and one per scoring rule, no behaviour generated from text, no web fetches. Record each ruling marked "owner, 2026-12-01" in the spec in `docs/RULES-DECISIONS.md` as "Confirmed by the owner, 2026-12-01" when you implement it. The NPC must still play every battleplan to the end without crashing: add a smoke test that plays seeded NPC-vs-NPC games on each implemented plan.
- **Done when**:
  - `src/rules/battleplans` is generalised so that each battleplan supplies its twist abilities (using the existing ability and decision mechanisms), its end-of-turn scoring and its terrain; `battleplanRules(id)` no longer falls back silently for a known plan. Into the Fire stays identical: `pnpm game-hashes --save` before, `pnpm game-hashes` after prints IDENTICAL.
  - The new-game form has a battleplan picker (default Into the Fire, saved choice in the existing settings); the scenario uses the chosen map and terrain, the board draws them, and the NPC plays it.
  - All 12 maps are ported from BSData-parser `packages/aos-maps/maps/ghb-2026-27-*.json` into `data/maps/<id>.json` (id without the `ghb-2026-27-` prefix as in the research doc), with the attacker side normalised as the research doc says, and `data/SOURCE.md` records the source and commit as for Into the Fire. Terrain files `data/terrain/<id>.json` are authored from the research doc's layouts for the three plans below (the other nine may follow in B2-B4 with their plan).
  - Implemented fully: Bloodstained Coasts, What's Yours Is Ours, Escape from the Coast. One test per twist ability (including the underdog and non-underdog branches) and one per scoring rule.

### B2 Battleplans: Avalanche of Ash, Power of the Realms, Treacherous Ground, Curse of the Gnaw

- **Depends on**: B1 (framework and picker; do not start before it has merged)
- **Tier**: agy
- **Touches**: rules, data, ui/drawers
- **Read**: `docs/research/ghb-2026-27-battleplans.md` (the spec for every plan: twist, scoring, layout, and the BSData-parser comparison), `src/rules/battleplans/index.ts`, `src/rules/battleplans/intoTheFire.test.ts`, `src/data/battlefield.ts`, `src/engine/scenario.ts`, `data/SOURCE.md`
- **Notes**: Behaviour is hand-written and tested: one test per twist ability and one per scoring rule, no behaviour generated from text, no web fetches. Record each ruling marked "owner, 2026-12-01" in the spec in `docs/RULES-DECISIONS.md` as "Confirmed by the owner, 2026-12-01" when you implement it. The NPC must still play every battleplan to the end without crashing: add a smoke test that plays seeded NPC-vs-NPC games on each implemented plan.
- **Done when**: Avalanche of Ash, Power of the Realms, Treacherous Ground, Curse of the Gnaw are implemented per the research doc, each registered in the picker, with terrain files, one test per twist ability and per scoring rule, and the NPC smoke test covering them. Into the Fire and earlier plans are unchanged (`pnpm game-hashes` IDENTICAL for them). Objective removal (Avalanche of Ash) and per-objective flags (stable, primary) are added to the state additively; the NPC's choices for the underdog abilities (focus, pair, objective) are simple and legal.

### B3 Battleplans: Seize the Embers, Caverns of Slaughter, Warped Ruins, Hidden Under Ash-Clouds

- **Depends on**: B1 (framework and picker; do not start before it has merged), and B2 (same files)
- **Tier**: agy
- **Touches**: rules, data, ui/drawers
- **Read**: `docs/research/ghb-2026-27-battleplans.md` (the spec for every plan: twist, scoring, layout, and the BSData-parser comparison), `src/rules/battleplans/index.ts`, `src/rules/battleplans/intoTheFire.test.ts`, `src/data/battlefield.ts`, `src/engine/scenario.ts`, `data/SOURCE.md`
- **Notes**: Behaviour is hand-written and tested: one test per twist ability and one per scoring rule, no behaviour generated from text, no web fetches. Record each ruling marked "owner, 2026-12-01" in the spec in `docs/RULES-DECISIONS.md` as "Confirmed by the owner, 2026-12-01" when you implement it. The NPC must still play every battleplan to the end without crashing: add a smoke test that plays seeded NPC-vs-NPC games on each implemented plan.
- **Done when**: Seize the Embers, Caverns of Slaughter, Warped Ruins, Hidden Under Ash-Clouds are implemented per the research doc, each registered in the picker, with terrain files, one test per twist ability and per scoring rule, and the NPC smoke test covering them. Into the Fire and earlier plans are unchanged (`pnpm game-hashes` IDENTICAL for them). Hidden Under Ash-Clouds needs the neutral-territory set-up, end-of-move and visibility limits wired into the movement and line-of-sight code and the NPC's move filters.

## Waiting on the owner

- The true size of the Awakened Wyldwood pieces: the traced outlines came out 6.6 to 8.5" long and 2.05 to 2.55" wide, below the owner's stated ranges. A real measurement of one piece fixes the scale (`src/data/wyldwood.ts`).
- Whether a model may end a move on a ruin or outcrop: **Owner ruling (2026-11-22): keep for now** (allowed under the 1" ruling; `LOW_TERRAIN_KINDS` in `src/data/battlefield.ts`). Settled for now; see I53 and I57.
- M5o needs a free Cloudflare account: the owner creates it and adds `CLOUDFLARE_API_TOKEN` (Workers + D1 edit) and `CLOUDFLARE_ACCOUNT_ID` as GitHub repo secrets; the read secret will be requested in-session when training runs (asked 2026-11-29).

## Later

- M5: in Ready as M5a–M5n (owner decisions 2026-11-28: one NPC, no difficulty levels; pre-trained by self-play, a challenger ships only by beating the champion; later adapts to the owner's games).
- M6: more battleplans, list import, more units, data refresh.

## Done

History before the loop is in git and in `docs/RULES-DECISIONS.md`. Older entries are kept as history; new completions are the merged PRs (`<id>: <title>`), not lines here.

R1 — Redeploy timing, and Redeploy counts as a run
R2 — Free pile-in after a charge
