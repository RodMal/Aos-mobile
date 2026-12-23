# Architecture

One package, five layers. Each layer may import only the layers above it in this list.

| Layer    | Folder                    | Job                                                                                                        |
| -------- | ------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Data     | `src/data`, `data/`       | BSData-derived JSON, zod schemas, parsed `UnitProfile`s, army lists, the battlefield                       |
| Geometry | `src/geom`                | Bases as circles, ellipses and rectangles in inches; edge-to-edge distance, overlap, coherency, formations |
| Engine   | `src/engine`, `src/rules` | Game state, the decision loop, the rules                                                                   |
| NPC      | `src/ai`                  | Chooses actions for the computer player                                                                    |
| UI       | `src/ui`, `src/worker`    | React app; talks to the engine and to the NPC worker                                                       |

Data, geometry, engine and NPC are the **core**. The core compiles without the DOM library (`tsconfig.core.json`) and ESLint blocks imports of UI code, `Math.random` and `Date.now`, so it runs unchanged in the browser, in a Web Worker and in Node tests.

## Coordinates

Inches. The origin is the top-left corner of the table, x runs right (0 to 60) and y runs down (0 to 44). Rotations are degrees, clockwise on screen. The UI rotates the whole table for portrait screens; that is a view transform only.

## The engine contract (`src/engine/types.ts`)

- **`Scenario`** is everything that never changes during a game: battlefield, both armies, unit profiles.
- **`GameState`** is plain JSON: round, phase, players, units with one position per model, objectives, the RNG state and a stack of pending steps. A game is its scenario, its seed and its list of actions, which is what makes save, resume, replay and bug reports cheap.
- **Decisions.** `engine.decision(state)` says which player must choose what: a main-phase action, where to place a unit, which unit fights next, which weapons hit which targets, whether to use a reaction. The answer is an `Action`. Decisions can belong to the player whose turn it is not.
- **Dice and placement are separate steps.** Declaring a run or a charge rolls the dice and creates a `place` decision with the distance allowed.
- **`engine.apply(state, action)`** returns a new state and a list of `GameEvent`s for the log. It never mutates its input, and it throws `IllegalActionError` (with `Violation`s the UI can show) if the action is not legal.
- **`engine.checkPlacement`** validates a placement for live drag feedback. **`engine.defaultAction`** is always legal, which is what simulations and the simplest NPC use.

Every positional action carries a position for each living model. The UI's unit drag and the NPC both build those with `formPlacement` (a formation around a centre point), so adjusting single models needs no engine change.

## Faction rules

Abilities are hand-written TypeScript in `src/rules`, one definition per BSData ability id, attached through typed hooks (modifiers evaluated with the attack in context, grants, triggers, activated abilities, reactions). The printed text shown on unit cards comes from the data; the behaviour comes from code. A guard test checks each id still exists in the data.

## NPC (`src/ai`)

All modules under `src/ai` are pure core code (no DOM, no clock, no `Math.random`).

