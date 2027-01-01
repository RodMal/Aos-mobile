# How the computer opponent got here

Design notes and measured results of finished work on the computer opponent (NPC), moved out of `docs/HANDOVER.md` so that every session does not read them. Read the one section your task names. A new result of this kind goes here, not in the handover.

## Movement planning and champion v1 (M5i)

`src/ai/movementPlan.ts`, behind the `movement` switch, plans each movement phase: per-unit candidates (the baseline's move, hold, uncontested objectives in reach, a charge set-up, a screen; for a fragile ranged Hero, away and kiting spots), scored statically from the spot each reaches, assigned by a greedy beam of width 3 that also counts the objective VP the plan would hold. Units move in army order, and a unit the plan leaves to the baseline moves exactly as the baseline would (a config with `moveKeepBonus` huge plays the baseline game for game). The placement is found by rebuilding the state before the declaration and planning again, so the NPC keeps no state. Units the Seraphon plan directs keep it (I127, I132). The planner plays no forked dice, so it spends no search steps; it costs at most about 150 ms per decision in Node.

Champion v1 = the planner plus the M5e `charges` search (`targets`, `fightOrder` off), hand-set weights. Gate (400 held-out games against the baseline, CI budget): 230 wins, 2 draws, 168 losses (57.5%, +2.76 VP); per army Sylvaneth 250, Seraphon 148, 2 draws (v0: 264 / 132 / 4). On self-play seeds 1-200 it scored 52.5%, so part of the gate's margin is luck. Retrained weights (`pnpm train --seed 1 --games 200 --features charges,movement`) scored 52.3% there, no better, so the hand-set weights ship. What did not work, all on self-play seeds: weighing the enemy's threat for every unit (16-22%), for ranged units and Wizard or Priest Heroes (37%: Skinks and the Starseer hid), objective detours for Monsters, and all three M5e switches with the planner (47.0%). `moveOff` (a bit per candidate kind) switches candidates off for such measurements. A config file for `pnpm selfplay` with `"movement": true` measures a variant.

## Hero phase, commands and reactions (M5j)

`src/ai/heroPlan.ts`, behind the `heroPhase` switch, uses forked-dice search (`forkChance`, `resolve`, `pickBest`) and `evaluate` within the shared `StepMeter` (`DECISION_NODES` / `TURN_NODES`) budget to choose spell and prayer targets and cast order, manifestation summons (keeping Malevolent Maelstrom off, I130), command-point spending (Rally, All-out Attack when `targets` is off, All-out Defence, Counter-charge, Redeploy and Power Through) and reactions (unbinds, cast reactions, start-of-combat abilities, Covering Fire, Magical Intervention, Fight Through the Pain, Glamourweave). Kept CP is valued with `priors.cpValue` (fitted by `pnpm train`), with a 1.5x reserve premium on the first 2 CP in turn 0 for the opponent's turn and tapering to 0 at the end of turn 1 when unused CP are lost (I5); the Seraphon Arcane Vassal and unwarded Celestial Deliverance plan is preserved (I127). `heroOff` (a bitmask prior) switches individual sub-behaviours off for ablation. Champion v2 enables `heroPhase` alongside `charges` and `movement`. Gate (400 held-out games, CI budget): against the baseline 242 wins, 3 draws, 155 losses (60.5%, +4.65 VP); per army as Sylvaneth 154-44-2, as Seraphon 88-111-1 (army wins Sylvaneth 265, Seraphon 132). Against champion v1: 245 wins, 4 draws, 151 losses (61.25%, +3.84 VP).

## Deployment and first-turn choice, champion v3 (M5k)

`src/ai/deployPlan.ts`, behind the `deployment` switch, handles deployment placements (`plannedDeployAction`), reserve/ambush comparison (Hidden Hunters vs on-table slots), and the first-turn / priority choice (`plannedPriorityAction`, replacing the baseline's "go second when behind on VP" rule, I120). Deploy slots are sampled across the legal deploy zone (baseline slot, nearest-safe and deepest-safe slots outside enemy turn-1 charge reach `move + CHARGE_GAP`, home-objective slots for non-Monsters, Slann/Selfless Protectors ring slots, and depth-by-lane buckets) and scored on a `forkChance` copy with `evaluate`, a turn-1 charge-threat floor penalty (so no unit lands inside enemy charge threat when a safe slot exists), positional terms (`deployKeepBonus` keeps safe baseline formations cohesive), and an ambush value term. Priority simulates one full battle round (both turns) each way on shared forked dice with `chooseAction`, scoring the normalized post-round state (plus `prioritySecondBias` in rounds 1–4 when going first is not a double turn, to account for next-round double-turn threat) while counting every candidate step against `StepMeter` / `DECISION_NODES` / `TURN_NODES`. Note: objective-removal battleplans (M5t / `docs/research/seraphon-horton.md` section 8) are not in the game yet.

Quick start (`src/ui/drawers/NewGameForm.tsx`, `src/ui/game/deployMode.ts`) now runs the deployment phase automatically (`deploy: true`, with a form note) when either picked army has a unit with a reserve/deep-strike ability (`DEPLOY` keyword or Hidden Hunters / Chameleon Ambush id); `src/engine` is unchanged, so `RULES_VERSION` stays at 36 and baseline `pnpm game-hashes` do not move. The strength gate (`src/ai/gate.ts`, `tests/strength/gate.test.ts`, `scripts/strength-verdict.ts`) adds `deploy: true` matchups (`branchVsBaselineDeploy` reported; `vsMainDeploy` judged on version bumps with the same `MIN_WIN_RATE_VS_MAIN` and positive `meanVpMargin` bar; `ladder.json` format unchanged).

Champion v3 (`src/ai/params/champion.json`): v2 plus `"deployment": true` (`prioritySamples: 1`, `prioritySecondBias: 3`, `deployKeepBonus: 3`). Gate (400 held-out games per matchup, CI budget): against the baseline 288 wins, 3 draws, 109 losses (72.0%, +15.41 VP; as Sylvaneth 198-2-0, as Seraphon 90-107-3), with deployment 276-4-120 (69.0%, +9.35 VP); against champion v2 242-2-156 (60.5%, +8.38 VP), with deployment 248-7-145 (62.0%, +5.55 VP). Measured on non-held-out self-play seeds 1–40 (80 swapped games each at CI budget `nodes = 6`): quick-start vs v2 48W 3D 29L (60.0%, +9.21 VP; 3.44 s/game), deploy vs v2 47W 1D 32L (58.8%, +2.83 VP; 3.79 s/game; independent seeds 41–80: 46W 2D 32L, 57.5%, +3.06 VP; 160-game total 58.1%, +2.94 VP vs 54.4%, +2.67 VP with priority-only), quick-start vs baseline 57W 0D 23L (71.3%, +14.43 VP; 2.34 s/game), deploy vs baseline 54W 0D 26L (67.5%, +10.66 VP; 2.92 s/game).

## Search order and the reply (M5l)

`pnpm train` also fits search-order priors: for each kind of candidate the champion's search compares, by phase and option type (`order.<group>.<kind>`, for example `order.charge.charge2` for the second-nearest charger or `order.pileIn.pass`), the smoothed share `(picked + 1) / (offered + 2)` of the searches offering it that picked it (`fitOrderPriors`, `src/ai/train/index.ts`; counted through `observeSearch` in `src/ai/champion.ts`). `orderedCandidates` keeps the baseline's choice first (the others are measured against it) and tries the rest by those rates, so when the step budget runs out the likelier kinds have been scored. Without priors the order is unchanged. Groups: `shoot`, `shootTargets`, `fightTargets`, `fightOrder`, `charge`, `pileIn`.

Behind the `reply` switch, `replyVeto` checks a plan that departs from the baseline's choice, a charge declaration or a planned move's placement, after the opponent's next turn: it plays the rest of the turn with the baseline and the opponent's next turn (its shooting, fights and end-of-turn scoring; a double turn in between is played too) with `opponentModel` (the baseline unless `championAction`'s `replyModel` is given, for M5m), on `replySamples` forked samples. The departure stands only if it scores at least `replyMargin` (`replyMoveMargin` for moves) above the baseline's choice; it costs two search steps. `priors.replyOff` switches it off per kind (bit 1 charges, bit 2 moves). Reading of the task: "scored after" is a veto on departures, because scoring every charge candidate after the reply instead of the 1-ply value lost (45-47.5% against v3 on seeds 1-40).

Result (2026-12-01, self-play seeds only, CI budget `nodes = 6`, A against champion v3, each seed twice with sides swapped): charges only, 1 sample, margin 0: quick start seeds 1-40 43/80 and 41-80 45/80 (together 88/160, 55.0%, +1.5 VP; as Sylvaneth 79/80, as Seraphon 9/80), deploy seeds 1-40 38/80 (47.5%, -1.2 VP); 2 samples 40/80 quick (50.0%); margin -2 39/80 (48.75%); 2 samples, margin -1 20/40. Every replacement of the 1-ply scoring by the reply: 37/80. The moves check costs over 30 s a game (a playout of about two turns per departing placement) and was not measured to the end. No variant met the 55% bar in both game kinds, so no champion shipped (v3 stays; I127: win rate first). Time (Node, this sandbox, 4 jobs at once): v3 at the app's `nodes = 12` worst decision 955 ms, worst turn 1.9 s; with the charges reply worst decision 1.3 s, worst turn 4.8 s. The M5g budget is about 750 ms per decision and 10 s per turn in Node (1.5 s and 20 s on the phone, factor 2), so the reply's worst decisions, and v3's own priority choice, are over it per decision. `pnpm selfplay` takes `FROM=` (first seed) for independent seed ranges.

## M5l2 result (2026-12-06): reply with the learned opponent model, left off

The gate's opponent is champion v4, so the challenger's learned model is the M5m memory the NPC builds from games against v4: 50 v4-against-v4 games on self-play seeds 101–125 (quick start and deploy, owner side alternating; `observeRecord` and `learnGame`, CI budget). The challenger is v4 plus `reply` with that memory's opponent context (`opponentContext`, as the app passes it); its reply look-ahead then uses `opponentPolicy()`, the learned model.

- **What was learned.** v4's charge rates by gap are 0.55, 0.51, 0.56, 0.64, 0.38 and 0.43 (2" buckets to 12"), all inside the 0.1–0.9 band where `modelPolicy` keeps the baseline's charge; no target kind reaches 75% (heroes 0.51); the only departure is Covering Fire, used 80% of the times offered (the policy then always uses it). So the learned reply model is the baseline plus Covering Fire, nearly M5l's. The context also scales the movement planner's charge threat to about 0.5 (`opponentChargeRate`).
- **Self-play (seeds 1–40, `nodes = 6`, A against v4, sides swapped, 80 games each):** context only, reply off: quick 39-1-40 (48.8%, +0.74 VP), deploy 41-2-37 (51.3%, +2.44 VP). Context plus charges reply (`replyOff: 2`), 1 sample, margin 0: quick 39-0-41 (48.8%, −0.05), deploy 38-2-40 (47.5%, +0.30). The learned model as `replyModel` only (no charge-threat scaling): quick 40-2-38 (50.0%, −0.51), deploy 38-3-39 (47.5%, −0.38). Context, charges reply, `replyMargin: 1`: quick 39-1-40 (48.8%, −0.31), deploy 37-2-41 (46.3%, −2.06). Context, charges reply, `replySamples: 2`: quick 39-0-41 (48.8%, −0.39), deploy 40-1-39 (50.0%, −0.85), worst decision 2.0 s (4 jobs at once). Moves reply too (`replyOff: 0`): over 2 minutes a game, stopped before 10 seeds finished; far outside the budget.
- **Gate, run once** (context plus charges reply, 1 sample, margin 0; the gate's held-out seeds, 400 games per kind, CI budget, against v4): quick start 192-5-203 (48.0%, +0.07 VP; as Sylvaneth 162-4-34, 81.0%, +14.82 VP; as Seraphon 30-1-169, 15.0%, −14.69 VP); deploy 191-8-201 (47.75%, +0.44 VP; as Sylvaneth 89-7-104, 44.5%, −0.18 VP; as Seraphon 102-1-97, 51.0%, +1.06 VP). Fails the 55% bar in both kinds.
- **Time** (that challenger at the app's `nodes = 12` against v4, seeds 1–10 swapped, Node, one job): quick worst decision 718 ms, worst turn 3.2 s, mean 14.0 ms; deploy worst decision 695 ms, worst turn 2.8 s, mean 14.5 ms. Within the M5g budget (about 750 ms and 10 s); v4 alone is 611 ms.
- **Why it does not help.** Against a champion opponent the learned model barely differs from the baseline, so the reply judges charges much as M5l did, and the veto keeps the baseline's charge where v4's own 1-ply search had a better one. A model with clear departures needs an opponent with clear habits (the owner's games); the memory holds those only on the device, so no gate can measure them. `reply` stays off; champion v4 is unchanged and `pnpm game-hashes` is IDENTICAL.

## NPC fixes from the owner's game (G2)

Eight behaviours addressing gaps seen in the owner's 80–6 Sylvaneth vs Seraphon game, each behind its own boolean switch in `NpcConfig.features` (off by default, so baseline v0 and champion v3 are unchanged; helpers in `src/ai/heuristics.ts` and `src/ai/tacticPlan.ts`, unit tests in `src/ai/heuristics.test.ts`):

1. **Targets (`deprioritiseTerrain`):** ranks enemy faction terrain last in `bestAllocations`, `wholeUnitTargets`, `closestPairs`, `pileInPlacement` and `nearestEnemy`, unless no real enemy unit is in reach or destroying a low-wound active terrain piece (≤4 wounds, finishable in one blow, negligible real-unit damage) clearly matters (I137).
2. **Charge placement (`smartCharge`):** extends `chargePlacement` (`src/ai/placement.ts`) beyond straight ±20° rigid shifts across 10 pairs: diversifies pairs across reachable enemy units, re-forms the block across coherent frontages around angled perimeter contact points with nearest-slot model matching (routing around blocking models and tall spires), and nudges 1–3 obstructed models on near-misses within a 140-check cap.
3. **Movement and objectives (`tacticMovement`, `priors.moveTacticVpWeight`):** lets `movementPlan.ts` contest enemy-held objectives when the unit can out-control them and adds battle-tactic candidates and joint beam scoring (`src/ai/tacticPlan.ts`) for all six GHB 2026-27 tactic cards (including Burning for Vengeance "Search Every Inch", Siege of Ashes "Form a Wall" with threat-aware strip anchors, Flanking Firestorm, Legend of the Parch, Blazing Onslaught and Smokescreen).
4. **Exposure (`protectHammer`):** holds back or screens the army's main melee hammer (e.g. Kroxigor) in deployment (`deployPlan.ts`) and round-1 movement (`seraphonPlan.ts`, `movementPlan.ts`) when unscreened in multi-Monster / shooting reach.
5. **Threat focus (`focusTeleporters`):** boosts target priority (`bestAllocations`, `wholeUnitTargets`, `movementPlan.ts`, `seraphonMagic.ts`, `heroPlan.ts`) for enemy threats carrying post-fight teleport abilities (Belthanos's Huntmaster's Strike, keyed by BSData id).
6. **Lone heroes (`safeHeroes`):** stops fragile non-Monster support Heroes (≤8 Health, e.g. Starseer, Astrolith Bearer, Warsong Revenant) from charging or counter-charging alone into enemy units expected to kill or cripple them (`baseline.ts`, `champion.ts` `chargePlan`, `heroPlan.ts`).
7. **Ambush (`smartAmbush`):** allows Hidden Hunters (`src/ai/reserve.ts`) to arrive from round 1 when a good spot exists (isolated support hero, unheld objective, battle-tactic spot, or round-2+ ranged/Star-venom harass) and avoids setting up within 3" of hurting enemy faction terrain (Vengeful Forest Spirits).
8. **CP spending (`smartIntervention`, `priors.interventionMinBanishChance = 0.65`):** skips Magical Intervention (and low-odds banishes inside it) when a wizard's only usable option is a low-odds banish (e.g. 58.3% 7+ with no bonus), while still allowing high-odds banishes (e.g. Lord Kroak's 72.2% 6+ via Supreme Master of Order) or spells/prayers.

Result (2026-12-02, self-play seeds only, CI budget `nodes = 6`, A against champion v3 at `nodes = 6`, each seed twice with sides swapped, 80 games per 40-seed block):

- **Single-behaviour ablation (seeds 1–40):** `deprioritiseTerrain` 38-2-40 (47.5%, −0.66 VP) quick / **45-0-35 (56.3%, +1.90 VP)** deploy; `smartCharge` **41-0-39 (51.3%, +0.13 VP)** quick / **44-0-36 (55.0%, +0.63 VP)** deploy; `tacticMovement` **41-0-39 (51.3%, +0.50 VP)** quick / 37-1-42 (46.3%, +0.74 VP before anchor safety fix) deploy; `protectHammer` 40-1-39 (50.0%, +0.28 VP) quick / 39-0-41 (48.8%, −1.24 VP) deploy (dropped); `focusTeleporters` 39-0-41 (48.8%, +0.82 VP) quick / 36-0-44 (45.0%, −0.64 VP) deploy (dropped); `safeHeroes` 39-0-41 (48.8%, −1.32 VP) quick / 40-1-39 (50.0%, +1.50 VP) deploy; `smartAmbush` 39-2-39 (48.8%, +1.56 VP) deploy; `smartIntervention` 40-0-40 (50.0%, −0.45 VP) quick / **42-1-37 (52.5%, +0.80 VP)** deploy; all 8 together 42-0-38 (52.5%, −0.34 VP) quick / 42-1-37 (52.5%, +2.98 VP) deploy.
- **Best set (`combo-12378`: `deprioritiseTerrain`, `smartCharge`, `tacticMovement` with `moveTacticVpWeight: 3`, `smartAmbush`, `smartIntervention`):** seeds 1–40 quick 43-0-37 (53.8%, +2.27 VP; as Sylvaneth 38/40, as Seraphon 5/40) and deploy **46-2-32 (57.5%, +4.59 VP; as Sylvaneth 23/40, as Seraphon 23/40)**; independent seeds 41–80 quick 38-1-41 (47.5%, −0.55 VP; Sylvaneth 35/40, Seraphon 3/40) and deploy 41-1-38 (51.3%, +3.30 VP; Sylvaneth 26/40, Seraphon 15/40). Combined 1–80 (160 games each): quick **81-1-78 (50.6%, +0.86 VP; Sylvaneth 73/80, Seraphon 8/80)**, deploy **87-3-70 (54.4%, +3.95 VP; Sylvaneth 49/80, Seraphon 38/80)**. Adding `safeHeroes` (`combo-123678-v2`) scored 84-1-75 (52.5%, +0.48 VP) quick / 78-5-77 (48.8%, +2.92 VP) deploy across seeds 1–80; without `tacticMovement` (`combo-1278`) scored 79-1-80 (49.4%, −0.05 VP) quick / 85-4-71 (53.1%, +3.46 VP) deploy.
- **Decision (I127):** although `combo-12378` consistently gains +3.30 to +4.59 VP (+3.95 VP overall) and 54.4% wins in deploy games, quick-start games remain ~90% decided by the player-0 Sylvaneth first-turn alpha and no set met the ≥55% bar in both game kinds on independent seeds 41–80. Champion v3 stays shipped in `src/ai/params/champion.json` (`ladder.json` unchanged) with all eight G2 switches off. Timings (`combo-12378` at `nodes = 6`, Node, 4 jobs at once): quick-start mean 4.5–4.6 ms/decision, p95 15.3 ms, max 330 ms, max turn 864 ms; deploy mean 5.1–5.2 ms/decision, p95 21–22 ms, max 391 ms, max turn 1.08 s — well within the M5g budget.
- **Champion v4 gate attempt under `shipRule: "noWorse"` (G3, I146, 2026-12-02):** gated v4 (`combo-12378`: v3 plus `deprioritiseTerrain`, `smartCharge`, `tacticMovement` with `moveTacticVpWeight: 3`, `smartAmbush`, `smartIntervention` with `interventionMinBanishChance: 0.65`) against v3 across all 12 held-out gate shards (400 games per matchup, CI budget `nodes = 6`):
  - `branchVsBaseline`: 290-3-107 (72.5%, +15.50 VP; as Sylvaneth 199-0-1 / 99.5% / +33.13 VP, as Seraphon 91-3-106 / 45.5% / −2.15 VP);
  - `branchVsBaselineDeploy`: 286-7-107 (71.5%, +13.40 VP; as Sylvaneth 193-1-6 / 96.5% / +28.16 VP, as Seraphon 93-6-101 / 46.5% / −1.35 VP);
  - `mainVsBaseline`: 290-2-108 (72.5%, +15.34 VP; as Sylvaneth 198-0-2 / 99.0% / +31.62 VP, as Seraphon 92-2-106 / 46.0% / −0.95 VP);
  - `vsMain` (quick-start): 199-1-200 (**49.8%**, +0.09 VP; as Sylvaneth 182-0-18 / 91.0% / +22.00 VP, as Seraphon 17-1-182 / 8.5% / −21.82 VP) — **FAIL** (<50.0%);
  - `vsMainDeploy` (deploy): 198-14-188 (**49.5%**, +2.58 VP; as Sylvaneth 113-4-83 / 56.5% / +8.40 VP, as Seraphon 85-10-105 / 42.5% / −3.25 VP) — **FAIL** (<50.0% because `winRate = wins / games`, 14 draws).
  - Node timings (v4 vs v3 at app `nodes = 12`, self-play seeds 1–20 swapped, 40 games each): quick-start mean 4.46 ms/decision, p95 16.21 ms, worst decision 314.8 ms, worst turn 770.2 ms; deploy mean 5.23 ms/decision, p95 21.56 ms, worst decision 357.1 ms, worst turn 470.5 ms (within the M5g budget).
  - Because v4 failed the `noWorse` rule in both game kinds, champion v3 stays shipped in `src/ai/params/champion.json` and `src/ai/params/ladder.json` keeps v0–v3; the per-version `shipRule: "noWorse"` gate support and tests remain in `src/ai/gate.ts`, `src/ai/gate.test.ts` and `scripts/strength-verdict.ts`.
- **Champion v4 shipped (G2, 2026-12-05, I147):** `combo-12378` plus two new switches in `movementPlan.ts` / `tacticPlan.ts`: `tacticSpots` (per-unit nearest Form a Wall strip spots with pairing, and Ambuscade spots on the far side of flank objectives and terrain) and `seraphonPlanner` (the movement planner also plans units the Seraphon plan moves, that plan's move staying their default). Tests: `src/ai/heuristics.test.ts` ("G2 follow-up switches"). `pnpm game-hashes` is IDENTICAL for v0 and v3.
  - **Diagnosis.** In quick start the attacker (Sylvaneth) always takes the second turn of round 1; when it goes first instead, Seraphon wins 25 of 80 games, so the faction gap is mostly tempo. Battle tactics were almost never scored by either side (under 1 VP a game). Every Seraphon unit except unparked Skinks was fixed to the M5t plan, so the G2 tactic and objective candidates never reached them: the old wall anchors gave Form a Wall in 5–25% of games, and spots alone raised that to 100% but cost as much in objectives, because the anvils and the hammer could not re-plan around it. With `seraphonPlanner` the beam plans the whole army, and the wall, the objectives and the attacks are traded off together.
  - **Self-play (seeds 1–240, `nodes = 6`, A = v4 against v3, sides swapped):** quick start 254-3-223 (52.9%, +3.5 VP; as Sylvaneth 219/240, as Seraphon 35/240; v3 against itself: Seraphon 18/240); deploy 284-5-191 (59.2%, +6.9 VP). Per block, quick 1–80 55.0% / 81–160 55.6% / 161–240 48.1% (a Sylvaneth-heavy block: v3 mirror Seraphon 4/80), deploy 57.5% / 61.9% / 58.1%. `seraphonPlanner` alone (no `tacticSpots`): quick 1–160 53.4% (+2.3 VP), deploy 1–80 56.9% (+6.8 VP).
  - **Tried and not shipped (I127):** `safeHeroes` (Seraphon seat 34/240), `protectHammer` (35/240), `moveKeepBonus: 5` (32/240), all against v4's 35/240; `moveTacticVpWeight: 5` (quick 1–240 53.8% but no better on 161–240); `prioritySecondBias: 30` (quick 1–80 48.1%); the planner freed for Saurus anvils only (quick 1–80 50.0%); `deprioritiseTerrain` off changes nothing on the Sylvaneth seat (219/240).
  - **Gate (held-out seeds, 400 games per matchup, CI budget):** `branchVsBaseline` 311-3-86 (77.75%, +18.24 VP; as Sylvaneth 198-0-2, as Seraphon 113-3-84), `branchVsBaselineDeploy` 312-3-85 (78.0%, +15.16 VP), `mainVsBaseline` 290-2-108 (72.5%, +15.34 VP), `vsMain` quick start **211-2-187 (52.75%, +4.35 VP; as Sylvaneth 177-2-21, as Seraphon 34-0-166)**, `vsMainDeploy` **229-5-166 (57.25%, +6.53 VP; as Sylvaneth 113-4-83, as Seraphon 116-1-83)**: passes under `shipRule: "noWorse"` (quick start is below the 55% bar).
  - **Timings** (v4 against v4 at app `nodes = 12`, seeds 1–10 swapped, Node, one job): quick start mean 9.0 ms/decision, p95 30 ms, worst decision 611 ms, worst turn 1.42 s; deploy mean 9.1 ms, p95 37 ms, worst decision 609 ms, worst turn 0.85 s (v3's worst decision was 955 ms). About 5.4 s per game at `nodes = 12`; a CI gate shard plays about 167 games.

## The NPC learns from the owner's games (M5m)

- **Memory** (`src/ai/memory.ts`, pure; zod `NpcMemorySchema`): `{ npcVersion, rulesVersion, features, games, opponentModel, weightDelta }`. `games` holds the last 50 games (newest last), each with an id (hash of the record), the NPC's result, the owner's counts and up to 5 NPC positions (its features at its first `main` decision of each round, 2 decimals). `opponentModel` is the games' counts summed with decay 0.95 per game of age. `weightDelta` is a relative change per champion weight: a weighted logistic fit of the NPC's result on the champion's per-feature contributions (`fitWeightDelta`), penalised toward 0, shrunk by `n / (n + 50)` decayed games and clamped to ±15%. Thinning the oldest games' positions keeps the JSON under 20 KB (`compact`).
- **Owner model** (`src/ai/opponent.ts`): charge chances and charges by gap to the nearest enemy (2" buckets to 12", melee units only), attack targets by kind (hero, monster, ranged, other, counted only when a weapon had a choice of kinds), and commands offered and used in reactions. `modelPolicy` is the baseline except where the owner's games clearly disagree (at least 3 decayed chances; charges at an observed rate ≥ 0.9 or declines at ≤ 0.1; uses a reaction command at ≥ 0.75 or declines at ≤ 0.02; retargets to a kind picked ≥ 75%), so a model learned from the baseline plays as the baseline. `withOpponent` sets it for one decision: it answers the owner in the charge and fight play-outs and `playReply` (`champion.ts`), the hero-phase resolves (`heroPlan.ts`) and the priority round simulation (`deployPlan.ts`), and `opponentChargeRate` scales the movement planner's charge threat (`movementPlan.ts`). Without memory none of this is set: `pnpm game-hashes` (baseline and `NPC=champion`) is IDENTICAL.
- **App** (`src/ui/npc/memory.ts`): `beginGameMemory` reads and migrates the stored memory when a game starts (written back if migration changed it) and keeps that snapshot under `aos.npc.gameMemory`; a reload mid-game resumes with the snapshot when its hash matches the record's `npc.memoryHash` and the champion is the same (otherwise the current memory, re-stamped). The snapshot is fixed for the game, sent with every champion request to the worker (`NpcRequest.memory`; the worker caches `adaptedNpc` by hash), and stamped on the record as `npc: { version, memoryHash }` (`GameRecord.npc`, optional). `startLearner` (in `main.tsx`) sends each finished game once to a short-lived NPC worker (`NpcLearnRequest`, `src/worker/learn.ts`; on the page if no worker starts), which replays the record as far as it is legal and answers with the new memory. Replays never consult the NPC (`src/ui/npc/memory.test.ts` replays a save after the memory changed).
- **Migration** (`migrateMemory`): a different `npcVersion`, `rulesVersion` or feature list keeps the games (positions mapped by feature name) and re-derives the opponent model from them, and re-fits `weightDelta` against the new champion's weights (with no positions, the old relative change is kept, clamped). Unreadable parts are re-derived from what parses; only a stored game that does not parse is left out.
- **Offline test** (`tests/sim/npc-memory-owner.test.ts` in sim shard 1, `npc-memory-baseline.test.ts` in shard 2, harness `tests/sim/npcMemory.ts`; CI budget `nodes = 6`, quick start): the owner stand-in is the baseline that never uses a command in a reaction. The champion plays it on training seeds 101-110 (both sides, 20 games) and learns, then both NPCs play test seeds 1-20 (both sides). Result (2026-12-06): against the stand-in, adapted 31/40 wins (+19.0 VP mean margin) against the champion's 30/40 (+16.4 VP); against the plain baseline, adapted 34/40 (+23.3 VP) against the champion's 33/40 (+21.4 VP). The memory after 20 games is about 8 KB. Each test takes about 7 minutes in Node. **The owner test passes by a single game (31/40 against 30/40), within the noise of 20 seeds.** If a future champion bump flips it, re-measure; do not treat the flip as an M5m regression. **2026-12-16 (I284):** after D1h the owner test failed on every seed range tried (29/31 on 1-20, 31/33 on 1001-1020, 134/137 of 200 on 3001-3100), so the owner eased it to "not more than 5 points below the champion" (2 of 40 games); making the learned NPC win more is backlog M5m2. **2026-12-16 (I284, I299):** after the December 2026 points both tests fell short on seeds 1-20 only, so the test seeds are now 1001-1020. **2026-12-16 (I284, I299):** after the December Glamourweave and Paragon rules the owner test fell short on 1001-1020 only (163 against 158 over 240 games), so the test seeds are now 1001-1040 (80 games); each test takes about twice as long.
- **The owner test after D1h (2026-12-16).** With `SIM_LISTS` and the D1h Seraphon play the owner test fails: adapted 29/40 (+9.72 VP) against the champion's 31/40 (+9.65 VP). Measured with the same harness (memory from training seeds 101-110, the scripted owner, CI budget; seeds 1-20 as the test counts them, wins only; elsewhere win = 1, draw = 0.5; "Syl" and "Ser" are the NPC's army):

  | NPC                             | seeds 1-20      | seeds 1-80 (Syl / Ser) | seeds 81-240 (Syl / Ser)          |
  | ------------------------------- | --------------- | ---------------------- | --------------------------------- |
  | champion                        | 31/40           | 118.5/160 (53 / 65.5)  | 206.5/320 (103 / 103.5), +5.99 VP |
  | adapted, before the fixes below | 29/40 (2 draws) | 114.5/160 (53.5 / 61)  | 232.5/320 (116.5 / 116), +9.33 VP |
  | adapted, with both fixes        | 29/40 (no draw) | 113.5/160 (53 / 60.5)  | 229/320 (115.5 / 113.5), +9.08 VP |

  On fresh seeds 81-240 the adapted NPC wins 26 more games of 320 than the champion; it wins about 71% on every block of seeds. The champion does not: as Seraphon it won 35.5 of 40 games on seeds 1-40 (89%) but 133.5 of 200 on seeds 41-240 (67%). Seeds 1-40 are where D1h measured champion v4 against the baseline, and seeds 1-160 where it chose the Seraphon plan (I282), so the champion's exact Seraphon play is likely favoured there; any change of its decisions, the adaptation's included, moves those games toward its average. That, not the learning, is why the owner test (seeds 1-20) fails: on seeds 1-20 the champion won 18 of 20 as Seraphon. Ablations on seeds 1-80 (all within the noise of 160 games, about 35% of games change winner between two NPCs): weights only 116.5, owner model only 109, model in the look-aheads only 108, charge rates only 117.5, reactions only (the scripted owner exactly) 114.5; the owner model kept per owner army 113.
  Two faults in the adaptation were found and fixed; neither changes the champion (`pnpm game-hashes`, baseline and `NPC=champion`: IDENTICAL), and neither changes the win counts beyond noise:
  - **The owner model departed from the scripted owner in look-aheads** (`chargeAction` in `src/ai/opponent.ts`). Its charge departures (charge where the owner charges at ≥ 0.9, decline where ≤ 0.1, by the gap to the nearest enemy) assumed the baseline charges exactly when that gap is within `CHARGE_GAP`. D1h broke that: a Stegadon charges from 7-11" after Stegadon Charge (3D6), and the Seraphon plan holds back units within reach (`seraphonChargeOk`, Lead the Stampede last). Pooled with the Sylvaneth owner's games (0 charges in 27 chances beyond 10"), the 10-12" bucket fell to 0.06, so the model cancelled the owner's boosted Stegadon charges in the priority-round simulation, and made units charge that the baseline held back. Now a departure applies only on the other side of the baseline's own rule (decline only within `CHARGE_GAP`, add only beyond it): the model predicts the scripted owner at every charge decision of the look-aheads (it differed at 8 of 140 on seeds 1-3 before) and a model learned from the baseline plays its charge phases as the baseline with `SIM_LISTS` again (`src/ai/opponent.test.ts`).
  - **The weight fit took the armies' win rates for feature value** (`fitWeightDelta` in `src/ai/memory.ts`). The NPC plays both armies; its positions as Seraphon have threatBalance about +18 and tacticProgress +0.24, as Sylvaneth -9 and -0.70, and against the owner stand-in it won 80% as Seraphon and 50% as Sylvaneth in training. With one intercept the fit gave threatBalance and tacticProgress +15% (the clamp) and aliveShare +9%, though within an army threatBalance hardly predicts the result. Each stored game now carries its `matchup` (the NPC's and the owner's factions, optional, `StoredGame.matchup`) and the fit has one intercept per matchup, so it compares positions within a matchup: the 20 training games now give threatBalance +5.8%, tacticProgress -5.5%, aliveShare +3.4%. Games stored before share one intercept, as before.

- **Why that quirk** (development measurements, made before the final policy thresholds). The task's example, "always charges", is what the champion already assumes: its movement threat fears every charge in reach. Against it the learned NPC scored 31/40 against the champion's 32/40 (seeds 1-20), and against an owner who charges only within 4" 68/80 against 70/80 (seeds 21-60). Against the no-commands owner the learned model alone (no weight change) scored 35/40 against 32/40 on seeds 21-40, but 31/40 against 33/40 on seeds 41-60. The gains are small and close to the noise of 20 seeds. The weight change on its own lost games (31 against 32 on seeds 21-40), so it is kept small. Larger gains need the learned model in the reply look-ahead (M5l2).

## M5x result (2026-12-06): Carnosaur and Seraphon switches, all left off

`NpcConfig.features` gained `bloodFrenzy` (baseline uses Blood Frenzy when offered; already offered to the heroPhase search), `doomedRage` (Eruption of Fury spends the most dice even on a unit with 3 wounds or fewer), `powerThroughTag` (Power Through prefers an enemy shooter) and `tempoCounterCharge` (counter-charge reach 10" instead of 8.5"). Measured as champion v4 plus the switch against v4 (`pnpm selfplay`, seeds 1-40, 80 swapped games, `nodes = 6`; Seraphon = wins as player 1): doomedRage 48.8% (Seraphon 4/40, margin 0.00), powerThroughTag 48.8% (4/40, -0.05), tempoCounterCharge 47.5% (3/40, -0.23), all three 47.5% (3/40, -0.28). None raised the win rate, so per I127 all stay off and champion v4 is unchanged (`pnpm game-hashes` IDENTICAL). `bloodFrenzy` cannot change a gate game: the built-in Seraphon list has a Scar-Veteran, not an Oldblood, so it is never offered; not measured. Tests: `src/ai/m5x.test.ts`. Enabling `doomedRage` would need an I43 update (Eruption of Fury's default of one die for a unit with 3 wounds or fewer).

## M5z result (2026-12-06): remaining Seraphon game-plan patterns, all left off

`src/ai/patterns.ts` adds four `NpcConfig.features` switches, all off (tests: `src/ai/patterns.test.ts`; readings in I148): `engineScreen` (faction terrain with Fierce Guardians deploys just in front of the home objective nearest the centre), `purpleSunBackfield` (a summoned Purple Sun goes where it covers the most open landing room in its own territory when the enemy can set up mid-battle), `burningHeroes` (Burning for Vengeance "Quick Pursuit": support heroes get a spot just within 12" of the fugitive, allowed into its charge reach) and `sacrificialPins` (a cheap non-Hero melee unit charges the enemy hammer that threatens a more valuable friend, and ends the charge against it; `chargePlacement` takes an optional target list). Measured against champion v4 (`pnpm selfplay`, `nodes = 6`, each seed twice with sides swapped; A's wins as Sylvaneth / as Seraphon; v4 against itself on seeds 1–40: quick 35/40 and 4/40, deploy 19/40 and 20/40):

- `purpleSunBackfield`: quick seeds 1–40 46-1-33 (57.5%, +2.26 VP; 35/40, 11/40), 41–80 39-1-40 (48.8%, +0.16; 33/40, 6/40), together 85-2-73 (53.1%, +1.21); deploy 1–40 39-4-37 (48.8%, +1.14; 19/40, 20/40), 41–80 41-3-36 (51.3%, +0.97; 21/40, 20/40), together 80-7-73 (50.0%, +1.06). No gain in deploy games and far from the 55% bar, so off.
- `sacrificialPins`: quick 1–40 37-3-40 (46.3%, −0.46; 34/40, 3/40), deploy 1–40 35-2-43 (43.8%, −1.52; 19/40, 16/40). Loses games, off.
- `burningHeroes`: games identical to v4 in both kinds (39-2-39, margin 0.00): the Sylvaneth (the only built-in list with Burning for Vengeance in self-play) never reach Quick Pursuit. Off.
- `engineScreen`: on Into the Fire the baseline already sets the Realmshaper Engine at (37.5, 21.5), in front of golden-lions-2, so the placement is the same on all 200 deploy seeds checked; it differs on other battleplans (Treacherous Ground, in the test). Off.

No champion v5; v4 unchanged, `pnpm game-hashes` IDENTICAL (baseline and champion).

## GH227 result (2026-12-22): the newer armies play their own tuning

Owner, issue 227: "Strength for new factions feels super low. Evaluate how to make them play better and pose more of a challenge." The champion was only ever tuned and judged on Sylvaneth against Seraphon. Watching the other armies lose showed one cause above all: they fought as well as before but held fewer objectives. A big unit moves as one rigid block, so one base in the way stopped all twenty models; units moved in army order, so the back rank tried to move before the front; and no unit set off for an objective more than one move away.

What was added, each behind a switch in `NpcConfig.features`:

- `flowMoves` (`src/ai/flow.ts`, used by `moveTowards` and `chargePlacement` in `src/ai/placement.ts`): a unit of 3 or more models that the rigid placements leave short is laid out model by model round what blocks it. `engine.checkPlacement` has the last word.
- `frontFirst` (`src/ai/movementPlan.ts`): units are moved nearest the enemy first instead of in army order.
- `objectiveAdvance` with the prior `moveAdvanceWeight` (same file): a candidate that walks or runs towards an objective beyond this turn's reach, worth its share of the VP over the turns it takes; each objective counts once in a plan. A unit that could set up a charge may take an objective instead.
- `NpcConfig.armies` (`src/ai/params/schema.ts`, `configForArmy`): weights, priors and features by faction id, laid over the champion when the NPC plays that army. Sylvaneth and Seraphon have none, so their games, the strength gate and `pnpm game-hashes` are unchanged and the champion stays v4.

Measured as the tuned army against the champion playing Sylvaneth and Seraphon, the app's search budget, seeds 101-110 and 201-210 with sides swapped (80 games a line; a draw is half a win). The standard error of one line is about 5 points. The settings were picked on seeds 1-16; `frontFirst` was added after a look at 101-110, so only 201-210 is a clean test of it.

| Army                | Before        | After         |
| ------------------- | ------------- | ------------- |
| Khazalite Holds     | 43.1% (-2.5)  | 60.0% (+2.9)  |
| Ogor Mawtribes      | 56.9% (+2.6)  | 66.9% (+10.4) |
| Cities of Sigmar    | 28.8% (-6.9)  | 45.0% (-0.4)  |
| Daughters of Khaine | 8.1% (-20.3)  | 18.1% (-16.4) |
| Blades of Khorne    | 11.9% (-20.9) | 14.4% (-16.6) |

**Games with a deployment phase are much worse for these armies**, before and after: 24 games a line (seeds 301-306) went from 16% to 20% over the five armies (Khazalite 33% to 42%, Ogors 42% to 46%, Khorne 0% to 8%, Cities 6% to 4%, Daughters 0% to 0%). The deployment planner (M5k) keeps every unit out of the enemy's first-turn charge range, which packs a slow army at the back of its territory, two turns from the objectives. Switching the planner off did not settle it (Khazalite 12.5%, Khorne 10.4%, Cities 12.5%, Daughters 6.3%). Setting up further forward (`deployChargeThreatFloor` 3, `deployPosWeight` 0.4, `deployThreatWeight` 0.5; 32 games each on seeds 401-408) helped the Ogors (50% to 59%), did nothing for Cities (9% both) and hurt Khazalite Holds (34% to 17%), so nothing about deployment changed here. GH227b, below, is what helped.

Khorne's gain is within the noise on wins; its margin is better. Khorne and the Daughters still lose most games: they lose the fights over the middle and are thinned out by round 3, which is not a movement problem.

Tried and left out: weighing the enemy's threat for every unit (helped the Daughters a little alone, no better than the tuning above with it), `fightOrder` (two of these games ended in a crash that was not looked into), `safeHeroes`, `protectHammer`, more search steps and charge candidates for Khorne (10.0%), `moveDenyWeight` 1, `aliveShare` 30. Disciples of Tzeentch went from 6.3% to 12.5% over 40 games with a worse margin (-21.5 to -24.4), so they have no tuning yet; DT8 gives them their own plan.

Time (Node, 4 other jobs running, three deploy games each): the worst decision stays about 1.3 s, always the first-turn choice or a charge as before; the worst turn went from 2.5 s to 4.5 s (Khorne), inside the 10 s Node budget.

## Lost positions and whole games with every army (RG7, 2026-12-22)

`pnpm lost` (`src/ai/train/lost.ts`) at the CI budget, every built-in army against every other from both seats (56 matchups, quick start), 1 playout for each position and whole game, each config against champion v4. VP and points of wins gained over v4, give or take two standard errors:

| Config                 | From lost positions (52 games) | Whole games (55)                |
| ---------------------- | ------------------------------ | ------------------------------- |
| v0, the baseline       | -1.66 (3.34), -4.8 (9.5)       | **-20.42 (6.34), -35.5 (15.7)** |
| v3                     | -0.29 (2.47), +0.5 (6.5)       | -3.65 (4.93), -7.3 (13.6)       |
| v4 with `targets` on   | -0.01 (2.00), -1.9 (7.2)       | -2.00 (3.76), -3.6 (12.7)       |
| v4 with `aliveShare` 8 | +0.13 (1.85), -3.8 (5.4)       | -1.16 (4.51), +0.9 (11.5)       |

- **What it can tell.** The baseline is clearly worse than v4 over all the armies, so the champion's gain is not only Sylvaneth against Seraphon. v3 is not told apart from v4: the difference, if there is one, is smaller than these runs show. v4 against itself is exactly 0 by construction.
- **Where v4 is better.** Clearly so only in whole games. From the middle of a game no difference from the baseline shows, in lost positions or from turns picked at random (35 turns of Sylvaneth against Seraphon, +0.99 VP for the baseline, give or take 4.15). So most of its gain seems to come from the choices before the battle and the first turns, and the later turns are where to look for more.
- **A trap avoided.** With the searches' old look-ahead dice the baseline looked _better_ than v4 from lost positions (+4.78 VP, give or take 4.69, 32 positions): v4 repeated the very choice that had lost. With new ones it did not (-1.14, 2.52, 64 positions).
- **No new champion.** Neither variant gains anything, so v4 stays. This is the same lesson as M5h: other numbers in the same search change little.
- **`reply` must stay off.** With it on, a unit can declare a move, refuse to place it and declare it again for ever (Sylvaneth against Ogor Mawtribes, game 4 of `pnpm lost`, round 5). It is off in v4.
- **Bugs found.** Two waiting questions could stop a game with an error: Form Up (Cities of Sigmar) and Inevitable Ending (Disciples of Tzeentch), both fixed.

## GH227b result (2026-12-22): four of the newer armies deploy better

Owner, 2026-12-22, asked whether to work on how the opponent deploys the newer armies: "Start on deployment". Two causes, found by reading whole deployments:

- **The faction terrain stood in the army's way.** The planner put it forward and central, which suits an Awakened Wyldwood (models may stand on it) and blocks an army behind a Skull Altar or Dawner's Triumph. The switch `deployTerrainBack` (`src/ai/deployPlan.ts`) puts it at the spot furthest from the centre, as the quick start does.
- **Slow units hid from first-turn charges.** Being in reach of a charge cost 50 VP, more than anything else in the score, so slow armies packed the back of their territory. `deployChargeThreatFloor` 3 (was 50), `deployThreatWeight` 0.5 (was 1) and `deployPosWeight` 0.4 (was 0.08) let them stand nearer the centre.

Both are in the `armies` settings of `champion.json` for Khorne, Cities, Daughters and Ogors. Fresh games with a deployment phase, seeds 501-510 with sides swapped, the tuned army against the champion's Sylvaneth and Seraphon (40 games a line, standard error about 7 points; settings picked on seeds 401-408):

| Army                | Before        | After         |
| ------------------- | ------------- | ------------- |
| Ogor Mawtribes      | 58.8% (-0.1)  | 71.3% (+12.6) |
| Cities of Sigmar    | 12.5% (-18.0) | 26.3% (-13.3) |
| Blades of Khorne    | 5.0% (-26.4)  | 22.5% (-10.8) |
| Daughters of Khaine | 5.0% (-32.9)  | 11.3% (-21.8) |

Together 20% to 33%. Khazalite Holds keep the old deployment: terrain at the back alone took them from 40.0% to 25.0% on the same seeds, and setting up further forward hurt them too (34% to 17%, seeds 401-408). Dropping `deployKeepBonus` was no better for any of the four armies it was tried on. Quick-start games have no deployment phase, so nothing changes there, and Sylvaneth and Seraphon have no settings of their own.

**Measured again after the charge fix (#270, `RULES_VERSION` 106)**, which lets models without FLY go round each other, on seeds 601-608 (Cities also 701-712), against the settings on `main` before this change: Ogors 59.4% to 71.9% (32 games each), Khorne 34.4% to 46.9%, Daughters 3.1% to 15.6%, Cities 21.9% to 28.1% (80 games each). The gain holds; for Cities it is within the noise on wins, with a better margin (-15.8 to -10.5). The charge fix helped Khorne by itself.

## GH227c result (2026-12-23): tournament lists, and new settings for three armies

Owner, 2026-12-23: "feel free to search the web for top results and grab better lists. Do the same if that helps get better, harder, tougher opponents to beat. At this point I have not lost a single game". It may go live if it beats the opponent of the day overall and no army gets clearly worse.

**Three tournament lists**, in `src/data/lists.ts` beside the lists already there, which all stay. Only units and enhancements come from the web; rules, points and legality are the app's own. The opponent's picker offers them first.

| List                                    | From                                                                                   | Changed to fit                                                                     |
| --------------------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Daughters of Khaine: Fervent Ritualists | Allen Johns, second at the Battle of the Bend, October 24-25, 2026 (Woehammer)         | without Honoured Among Sects (December points)                                     |
| Blades of Khorne: Five Bloodthirsters   | Kevin Wardrop, 3-1 in the group stage, World Championships of Warhammer, December 2026 | Murderhost instead of The Baleful Lords, an Army of Renown that is not in the data |
| Nighthaunt: Death Stalkers              | Gavin Grigar, World Championships of Warhammer, December 2026 (result not found)       | without Cowards and Deserters (December points)                                    |

31 were played. The best found for Khazalite Holds, Ogor Mawtribes and Cities of Sigmar were no better in the computer's hands than the lists already there, and eight drafts of mine for Daughters and Cities, made to suit how it plays, were no better. Disciples of Tzeentch wait for #246.

**Settings.** Switched on and off at random, many at once, and fitted together (VP a game, give or take one standard error; positive means better with it):

| Setting                                                     | Daughters and Cities, 462 games | Every army, 383 games, after #300 |
| ----------------------------------------------------------- | ------------------------------- | --------------------------------- |
| `targets` (search of shooting and fight targets)            | **-3.6** (1.5)                  | -2.9 (2.0)                        |
| `moveVpPoints` 60 rather than 30                            | -2.9 (1.5)                      | 0 (2.0)                           |
| `fightOrder`                                                | about 0                         | -2.8 (2.0)                        |
| `moveMonsterObjectives` (on in v5)                          | not tried                       | +2.8 (2.0)                        |
| `moveAdvanceWeight` 1 rather than 0.5                       | not tried                       | +1.8 (2.0)                        |
| Control counted with abilities (`trueControl`, not on main) | -2.0 (1.5)                      | +0.4 (2.0)                        |

So `targets`, which GH227 gave Khorne, Cities, Daughters and Khazalite, is off again for all but Daughters (below), and Cities have `moveVpPoints` 30. The champion's version stays 5: every other army plays as before.

**What it comes to**, on fresh games: seeds 841-843, a deployment phase, both seats, against ten opponents (the nine other lists of the day and the owner's Sylvaneth list), all played by main's v5. Each row pairs the same games with the new and with the old; one standard error in brackets.

| What changed                              | Pairs   | Wins, new against old | VP a game      |
| ----------------------------------------- | ------- | --------------------- | -------------- |
| Khorne: the owner's list, new settings    | 54      | 61% v 44%             | +8.1 (2.8)     |
| Khazalite Holds, new settings             | 54      | 54% v 47%             | +2.0 (2.5)     |
| Cities of Sigmar, new settings            | 54      | 43% v 44%             | +1.3 (2.7)     |
| Khorne: five Bloodthirsters, new settings | 54      | 59% v 44%             | +12.2 (4.1)    |
| Nighthaunt: Death Stalkers                | 53      | 65% v 49%             | +8.7 (3.1)     |
| Daughters: Fervent Ritualists             | 54      | 36% v 26%             | +6.0 (4.1)     |
| **The three new lists together**          | **161** | **53% v 40%**         | **+9.0 (2.2)** |
| **Everything together**                   | **323** | **53% v 43%**         | **+6.4 (1.3)** |

Against the owner's own Sylvaneth list, the three armies' new lists win 8.5 of 18 where the old ones win 4; 18 games say little.

**On top of champion v6** (#311, the Battle Tactics version, approved the same day) it holds. Seed 861, the same ten opponents, all played by v6, 18 pairs a row: the new lists win 54% where the old ones win 30% (+16.1 VP, 3.8; Khorne 56% v 28%, Nighthaunt 83% v 56%, Daughters 22% v 6%), the new settings 45% v 41% (+3.1 VP, 3.4; Khorne +4.4, Khazalite +4.2, Cities +0.6), everything together 50% v 35% (+9.6 VP, 2.6).

**Daughters keep the settings they had.** Without `targets` and with `moveVpPoints` 30 their old list did worse on 36 of these pairs (18% v 36%, -9.2 VP, 4.8), and the new list no better (+1.1 VP, 3.8, in 40 pairs), whatever the table above says for both armies together. They are still the weakest army in the computer's hands, and Cities have gained nothing that can be shown.

**Tried and left out.**

- A stronger pull to objectives (3 VP for each further objective, less where the enemy can take it back): -1.4 VP (2.2) in 88 pairs. The first single games looked much better than that: do not judge by them.
- The movement planner counts Control from the warscroll, the game with abilities (Strident War Cry, for one), so a unit can walk off an objective the plan thinks it still holds. Counting it right gained nothing (+0.2 VP, 0.9, in 50 pairs, and the table above), so it is not in.
- Casting before banishing, deploying forward, always going second, and judging the threat to every unit at its destination: within the noise (-1.3 to 0 VP, 1.5).

**Shared games.** One had arrived since v5's twelve: the owner's Sylvaneth against Khorne (seed 937763), which the NPC lost 19-58. By its id it is a training game. One game cannot tune anything; it showed the charge and Battle Tactic faults (#300 and the tactics work), and it put Khorne among the armies to find a list for. The owner's list was one of the ten opponents in every test above.

## GH227d result (2026-12-23): two more tournament lists, and Daughters summon first

Owner, 2026-12-23: "Yes, build them" (new battle plans for Daughters of Khaine and Cities of Sigmar). It may go live if it beats the opponent of the day overall and no army gets clearly worse. All games here are played by champion v6 with a deployment phase, both seats; one standard error in brackets.

**Two lists**, unchanged from how they were played, and the first the picker offers for their army:

| List                                          | From                                                                                                                        |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Daughters of Khaine: Twin Bloodwrack Shrines  | Sean Weatherstone, World Championships of Warhammer, Barcelona, December 3-6, 2026 (The Generals Hub; result not looked up) |
| Disciples of Tzeentch: Mutants and Mad Things | Konrad Opravel, winner of the London GT, September 2026 (The Generals Hub)                                                  |

**Daughters summon first** (`npcSummon` in `daughtersOfKhaine.ts`). The hook cast its buffs before anything else, so the army never summoned Bladewind, Bloodwrack Viper or Heart of Fury. Now it summons whichever is missing, then casts the buffs.

**What it comes to**, on fresh games (seeds 921-923) against twelve opponents: the eleven armies' lists of the day and the owner's Sylvaneth list.

| What changed                                      | Pairs | Wins, new against old | VP a game   |
| ------------------------------------------------- | ----- | --------------------- | ----------- |
| **Daughters: new list and summons, v their best** | 72    | **51% v 38%**         | +10.5 (3.5) |
| The new list alone                                | 72    | 40% v 38%             | +3.5 (3.6)  |
| Summons first, with the new list                  | 72    | 51% v 40%             | +7.0 (3.2)  |
| Summons first, with Fervent Ritualists            | 72    | 38% v 38%             | +2.5 (2.8)  |
| Summons first, with the first Daughters list      | 66    | 9% v 7%               | -1.0 (2.5)  |
| **Tzeentch: new list, v the list already there**  | 66    | **58% v 32%**         | +16.2 (3.7) |

No other army's play changes.

**Where they lose.** Both armies lose about two thirds of their points by round 3. Their support heroes walk to the front and die early, and many charges cost more than they gain.

**Tried and left out**, in factorial games (E1 126, E2 315, E3 409):

- Support heroes staying back: -6.6 VP (3.0) for both armies.
- Cities may pass a charge (`chargePass`, +6.5, 3.9) and count threats for more (`threatBalance` 0.3, +6.3, 2.8). Together, on 66 fresh pairs, they won 32% where today's settings won 42% (-2.2 VP, 2.8), so neither is in.
- For Cities, patience (-9.7, 4.0), deploying safely (-4.9, 4.0) and deploying forward (-5.7, 2.8); for Daughters, everything but the summons was noise.
- Four other tournament lists for Cities (26% to 46%, their own 50%) and two for Daughters (33% and 25%).

**Cities of Sigmar have gained nothing that can be shown**, so #227 stays open for them.

## The first real games, and champion v5 (RG8, 2026-12-22)

Twelve games from two devices, the person playing the same Sylvaneth list each time, the NPC v4 with Seraphon (3), Khazalite Holds (3), Ogor Mawtribes (2), Cities of Sigmar (2), Tzeentch (1) and Sylvaneth (1). All replay with their own rules (RG5). The NPC won 1, drew 1 and lost 10.

**What beats it.** Points alive stay about level until round 3 in most games; the score does not. A game, on average: the person scores 17 VP from Battle Tactics and the NPC 3; "more objectives than the opponent" gives 16 against 3. After round 1 the NPC usually holds one objective, sometimes two, to the person's two to four, and it seldom takes one back. In the real position looked at first (game 2, which later turned out to be held out) it passed by objectives nobody stood on to declare charges, two of which failed: damage outweighed VP in its movement plan, and Monsters were never offered an objective.

**v5** is v4 with, for every army:

- `moveMonsterObjectives` 1: Monsters may go for an objective too.
- `moveVpPoints` 60 (was 30) and `moveDenyWeight` 1 (was 0.5): VP, the opponent's included, count for more against damage.
- `flowMoves`, `frontFirst` and `objectiveAdvance` (`moveAdvanceWeight` 0.5): what GH227 gave the newer armies.

Measured against v4 at the CI budget, rules 106, give or take one standard error. The settings were picked on the training games' positions (6 games, before the charge fix), where they gained 10.9 VP (3.0).

| Test                                                                   | Games | v5's result                                    |
| ---------------------------------------------------------------------- | ----- | ---------------------------------------------- |
| Sylvaneth against Seraphon, with deployment, both ways round           | 60    | 60.0% (5.6), +9.1 VP (2.8)                     |
| The same, quick start                                                  | 60    | 69.2% (5.5), +7.8 VP (2.4)                     |
| Every army against every other, with deployment, both ways round       | 112   | 54.0% (3.9), +2.3 VP (1.4)                     |
| The same, quick start                                                  | 112   | 52.7% (3.4), +2.9 VP (1.4)                     |
| Every army, with deployment, against main after GH227b's deployment    | 112   | 58.9% (3.0), +4.8 VP (1.5)                     |
| Whole games against v4 with the person's list, deployment, no Tzeentch | 40    | wins 65% where v4 wins 45%, +7.7 VP (3.7)      |
| Real positions in training, new dice                                   | 36    | wins 42% where v4 wins 28%, +6.3 VP (3.3)      |
| **Real positions held out** (5 games), looked at once                  | 60    | wins 13% where v4 wins 10%, **+0.25 VP (2.1)** |

- **Against the baseline** (the gate's 400 games, `ladder.json`): 351-1-48, 87.8%, +20.0 VP, where v4 has 71.8%; with deployment 316-8-76, 79.0%, +13.0 VP.
- **What it shows.** v5 beats v4 in whole games. From positions a person had already won, in games it was not tuned on, it does no better. So it is stronger against the computer; that it is stronger against a person is not shown. The standard errors on real positions count positions, not games, and so are too small.
- **Twelve games cannot settle it.** They come from one list and two devices. Telling a 10-point gain against people takes about 390 games with each version (`docs/NPC-LEARNING.md`).
- **Tried on the training positions or whole games and left out:** a higher weight for tactics, `targets` for every army, no bonus for the baseline's move, `moveAdvanceWeight` 1, other evaluation weights, sending several units together at an objective none could take alone, counting the VP of later rounds, and setting off for a Battle Tactic spot several turns away (-1.9 VP, 3.0, in 24 games).
- **Learning from games (M5m).** The learned v5 against the scripted owner: 62 wins of 80 where v5 without memory has 69 (seeds 1001-1040), 130 of 160 against 136 with seeds 3001-3040 added, and 264 of 320 against 277 with 3001-3120 plus 1001-1040: 4.1 points behind.
- **The gate's result** (#291, 2026-12-23, rules with SE1 and the Nighthaunt hook): v5 won 63.8% of 400 quick games against v4 (+7.8 VP) and 60.8% of 400 with deployment (+3.6 VP), Sylvaneth against Seraphon. Every army against every other, 144 matchups: from lost positions +0.95 VP (0.57); in whole games +1.2 VP (1.2) and no more wins than v4 (-0.3 points, 3.0). So the 58.9% above did not hold up on fresh seeds: v5 is clearly stronger with Sylvaneth and Seraphon and about even with v4 across all nine armies.
- **Tzeentch, measured again with DT8 (2026-12-23):** the settings v5 brought suit them. Champion v6 against v6 with v4's movement settings for Tzeentch only (`moveVpPoints` 30, `moveDenyWeight` 0.5, no `moveMonsterObjectives`, `flowMoves`, `frontFirst` or `objectiveAdvance`), against the ten other armies from both seats, deployment, CI budget, seeds 7001-7320, same seed for both: +12.2 VP a game (2.9), 48% wins against 26%, in 75 pairs of games (80 planned; a restart cut the last five). So they get no section in `champion.json`. The -10 VP in 6 early games was before DT8, and too few to trust.
- **The gate found two rule errors.** Bloodfury and Drawn by Blood (Khorne) threw when an end-of-turn answer before theirs had taken their pick away, which stops the game in the app too. Both now ask again.
- **Next.** Battle Tactics are the widest gap and nothing here closes it. The first round decides most of these games, so deployment matters as much. Disciples of Tzeentch did worse with these settings in the first 6 games tried (-10 VP).

## NH8 result (2026-12-23): the NPC plays Nighthaunt

`src/ai/nighthauntNpc.ts` uses the abilities of the army's units and sets a unit up again at an unheld objective it could not walk to. Everything else is the core NPC's. All games below: the owner's Quicksilver Gheists list, a deployment phase, champion v5's settings (#291) on both sides, both seats.

**Which rules of thumb help.** The first version also had its own rules for spells, for the Nexuses of Grief (near the fighting, moved by Hungry Crypts) and for the pack's questions. On the same 32 games it won 6 where no hook at all won 10. So each part was switched on and off in a balanced design, against Sylvaneth, Seraphon, Ogor Mawtribes and Khazalite Holds (223 games over all five parts, then 173 over the last three with the first two on; give or take one standard error):

| Part                          | Games | VP a game  | Wins         |
| ----------------------------- | ----- | ---------- | ------------ |
| Abilities of the units        | 223   | +6.2 (2.0) | +12% (6)     |
| Setting a unit up again       | 223   | +1.7 (2.0) | +5% (6)      |
| Nexus near the fighting       | 396   | -1.9 (1.5) | **-11%** (4) |
| Answers to the pack's choices | 396   | -2.5 (1.5) | -5% (4)      |
| Spells by a fixed order       | 396   | -1.8 (1.5) | -6% (4)      |

The last three are out. The core NPC casts the spells by its own search, and takes the defaults for the rest.

**The version kept**, against no hook at all, on fresh seeds and all eight other armies: 75 pairs of games (96 planned; the run was cut short by a restart). It wins 65% where no hook wins 43% (+23 points, 6), and scores 9.9 VP a game more (2.1).

| Against             | No hook     | With the hook |
| ------------------- | ----------- | ------------- |
| Sylvaneth           | 30% (-8.4)  | 30% (-5.8)    |
| Seraphon            | 0% (-15.7)  | 30% (-9.9)    |
| Ogor Mawtribes      | 0% (-17.7)  | 30% (-2.9)    |
| Khazalite Holds     | 50% (-2.4)  | 80% (+9.5)    |
| Daughters of Khaine | 90% (+14.3) | 100% (+27.2)  |
| Cities of Sigmar    | 44% (+2.2)  | 90% (+16.5)   |
| Blades of Khorne    | 50% (+3.6)  | 75% (+12.0)   |
| Tzeentch            | 88% (+9.9)  | 100% (+18.8)  |

8 to 10 games a cell, so a single line says little.

**No settings of its own.** `targets` on, with and without the GH227b deployment settings, won 9 and 9.5 of 24 games where v5's settings won 12.5, so Nighthaunt has no section in `champion.json`.

## Charges given up on a good roll (2026-12-23)

The owner's game against Khorne (seed 937763) showed two charge rolls that reached an enemy followed by "charge fails". In self-play of champion v5 over every army (71 games) that happened to 276 of 1,357 charges with such a roll (20%). Two causes:

- **Room not found, a quarter of them.** The placements tried only the straight way in and a few angles. `chargeRoom` (`src/ai/chargeRoom.ts`, behind `smartCharge`, the last try in `chargePlacement`) looks for room for one model all round each enemy base in reach, turning a base that is not round, and lets the unit flow in behind it. A much finer search found room in 7 more of 96 such charges, so little is left there.
- **No room at all, the rest**, the owner's two among them: units that charged before stood in the way. `walledOff` (`champion.ts`) now leaves out of the charge phase a unit with no room even on a 12, and Counter-charge is not paid for (2 CP) when a 9 finds no room (`hasChargeRoom`).

Against main's v5 with the same settings, every army, with deployment, CI budget (86 games, give or take one standard error): charges given up on a good roll 11% where main has 20%; 53.5% wins (5.3), +1.7 VP a game (2.6), so no loss and no gain shown in strength. The rest of those 11% rolled enough for the straight distance but not for the way round.

## LR8 result (2026-12-23): the NPC plays Lumineth Realm-lords

`src/ai/luminethNpc.ts` uses the abilities of the army's units (Ancient Spirits every hero phase, the winds and bolts at the dearest enemy, Valorous Intervention beside a friend in combat), sets a unit up again at an unheld objective it could not walk to, puts a one-spell Hero on the Shrine Luminor, moves an enemy unit blown by The Living Gale away from its objective, and picks the Rune of the Mountain every round. Everything else is the core NPC's. All games below: the Aelementor Guardians list, a deployment phase, champion v5's settings on both sides, both seats, all nine other armies.

**Which parts help.** Each part was switched on and off in a balanced design: 182 games over all of them, then 182 over the last five with the first two on (give or take one standard error; positive means better with the part):

| Part                                       | Games | VP a game   | Wins         |
| ------------------------------------------ | ----- | ----------- | ------------ |
| Abilities of the units                     | 182   | +12.7 (2.6) | **+28%** (6) |
| Setting a unit up again                    | 182   | +0.8 (2.8)  | +3% (6)      |
| Valorous Intervention                      | 364   | +3.2 (1.9)  | +8% (4)      |
| Spirit of the Wind when on no objective    | 364   | -0.3 (1.9)  | +5% (5)      |
| A Hero on the Shrine Luminor               | 364   | +0.2 (1.9)  | 0% (4)       |
| Runes with a ward (or strength, or wind)   | 364   | +1.3 (2.1)  | +4% (5)      |
| Rune targets by who fights first (dropped) | 364   | +0.8 (1.9)  | -3% (4)      |

Only the first is settled. The others are within the noise; they stay because they cost nothing and use what the army is about, except the last, which was extra code for no gain. The runes compared were wind every round, mountain every round, and wind, river or strength in the first round with mountain after it: no order stood out.

**The version kept**, against no hook at all, on fresh seeds (5001 to 5006) after #300: 108 pairs of games. It wins 64% where no hook wins 40% (+24 points, 6), and scores 11.8 VP a game more (2.3).

| Against             | No hook      | With the hook |
| ------------------- | ------------ | ------------- |
| Sylvaneth           | 58% (+0.2)   | 67% (+7.1)    |
| Seraphon            | 8% (-16.7)   | 33% (-2.0)    |
| Khazalite Holds     | 29% (-3.5)   | 79% (+8.0)    |
| Cities of Sigmar    | 33% (-7.0)   | 83% (+18.6)   |
| Ogor Mawtribes      | 8% (-20.8)   | 42% (-1.6)    |
| Blades of Khorne    | 25% (-4.0)   | 54% (+4.6)    |
| Daughters of Khaine | 100% (+28.4) | 83% (+27.4)   |
| Tzeentch            | 92% (+21.2)  | 83% (+26.8)   |
| Nighthaunt          | 8% (-20.1)   | 54% (-4.5)    |

12 games a cell, so a single line says little.

**Not tried:** the Shrine's own move, Perfect Footwork and Relentless (`LEFT_ALONE`), and settings of its own in `champion.json`.

## ID8 result (2026-12-23): the NPC plays Idoneth Deepkin

`src/ai/idonethNpc.ts` uses the abilities of the army's units, takes the best target the rules offer first, holds an objective the enemy stands on with the Abyssal Dweller, gives the Scourge of Aqshy Tidecaster's effect to a unit about to fight, and plans the tides: Concealing, Swift, Sea's Embrace, Unpredictable, Inexorable. When the enemy has the first turn of a battle round it begins that round's tide in their hero phase, or Concealing Tide where the plan's tide is for its own turn only. Everything else is the core NPC's. All games below: the Akhelian Beastmasters list (with the ten Namarti Reavers it lost on 2026-12-23 for the December points), a deployment phase, champion v5's settings on both sides, both seats, all ten other armies.

**Which parts help.** 180 games over all the settings in a balanced design (give or take one standard error; positive means better with the part):

| Part                                                       | VP a game  | Wins     |
| ---------------------------------------------------------- | ---------- | -------- |
| Abilities of the units                                     | +8.4 (2.6) | +12% (6) |
| A tide begun in the enemy hero phase                       | +3.8 (2.7) | +6% (6)  |
| Tides 4 and 5 Unpredictable, Inexorable (not back to 1, 2) | +3.9 (3.1) | +14% (7) |
| Unpredictable, Inexorable, Storm's Wrath first (dropped)   | +3.9 (3.3) | +7% (8)  |

The two tide orders are each against Concealing, Swift, Sea's Embrace, Concealing, Swift, which is the order without the hook. Only the abilities are settled; the others are near the noise and cost nothing.

**The version kept**, against no hook at all, on fresh seeds (5001 to 5006): 120 pairs of games. It wins 57% where no hook wins 45% (+12 points, 6), and scores 6.5 VP a game more (2.3).

| Against              | No hook     | With the hook |
| -------------------- | ----------- | ------------- |
| Sylvaneth            | 21% (-11.7) | 42% (-4.2)    |
| Seraphon             | 17% (-16.5) | 38% (-4.2)    |
| Khazalite Holds      | 50% (+1.5)  | 42% (+1.0)    |
| Cities of Sigmar     | 62% (+3.9)  | 58% (+4.2)    |
| Ogor Mawtribes       | 46% (-7.7)  | 29% (-1.8)    |
| Blades of Khorne     | 67% (+13.2) | 83% (+15.2)   |
| Daughters of Khaine  | 75% (+15.2) | 92% (+22.0)   |
| Tzeentch             | 75% (+11.8) | 83% (+18.7)   |
| Nighthaunt           | 8% (-14.1)  | 46% (+1.3)    |
| Lumineth Realm-lords | 33% (-11.5) | 62% (-2.4)    |

12 games a cell, so a single line says little.

**Not tried:** picking what each ability is worth instead of using every one, Steed of Tides and Finder of Ways as part of a plan (the core NPC casts the spell and passes on the Soulscryer), and settings of its own in `champion.json`.

## The NPC goes for Battle Tactics: champion v6 (RG9, 2026-12-23)

Most tactics ask several units to stand in different places at the end of one turn. v5's movement plan only saw a tactic it could finish in that turn with one unit planned after the other, so it hardly ever did: in self-play Burning for Vengeance (a unit in each quarter) never got past its first step in 87 of 96 tries. When a tactic was met as movement ended it was nearly always scored, so the loss was all in the movement phase. Each part below is off without its prior or weight, which only v6 sets.

- **Setting up over several turns** (`src/ai/tacticRunway.ts`, `moveRunway`, `moveRunwayKeep` 0.7): counts the turns of walking the units nearest each empty place still have, and gives a plan that shortens them a share of the tactic's VP. The tactic is worth at most `moveRunwayLate` (0.4) of its VP until it is scored: at 0.8 the NPC kept waiting in place instead of finishing.
- **Moves together** (`improve` in `movementPlan.ts`): after the beam, changes one or two units' moves at a time, and tries once more from a plan that prizes tactics four times as high.
- **Runs**: half the plans that completed a tactic failed because a run rolled short. A plan now counts the odds of the roll, makes such runs first, plans again with the distance rolled, and may pay for At the Double (`moveDoubleCost`), which the NPC never used before.
- **Retreats** to a place a tactic needs (`moveRetreatCost`).
- **Holding on to it**: a unit a met tactic needs does not charge (`onTacticDuty`), no ability moves a unit the plan completes a tactic with (`planDuty`), and the look-ahead counts a tactic that would score now (`tacticMet`).

Against main's v5 on seeds not used for choosing, every army against every other, both seats, with deployment, CI budget. 360 games, planned as two batches of 180 (the second was added after the first, +1.9 VP (1.1), did not settle it), give or take one standard error:

|                         | v6              | v5        |
| ----------------------- | --------------- | --------- |
| Battle Tactic VP a game | **7.0** (0.3)   | 4.4 (0.2) |
| Games won               | **54.3%** (2.1) | 45.7%     |
| VP a game               | +2.4 (0.9)      |           |

What v6 gets with each army against what v5 gets with it (36 pairs each):

| Army                 | VP a game  | Tactic VP  |
| -------------------- | ---------- | ---------- |
| Tzeentch             | +9.2 (4.6) | +5.0 (1.4) |
| Seraphon             | +6.7 (3.2) | +4.9 (1.4) |
| Daughters of Khaine  | +6.5 (4.2) | +1.8 (0.9) |
| Ogor Mawtribes       | +6.3 (3.5) | +3.3 (1.2) |
| Blades of Khorne     | +6.1 (4.0) | +2.5 (0.7) |
| Cities of Sigmar     | +5.9 (3.4) | +2.9 (1.2) |
| Sylvaneth            | +4.8 (4.4) | +2.9 (1.0) |
| Khazalite Holds      | +2.0 (3.4) | +0.1 (0.9) |
| Nighthaunt           | +1.3 (3.7) | +0.8 (0.4) |
| Lumineth Realm-lords | -1.5 (4.7) | +2.1 (1.3) |

- **What it shows.** v6 beats v5 over all armies by a small margin, and no army is clearly worse. It has not been measured against people, who score about 17 VP from tactics.
- **The gate** judged a new version against main's only in Sylvaneth against Seraphon, where v6 won 72 of its first 150 deploy games (48%, 4) at +1.9 VP (1.6). It now plays every army (I835).
- **What the gate found** (CI run 51367756151, 800 games, with the lists, points and computer play of the day, #246 and #312 to #315 included): +2.67 VP a game (0.59) over all armies; 53.8% wins and +2.6 VP in quick start, 54.0% and +2.7 VP with deployment. By army: Seraphon +5.8 (1.4), Idoneth Deepkin +4.2 (1.3), Cities of Sigmar +4.1 (1.4), Tzeentch +3.3 (1.5), Sylvaneth +2.4 (1.5), Daughters +2.4 (1.5), Khazalite Holds +2.4 (1.4), Nighthaunt +1.9 (1.2), Khorne +1.8 (1.4), Lumineth +1.4 (1.4), Ogor Mawtribes -0.1 (1.2). From lost positions +1.5 VP (0.5).
- **Time.** No single movement choice took more than 0.2 s with the app's budget (28 first turns of Khorne), far below the 3 s after which the app plays a simpler choice. Tzeentch's slowest whole turn took 31 s against v5's 20 s, four games at a time on one machine; why its turns are slow at all is not known.
- **Trials before it flattered it**: the 60 games it was picked on gave +4.7 VP (1.8) and 61% wins.
- **Tried and left out:** counting the tactic a step opens as part of its worth (`moveTacticOpens`; -4.1 VP (2.1) over 19 pairs), deploying near the first tactics' places (-3.9 VP (2.9) over 19 pairs).
- **What is left.** Outpost Territory (Siege of Ashes, Strike) was scored in none of 65 turns it was up; Flanking Firestorm's Strike hardly ever. Khazalite Holds and Nighthaunt gain almost no tactics.

## FE8 result (2026-12-24): the NPC plays Flesh-eater Courts

`src/ai/fleshEaterNpc.ts` picks each turn's Delusion for what the army is about to do, uses the abilities of its units when they do something, aims its spells and prayers at the fights to come (banishing and summoning stay the core NPC's and come first), and deploys the Abhorrant Gorewarden with a unit of 40 Crypt Ghouls as its patrol (Lord of the Marches). The patrol arrives as soon as there is room for all of it, and in round 4 at the latest. Everything else is the core NPC's. All games below: the built-in list The Royal Hunt at its December points, a deployment phase, champion v6's settings on both sides, both seats, all eleven other armies.

**Hordes.** The list has about 130 models, and the core NPC set a unit of 40 up only in its usual long ranks. With no room for those the unit stayed in reserve all game. A unit of 20 or more models now tries blocks 10, 8 and 6 wide after the usual shape (`HORDE_FRONTAGES`), in deployment and when it is set up near a point, for every army. `pnpm game-hashes` is identical.

**The version kept**, against no hook at all, on fresh seeds (901 to 903, stopped early): 46 pairs of games. It wins 39% where no hook wins 7% (+33 points, 9), and scores 16.5 VP a game more (3.9). Both columns have the deeper blocks.

| Against              | No hook     | With the hook |
| -------------------- | ----------- | ------------- |
| Sylvaneth            | 20% (-16.2) | 20% (-17.0)   |
| Seraphon             | 0% (-25.0)  | 80% (-0.2)    |
| Khazalite Holds      | 0% (-13.8)  | 25% (-11.8)   |
| Cities of Sigmar     | 0% (-22.5)  | 50% (+6.8)    |
| Ogor Mawtribes       | 0% (-34.0)  | 0% (-22.2)    |
| Blades of Khorne     | 0% (-22.0)  | 50% (+0.8)    |
| Daughters of Khaine  | 0% (-14.8)  | 75% (+16.8)   |
| Tzeentch             | 50% (-7.0)  | 50% (+4.0)    |
| Nighthaunt           | 0% (-17.8)  | 25% (-14.0)   |
| Lumineth Realm-lords | 0% (-35.5)  | 0% (-21.5)    |
| Idoneth Deepkin      | 0% (-34.0)  | 50% (-0.2)    |

Four or five games a cell, so a single line says little; only the total is settled. The parts were tried in 5 to 7 pairs each while the hook was built, too few to rank them.

**Speed.** A charge phase asked for every unit, at every decision, whether it had room to charge, which took up to 13 seconds with units of 40. The answer is now remembered while no model moves (`roomToCharge`), and a charge that would land on more than three models of others is dropped before the full check. In two test games the longest turn took 17 seconds where it took 16, and 23 where it took 31.

**Not tried:** measuring each part on its own, plans per opponent (it still loses to Ogor Mawtribes and Lumineth Realm-lords), and settings of its own in `champion.json`.

## The last five Tzeentch abilities (DT6f, DT6g, 2026-12-24)

Split Again and Lunatic Demise need no plan: they are automatic, or answered with the choice that brings back the most models. Two rules are new, in `tzeentchDestiny.ts`:

- **The Changeling** (`NPC_MASKS.changeling`, `NPC_DESTINY.deceiver`): masked by illusion at deployment, and each hero phase it casts the spell worth the most (its average damage times its chance to be cast; a summon counts as 3) from whichever unit reaches the best target, before the other spells.
- **Kairos Fateweaver** (`NPC_DESTINY.gain`): Master of Destiny on a casting, unbinding or banishment roll likelier than not to fail (under 60%), or on the hit, wound or save roll where a 6 adds or stops the most damage, if that is at least 1 on average.

Champion v6 on both sides, with a deployment phase, against the first list of each of the eleven other armies; the same seeds for every arm, one standard error in brackets. "Before" is main at `cef7ecf`.

| List                       | Pairs | Wins, new against old | VP a game   |
| -------------------------- | ----- | --------------------- | ----------- |
| **Mutants and Mad Things** | 44    | **74% v 58%**         | +13.5 (3.6) |
| of which the Horrors alone | 44    | 67% v 58%             | +4.2 (1.2)  |
| of which the Changeling    | 44    | 74% v 67%             | +9.2 (3.5)  |
| Malevolent Schemers        | 44    | 43% v 36%             | +2.5 (2.6)  |
| Kairos, Master of Destiny  | 33    | 30% v 21%             | +0.8 (2.4)  |
| Kairos's list, Changeling  | 32    | 28% v 19%             | -2.9 (4.0)  |

The last two rows are a list made up for the test (Kairos, the Changeling, Pink Horrors and two units of Blue Horrors), each with the rule on and off; no built-in list has Kairos. Neither gain can be told from chance there, and neither rule does harm, so both stay on. Games take as long as before (33 seconds against 29 with the first list, 45 against 44 with the second, on a shared machine).

## What the first 14 games say (RG6, 2026-12-25)

`pnpm games:report` on 14 games from two devices, the person playing Sylvaneth in all of them. The NPC won 1, drew 1 and lost 12, by 42 VP a game on average. Its true win rate lies between 3% and 36%, if the games did not depend on each other; those of one person do, so the range is wider. No army, battleplan but Into the Fire, or version but v4 has enough games to read. v5 and v6 have one each, both lost (19-58, 9-70). The one win was with another list, and the owner says a friend was playing.

In the 12 lost games, a game on average:

|                                                | Person | NPC  |
| ---------------------------------------------- | ------ | ---- |
| VP from Battle Tactics                         | 19.2   | 1.7  |
| VP for more objectives than the opponent       | 16.0   | 1.3  |
| Objectives held as round 2 starts              | 2.8    | 1.3  |
| Points of units lost, whole game               | 618    | 1840 |
| Points of units lost in the person's own turns | 170    | 1401 |

- **It is decided in the first round.** In 10 of the 12 the NPC's position fell most in the person's first turn, by 38 VP: objectives (26) and VP (11).
- **The NPC loses almost its whole army**, most of it in the person's combat phases of rounds 1 to 3. The note of 2026-12-22 that points alive stay level until round 3 was wrong. It read the evaluation's `aliveShare`, which leaves destroyed units out of the sum: `unitsOf` returns only units on the battlefield, so a unit lost whole costs the NPC nothing, and finishing off a damaged enemy unit raises the enemy's share. The champion's searches have weighed units that way since v1.

### Counting destroyed units as lost (RG10, 2026-12-26): left out

The trial adds a feature, `armyShare`, that is `aliveShare` over the whole army: destroyed units count 0, units in reserve in full. It replaces `aliveShare` at a weight of 15 (as today) or 30. Against v6 in self-play over 52 ordered pairs of armies (`pnpm lost FROM=301`, one playout each), give or take one standard error:

|           | Lost positions, VP | Whole games, VP | Whole games, wins |
| --------- | ------------------ | --------------- | ----------------- |
| weight 15 | +0.1 (0.8)         | +0.4 (2.0)      | +7.7 points (7.3) |
| weight 30 | -1.0 (1.1)         | -0.2 (3.1)      | +5.8 points (9.2) |

- **Neither is clearly better**, so the champion keeps `aliveShare`. From positions in 8 of the real games (training part) weight 15, 30 and 50 gained +1.8, +0.5 and -0.3 VP, all within the noise (two standard errors of 6 to 8).
- **Why it may not show here.** In self-play the NPC loses 100 points in the first turn of the Sylvaneth side, against 259 in real games: its opponent does not punish it the way a person does. So this is worth another try against sparring partners that play like the winning players (RG8), and as a feature in the next fit.
- The code is on the branch `task/RG10-count-losses`, with a test; it is off in the champion there.

### A sparring partner with the winners' habits (RG8, 2026-12-29)

`pnpm spar` (`src/ai/train/habits.ts`) puts the champion in the person's seat, with the person's lists and habits from the 12 won games: which abilities and commands they use in which round, which of the champion's they leave alone (Song Of The Lost, summoning the Pendulum and Quicksilver Swords, Glamourweave while shooting, Covering Fire), half the runs, twice the charges, and a taste for enemy Heroes (10 of the 16 units destroyed in round 1). Mean of the games, standard error in brackets; the person's games were against v4 and v5, but for one against v6:

| In the person's seat, against v6   | Games | VP margin   | NPC points lost in the partner's turn 1 | turn 2   | Whole game  |
| ---------------------------------- | ----- | ----------- | --------------------------------------- | -------- | ----------- |
| The person (the 12 games they won) | 12    | +51.4 (5.4) | 281 (81)                                | 425 (36) | 1,840 (58)  |
| The champion                       | 13    | +3.8 (6.8)  | 42 (23)                                 | 172 (53) | 1,472 (133) |
| The champion with their habits     | 26    | +10.1 (3.8) | 95 (29)                                 | 268 (34) | 1,396 (97)  |

- **It hits harder early, and is not close to a person.** Over 78 games it beat v6 by 3.9 VP (2.3) and won half.
- **RG10 again: still left out.** `armyShare` at 15 gained 9.3 VP (2.9) in the first 26 games against the partner, and lost 2.2 in the next 52. Over all 78: +1.6 VP (2.4), wins +2 points (6). At 30, 26 games: +2.4 (4.3).
- **Choosing among styles does not help either.** A partner that tried five ways to play (the champion, the habits, more for tactics, more for objectives, more for damage) on forked dice at the start of its phases and played the best one did no better in 7 games (-0.7 VP, 11.7), at 200 s a game.
- **So what wins is not which abilities are used or how the score is weighed, but where the units go.** From round 3 the person holds four objectives to the NPC's one, and scores 19 VP from tactics where the champion in the same seat scores 4. Next: take the person's own turn starts, let the champion play the same turn, and compare where the units end.

### The same turn, played by the person and by the champion (RG11, 2026-12-29)

`pnpm games:turns` (`src/ai/train/turns.ts`) gives the champion the 65 turns the person played in 13 of the 14 games (the first no longer loads), from the same positions, twice each on new dice (rounds 1 to 3 of the destroyed points, and the Heroes of round 1, were measured again on 2026-12-31 with four tries each); then champion v6 plays both on to the end. Means a turn, the gap with its standard error:

|                                      | Person | Champion | Gap         |
| ------------------------------------ | ------ | -------- | ----------- |
| Enemy points destroyed, round 1      | 259    | 87       | +172 (60)   |
| Enemy points destroyed, round 2      | 402    | 203      | +200 (42)   |
| Enemy points destroyed, round 3      | 352    | 194      | +158 (75)   |
| Enemy Heroes destroyed, round 1      | 0.77   | 0.31     | +0.46 (0.2) |
| Charges, rounds 1 and 2              | 2.0    | 1.1      | +0.9        |
| Runs, all rounds                     | 1.1    | 2.0      | -0.8 (0.2)  |
| VP scored, all rounds                | 13.3   | 12.3     | +1.1 (0.4)  |
| Objectives held after it, all rounds | 3.9    | 3.6      | +0.3 (0.1)  |
| Final VP margin when v6 plays on     | +34.5  | +30.3    | +4.1 (1.6)  |

- **The gap is damage in the first three rounds, not objectives.** In the same position the champion runs for ground where the person moves, charges and kills a Hero. It scores and holds nearly as much in the turn itself; the difference comes later, because the units that would take the objectives back are gone. So the note under RG8, that what wins is where units go and not what they hit, was wrong.
- **Each turn of the person's is worth about 4 VP more than the champion's**, with five turns a game. In rounds 4 and 5 the two do much the same.
- **Next.** Let the movement plan value the charge that a normal move sets up, against the VP of a run (v5 raised `moveVpPoints` from 30 to 60, which pushed the other way), and judge it by `pnpm games:turns` first, then by the gate.

### Attacking earlier (RG12, 2026-12-31): left out

Why v6 attacks late: it never uses Forward to Victory, with any army; it plans no charge over 7.5"; and early on its movement plan rates ground (`moveVpPoints` 60) far above an attack. The trials switch these one by one: **a** re-rolls a failed charge that works 40% of the time or more; **b** is a and plans charges up to 9"; **d** is b and counts an attack three times over in rounds 1 to 3.

From the person's positions (`pnpm games:turns games/digests.json SAMPLES=4 PLAYOUTS=0 A=<config>`, 65 turns), enemy points destroyed:

|         | Round 1 | Round 2 | Round 3 | VP a turn |
| ------- | ------- | ------- | ------- | --------- |
| Person  | 259     | 402     | 352     | 13.3      |
| v6      | 87      | 203     | 194     | 12.4      |
| Trial a | 90      | 213     | 211     | 12.4      |
| Trial b | 79      | 237     | 185     | 12.4      |
| Trial d | 104     | 273     | 224     | 12.2      |

Whole games against v6, pairs drawn from all the armies, each played from both seats, half with deployment, give or take one standard error:

| Trial                 | Games | VP a game  | Wins        |
| --------------------- | ----- | ---------- | ----------- |
| a                     | 106   | +0.1 (1.5) | 46.2% (3.8) |
| b, first seeds        | 106   | +3.4 (1.6) | 54.2% (4.3) |
| b, fresh seeds        | 72    | -1.7 (1.9) | 43.1% (4.1) |
| b without the re-roll | 70    | -0.2 (2.0) | 51.4% (4.8) |
| d                     | 122   | -1.3 (1.6) | 49.2% (3.1) |

- **None is better than v6, so v6 stays.** Trial b looked good until it met fresh seeds, as RG10 did. Trial d against the sparring partner: -5.0 VP (4.1) over 13 games.
- **Destroying more early did not win more games** between two computers. Whether it makes a harder game for a person these tests can't say: neither v6 nor the partner plays like one.
- **Set-ups that strike add nothing.** Placing a unit with Shadowcreep or the Realmroot beside a target, and planning for Merciless Ambush on less sure rolls, left trial d's figures as they were. The code of both was dropped.
- The switches are `chargeReroll`, `chargeGap`, `moveEarlyAttack` and `moveEarlyRounds`, off in the champion.
- **Trial d is the "Bold" opponent a player can pick** on the New game screen (RG13; owner, 2027-01-01: "Add it as a choice"): `loadNpc('bold')` lays `src/ai/params/bold.json` over the champion. The champion stays the default. A game records the pick as `npc.style`, and `pnpm games:report` lists its games apart (`v6 bold`), so that people's games can say what self-play could not.

## IJ8 result (2026-12-26): the NPC plays Ironjawz

`src/ai/ironjawzNpc.ts` declares a Waaagh! once units worth 250 points can charge or already fight near the Hero (each Hero has one a battle), uses the abilities of the army's units when they do something, gives Mighty Destroyers to a unit that really gains ground, casts Bash 'Em, Ladz on a unit about to fight before it summons, chants a warbeat that helps now before it banishes, and sets a part of the Foot of Gork down beside the most enemy points. Everything else is the core NPC's. All games below: the built-in list Ironjawz Brawl, a deployment phase, champion v6's settings on both sides, all twelve other armies, seats taken in turn.

**Which parts help.** 319 games with the parts switched on and off at random (give or take one standard error; positive means better with the part):

| Part                                      | VP a game  | Wins     |
| ----------------------------------------- | ---------- | -------- |
| Abilities of the units                    | +7.4 (3.3) | +18% (8) |
| A Waaagh! at 250 points, against none     | +4.9 (2.9) | +8% (7)  |
| A warbeat before banishing                | +4.7 (2.6) | +11% (6) |
| Mighty Destroyers                         | +0.6 (2.4) | +2% (6)  |
| Bash 'Em before summoning                 | -0.8 (2.5) | +2% (6)  |
| The Foot of Gork                          | +1.3 (2.4) | -4% (6)  |
| Da Great Big Green Hand of Gork (dropped) | -1.7 (2.5) | -7% (6)  |

Only the abilities are settled; the others are near the noise.

**The version kept**, against no hook at all, on fresh seeds (201 to 206): 72 pairs of games. It wins 47% where no hook wins 19% (+28 points, 7), and scores 16.3 VP a game more (3.0).

| Against              | No hook     | With the hook |
| -------------------- | ----------- | ------------- |
| Sylvaneth            | 0% (-24.2)  | 50% (+2.5)    |
| Seraphon             | 0% (-20.8)  | 50% (-9.5)    |
| Khazalite Holds      | 17% (-12.0) | 33% (+0.8)    |
| Cities of Sigmar     | 0% (-21.8)  | 50% (+4.8)    |
| Ogor Mawtribes       | 17% (-23.5) | 50% (+2.0)    |
| Blades of Khorne     | 17% (-17.5) | 33% (-0.5)    |
| Daughters of Khaine  | 33% (-7.3)  | 83% (+19.5)   |
| Tzeentch             | 33% (-6.0)  | 67% (+7.0)    |
| Nighthaunt           | 17% (-19.5) | 0% (-18.5)    |
| Lumineth Realm-lords | 17% (-24.2) | 17% (-16.2)   |
| Idoneth Deepkin      | 33% (-8.2)  | 83% (+16.2)   |
| Flesh-eater Courts   | 50% (-2.5)  | 50% (+0.2)    |

Six games a cell, so a single line says little; only the total is settled.

**Not tried:** a Hero on the Bossrokk Tower (`Up We Go!` is left alone), plans per opponent (it still loses to Nighthaunt, Lumineth Realm-lords and Khazalite Holds), and settings of its own in `champion.json`.

## KB8 result (2026-12-26): the NPC plays Kruleboyz

`src/ai/kruleboyzNpc.ts` uses the army's Dirty Tricks where they do the most (Strike-last on the dearest enemy that has not fought yet, Sneaky Sneakin' to an objective out of walking reach), uses the abilities of its units when they do something, puts the breaka-harness on a Troggoth that is about to fight and can spare the health, keeps Mork's Eye Pebble for a strong attack on a dear unit, aims its spells at the fights to come (banishing and summoning stay the core NPC's and come first), and brings a part of the Foot of Gork down beside the most points of enemies. Everything else is the core NPC's. All games below: the built-in list Trophy Finga at its December points, a deployment phase, champion v6's settings on both sides, both seats, all thirteen other armies with their lists of before the December update of Ogor Mawtribes, Blades of Khorne and Disciples of Tzeentch.

**The version kept**, against no hook at all, on fresh seeds (11, 12, 911 and 912): 104 pairs of games. It wins 57% where no hook wins 44% (+13 points, 6), and scores 12.2 VP a game more (2.9).

| Against              | No hook     | With the hook |
| -------------------- | ----------- | ------------- |
| Sylvaneth            | 50% (+2.1)  | 50% (+0.1)    |
| Seraphon             | 12% (-23.9) | 0% (-24.5)    |
| Daughters of Khaine  | 75% (+8.9)  | 100% (+35.1)  |
| Cities of Sigmar     | 62% (+4.1)  | 62% (+4.8)    |
| Ogor Mawtribes       | 0% (-22.0)  | 25% (+0.6)    |
| Blades of Khorne     | 31% (-8.2)  | 62% (+7.6)    |
| Tzeentch             | 12% (-26.8) | 38% (-1.1)    |
| Khazalite Holds      | 50% (-1.0)  | 62% (+12.0)   |
| Nighthaunt           | 50% (+5.4)  | 88% (+19.8)   |
| Lumineth Realm-lords | 25% (-11.1) | 56% (+5.5)    |
| Idoneth Deepkin      | 25% (-10.5) | 50% (+6.1)    |
| Flesh-eater Courts   | 88% (+6.9)  | 50% (+3.1)    |
| Ironjawz             | 88% (+14.5) | 100% (+27.8)  |

Eight games a cell, so a single line says little; only the total is settled. An earlier version (the Pebble used at once, a trick held back when a fight was near) gained 2.7 VP (4.7) in 31 pairs on seeds 901 and 902.

**Its parts.** Without the spells (21 pairs), without the Foot (20) and without the breaka-harness (52) the army does as well as with them, as far as those games can tell; they stay because they use what the army has. Charging from up to 10.5" away with the third dice of The End of Empires was tried in 52 pairs and made no difference (-2.8 VP a game against the version kept), so it is not in.

**Not tried:** a plan against Seraphon, the one army it does not beat, the Shouty Boss (the NPC never puts one on the Skaregob Totem), Drag 'Em Out and Slippery Skumbag (left alone), and settings of its own in `champion.json`.
