# Private faction packs (P1)

Some faction content cannot go in this public repo or its public GitHub Pages deploy. The first case is the new Seraphon battletome, which the owner has before release (owner, 2026-11-30). That content lives in a separate **private** repo, which is cloned into a gitignored folder. This repo holds only the generic mechanism and a fake test pack. Never commit new-book content here: no unit or ability names, no numbers.

## Where a pack lives

```
private/packs/<pack-id>/index.ts    default-exports a FactionPack (gitignored: /private/)
private/packs/<pack-id>/**/*.test.ts  run by `pnpm test` when the folder is present
```

`src/packs/discover.ts` globs `@aos-packs/*/index.ts` (`import.meta.glob`, eager). The `@aos-packs` alias in `vite.config.ts` points at `private/packs` by default. Set `AOS_PACKS_DIR` to point it elsewhere. If the folder is missing, the glob finds nothing: CI, the public build and the deploy behave exactly as before, with no pack code in `dist/`. The app (`src/main.tsx`) and the NPC worker import discovery first, so both install the same packs before any game is built. A pack that fails to install is skipped and reported in the console; the app still runs.

Scripts run through `tsx` (`pnpm game-hashes`, `selfplay`, `train`) and the simulations never load packs. A pack's own tests call `installPack(pack)` themselves.

## The contract (`src/packs/types.ts`)

| Field       | What it is                                                                                                                                                                                                                                                                                                 |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`        | Kebab-case, unique; the folder name. Recorded in every game that plays the pack.                                                                                                                                                                                                                           |
| `version`   | Integer ≥ 1, the pack's own rules version. Bump it whenever a recorded game of the pack would replay differently (the `RULES_VERSION` rule, for the pack's content).                                                                                                                                       |
| `label`     | The pickers' and top bar's name, e.g. "Seraphon (new battletome)". It distinguishes the pack from the core faction of the same name.                                                                                                                                                                       |
| `faction`   | One faction in the schema of `data/factions/*.json`, validated with `FactionSchema`. Its `slug` (e.g. `seraphon-2027`), faction `id` and every warscroll id must be new: install throws on any collision with the core or another pack. Prefix ids with the pack id (`<pack-id>:...`).                     |
| `lores`     | Lore content (`lores.json` entry schema) that the faction's lore options point at. Ids must be new.                                                                                                                                                                                                        |
| `abilities` | `AbilityDefinition`s registered through the engine's own `registerAbility`, keyed by the pack's ability ids. An id that is already registered is refused. With `bsdata: true` the id must be in the pack's data and the name must match it.                                                                |
| `extension` | Optional engine hooks (`EngineExtension` in `src/engine/extensions.ts`). `initArmy` returns the army's starting state. `startOfRound`, `startOfTurn` and `endOfTurn` get the engine `Ctx` and the player, and run only for a player whose army is the pack's faction. The active player's hook runs first. |
| `lists`     | Built-in lists of the faction, offered by the picker after the core ones. Each must pass `checkList`.                                                                                                                                                                                                      |
| `npc`       | Optional `chooseAction(engine, state, player)`. It is asked first whenever the NPC (`chooseNpcAction` / `chooseNpcWithBudget` in `src/ai/index.ts`) decides for the pack's army. It returns a legal action, or null to let the core NPC choose.                                                            |

**Extension state** (`src/engine/types.ts`, additive): `PlayerState.ext` and `UnitState.ext` are `Record<packId, { [key]: PackJson }>`. They hold plain JSON (counters, tokens, choices), are deep-copied by `cloneState` and are absent in every game without a pack. A pack writes only its own key. `armyPackState(s, player, packId)` and `unitPackState(unit, packId)` are the helpers. For log lines, push `{ t: 'note', text }`.

**Pack code is core code**: no DOM, React, `Math.random` or `Date.now`. All dice come from `ctx.rng` (`d6(ctx)`). ESLint applies the core rules to `private/packs/**` and `tsconfig.core.json` typechecks it. Pack units are ordinary units to the core.

**What stays off for a pack army:**

- **Rules gated by id.** Every core faction rule fires from a BSData id the pack does not have, so none fires for a pack army, even if its units carry `SERAPHON`, `SAURUS` and the like. This covers:
  - battle traits: The Great Plan and its Asterisms, Creeping Overgrowth, Seasons of War;
  - warscroll, enhancement and formation abilities (`src/engine/abilities/*`, keyed by id);
  - Dead for Innumerable Ages, Kroak and the faction terrain abilities.
- **Keyword filters.** Some of these core abilities filter targets by keyword ("friendly `SERAPHON` units"). They only ever pick units of the same army as the core warscroll that has the ability, so pack units are not affected.
- **NPC modules.** The NPC's core Seraphon modules gate on `isCoreSeraphonArmy` (the army has The Great Plan), never on keywords, so they stay off for a pack army: the plan's roles (`seraphonRole`, `src/ai/seraphonPlan.ts`), Seraphon magic (`seraphonMagicAction`) and Celestial Conduit (`npcConduitHelps`). A pack army gets the generic baseline plus its own `npc` hook.

## Saved games and replays

`GameRecord.packs` lists `{ id, version }` for each pack the two lists play; it is absent for core-only games. Before replaying a saved game, the start screen checks the record's packs. If one is missing or at another version, it shows "This saved game needs the private pack …" or "… was played with version N …" and offers no Continue, so a game never desyncs. `RULES_VERSION` still covers the core: a bump makes every save outdated, pack games included. A pack's `version` covers only the pack's content, so a pack change never needs a core bump. Saved lists of an uninstalled pack are kept in storage but not offered, and they cannot be edited.

Games that play a pack are never sent to the game store (`enqueue` in `src/ui/game/upload.ts`): their lists hold unreleased content, and training knows only the core factions.

## Tests

The committed fake pack `tests/fixtures/packs/fake-pack` ("Testlings", obviously fake) is used by `src/packs/packs.test.ts`. That test covers loading and collisions, picker visibility, a registered ability firing, the extension hooks and state, the NPC hook (including the mirror match) and replay records. `src/packs/discover.test.ts` covers the absent folder. To see the fake pack in the app:

```sh
AOS_PACKS_DIR=tests/fixtures/packs pnpm dev
AOS_PACKS_DIR=tests/fixtures/packs pnpm exec playwright test packs --trace off
```

`tests/e2e/packs.spec.ts` skips itself on a build without the fake pack, which includes CI.

## Playing with a pack

Clone the private repo into `private/packs/<pack-id>/`, then `pnpm dev` (or `pnpm build && pnpm preview`). Such a build contains the pack: never deploy it publicly.
