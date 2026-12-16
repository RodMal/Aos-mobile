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

### D1e Seraphon enhancements (2026)

- **Tier**: sonnet
- **Done when**: heroic traits (Chosen Hunter, Arcane Receptivity, Being of the Stars, Arcane Determination, Lord of Space and Time), artefacts (Coatl Familiar, Crest of Chotec, Golden Almanac) and monstrous traits (Armour Cruncher, Titanic Slam, Chameleonic Camouflage) match the 2026 text. Armour Cruncher still runs its old text. Armour Cruncher and Calm and Collected use rage dice and fury levels, which the app does not have yet: ask the owner how to treat them before building them.
- **Notes**: Left by D1b (I273): the owner's Stegadon Chief carries Coatl Familiar, Being of the Stars and Titanic Slam; build those three first. Being of the Stars (I288), Titanic Slam (I289) and Coatl Familiar's 2026 text (I290) are done. The app's default matchup plays the Raptadon Hunters since D1h, so give the NPC a use for each in the same task (and for the new lores in D1f).

### D1g Other Seraphon warscrolls (2026)

- **Tier**: sonnet
- **Done when**: the remaining new abilities work: Lord Kroak (Dead for Innumerable Ages, Might of the Old Ones), Slann Starmaster (Priestly Attendants, Will of the Slann, Guided by the Stars), Skink Starpriest (Wings of Tepok), Saurus Astrolith Bearer (Cupped Hands of the Old Ones), Sunblood Pack (Venomites, Scaled Protectors), Kroxigor (Thick Scales, Chargebreakers), Hunters of Huanchi (Envenomed and Entangled), Realmshaper Engine (Sacred Edifice, Focused Realmshaping), Saurus Scar-Veteran on Carnosaur (Devour, Enforcer of the Great Plan); and Supreme Master of Order, Revivifying Energies and Starspawned are re-checked against their new text.
- **Notes**: Left by D1c (I280): Lord Kroak's Astral Meditations is done (`asterismCount` in `src/rules/factions/seraphon.ts`). Might of the Old Ones (Your Hero Phase, a casting roll of 2D6, 1 effect for each asterism witnessed, `asterismCount`) was not built with D1c: two of its four effects need mechanics the app does not have, Terrifying Presence (enemy commands cost 1 more command point while in combat with the target) and Unwavering Vigilance (+3" to pile-in moves wholly within 6" of a visible friendly Slann); Supreme Fortitude (Ward (5+)) and Relentless Pursuit (+1 to charge rolls) are ordinary effects. Ask the owner what the casting roll of 2D6 does (it names no casting value) before building it.

### M5m2 The NPC that learns the owner wins more than the champion again

- **Tier**: opus
- **Read**: `src/ai/memory.ts`, `src/ai/opponent.ts`, `tests/sim/npcMemory.ts`, `docs/HANDOVER.md` (M5m), I283, I284
- **Touches**: `ai`, `tests/sim`
- **Done when**: on seeds picked before they are played, outside the ones D1h was measured on (1-240), the adapted NPC wins more games than the champion against the scripted owner over at least 200 games, and `tests/sim/npc-memory-owner.test.ts` goes back to requiring that (more wins than the champion) on those seeds.
- **Notes**: Owner (2026-12-16) eased the owner test to "not more than 5 points below the champion" so the 2026 Seraphon switch could merge (I284). With the Raptadon Hunters list the owner model predicts the scripted owner almost exactly, yet knowing it gives no edge (134 against 137 of 200 on seeds 3001-3100). Look at what the champion does with the model (the reply veto, the charge plan) rather than at the model itself.

## Faction work

New factions with all their rules (owner, 2026-12-16: "add a new agent that adds new factions, implementing all their rules. Start with ogor mawtribes, then blades of khorne, then disciples of tzeench"). Driven by a helper session that dispatches the `aos-faction` agent (`.claude/agents/aos-faction.md`) through the playbook `docs/factions/ADDING-A-FACTION.md`. **`aos-loop` and the scheduled build session do not take tasks from this section**; they take only from "Ready". Order: Ogor Mawtribes (OM), then Blades of Khorne (BK), then Disciples of Tzeentch (DT).

### OM9 Five factions everywhere

- **After OM8**
- **Tier**: haiku
- **Touches**: docs, ui/drawers
- **Done when**: playbook step 6.

### BK9 Six factions everywhere

- **After BK8** (BK0 to BK8 are done: `docs/factions/blades-of-khorne.md`)
- **Tier**: haiku
- **Touches**: docs, ui/drawers
- **Done when**: playbook step 6 for Blades of Khorne.

### FW1 December 2026 battlescroll for the new factions

- **After** BSData (and the fork the data is pinned to) carries the December 2026 battlescroll; points and rules come only from the data (`data/SOURCE.md`), never from GW's PDFs
- **Tier**: sonnet+review (agent `aos-faction`)
- **Touches**: data, rules, lists
- **Done when**: the data is refreshed with the December points for Ogor Mawtribes, Blades of Khorne and Disciples of Tzeentch; the Maw-cult Fanatics' Grub's Up, Mateys! and the Gaunt Summoner's Masters of the Silver Towers follow their new text with their tests updated; each built-in list is still legal at 2000 points, or the owner has been asked how to trim it.

### DT1 Disciples of Tzeentch data and catalog