| Module                                      | Job                                                                                                                                                                                                                                                       |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/ai/index.ts`                           | Entry point (`loadChampion`, `chooseNpcAction`, `chooseNpcWithBudget`): checks a private pack's NPC hook first, then delegates to `champion.ts` if any feature switch is on or `baseline.ts` otherwise.                                                   |
| `src/ai/params/`                            | `schema.ts` (`NpcConfigSchema`), `champion.json` (shipped weights, priors and switches; version 0 = baseline), and `ladder.json` (recorded gate win rates against the baseline per champion version).                                                     |
| `src/ai/champion.ts`                        | One-ply search over baseline candidates behind `NpcConfig.features` (`targets`, `fightOrder`, `charges`); builds candidates (`searchPlan`) and scores them on forked dice via `search.ts`, `evaluate.ts` and `budget.ts`.                                 |
| `src/ai/evaluate.ts`                        | Pure position evaluator (`features`, `evaluate`, `FEATURE_NAMES`: `vpDiff`, `objectiveVpToCome`, `aliveShare`, `tacticProgress`, `threatBalance`); antisymmetric between players, weighted by `NpcConfig.weights`.                                        |
| `src/ai/search.ts`                          | Pure search core (`forkChance`, `mixSeed`, `resolve`, `pickBest`, `searchAction`, `searchBudget`): resolves candidates on forked dice within a shared step cap.                                                                                           |
| `src/ai/budget.ts`                          | Deterministic step caps (`DECISION_NODES = 50`, `TURN_NODES = 800`, `createTurnBudget`) so play is identical across devices; the only time-based guard is the 3 s worker watchdog in `src/ui/npc/npcClient.ts`.                                           |
| `src/ai/selfplay.ts`, `scripts/selfplay.ts` | Plays seeded matches (`playMatch`) between two `NpcSpec`s (`'baseline'` or `NpcConfig`) with an optional injected clock (`opts.now`); `pnpm selfplay` swaps sides and prints win rate, VP margin and timings.                                             |
| `src/ai/train/`, `scripts/train.ts`         | Deterministic self-play trainer (`pnpm train`): gathers positions from exploring champion-vs-champion games (`positions.ts`) and optional owner records (`games.ts`), fits L2-regularised logistic weights scaled to VP (`fit.ts`, `index.ts`).           |
| `src/ai/gate.ts`, `src/ai/seeds.ts`         | Champion gate rules (`judge`, `tally`, `withCiBudget`, `CI_SEARCH_NODES = 6`, `MIN_WIN_RATE_VS_MAIN = 0.5`, `CLEARLY_AHEAD = 2`, `CLEARLY_WORSE = 2.5`, `LADDER_TOLERANCE = 0.05`) and the reserved held-out seed range (`2,000,000,000..2,000,000,999`). |
| `src/ai/baseline.ts`, `src/ai/placement.ts` | Rule-based fallback (`chooseAction`), legal placement builders and faction plans (`sylvaneth.ts`, `seraphon.ts`, `seraphonPlan.ts`, `seraphonMagic.ts`, `reserve.ts`, `replacement.ts`).                                                                  |

- **Never reads `state.rng`.** `evaluate.ts` reads game state without touching `state.rng` or mutating the state (`src/ai/evaluate.test.ts` traps reads of `state.rng`). `search.ts` (`forkChance`) creates a copy with `rng = mixSeed(state.seed, state.round, state.turnIndex, salt, sample)`, so `champion.ts` scores all candidates on shared forked rolls and never sees real future dice (tested in `src/ai/search.test.ts` and `src/ai/champion.test.ts`). Training exploration (`src/ai/train/positions.ts`) uses its own seeded `RngCursor`.
- **Shipping a champion and reading the ladder.** Train a challenger with `pnpm train` (`scripts/train.ts` -> `src/ai/train/`), replace `src/ai/params/champion.json` with a bumped `version`, add its baseline entry to `src/ai/params/ladder.json`, and pass the gate (`src/ai/gate.ts`, `tests/strength/gate.test.ts`, `scripts/strength-verdict.ts`). Each `ladder.json` entry (`LadderEntry` in `src/ai/gate.ts`) records `version`, `games`, `wins`, `draws`, `losses`, `winRate` and `meanVpMargin` against the baseline over 400 held-out gate games (`GATE_SEEDS = 200` x 2 swapped sides at `CI_SEARCH_NODES = 6`). Every PR must stay within `LADDER_TOLERANCE` (0.05) of its version's recorded `winRate`; a version bump must also beat `origin/main`'s champion with every army against every other: at least half the games and a positive `meanVpMargin` in quick-start and in deploy games, clearly ahead on VP over all of them, and clearly behind with no army (I835).
- **Worker, test-only `?e2e` switch and device storage.** `src/worker/npc.worker.ts` runs the NPC off the main thread with `createTurnBudget()`; `src/ui/npc/npcClient.ts` wraps it with a 3 s watchdog (`WATCHDOG_MS`) that restarts a stuck worker and falls back to `baseline.ts` on the main thread (search never runs on the UI thread). `npcChoice` in `src/ui/npc/npcClient.ts` ignores `npc=` in normal play (always `'champion'`); on the test-only `?e2e` page it defaults to `'baseline'` (`?e2e` or `?e2e&npc=baseline`) unless `?e2e&npc=champion` is set (`?e2e&think=<ms>` stalls the worker up to 2500 ms via `npcStall`). On the device, `localStorage` holds the active game (`aos-mobile:game` in `src/ui/game/store.ts`, overwritten on `newGame`), the finished games and a random id (`aos.games.outbox`, `aos.games.deviceId`, `aos.games.last` in `src/ui/game/upload.ts`), whether the player shares them (`aos.games.share` in `src/ui/game/sharing.ts`, off until they agree), and saved lists (`aos.lists` in `src/ui/lists/savedLists.ts`). There is no on-device NPC memory store yet (planned in M5m) and no UI reset control (`src/ui/drawers/Menu.tsx`, `src/ui/StartScreen.tsx`), matching the owner decision that learned NPC memory is migrated rather than reset; clearing browser site data clears `localStorage`.

## Testing

- Unit tests sit next to the code (`*.test.ts`).
- `tests/sim` plays whole games from seeds and checks invariants after every action: bases never overlap or leave the table, units stay coherent, a legal action always exists, the game ends after round 5, and replaying the same seed and actions gives the same state.
- `tests/strength/gate.test.ts` (`pnpm test:strength`, sharded in CI and judged by `pnpm strength:verdict`) runs the champion gate on the held-out seeds plus 4 invariant-checked champion-vs-champion games.
- `tests/e2e` drives the built app with Playwright at phone and desktop sizes, using `?e2e` (which loads `src/ui/testHooks.ts` and defaults the NPC to `'baseline'` unless `npc=champion` is set).
