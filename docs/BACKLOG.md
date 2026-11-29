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

### L3 List builder and picker (Sylvaneth and Seraphon)

- **Tier**: opus
- **Touches**: ui/drawers, ui/sheet, data, e2e
- **Read**: `src/data/lists.ts`, `src/data/catalog.ts`, `src/data/catalog.test.ts`, `src/game.ts` (line 9 fixes the two lists in `createScenario`; no UI reads `ARMY_LISTS`, which only `catalog.test.ts` uses), `src/ui/game/session.ts`, `src/ai/sylvaneth.ts`, `src/ai/seraphon.ts`, `data/factions/sylvaneth.json`, `data/factions/seraphon.json`, `data/factions/universal.json`, `data/ruleset.json`, `docs/RULES-DECISIONS.md` (I121)
- **Done when**:
  - Before a game, the player picks their own list and the NPC's list, for either faction. The choices are the built-in lists plus any saved lists.
  - A builder creates and edits lists from the BSData units for each faction. It covers:
    - choice of general;
    - regiments, built from heroes and the units they may take;
    - reinforced units;
    - enhancements (heroic traits, artefacts, monstrous traits);
    - battle formation, spell lore, manifestation lore and battle tactic cards;
    - points.
  - Points come from the data. Legality is checked against the GHB 2026-27 rules held in `data/ruleset.json`: 2000 points, regiment limits, one general, unique units, enhancement limits. Illegal lists can't be started, and the builder shows why.
  - Lists are saved in localStorage under `aos.lists` as versioned JSON validated with zod. Import and export go through copy/paste text.
  - The game record stores the full lists used, so a replay never depends on saved lists.
  - It is one code path that works on a phone and on desktop.
  - A list may take at most one monstrous trait, and only for factions whose data has monstrous traits; this limit is separate from the heroic trait and artefact limits (I122).
  - The built-in lists include the tournament-style Seraphon list, named "Seraphon – Sunclaw Starhost (Kroak)" (source: `docs/research/horton-ottd-list.md`), and it must validate as legal. Built-in list names name the army, not a player.
  - No real player names in UI strings, list names, saved data or NPC text. Research docs may keep a name as a source citation; `src/` and `data/` must not contain one.
  - The NPC can play any legal list. Its faction plans (`sylvaneth.ts`, `seraphon.ts`) must not assume the built-in list.
  - Wherever the rules data has gaps, the task says "ask the owner"; it never guesses rules.
  - Tests:
    - unit tests for legality and points, including both built-in lists, which ruling I121 says are legal;
    - a test that fails if "Horton" appears in `src/` or `data/`;
    - a test that the built-in lists stay legal under the current data, and fails the build if a BSData data update makes any built-in list illegal;
    - e2e on a phone and on desktop: build a list, save it, pick it, start a game, and reload with the list still there.
- **Note**: owner request, 2026-11-29: "Add a functional list builder and picker for both factions." `data/ruleset.json` has heroic traits and artefacts limits; the monstrous trait limit is ruled (I122). Unique-unit rules are still a gap: ask the owner.

### M5s Wizard and manifestation play

- **Tier**: sonnet+review
- **Touches**: ai
- **Read**: `src/ai/baseline.ts`, `src/engine/abilities/lores.ts`, `src/engine/manifestations.ts`, `src/ai/gate.ts`
- **Done when**: the baseline wizard no longer always summons a manifestation before its other spells (the summon comes before ordinary spells, and the multi-target check only catches spells with `maxTargets`). It weighs Celestial Deliverance and the other damage spells, which also means handling spells with no `maxTargets` in the multi-target branch. Manifestations move or are placed so they do not hurt their own side: measured over 20 seeds, the damage the Malevolent Maelstrom (Morbid Detonation) does to its own side is below the damage it does to the enemy. Each change gets a test. The champion change passes the gate.
- **Note**: in 20 baseline self-play games Morbid Detonation did 256 damage to Seraphon units and 22 to Sylvaneth, and Seraphon attempted Celestial Deliverance once. 190 summons came from Morbid Conjuration in the same games.

### M5t Seraphon game plan

