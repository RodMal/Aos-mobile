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

### G1 Rules and log fixes from the owner's 6–80 game

- **Tier**: agy
- **Touches**: engine, ui
- **Done when**:
  - **Charge "in range" ignores faction terrain:** `src/engine/commands.ts:208-212` (`rollAndPushCharge`) uses `unitsOf(opponent)` to decide in range, but placement (`movement.ts:406`) and `canCharge` (`query.ts:222`) ignore faction terrain. Filter `!isFactionTerrainUnit` in the in-range test, so a charge is never logged "in range" and then fails only because enemy faction terrain was close. Test: a unit 1.5" from an enemy Realmshaper Engine with the nearest real enemy 11.6" away; rolls of 5–10 must log "failed" and push no charge frame.
  - **Covering Fire:** `src/engine/eligibility.ts:236-246` finds the closest enemy from a list that includes faction terrain, which can never be shot, so Covering Fire can end up with no target. Leave terrain out of `allEnemies`, and add a test.
  - **Log, deployment:** `src/ui/game/session.ts:103-107` writes "Battle round 1 / turn / Hero phase" headings in deploy games. Write a "Deployment" heading instead.
  - **Log, casting rolls:** show the modifier, e.g. "2+1+3=6 vs 7+" (`src/engine/eventText.ts:158`).
  - **Log, 2D3:** Metamorphosis (`src/engine/abilities/lores.ts:441-448`) logs raw D6s for 2D3. Log the halved values; the damage applied is already right.
  - **Log, save modifiers:** every effect that gives "-1 to save rolls" logs its source ability. In the owner's game, "Alarielle has -1 to save rolls" appeared with no source line, probably Armour Cruncher; find it and fix it.
  - `RULES_VERSION` is bumped only if replay changes. The charge fix may change it.
- **Notes**: owner ruling (2026-12-02): faction terrain IS attackable and is a legal combat target; record this in docs/RULES-DECISIONS.md. Source: the audit of the owner's game log, 2026-12-02.

### G2 NPC: stop losing 6–80 (positioning, charges, targets, tactics)

- **Tier**: agy
- **Touches**: ai
- **Done when** a new champion passes the strength gate against v3 (≥55%, positive VP margin, both quick-start and deploy games), with these behaviours, each tested:
  - **Targets:** rank faction terrain last for attacks and pile-ins, unless no enemy unit is in reach or destroying the terrain clearly matters (owner ruling). `bestAllocations` in `src/ai/baseline.ts:458-471` (also used by `champion.ts:382`) ranks by raw expectedDamage, and `closestPairs`/`pileInPlacement` count terrain footprints.
  - **Charge placement:** `src/ai/placement.ts:153-187` only slides the whole block in a straight line (±20°, 10 closest pairs). Allow re-forming the block and routing around models and terrain, so a 9"–12" charge on a reachable target succeeds.
  - **Movement and objectives:** weight objective contest and battle-tactic tiers in the movement plan. The NPC never planned Burning for Vengeance "Search Every Inch" or Siege of Ashes "Form a Wall" and stayed stuck on Affray all game.
  - **Exposure:** don't leave the main hammer unit (e.g. Kroxigor) alone where several enemy monsters plus shooting can reach it in turn 1. Screen it or hold it back.
  - **Threat focus:** focus enemy threats that teleport away after fighting (e.g. Belthanos with Huntmaster's Strike), when they are in reach.
  - **Lone heroes:** support heroes (Starseer, Astrolith) don't charge alone into units that will kill them.
  - **Ambush:** Hidden Hunters come in earlier than round 3 when there is a good spot, and never set up within 3" of enemy faction terrain whose abilities hurt them (Vengeful Forest Spirits).
  - **CP spending:** don't spend Magical Intervention on low-odds banishes.
  - Drop anything that lowers the win rate (I127). Report per-army results. Whole-game tests need explicit timeouts.
- **Notes**: from the audit of the owner's game (Sylvaneth beat the NPC's Seraphon 80–6); the full findings are in the PR that adds this task. Depends on nothing, but merge G1 first if both are ready.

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

### M5l2 Retry the reply look-ahead with the learned opponent model

