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

### DK4 Daughters of Khaine battle traits: blood rites, anointed and blessings

- **Ready** (DK2 done 2026-12-13; owner, 2026-12-13: Daughters of Khaine before F1-F5, then Cities of Sigmar)
- **Tier**: sonnet+review
- **Touches**: rules, engine
- **Read**: the DK4 rows of `docs/ABILITIES.md` (Blood Rites, Anointed Ritualist, Bloody Succession, Blessings of Khaine, Call to Murder), `src/engine/extensions.ts`, `docs/PRIVATE-PACKS.md`, `src/engine/abilities/effects.ts`, `src/engine/damage.ts` (`applyDamage`, `destroyUnit`), `src/engine/turns.ts` (`startRound`, `endTurn`), `src/rules/factions/seasons.ts` (a battle trait with a choice, as an example)
- **How** (advice from the DK4 survey, 2026-12-13): implement the faction as a core `EngineExtension` (pack id `daughters-of-khaine`, factions `['daughters-of-khaine']`) registered from core code, so its state lives in `PlayerState.ext` / `UnitState.ext` and its questions use `pushPackChoice` and the generic prompt; no new UI prompt and no new `Frame` kind. State: anointed unit ids, blood rites performed this turn (and which destroyed units already gave one), active blessings. Anointed Ritualist: a `startOfRound` question in round 1 (non-Unique DAUGHTERS OF KHAINE heroes; default first option is the NPC's pick). Blood Rites: count from `afterAction` events (`damage` with `destroyed`), with the combat-attack and contesting conditions read from state; snapshot units within 3" of a Place of Power in `startOfPhase`. Bloody Succession needs a question right after a destroy, which `afterAction` may not ask: add a small additive hook if needed and record why in RULES-DECISIONS. Blessings of Khaine ("End of Any Turn"): ask in the `endOfTurn` hook if it may push a question before scoring (check that `endTurn` waits for it; if not, add the smallest additive change). Blessing effects for every DAUGHTERS OF KHAINE unit of the army: hit and wound +1 in combat, Move +3, Ward (5+) if charged this turn, -1 to hit for shooting that targets them, charge and shoot after a retreat, +1 casting and chanting. Prefer one army-wide hook in `effects.ts` (grants and attack modifiers from the army's battle traits) over effects per unit; it must be a no-op for the other factions. Call to Murder: a hero-phase option on the Shrine of Dark Tribute (`unitOptions` / `useAbility`) that swaps one active blessing for one that is not. The Exalted part of Anointed Ritualist is for DK5, when the first Exalted ability exists: leave a helper that lists destroyed anointed units.
- **Done when**: every row named above is Implemented with one test per ability, keyed by BSData id; the NPC answers every new question with a legal default (an order that favours Hatred, Ruthlessness, Zeal, then Haste); readings recorded in `docs/RULES-DECISIONS.md`; `pnpm game-hashes` IDENTICAL for the existing games; the DK3 sim still passes.

### DK4b Daughters of Khaine: Strident War Cry, The Breath of Khaine, In Dark Communion

- **After DK4**
- **Tier**: sonnet+review
- **Touches**: rules, engine
- **Read**: those three rows of `docs/ABILITIES.md`, DK4's code, `src/engine/reactions.ts`, `src/engine/terrain.ts` (`isModelVisibleToModel`; battleplans already block visibility with `blocksModelVisibility`), `src/engine/abilities/magic.ts` (casting and chanting rolls)
- **How**: Strident War Cry is a reaction to declaring a charge for an anointed unit: if that charge succeeds, a second unit may charge at once, with charge re-rolls for the phase. The Breath of Khaine (Coven of Blood formation) is a visibility rule: units whose every model contests an objective you control are not visible to enemy models more than 9" away. In Dark Communion (Shrine of Dark Tribute) marks a WIZARD or PRIEST within 3"; it may re-roll 1 casting or chanting roll each turn.
- **Done when**: as DK4, for these three rows.

### DK5 Daughters of Khaine warscrolls (first batch)

- **After DK4b**
- **Tier**: sonnet+review
- **Touches**: rules, engine
- **Read**: the DK5 rows of `docs/ABILITIES.md`, `src/rules/factions/`, `src/engine/abilities/`
- **Done when**: as DK4, for the DK5 rows.

### DK6 Daughters of Khaine warscrolls (second batch) and enhancements

- **After DK5**
- **Tier**: sonnet+review
- **Touches**: rules, engine
- **Read**: the DK6 rows of `docs/ABILITIES.md`, `src/rules/factions/`, `src/engine/abilities/`
- **Done when**: as DK4, for the DK6 rows.

### DK7 Daughters of Khaine spells and prayers

- **After DK6**
- **Tier**: sonnet+review
- **Touches**: rules, engine
- **Read**: the DK7 rows of `docs/ABILITIES.md`, `src/engine/abilities/lores.ts`
- **Done when**: every DK7 row (Lore of Shadows and Prayers of the Khainite Cult) is Implemented with one test each; as DK4 otherwise.

### DK7b Manifestations of Khaine

- **After DK7**
- **Tier**: sonnet+review
- **Touches**: rules, engine
- **Read**: the DK7b rows of `docs/ABILITIES.md`, `src/engine/abilities/lores.ts`, `src/engine/abilities/manifestations.ts`
- **Done when**: the three summon spells and the abilities of Bladewind, Bloodwrack Viper and Heart of Fury are Implemented with one test each; as DK4 otherwise.

### DK8 The NPC plays Daughters of Khaine

- **After DK7b**
- **Tier**: sonnet+review
- **Touches**: ai
- **Read**: `src/ai/baseline.ts`, `src/ai/seraphonPlan.ts`, `src/ai/heroPlan.ts`, `src/ai/selfplay.ts`, `src/ui/game/upload.ts`
- **Done when**: the baseline uses the faction's activated abilities, prayers and any set-up-later units (sim tests show each used); `pnpm selfplay` with Daughters of Khaine against each core list (seeds 1-40, sides swapped) is recorded in `docs/HANDOVER.md`; champion v4 and its gate are unchanged (`pnpm game-hashes` IDENTICAL); whether Daughters of Khaine games are uploaded and used in training is decided and documented.

### DK9 Three factions everywhere

- **After DK8** (the How to play and About screens come with F4 and F5; if those are not done yet, update the docs only)
- **Tier**: haiku
- **Touches**: docs, ui/drawers
- **Read**: `docs/HANDOVER.md`, `docs/ROADMAP.md`, `README.md`, the How to play and About screens (F4, F5)
- **Done when**: the docs and screens that name the two factions name three; `docs/ROADMAP.md` marks the third faction done; the owner is asked to play one game with Daughters of Khaine on a phone.

### CS0 Plan Cities of Sigmar, the fourth faction

- **After DK9** (owner, 2026-12-13: "If you finish daughters of khaine, go with cities of Sigmar next")
- **Tier**: sonnet
- **Touches**: docs
- **Read**: `docs/factions/daughters-of-khaine.md` (the template), `scripts/extract-data.mjs`, `data/SOURCE.md`; the parser output already has `cities-of-sigmar.json` at the pinned BSData commit
- **Done when**: `docs/factions/cities-of-sigmar.md` holds the same phases as Daughters of Khaine (data at the same pin, an ability audit for a built-in list from recent tournament results, the list, abilities in batches, the NPC, docs), and the matching CS tasks are added to this backlog after CS0, the first one Ready.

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
