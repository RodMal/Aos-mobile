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

### CS4 to CS11 Cities of Sigmar abilities (the full range)

- **Owner (2026-12-14)**: "Build the full range of cities of Sigmar units". In order: CS4 battle traits, the six formations and all fifteen enhancements (under orders first); CS5 and CS5b the proposed list's warscrolls; CS6 spells and prayers; CS8 war machines and monsters; CS9 duardin, the Devoted of Sigmar and the Freeguild; CS10 the Darkling Covens and the Scourge Privateers; CS11 named heroes and the rest. CS7 and CS7b (Forbidden Power) came with DK16c. Rows and ids in `docs/ABILITIES.md`, sections "Cities of Sigmar: Collegiate Exemplars" and "Cities of Sigmar: the rest of the range" (152 missing)
- **Progress**: CS4 (first part) done: Form Up and orders, Take Aim, Hurl Them Back!, To the Last, Masters of the Arcane (banishment), Stentorian General, Grizzled Drillmaster and Cosmopolitan Leader (`src/rules/factions/citiesOfSigmar.ts`, I221 to I224; 144 missing). CS4b done: Bones of Saint Ignifus, The Living City Cross, Twin-tailed Comet of Honour, Have No Mercy, I've Seen Worse and Killed Better, Grapple-net Launcher, The Last Blade of Embergard and Prototype Arco-Combustor Uninhibitor (I225 to I227; 136 missing). CS4c done: Sound the Attack, Throngs of the Faithful, Dawnbringer Crusade, Beloved Leader, Bristling Attitude and Aqshian Order of Merit (I228 to I230; 130 missing). CS5 done: Coordinate Attacks, Freeguild Adjutants, Seize the Souls and Field Surgery (I231; 126 missing). CS5b done: Lurking Spymaster, Relentless Bombardment, Attendant Relic Envoy and Protective Focus (I232; 122 missing). Storm of Steel and Front-line Commander (charges and fights out of sequence) move to CS5c. CS6 done: the three Spells of the Collegiate Arcane, the three Scriptures of Sigmar and Pious Veteran (I233; 115 missing). CS8a done: Battle Damaged on the Griffons and Cogforts, Storm of Shemtek, Portents of Battle, Aura of Protection, Runic Crucible, Piercing Bloodroar, Ghurish Ferocity, Division Commander, Direct the Gyrocorps, Incandescent Incineration, The Flames of Aqshy, More Pressure!, Tactical Acumen, Guild Bombs, Grudgebuster Bombs and Crucible of Rage (I234, I235; 92 missing). CS8b done: heat tokens, with Full Charge!, Full Power!, both Overheating abilities and Emergency Bellows (I236; 87 missing; Breaching Assist! and Calculate Firing Solution! still to come). CS8c done: Special Ammunition and both Searing Beams of Light (I237; 84 missing). CS10a done: Battle Damaged on the Black Dragons and Tahlia Vedra, Lead from the Front, Paralysing Venom, Indiscriminate Slaughter, Under the Shadow of Black Wings, Cruel Sacrifice, Word of Pain, Impossible To Destroy, Six-headed Strike, Command Underlings, Feed on Life Force, Dark Sorcery, Goaded and Whipped and Abyssal Howl (I238; 68 missing). CS10b done: Steel and Sorcery, Hidden Murderer, In for the Kill, Storm of Iron-tipped Bolts, Bestial Instincts, Merciless Conquerors, Coven Guard, Severing Strike, Prize Specimens and Sow Havoc (Retreat still to come) (I239; 58 missing). Left from CS4: Into Them, You Dogs! (needs fight sequencing, with CS5c) and The Sphere Celestial. CS9a done: Fortified Position, Blackpowder Squire, Glorious Martyrs, Not One Step Back, Break Them Upon the Walls, Pater Filius, Bolt from the Blue, Crackling with Faith, Cinders and Ashes (objectives only), Steel of Helm and Heart, Aggressive Defenders and Open the Gates! (I240). CS9b done: Oathsworn, Gromril Shieldwall, Cinderblast Bomb, Sterner Stuff, Consecrate the Land, Forgefire, Sigmar's Blessing and Ancestral Grudgebearer (I241; 39 left counting partly done). CS11a done: Deathly Candlelight, Ominous Presence, Relentless Hunters, Right Tools for the Job, Saviours of Cinderfall, Guardian and Mentor, Weapons of Banishment, Flamewood Stakes, Hunt with Conviction, Prowling Ash Panther, Harrying Attacks, Scythed Runners and Run Down the Foe (no pile-in) (I242). CS11b done: Runes of Spellbreaking, The Great Wheel Turns and Vessel of Sigmar (I243). CS11c done: Combat Tactician (I244). CS11d done: Hidden Agents and Emerge from the Shadows (I245). CS11e done: Expert Pathfinders and Prepared Arrival (I246). CS11f done: Fury of the Faithful (I247). CS11g done: The Four Corners of the Realms (I248). CS11h done: Unquenchable Faith (I249). Lantern of All-Knowledge partly done (I250). CS11i done: Fearless Leader, 'At Them, You Curs!' and Front-line Commander (I251; 15 left counting partly done). CS11j done: the Into Them, You Dogs! battle trait (I252). CS11k partly done: Storm of Steel in your own charge phase (I253). CS11l done: Swift Shots (I254). CS11m done: Sow Havoc's Retreat (I255). CS11n done: Fluid Combat Style (I256). CS11o done: Run Down the Foe's pile-in (I257). CS11p done: Cinders and Ashes on terrain features (I258; 0 left: every row is done; CS11w Emerge from the Shadows' 6" from the mark done; CS11u Hauled to War and CS11v Realmsphere Mastery with Luminous Authority done; CS11q Calculate Firing Solution!, CS11r 'For Sigmar, For Glory!', CS11s The Sphere Celestial and CS11t All Aboard!, Sally Forth and Breaching Assist! done).
- **Tier**: sonnet+review
- **Touches**: rules, engine
- **Done when** (each batch): every ability in the batch is hand-written, keyed by BSData id, with one test each; readings in `docs/RULES-DECISIONS.md`; the audit marks them Implemented; `pnpm game-hashes` IDENTICAL; `RULES_VERSION` bumped when replays change.

### CS12 The NPC plays Cities of Sigmar

- **After CS11**
- **Tier**: sonnet+review
- **Touches**: ai
- **Read**: the Daughters of Khaine pack hook (`DAUGHTERS_OF_KHAINE_NPC`), `src/ai/baseline.ts`, HANDOVER "DK8 result"
- **Done when**: as DK8: the NPC uses the faction's activated abilities, with tests; `pnpm selfplay A=champion B=champion LISTS=...` against each faction, both seats, seeds 1-40, recorded in HANDOVER; champion v4 unchanged; training still skips owner games of other armies.

### CS13 Four factions everywhere

- **After CS12**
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

### GH1 Delete the dormant Scourge of Ghyran rule code

- **Tier**: haiku
- **Touches**: rules, engine, ai, ui
- **Why**: the Scourge of Ghyran warscrolls left the data on 2026-12-14 (I220), so the code for their abilities can no longer run: Thunderous Roar, Frenzied by Blood, Alpha Predator and the Scourge Battle Damaged (Seraphon, `src/rules/factions/{thunderousRoar,frenziedByBlood}.ts` and their callers), Wracking Gaze, Reflected Agony, Gift of Foresight, Blood Ritual and The Croneseer (Daughters of Khaine, `src/rules/factions/daughtersOfKhaine.ts`).
- **Done when**: that code and its callers are gone, `pnpm check` passes and `pnpm game-hashes` prints `IDENTICAL`.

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