- **Tier**: opus
- **Touches**: ai
- **Blocked until M5m is merged** (needs `opponentModel` learned from the owner's games).
- **Done when**: with `reply` on and `replyModel` set to M5m's learned opponent model, a challenger beats the current champion at ≥55% with a positive VP margin in both quick-start and deploy games on the gate. Tune on self-play seeds only; run the gate once. Keep within the M5g per-decision budget, which champion v3 already exceeds at worst (955 ms vs about 750 ms); fix that first if needed. If no variant passes, record why and leave `reply` off.
- **Notes**: Owner ruling 2026-12-02: "Retry after M5m". M5l result (#118): with the baseline as opponent model the best variant scored 55.0% quick start (luck-sized) and 47.5% in deploy games; see HANDOVER "Search order and the reply (M5l)" and I135.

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

### BP1 Battleplan framework and picker (3 battleplans)

- **Tier**: agy
- **Touches**: rules, data, ui/drawers
- **Read**: `docs/research/ghb-2026-27-battleplans.md` (the spec for every plan: twist, scoring, layout, and the BSData-parser comparison), `src/rules/battleplans/index.ts`, `src/rules/battleplans/intoTheFire.test.ts`, `src/data/battlefield.ts`, `src/engine/scenario.ts`, `data/SOURCE.md`
- **Notes**: Behaviour is hand-written and tested: one test per twist ability and one per scoring rule, no behaviour generated from text, no web fetches. Record each ruling marked "owner, 2026-12-01" in the spec in `docs/RULES-DECISIONS.md` as "Confirmed by the owner, 2026-12-01" when you implement it. The NPC must still play every battleplan to the end without crashing: add a smoke test that plays seeded NPC-vs-NPC games on each implemented plan. Ids BP1–BP3, not B1–B3: old `task/B1`/`task/B2` branches exist on origin.
- **Done when**:
  - `src/rules/battleplans` is generalised so that each battleplan supplies its twist abilities (using the existing ability and decision mechanisms), its end-of-turn scoring and its terrain; `battleplanRules(id)` no longer falls back silently for a known plan. Into the Fire stays identical: `pnpm game-hashes --save` before, `pnpm game-hashes` after prints IDENTICAL.
  - The new-game form has a battleplan picker (default Into the Fire, saved choice in the existing settings); the scenario uses the chosen map and terrain, the board draws them, and the NPC plays it.
  - All 12 maps are ported from BSData-parser `packages/aos-maps/maps/ghb-2026-27-*.json` into `data/maps/<id>.json` (id without the `ghb-2026-27-` prefix as in the research doc), with the attacker side normalised as the research doc says, and `data/SOURCE.md` records the source and commit as for Into the Fire. Terrain files `data/terrain/<id>.json` are authored from the research doc's layouts for the three plans below (the other nine may follow in BP2-BP4 with their plan).
  - Implemented fully: Bloodstained Coasts, What's Yours Is Ours, Escape from the Coast. One test per twist ability (including the underdog and non-underdog branches) and one per scoring rule.

### BP2 Battleplans: Avalanche of Ash, Power of the Realms, Treacherous Ground, Curse of the Gnaw

- **Depends on**: BP1 (framework and picker; do not start before it has merged)
- **Tier**: agy
- **Touches**: rules, data, ui/drawers
- **Read**: `docs/research/ghb-2026-27-battleplans.md` (the spec for every plan: twist, scoring, layout, and the BSData-parser comparison), `src/rules/battleplans/index.ts`, `src/rules/battleplans/intoTheFire.test.ts`, `src/data/battlefield.ts`, `src/engine/scenario.ts`, `data/SOURCE.md`
- **Notes**: Behaviour is hand-written and tested: one test per twist ability and one per scoring rule, no behaviour generated from text, no web fetches. Record each ruling marked "owner, 2026-12-01" in the spec in `docs/RULES-DECISIONS.md` as "Confirmed by the owner, 2026-12-01" when you implement it. The NPC must still play every battleplan to the end without crashing: add a smoke test that plays seeded NPC-vs-NPC games on each implemented plan.
- **Done when**: Avalanche of Ash, Power of the Realms, Treacherous Ground, Curse of the Gnaw are implemented per the research doc, each registered in the picker, with terrain files, one test per twist ability and per scoring rule, and the NPC smoke test covering them. Into the Fire and earlier plans are unchanged (`pnpm game-hashes` IDENTICAL for them). Objective removal (Avalanche of Ash) and per-objective flags (stable, primary) are added to the state additively; the NPC's choices for the underdog abilities (focus, pair, objective) are simple and legal.

### BP3 Battleplans: Seize the Embers, Caverns of Slaughter, Warped Ruins, Hidden Under Ash-Clouds

- **Depends on**: BP1 (framework and picker; do not start before it has merged), and BP2 (same files)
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
