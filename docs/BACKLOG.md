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

### D1c Seraphon battle traits (2026)

- **Tier**: opus
- **Touches**: rules, engine, ui, ai
- **Done when**: Interpret the Great Plan (pick 3 stages), Will of the Old Ones, Heed the Stars and the four asterisms (Coils of Sotek, Rays of Chotec, Jaws of Itzl, Eye of Tepok) work, with their prompts, and Lord Kroak's Astral Meditations and Might of the Old Ones that build on them.
- **Notes**: Left by D1b (I266, I269): record each witnessed asterism in `PlayerState.ext.seraphon.asterisms` (read by `witnessedAsterisms` in `src/rules/factions/seraphon.ts`); Scry the Stars' X counts them, so it is offered from then on. Offer Tepok's Will at the end of the player's turn when `tepoksWillReady` (`src/rules/factions/seraphonExtension.ts`) holds, with an asterism prompt, and update the test "Tepok's Will waits on D1c" in `src/rules/factions/seraphonD1b.test.ts` and "waits on D1c" in `src/engine/seraphonActive.test.ts`. `tests/e2e/seraphon-r12.spec.ts` looks for the Scry the Stars prompt in NPC games, which no longer comes up while no asterism can be witnessed: it passes again once the NPC witnesses one.

### D1d Seraphon battle formations (2026)

- **Tier**: sonnet
- **Done when**: Living Bastions (Thunderquake), Expert Beasthandlers (Brightfang), Stealthy Stalkers (Shadowstrike) and Agile Skirmishers (Swiftfeather) work and are tested. Thunderquake first: the owner's list uses it.

### D1e Seraphon enhancements (2026)

- **Tier**: sonnet
- **Done when**: heroic traits (Chosen Hunter, Arcane Receptivity, Being of the Stars, Arcane Determination, Lord of Space and Time), artefacts (Coatl Familiar, Crest of Chotec, Golden Almanac) and monstrous traits (Armour Cruncher, Titanic Slam, Chameleonic Camouflage) match the 2026 text. Coatl Familiar and Armour Cruncher still run their old text. Armour Cruncher and Calm and Collected use rage dice and fury levels, which the app does not have yet: ask the owner how to treat them before building them.
- **Notes**: Left by D1b (I273): the owner's Stegadon Chief carries Coatl Familiar, Being of the Stars and Titanic Slam; build those three first.

### D1f Seraphon lores (2026)

- **Tier**: sonnet
- **Done when**: the Lore of Celestial Manipulation (Empower Celestite, Celestial Reinforcements, Bite of Chotec, Speed of Huanchi; re-check Comet's Call, which still runs its old text) and Prayers to the Old Ones (Teachings of Tepok and the rest) work and are tested.

### D1g Other Seraphon warscrolls (2026)

- **Tier**: sonnet
- **Done when**: the remaining new abilities work: Lord Kroak (Dead for Innumerable Ages), Slann Starmaster (Priestly Attendants, Will of the Slann, Guided by the Stars), Skink Starpriest (Wings of Tepok), Saurus Astrolith Bearer (Cupped Hands of the Old Ones), Sunblood Pack (Venomites, Scaled Protectors), Kroxigor (Thick Scales, Chargebreakers), Hunters of Huanchi (Envenomed and Entangled), Realmshaper Engine (Sacred Edifice, Focused Realmshaping), Saurus Scar-Veteran on Carnosaur (Devour, Enforcer of the Great Plan); and Supreme Master of Order, Revivifying Energies and Starspawned are re-checked against their new text.

### D1h The NPC plays the 2026 Seraphon

- **Tier**: opus
- **Done when**: the NPC's Seraphon plan uses the new abilities, the simulations and `pnpm game-hashes` play the owner's Raptadon Hunters list, and the strength gate passes. After D1b to D1g.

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
