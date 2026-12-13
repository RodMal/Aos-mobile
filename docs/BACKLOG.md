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

### DK1 Daughters of Khaine data and catalog

- **Blocked until the owner attaches RodMal/BSData-parser (read) to the project (asked 2026-12-13)**
- **Tier**: sonnet
- **Touches**: data
- **Read**: `docs/factions/daughters-of-khaine.md`, `scripts/extract-data.mjs`, `data/SOURCE.md`, `src/data/catalog.ts`, `src/data/catalog.test.ts`
- **Done when**: with BSData-parser checked out at the pinned commit (data at BSData `28ca9405`), the faction's slug is added to `FACTIONS` in `scripts/extract-data.mjs` and `pnpm data:extract` writes `data/factions/<slug>.json` without `--refresh` (Sylvaneth, Seraphon and universal unchanged; `lores.json` gains only the new faction's lores); `data/SOURCE.md` lists the new file; `catalog.ts` adds it to `CoreFactionSlug`, `CORE_FACTION_SLUGS` and `FACTIONS`; `catalog.test.ts` checks its pin and schema and builds a playable profile for every one of its warscrolls; `pnpm game-hashes` is IDENTICAL. If the parser's `data/v1` output is not committed, the task also needs BSData/age-of-sigmar-4th attached read-only to run `pnpm data:sync` at `28ca9405`; ask the owner.

### DK2 Daughters of Khaine ability audit

- **After DK1**
- **Tier**: sonnet
- **Touches**: docs
- **Read**: `docs/ABILITIES.md`, `data/factions/<slug>.json` (from DK1), `docs/factions/daughters-of-khaine.md`
- **Done when**: `docs/ABILITIES.md` has a Daughters of Khaine section in the existing format covering the battle traits, formations, enhancements, lores and every warscroll that the DK3 list or a likely list uses, each row with its BSData id, status Missing and a batch (DK4 to DK7, about 8 abilities each); abilities that need a new engine hook are named and given their own `sonnet+review` task in this file; `docs/factions/daughters-of-khaine.md` "What the audit is expected to find" is replaced by a pointer to the audit. Docs only.

### DK3 A Daughters of Khaine list to play

- **After DK1; needs the owner's list (GW app export) or approval of a built one**
- **Tier**: sonnet
- **Touches**: data, rules, e2e
- **Read**: `src/data/lists.ts`, `src/data/listImport.ts`, `src/rules/army/legality.ts`, `src/ui/drawers/NewGameForm.tsx`, `tests/sim/`
- **Done when**: the list is in `src/data/lists.ts`, passes `checkList` at 2000 points or under, and its points and model count are tested; the new-game picker offers it for either side; a sim plays Daughters of Khaine against each core list to the end of round 5 with the baseline NPC on both sides with no invariant failure; an e2e on a phone project and on `desktop` starts a game with it. Abilities may still be Missing.

### DK4 Daughters of Khaine battle traits

- **After DK2**
- **Tier**: sonnet+review
- **Touches**: rules, engine
- **Read**: the DK4 rows of `docs/ABILITIES.md`, `src/rules/factions/sylvaneth.ts`, `src/rules/factions/seraphon.ts`, `src/rules/core/modifiers.ts`
- **Done when**: every DK4 row is Implemented with one test per ability, keyed by BSData id; readings recorded in `docs/RULES-DECISIONS.md`; `pnpm game-hashes` IDENTICAL for the existing games.

### DK5 Daughters of Khaine warscrolls (first batch)

- **After DK4**
- **Tier**: sonnet+review
- **Touches**: rules, engine
- **Read**: the DK5 rows of `docs/ABILITIES.md`, `src/rules/factions/`, `src/engine/abilities/`
- **Done when**: as DK4, for the DK5 rows.

### DK6 Daughters of Khaine warscrolls (second batch), formation and enhancements

- **After DK5**
- **Tier**: sonnet+review
- **Touches**: rules, engine
- **Read**: the DK6 rows of `docs/ABILITIES.md`, `src/rules/factions/`, `src/engine/abilities/`
- **Done when**: as DK4, for the DK6 rows.

### DK7 Daughters of Khaine lores

- **After DK6**
- **Tier**: sonnet+review
- **Touches**: rules, engine
- **Read**: the DK7 rows of `docs/ABILITIES.md`, `src/engine/abilities/lores.ts`, `src/engine/abilities/manifestations.ts`
- **Done when**: every spell, prayer and manifestation on the DK3 list is Implemented with one test each; as DK4 otherwise.

### DK8 The NPC plays Daughters of Khaine

- **After DK7**
- **Tier**: sonnet+review
- **Touches**: ai
- **Read**: `src/ai/baseline.ts`, `src/ai/seraphonPlan.ts`, `src/ai/heroPlan.ts`, `src/ai/selfplay.ts`, `src/ui/game/upload.ts`
- **Done when**: the baseline uses the faction's activated abilities, prayers and any set-up-later units (sim tests show each used); `pnpm selfplay` with Daughters of Khaine against each core list (seeds 1-40, sides swapped) is recorded in `docs/HANDOVER.md`; champion v4 and its gate are unchanged (`pnpm game-hashes` IDENTICAL); whether Daughters of Khaine games are uploaded and used in training is decided and documented.

### DK9 Three factions everywhere

- **After DK8**
- **Tier**: haiku
- **Touches**: docs, ui/drawers
- **Read**: `docs/HANDOVER.md`, `docs/ROADMAP.md`, `README.md`, the How to play and About screens (F4, F5)
- **Done when**: the docs and screens that name the two factions name three; `docs/ROADMAP.md` marks the third faction done; the owner is asked to play one game with Daughters of Khaine on a phone.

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
- DK1 needs RodMal/BSData-parser attached to the project (read) to extract the Daughters of Khaine data at the pin; DK3 needs the owner's Daughters of Khaine list (GW app export) or approval of one built from the data (asked 2026-12-13).
- M5o needs a free Cloudflare account: the owner creates it and adds `CLOUDFLARE_API_TOKEN` (Workers + D1 edit) and `CLOUDFLARE_ACCOUNT_ID` as GitHub repo secrets; the read secret will be requested in-session when training runs (asked 2026-11-29).

## Later

- M5: in Ready as M5a–M5n (owner decisions 2026-11-28: one NPC, no difficulty levels; pre-trained by self-play, a challenger ships only by beating the champion; later adapts to the owner's games).
- M6: more battleplans, list import, more units, data refresh.

## Done

History before the loop is in git and in `docs/RULES-DECISIONS.md`. Older entries are kept as history; new completions are the merged PRs (`<id>: <title>`), not lines here.

R1 — Redeploy timing, and Redeploy counts as a run
R2 — Free pile-in after a charge
