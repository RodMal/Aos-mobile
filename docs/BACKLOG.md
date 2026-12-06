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

### M5o Game store service (Cloudflare Worker + D1)

- **Tier**: opus
- **Touches**: infra, ai
- **Read**: `src/engine/engine.ts`, `src/ai/train/`, `.github/workflows/ci.yml`, `package.json`
- **Done when**: a Worker under `services/games/`, written in TypeScript, sits in front of a D1 database; `POST /games` takes `{ schemaVersion, rulesVersion, npcVersion, deviceId (random UUID, no personal data), record }` and validates it with zod; size cap of 200 KB; rate limit per IP and per deviceId; the Worker replays the action log through the pure engine and rejects any record that does not replay legally or does not match its stored result; records are deduplicated by a hash of the record; `GET /games?since=` returns the stored games and requires a read secret (a bearer token held as a Worker secret), used only by training; CORS allows only `https://rodmal.github.io`; deploy goes through a GitHub Actions workflow that runs only on changes to `services/games/**` on main, using the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repo secrets, with D1 migrations checked in; `pnpm train` gains `GAMES=remote` (fetches with the read secret) alongside `GAMES=<file>` for fixtures. Tests run the Worker against a local D1 or miniflare and never call the live service: a valid record is stored, a forged record is rejected, a duplicate is ignored, a read without the secret is refused, and an oversize record is refused.

### D1a Move BSData-parser's submodule to the OGP fork

- **Tier**: sonnet
- **Touches**: infra (BSData-parser repository)
- **Read**: BSData-parser `.gitmodules`, `scripts/sync-bsdata.sh`, its CI workflow
- **Done when**: BSData-parser's `vendor/age-of-sigmar-4th` submodule URL points at `https://github.com/RodMal/aos-data-ogp` (branch `seraphon`, pinned at `7dc28bc` or later) instead of the dead BSData URL; `pnpm data:sync` and `pnpm data:build` work from it; its CI `data:check` passes again (it fails until this lands); the parser fixes on `claude/focused-allen-rr4739` (`67172bf`) are merged. `data/SOURCE.md` here then drops the `--vendor` note.

### D1b Delete the old Seraphon book's inert code

- **Tier**: sonnet
- **Touches**: engine, rules, ai, ui/prompts
- **Read**: `src/engine/abilities/seraphon.ts`, `src/engine/seraphonActive.ts`, `src/engine/anyPhase.ts`, `src/engine/factionTerrainActive.ts`, `src/rules/factions/kroak.ts`, `src/engine/abilities/magic.ts`, `src/ai/heroPlan.ts`, `src/ai/baseline.ts`, `src/ai/seraphonMagic.ts`
- **Done when**: the code reading ids gone from the data since D1 is deleted (Celestial Conduit, Star-venom, Venomite Swarm, Ark of Sotek, Arcane Vassal, the old Dead for Innumerable Ages, Power Unleashed, Fierce Guardians, Blood Frenzy, Celestial Doom and Deliverance, Speed of Huanchi, the asterism keys of Further the Great Plan, and their decisions, prompts, NPC branches and switches such as `bloodFrenzy`); `registry.test.ts` still shows none is registered; `pnpm game-hashes --save` before and `pnpm game-hashes` after print `IDENTICAL` (the code is unreachable).

### D1c Hunters of Huanchi base size

- **Tier**: sonnet
- **Touches**: data, docs (BSData-parser schema ADR)
- **Read**: `data/SOURCE.md`, BSData-parser `packages/bsdata-parser/` base-size extraction, `src/data/`
- **Done when**: an ADR in BSData-parser decides how a base size missing from the battletome data is supplied (override or schema field); the rebuilt data gives Hunters of Huanchi its real base instead of the 32mm fallback; `data/SOURCE.md` drops the known-gap note.

### D1d Seraphon battletome: abilities the engine does not support yet

- **Tier**: sonnet+review (one PR per group below; split as needed)
- **Touches**: rules, engine, ai
- **Read**: `src/engine/abilities/seraphon.ts`, `src/rules/factions/seraphon.ts`, `src/engine/seraphonActive.ts`, `data/factions/seraphon.json`, `docs/RULES-DECISIONS.md` I151
- **Done when**: each ability below is hand-written, keyed by its BSData id, with one test each, or recorded as not planned by the owner:
  - Interpret the Great Plan stages and Heed the Stars; the four asterism effects (Coils of Sotek, Rays of Chotec, Jaws of Itzl, Eye of Tepok);
  - Arcane Receptivity; Celestial Reinforcements (6086); Focused Realmshaping; Astral Revelation and the Prayers to the Old Ones lore; Cupped Hands of the Old Ones;
  - Lord Kroak's Might of the Old Ones and new Dead for Innumerable Ages (ce8a);
  - the new Scaled Protectors (0c76) and Venomites (0c9a); Gauntlet of Serpents; Envenomed and Entangled (charge dice);
  - Kroxigor Chargebreakers and Warspawned (4b8d); Devour; Enforcer of the Great Plan; the Oldblood's Bloodroar, Crimson Frenzy and Inspire Carnage;
  - the enhancements Chosen Hunter, Crest of Chotec and Golden Almanac;
  - Scry the Stars in the enemy hero phase and Coatl Familiar for prayers (if the owner reads them so, see Awaiting I151);
  - the NPC using Agile Skirmishers.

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
