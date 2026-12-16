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

### D1 BSData data sync

- **Blocked until the new Seraphon battletome is officially released (owner, 2026-12-10)**
- **Tier**: opus
- **Touches**: data, rules, engine, ai
- **Done when**:
  - `data/` is re-extracted at the new BSData commit, and the commit and its date are recorded in `data/SOURCE.md`;
  - every hand-written Seraphon ability (keyed by BSData id) is re-checked against the new text, with changed or removed ids fixed and tested;
  - the built-in Seraphon list is re-checked for legality, and changes are reported for owner approval;
  - the NPC's Seraphon game plan (`seraphonPlan.ts`, `seraphonMagic.ts`) is re-checked and the strength gate re-run;
  - `RULES_VERSION` is bumped.
- **Source found (2026-12-10)**: the owner says the new Seraphon data is on the fork RodMal/aos-data-ogp. Its branch `seraphon` (three commits of 2026-11-29: "November 2026 battle profiles", "Battletome (November 2026)", "Interpret the Great Plan is a choice of 3 stages") changes `Seraphon.cat`, `Seraphon - Library.cat`, `Lores.cat`, `Regiments of Renown.cat` and `Age of Sigmar 4.0.gst`. Owner (2026-12-10): "Wait for the release". D1 stays blocked until the book is officially released (I131 holds until then); after release, D1 may re-extract from BSData or from this fork, whichever has the released book first. A D1 session also needs RodMal/BSData-parser to regenerate the JSON from the fork.
- **Notes**: Owner (2026-11-30): points have not changed since the project started, so the current pin `28ca9405` is up to date and no check is needed now. A new Seraphon battletome is due in about two weeks, mid-December 2026. Once BSData publishes it, sync the data. The owner has approved attaching `BSData/age-of-sigmar-4th` read-only to the session (add_repo) for that sync. The new book will likely change warscrolls, abilities and points.

## Faction work

New factions with all their rules (owner, 2026-12-16: "add a new agent that adds new factions, implementing all their rules. Start with ogor mawtribes, then blades of khorne, then disciples of tzeench"). Driven by a helper session that dispatches the `aos-faction` agent (`.claude/agents/aos-faction.md`) through the playbook `docs/factions/ADDING-A-FACTION.md`. **`aos-loop` and the scheduled build session do not take tasks from this section**; they take only from "Ready". Order: Ogor Mawtribes (OM), then Blades of Khorne (BK), then Disciples of Tzeentch (DT).

### OM1 Ogor Mawtribes data and catalog

- **After D1a (PR 190) merges**, which moves the data pin to RodMal/aos-data-ogp `7dc28bc`
- **Tier**: sonnet (agent `aos-faction`)
- **Touches**: data
- **Read**: `docs/factions/ogor-mawtribes.md`, `scripts/extract-data.mjs`, `data/SOURCE.md`, `src/data/catalog.ts`, `src/data/catalog.test.ts`
- **Done when**: playbook step 1: `ogor-mawtribes` in `FACTIONS`, `pnpm data:extract` without `--refresh` writes `data/factions/ogor-mawtribes.json` at `7dc28bc` (other faction files unchanged, `lores.json` gains only Ogor lores); `data/SOURCE.md` lists it; catalog wiring; `catalog.test.ts` builds a playable profile for every warscroll; `pnpm game-hashes` IDENTICAL.

### OM2 Ogor Mawtribes audit and the owner's list

- **After OM1**; the owner's list is in the plan (The list)
- **Tier**: sonnet (agent `aos-faction`)
- **Touches**: docs
- **Read**: `docs/factions/ogor-mawtribes.md`, `docs/ABILITIES.md` (Cities of Sigmar sections as the model), `data/factions/ogor-mawtribes.json`, `src/rules/army/legality.ts`
- **Done when**: playbook step 2: a `docs/ABILITIES.md` section for the full Ogor range, every row Missing with a batch (OM4 battle traits and faction terrain; OM5 formations and enhancements; OM6 the list's warscrolls; OM6b-OM6e the rest of the range by group; OM7 Gut Magic, Everwinter and manifestations), each batch about 8 rows; the owner's list checked with `checkList` and written into the plan. Docs only.

### OM3 An Ogor Mawtribes list to play

- **After OM2**
- **Tier**: sonnet (agent `aos-faction`)
- **Touches**: data, rules, e2e
- **Read**: `src/data/lists.ts`, `src/data/listImport.ts`, `tests/sim/daughters-of-khaine.test.ts`, the CS3 e2e spec
- **Done when**: playbook step 3; `importList` reads the GW app's "Scourge of Aqshy: " prefix (the export in the plan imports with no unmatched unit line).

### OM4 to OM7 Ogor Mawtribes abilities

- **After OM3**; batches as lettered in the OM2 audit
- **Tier**: sonnet+review (agent `aos-faction`, then `aos-review`)
- **Touches**: rules, engine
- **Done when** (each batch): playbook step 4.

### OM8 The NPC plays Ogor Mawtribes

- **After OM7**
- **Tier**: sonnet+review
- **Touches**: ai
- **Done when**: playbook step 5.

### OM9 Five factions everywhere

- **After OM8**
- **Tier**: haiku
- **Touches**: docs, ui/drawers
- **Done when**: playbook step 6.

### BK0 and DT0 Plan Blades of Khorne, then Disciples of Tzeentch

- **After OM9** (BK0), then after the last BK task (DT0)
- **Tier**: sonnet
- **Touches**: docs
- **Done when**: playbook step 0 for each, from the data at the pin (both are in the fork at `7dc28bc`: Blades of Khorne 45 warscrolls, Disciples of Tzeentch 39).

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
