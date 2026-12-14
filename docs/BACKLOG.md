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

### DK11 to DK16 The rest of the Daughters of Khaine range

- **Before CS3**, in order, one PR each, merged on green (the owner asked for the full range on 2026-12-14). Rows and ids in `docs/ABILITIES.md`, section "Daughters of Khaine: the rest of the range".
- DK11: Boons of Shadow (Ulguan Reactions, Talismans of Shadow, Tenebrous Aura) and the Scourge of Aqshy units (Melusai Ironscale's Frenzied Slaughter, Khainite Shadowstalkers' Shadow Lariat), on the fury level and rage dice.
- DK12: the other matched-play warscrolls: Sisters of Slaughter, Witch Aelves, Doomfire Warlocks, Melusai Ironscale, Blood Stalkers, Bloodwrack Medusa.
- DK13: the cauldrons (Hag Queen and Slaughter Queen on Cauldron of Blood), both Bloodwrack Shrines, the Avatar of Khaine and Murder Manifested.
- DK14: Krethusa the Croneseer, both versions (prophecy tokens, Omens of Doom).
- DK15: the Legends units (Gryselle's Arenai, Maleneth Witchblade, Knives of the Crone, Morgwaeth's Blade-coven, The Shadeborn).
- DK16: the shared manifestation lores the faction may take (Forbidden Power, Krondspine, Twilit Sorceries, Primal Energy), shared with CS7 and CS7b.
- **Tier**: sonnet+review
- **Touches**: rules, engine
- **Read**: `src/rules/factions/daughtersOfKhaine.ts`, `src/rules/factions/daughtersOfKhaineDk10.test.ts`, `data/factions/daughters-of-khaine.json`
- **Done when** (each batch): every ability in the batch is hand-written, keyed by BSData id, with one test each; readings in `docs/RULES-DECISIONS.md`; the audit marks them Implemented; `pnpm game-hashes` IDENTICAL; `RULES_VERSION` bumped when replays change.

### CS3 A Cities of Sigmar list to play

- **Blocked until the owner approves the proposed list (asked 2026-12-13) or sends a GW app export**
- **Tier**: sonnet
- **Touches**: data, rules, e2e
- **Read**: `src/data/lists.ts`, `src/data/listImport.ts`, `src/rules/army/legality.ts`, `src/ui/drawers/NewGameForm.tsx`, `tests/sim/daughters-of-khaine.test.ts`
- **Done when**: the list is in `src/data/lists.ts`, passes `checkList`, and its points and model count are tested; the picker offers it for either side; a sim plays it against each of the other three lists to the end of round 5 with the baseline on both sides with no invariant failure; an e2e on a phone project and on `desktop` starts a game with it. Abilities may still be Missing.

### CS4 to CS7b Cities of Sigmar abilities

- **After CS3**, in order: CS4 battle traits, formation and enhancements (under orders first); CS5 and CS5b warscrolls; CS6 spells and prayers; CS7 Forbidden Power summons; CS7b the two-part manifestations (new engine hook). Rows and ids in `docs/ABILITIES.md`, section "Cities of Sigmar: Collegiate Exemplars"
- **Tier**: sonnet+review
- **Touches**: rules, engine
- **Done when** (each batch): every ability in the batch is hand-written, keyed by BSData id, with one test each; readings in `docs/RULES-DECISIONS.md`; the audit marks them Implemented; `pnpm game-hashes` IDENTICAL; `RULES_VERSION` bumped when replays change.

### CS8 The NPC plays Cities of Sigmar

- **After CS7**
- **Tier**: sonnet+review
- **Touches**: ai
- **Read**: the Daughters of Khaine pack hook (`DAUGHTERS_OF_KHAINE_NPC`), `src/ai/baseline.ts`, HANDOVER "DK8 result"
- **Done when**: as DK8: the NPC uses the faction's activated abilities, with tests; `pnpm selfplay A=champion B=champion LISTS=...` against each faction, both seats, seeds 1-40, recorded in HANDOVER; champion v4 unchanged; training still skips owner games of other armies.

### CS9 Four factions everywhere

- **After CS8**
- **Tier**: haiku
- **Touches**: docs, ui/drawers
- **Done when**: as DK9 for four factions; the owner is asked to play one game with Cities of Sigmar on a phone.

### F1 Docs refresh: M4 is done

- **Tier**: haiku
- **Touches**: docs
- **Read**: `docs/ROADMAP.md`, `docs/HANDOVER.md` ("Known gaps in what is deployed"), `docs/ABILITIES.md` (the "Counts" line)
- **Done when**: `docs/ROADMAP.md` marks M4 done (every ability on both lists is implemented); the "Known gaps" section of `docs/HANDOVER.md` no longer says abilities and start-of-round mechanics are queued for M4 and keeps the UI and real-hardware gaps; the "Counts" line of `docs/ABILITIES.md` matches its table (94 rows, all Implemented). Docs only; `pnpm format:check` passes.

### F2 The top bar names whose decision it is