- **Tier**: opus
- **Touches**: ai
- **Read**: `docs/research/seraphon-horton.md`, `src/ai/seraphon.ts`, `src/ai/sylvaneth.ts`, `src/ai/baseline.ts`, `src/engine/abilities/magic.ts`, `src/engine/abilities/lores.ts`, `src/data/lists.ts`
- **Done when**: `src/ai/seraphon.ts` does more than decide reactions. Using `docs/research/seraphon-horton.md` as strategy guidance (its inferred parts are not facts), it chooses the Asterism, with Quetzl favoured when defending objectives; holds objectives with Saurus and Kroxigor blocks, using auras; sends Skinks to forward objectives; uses Kroak's mortal-wound spells on enemies that hold back; and uses Arcane Vassal. Every behaviour is hand-written, keyed by BSData id and tested, one test each. It ships only through the M5f/M5q gate, and the PR reports the per-army win rates before and after.
- **Note**: Hidden Hunters and deep strike depend on M5k not skipping deployment (the quick start skips it today), so they depend on M5k.
- **Semifinal patterns** (`docs/research/seraphon-horton.md`, section 7; LVO 2026 semifinal, Gemini from audio only, so INFERRED): also hand-write, key by BSData id and test, one test each, these supported patterns. Each is a tendency to try, not a fact.
  1. With own-territory objectives against Rend 1 to 2 melee, pick Quetzl the Preserver (`5089-fe1e-4dd7-5eb4`).
  2. Put the Realmshaper Engine (`dbb9-da98-e92e-b31e`, Fierce Guardians) in front of the home objective so its +1 to hit covers the contested points (needs M5k).
  3. Summon Purple Sun (`1b29-60f4-48d2-a6bb`) in the backfield against deep-strike threats.
  4. Spend Kroak's unbind on the enemy's combat-multiplier spell, not on utility spells. His bonus is +1 to unbind (I82); the analysis says "+2", which is wrong.
  5. Cast Celestial Doom (`2209-9b15-d3f-15ed`, "Anti-Ward") on a target with a ward aura before Kroak's mortal-wound spells.
  6. Use Star-venom (`c71d-2217-fcf1-6110`) on an enemy melee unit before combat for -1 to wound.
  7. Spend the maximum rage dice (Eruption of Fury) on a hammer that will die this turn anyway.
  8. Angle Kroxigor charges and pile-ins so they do not tag support heroes (needs M5i).
  9. When losing the primary fight with Burning for Vengeance (`2cf4-fa15-532b-64af`) in play, run support heroes to within 12" and out of combat for the secondary points.
  10. When a key hammer is down to its last model in combat, spend banked rage dice defensively (Fight Through the Pain).