- **After DT0** (`docs/factions/disciples-of-tzeentch.md`)
- **Tier**: sonnet (agent `aos-faction`)
- **Touches**: data
- **Read**: `docs/factions/disciples-of-tzeentch.md`, `scripts/extract-data.mjs`, `data/SOURCE.md`, `src/data/catalog.ts`, `src/data/catalog.test.ts`
- **Done when**: playbook step 1: `disciples-of-tzeentch` in `FACTIONS`, `pnpm data:extract` without `--refresh` writes `data/factions/disciples-of-tzeentch.json` at `7dc28bc` (other faction files unchanged, `lores.json` gains only the Tzeentch lores); `data/SOURCE.md` lists it; catalog wiring; `catalog.test.ts` builds a playable profile for every warscroll; `pnpm game-hashes` IDENTICAL.

### DT2 Disciples of Tzeentch audit

- **After DT1**
- **Tier**: sonnet (agent `aos-faction`)
- **Touches**: docs
- **Read**: `docs/factions/disciples-of-tzeentch.md`, `docs/ABILITIES.md` (the Blades of Khorne section as the model), `data/factions/disciples-of-tzeentch.json`, `data/lores.json`
- **Done when**: playbook step 2: a `docs/ABILITIES.md` section for the full Tzeentch range, every row Missing with a batch (DT4 battle traits and the Argent Shard; DT5 formations and enhancements; DT6 the list's warscrolls; DT6b-DT6e the rest of the range by group; DT7 the Lore of Fate, the Lore of Change and Manifestations of Tzeentch), each batch about 6 to 20 rows. Docs only.

### DT3 A Disciples of Tzeentch list to play

- **After DT2**, and after the owner rules on the list's points (the export's points disagree with the data: `docs/factions/disciples-of-tzeentch.md`, The list) or FW1 brings the later points in
- **Tier**: sonnet (agent `aos-faction`)
- **Touches**: data, rules, e2e
- **Read**: `src/data/lists.ts`, `src/data/listImport.ts`, `tests/sim/blades-of-khorne.test.ts`, `tests/e2e/blades-of-khorne.spec.ts`
- **Done when**: playbook step 3; the owner's export (`tests/fixtures/lists/disciples-of-tzeentch-malevolent-schemers.txt`) imports with nothing unmatched and is legal at 2000 points or less; built in as "Disciples of Tzeentch: Malevolent Schemers".

### DT4 to DT7 Disciples of Tzeentch abilities

- **After DT3**; batches as lettered in the DT2 audit
- **Tier**: sonnet+review (agent `aos-faction`, then `aos-review`)
- **Touches**: rules, engine
- **Done when** (each batch): playbook step 4. Fate points, masked by illusion and the spell reactions need engine hooks first (plan, What the faction needs from the engine).

### DT8 The NPC plays Disciples of Tzeentch

- **After DT7**
- **Tier**: sonnet+review
- **Touches**: ai
- **Done when**: playbook step 5 (plan, The NPC).

### DT9 Seven factions everywhere

- **After DT8**
- **Tier**: haiku
- **Touches**: docs, ui/drawers
- **Done when**: playbook step 6 for Disciples of Tzeentch.

## Waiting on the owner

- The true size of the Awakened Wyldwood pieces: the traced outlines came out 6.6 to 8.5" long and 2.05 to 2.55" wide, below the owner's stated ranges. A real measurement of one piece fixes the scale (`src/data/wyldwood.ts`).
- Whether a model may end a move on a ruin or outcrop: **Owner ruling (2026-11-22): keep for now** (allowed under the 1" ruling; `LOW_TERRAIN_KINDS` in `src/data/battlefield.ts`). Settled for now; see I53 and I57.
- M5o needs a free Cloudflare account: the owner creates it and adds `CLOUDFLARE_API_TOKEN` (Workers + D1 edit) and `CLOUDFLARE_ACCOUNT_ID` as GitHub repo secrets; the read secret will be requested in-session when training runs (asked 2026-11-29).

## Later

- M5: in Ready as M5a–M5n (owner decisions 2026-11-28: one NPC, no difficulty levels; pre-trained by self-play, a challenger ships only by beating the champion; later adapts to the owner's games).
- M6: more battleplans, list import, more units, data refresh.

### M5o Game store service (Cloudflare Worker + D1), low priority

- **Owner (2026-12-15)**: "lets send the cloudflare game store to backlog". Out of Ready until the owner moves it back; it also needs the Cloudflare account and secrets under "Waiting on the owner".
- **Tier**: opus
- **Touches**: infra, ai
- **Read**: `src/engine/engine.ts`, `src/ai/train/`, `.github/workflows/ci.yml`, `package.json`
- **Done when**: a Worker under `services/games/`, written in TypeScript, sits in front of a D1 database; `POST /games` takes `{ schemaVersion, rulesVersion, npcVersion, deviceId (random UUID, no personal data), record }` and validates it with zod; size cap of 200 KB; rate limit per IP and per deviceId; the Worker replays the action log through the pure engine and rejects any record that does not replay legally or does not match its stored result; records are deduplicated by a hash of the record; `GET /games?since=` returns the stored games and requires a read secret (a bearer token held as a Worker secret), used only by training; CORS allows only `https://rodmal.github.io`; deploy goes through a GitHub Actions workflow that runs only on changes to `services/games/**` on main, using the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repo secrets, with D1 migrations checked in; `pnpm train` gains `GAMES=remote` (fetches with the read secret) alongside `GAMES=<file>` for fixtures. Tests run the Worker against a local D1 or miniflare and never call the live service: a valid record is stored, a forged record is rejected, a duplicate is ignored, a read without the secret is refused, and an oversize record is refused.

## Done

History before the loop is in git and in `docs/RULES-DECISIONS.md`. Older entries are kept as history; new completions are the merged PRs (`<id>: <title>`), not lines here.

R1 — Redeploy timing, and Redeploy counts as a run
R2 — Free pile-in after a charge