- **Tier**: sonnet
- **Touches**: ui/hud, e2e
- **Read**: `src/ui/hud/TopBar.tsx`, `src/engine/types.ts` (the pending `Decision` and its player)
- **Done when**: the top bar says whose decision is pending (for example "Your choice" while the owner picks a unit to fight in the Seraphon turn), and still shows whose turn it is; a unit test covers an out-of-turn decision (fight, reaction) and an in-turn one; an e2e check on a phone project and on `desktop` sees the new text. Fixes the first UI gap in `docs/HANDOVER.md`.

### F3 Adjust mode: drag a model directly

- **Tier**: sonnet
- **Touches**: ui/board, e2e
- **Read**: `src/ui/board/useGestures.ts`, `src/ui/board/hitTest.ts`, `src/ui/sheet/PlacePanel.tsx`
- **Done when**: in Adjust mode, pressing on a model and dragging moves that model (no tap first); a press on empty board still pans; legality feedback is unchanged; unit tests cover the hit test and the gesture choice; e2e covers it with touch on a phone project and with the mouse on `desktop`. Fixes the Adjust-mode UI gap in `docs/HANDOVER.md`.

### F4 How to play screen

- **Tier**: sonnet
- **Touches**: ui/drawers, e2e
- **Read**: `src/ui/StartScreen.tsx`, `src/ui/drawers/Menu.tsx`, `src/ui/prompts/Modal.tsx`
- **Done when**: the start screen and the menu open a one-page "How to play" (pick lists and battleplan, move by dragging a unit, Adjust for single models, pinch and pan, the decision sheet, the log, the NPC thinking indicator), scrollable on a phone, closed with a button or Escape; e2e opens and closes it on a phone project and on `desktop`. Text only; no new game rules.

### F5 About screen with versions

- **Tier**: haiku
- **Touches**: ui/drawers
- **Read**: `src/ui/drawers/Menu.tsx`, `src/ui/game/rulesVersion.ts`, `data/SOURCE.md`, `src/ai/params/champion.json`
- **Done when**: the menu has an "About" entry showing the app version (`package.json`), `RULES_VERSION`, the NPC champion version and the BSData commit the data was extracted at; the values come from code or build constants, not hand-typed copies; a unit test checks each value is shown.

### M5o Game store service (Cloudflare Worker + D1)

- **Tier**: opus
- **Touches**: infra, ai
- **Read**: `src/engine/engine.ts`, `src/ai/train/`, `.github/workflows/ci.yml`, `package.json`
- **Done when**: a Worker under `services/games/`, written in TypeScript, sits in front of a D1 database; `POST /games` takes `{ schemaVersion, rulesVersion, npcVersion, deviceId (random UUID, no personal data), record }` and validates it with zod; size cap of 200 KB; rate limit per IP and per deviceId; the Worker replays the action log through the pure engine and rejects any record that does not replay legally or does not match its stored result; records are deduplicated by a hash of the record; `GET /games?since=` returns the stored games and requires a read secret (a bearer token held as a Worker secret), used only by training; CORS allows only `https://rodmal.github.io`; deploy goes through a GitHub Actions workflow that runs only on changes to `services/games/**` on main, using the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repo secrets, with D1 migrations checked in; `pnpm train` gains `GAMES=remote` (fetches with the read secret) alongside `GAMES=<file>` for fixtures. Tests run the Worker against a local D1 or miniflare and never call the live service: a valid record is stored, a forged record is rejected, a duplicate is ignored, a read without the secret is refused, and an oversize record is refused.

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

## Waiting on the owner

- The true size of the Awakened Wyldwood pieces: the traced outlines came out 6.6 to 8.5" long and 2.05 to 2.55" wide, below the owner's stated ranges. A real measurement of one piece fixes the scale (`src/data/wyldwood.ts`).
- Whether a model may end a move on a ruin or outcrop: **Owner ruling (2026-11-22): keep for now** (allowed under the 1" ruling; `LOW_TERRAIN_KINDS` in `src/data/battlefield.ts`). Settled for now; see I53 and I57.
- DK3 needs the owner's Daughters of Khaine list (GW app export) or approval of one built from the data (asked 2026-12-13).
- M5o needs a free Cloudflare account: the owner creates it and adds `CLOUDFLARE_API_TOKEN` (Workers + D1 edit) and `CLOUDFLARE_ACCOUNT_ID` as GitHub repo secrets; the read secret will be requested in-session when training runs (asked 2026-11-29).

## Later

- M5: in Ready as M5a–M5n (owner decisions 2026-11-28: one NPC, no difficulty levels; pre-trained by self-play, a challenger ships only by beating the champion; later adapts to the owner's games).
- M6: more battleplans, list import, more units, data refresh.

## Done

History before the loop is in git and in `docs/RULES-DECISIONS.md`. Older entries are kept as history; new completions are the merged PRs (`<id>: <title>`), not lines here.

R1 — Redeploy timing, and Redeploy counts as a run
R2 — Free pile-in after a charge