- **Lessons from the semifinal** (also INFERRED): keep the main hammer (Kroxigor) on the central fight; do not let a cheap flank unit bait it away. Feed units into a fight together, never one at a time.
- **Deferred to M5u**: the two patterns that need the Saurus Oldblood on Carnosaur's own abilities: counter-charge a single unit with a staged Carnosaur and use Armour Cruncher (`f6fe-3e8d-dd90-00b8`), and Power Through a damaged monster out of combat, then heal and Rally.
- **Interview rules of thumb** (`docs/research/seraphon-horton.md`, section 8; Horton's Old Town Throwdown interview, Gemini analysis, INFERRED in parts): also hand-write, key by BSData id and test, one test each, the supported ones. (a) Park Saurus on objectives with Quetzl (`5089-fe1e-4dd7-5eb4`) and Ordered Cohorts (`4181-bbd5-a4d8-1f59`) and let the enemy charge. (b) Do not charge an anti-charge unit with Rend 1 weapons; bait it into the Saurus. (c) Keep the army clustered; on a split map overload one flank (needs M5k). (d) Place the Kroxigor so a charge into Kroak must also tag them. (e) Tag shooters with Power Through and Vengeance of Azyr (`7c7e-3757-9881-5bd7`). (f) When an enemy unit arrives from reserve or deep strike in your territory (e.g. to score Flanking), send a secondary hammer (e.g. Warspawned) to clear it; "teleporting" in the interview means this (owner, 2026-11-29). Our only reserve arrival is the Seraphon Hunters of Huanchi (Hidden Hunters `c78e-71e9-a948-fb09`, Chameleon Ambush `4a89-1c50-df0e-4b2b`), so test with that. (f2) Deep strike the Hunters of Huanchi onto isolated enemy support heroes or forward objectives; it depends on M5k, because the quick start skips deployment (`src/engine/engine.ts:446-449`) so no unit is ever in reserve. (g) Sacrifice a cheap unit to pin an enemy hammer that threatens tactics. (h) Against an enemy that manipulates combat, play for tempo and counter-charge key infantry.
- **Underdog and priority**: playing for underdog on objective-removal maps, but not turtling so far that turn 1 scores nothing, is left to M5k, which has the cross-reference below. Avalanche of Ash and Escape From the Coast are not in our battleplans, so only the general rule can be tested.

### M5u Seraphon abilities the top-player plan needs

- **Tier**: sonnet+review
- **Touches**: rules, engine
- **Read**: `docs/research/seraphon-horton.md` (section 7), `src/engine/abilities/seraphon.ts`, `src/engine/abilities/sylvaneth.ts` (Battle Damaged, for the pattern), `src/engine/combat.ts`, `docs/RULES-DECISIONS.md`
- **Done when**: the four abilities of the Saurus Oldblood on Carnosaur (`21e1-6ffe-85a6-7d9a`) are implemented by hand and tested, one test each, keyed by id: Terror `dd13-612-4a3e-ee6`, Battle Damaged `f265-5dc2-cdbe-1c`, Spearhead of the Charge `8045-180d-4bf9-e99e` and Blood Frenzy `c752-b71f-2543-e942`. Apply the same abilities to the Scourge variant if its text matches (record any difference in `docs/RULES-DECISIONS.md`). Then M5t's two deferred patterns (counter-charge with a Carnosaur plus Armour Cruncher; Power Through, heal and Rally) can be written. A list with a Carnosaur is added only if the owner asks.
- **Also**: if M5v ships, add the Warspawned's Spawn of Sotek (`c8c3-e113-42a6-b0c0`) and Heavy-scaled Skin (`3a7d-42b7-dc14-444c`), and apply the Moonstone Hammer split that `ArmyListUnit.weapons` records but the engine ignores.
- **Note**: found by checking the LVO 2026 semifinal analysis against our data. The Carnosaur has no behaviour in the engine today, so a Carnosaur in play would use its profile and nothing else.

### M5v Tournament-style Seraphon list option (after L3)

- **Tier**: sonnet+review
- **Touches**: data, ui
- **Read**: `docs/research/horton-ottd-list.md` (the owner-supplied OTTD list, with BSData ids; it replaces the Gemini-inferred list in `docs/research/seraphon-horton.md`), `src/data/lists.ts`, `src/data/catalog.ts`, `src/data/catalog.test.ts`, `src/game.ts`, `data/factions/seraphon.json`, `data/lores.json`, `data/ruleset.json`
- **Done when**: after L3 lands, the tournament-style list from `docs/research/horton-ottd-list.md` is a built-in, saved Seraphon list in the L3 builder, named "Seraphon – Sunclaw Starhost (Kroak)" (no player names in UI strings, list names, saved data or NPC text), with every unit, enhancement, lore and tactic resolved by BSData id. Its points are checked against the current data's points, never against the OTTD prices. If it is illegal under the current data (over 2000, or any other GHB 2026-27 failure), the list gets the smallest change that keeps the game plan: drop or swap the cheapest flex unit, never the Lord Kroak, Saurus or Kroxigor core. The change is recorded in `docs/research/horton-ottd-list.md`, and the owner approves it before the list ships. A test fails the build if a BSData data update makes this or any built-in list illegal. A test checks the list resolves and is legal. Abilities the new units need that the engine lacks (the Warspawned's Spawn of Sotek `c8c3-e113-42a6-b0c0` and Heavy-scaled Skin `3a7d-42b7-dc14-444c`, and applying the Moonstone Hammer split) go into M5u, not here. The existing owner list stays as it is.
- **Note**: the OTTD event was 2026-08-08/09 (Old Town Throwdown Summer Stampede). Points were adjusted after the event, so the OTTD list may no longer be legal; the 2000 total in the research doc is under the data as pinned in `data/SOURCE.md`, not the event's points.

### M5i Movement and objective planning

- **Tier**: opus
- **Touches**: ai
- **Read**: `src/ai/placement.ts`, `src/ai/baseline.ts`, `src/ai/sylvaneth.ts`, `src/ai/seraphon.ts`, `src/ai/search.ts`, `src/ai/evaluate.ts`
- **Done when**: behind the `movement` switch, the NPC generates per-unit destinations (hold, each objective within reach, out of enemy threat, a screen, a charge set-up, run versus normal move), uses `placement.ts` for legal placements and orders activations with a greedy beam of width at most 3 within the budget. Tests: a unit takes an uncontested objective in reach rather than walking at the nearest enemy; a fragile ranged hero stays out of charge range when it can. Weights retrained with `pnpm train`. Passes the gate as the next champion version.
- **Note**: M5e switches (targets, fightOrder, charges) are in code but off: 50.0% vs baseline over 80 games. Turn them on only when the trained/planned champion passes the gate. M5e selfplay (N=40, swapped): 40 wins, 0 draws, 40 losses, mean VP margin -0.60, max 562 ms per decision, max 2206 ms per NPC turn (Node).
- **M5h result**: trained weights (seed 1, 200 games; seed 2, 100 games on-policy) scored 41-49% vs baseline on gate seeds at the CI budget for every switch set but one; hand-set weights 46-50%. Player 0 (Sylvaneth) wins 31/40 baseline games, and re-rolled dice move results around without improving them. The charges-only trained config reached 55% on gate seeds 1-40 but 47.5% on 41-80, so it was not shipped (champion stays v0). Details in HANDOVER, "Training a challenger".

### M5j Hero phase, commands and reactions

- **Tier**: sonnet+review
- **Touches**: ai
- **Read**: `src/ai/baseline.ts`, `src/engine/commands.ts`, `src/engine/reactions.ts`, `src/engine/manifestations.ts`, `src/engine/anyPhase.ts`, `src/ai/search.ts`
- **Done when**: behind the `heroPhase` switch, the NPC uses search plus forked samples to choose spell and prayer targets and order, manifestation summons, command-point spending (rally, all-out attack and defence, counter-charge, redeploy, power through) and how many CP to keep for the opponent's turn, and which reaction to take when one is offered. The value of a kept CP is a learnable prior fitted by `pnpm train`. One test per choice. Passes the gate as the next champion version.

### M5k Deployment and the first-turn choice

- **See also**: M5t records Horton's rule to play for underdog on objective-removal maps, unless turtling so far back that turn 1 scores nothing and the opponent can force a turn-2 double (`docs/research/seraphon-horton.md`, section 8). Decide it here, with the first-turn choice. Those battleplans are not in the game yet.

- **Tier**: sonnet+review
- **Touches**: ai
- **Read**: `src/engine/deployment.ts`, `src/ai/placement.ts`, `src/ai/reserve.ts`, `src/ai/evaluate.ts`
- **Done when**: behind the `deployment` switch, each deploy placement is picked from candidate slots by score (with a turn-1 threat term); ambush or reserve is compared with an on-table slot; taking the first or second turn is decided by comparing one simulated turn each way. Tests: no unit lands inside enemy charge threat when a safe slot exists; the first-turn choice flips in a constructed state. Gated on `deploy: true` games as well; passes the gate as the next champion version. The first-turn / priority choice is made by search rather than the "go second when behind" rule (I120), gated like any other champion change, and the quick start must not skip the deployment phase when deep strike or Hidden Hunters are available.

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

### M5n Docs for M5

- **Tier**: haiku
- **Touches**: docs
- **Read**: `docs/HANDOVER.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`
- **Done when**: HANDOVER and ARCHITECTURE cover the AI code map (`index`, `evaluate`, `search`, `budget`, `selfplay`, `train`, `params`); that the NPC never reads `state.rng`; how a champion ships (train, then gate, then version bump); the device memory and its reset; the test-only `npc=baseline` switch on the `?e2e` page; the ladder of champion results. The ROADMAP M5 row is marked done.

## Waiting on the owner

- The true size of the Awakened Wyldwood pieces: the traced outlines came out 6.6 to 8.5" long and 2.05 to 2.55" wide, below the owner's stated ranges. A real measurement of one piece fixes the scale (`src/data/wyldwood.ts`).
- Whether a model may end a move on a ruin or outcrop: **Owner ruling (2026-11-22): keep for now** (allowed under the 1" ruling; `LOW_TERRAIN_KINDS` in `src/data/battlefield.ts`). Settled for now; see I53 and I57.
- L3 data gaps (`docs/research/horton-ottd-list.md`): the Morbid Conjuration manifestation lore costs 20 points on the list but `data/lores.json` has no lore points. Ask the owner before L3 counts lore points.
- M5o needs a free Cloudflare account: the owner creates it and adds `CLOUDFLARE_API_TOKEN` (Workers + D1 edit) and `CLOUDFLARE_ACCOUNT_ID` as GitHub repo secrets; the read secret will be requested in-session when training runs (asked 2026-11-29).

## Later

- M5: in Ready as M5a–M5n (owner decisions 2026-11-28: one NPC, no difficulty levels; pre-trained by self-play, a challenger ships only by beating the champion; later adapts to the owner's games).
- M6: more battleplans, list import, more units, data refresh.

## Done

History before the loop is in git and in `docs/RULES-DECISIONS.md`. Older entries are kept as history; new completions are the merged PRs (`<id>: <title>`), not lines here.

R1 — Redeploy timing, and Redeploy counts as a run
R2 — Free pile-in after a charge
