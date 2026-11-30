/**
 * Champion v1 (M5e). Three switches in `NpcConfig.features`, each a small one-ply search over
 * the baseline's choice; everything else stays the baseline:
 *
 * - `targets`: shooting and fighting allocations (`targetOptions`): the baseline's allocation
 *   (each weapon at its best target), the whole unit at one enemy, each with all-out attack
 *   on or off.
 * - `fightOrder`: which unit fights next (`fightPick`), scored by playing out the fight phase.
 * - `charges`: which unit declares a charge (2D6 rolled on forked dice), scored through the
 *   fight phase that follows; and pile-in versus pass.
 *
 * A candidate is scored by resolving it on forked dice (`forkChance`, never `state.rng`), with
 * the baseline answering every sub-decision, then `evaluate` plus a value for CP in hand. The
 * baseline's own choice is always the first candidate and others must beat it by
 * `priors.switchMargin`, so noise cannot make the NPC much worse than the baseline.
 * Candidates stop right after the attack (or the fight phase for fight order and charges) and
 * never play the opponent's next turn, which keeps a decision cheap.
 *
 * Tunables live in `config.priors` (samples, maxCandidates, fightCandidates, chargeCandidates, nodes, switchMargin, cpValue) and
 * `config.weights`. Pure: no clock, no `Math.random`.
 */
import {
  IllegalActionError,
  aliveCount,
  enemiesInCombat,
  expectedAttacks,
  expectedDamage,
  opponent,
  profileOf,
  unitsOf,
  type Action,
  type Allocation,
  type Decision,
  type Engine,
  type GameState,
  type PlayerId,
  type UnitState,
} from '../engine/index.js';
import {
  bestAllocations,
  canAllOutAttack,
  chooseAction,
  isRanged,
  nearestEnemy,
} from './baseline.js';
import { DECISION_NODES, type StepMeter } from './budget.js';
import { plannedDeployAction, plannedPriorityAction } from './deployPlan.js';
import { evaluate, features } from './evaluate.js';
import { plannedHeroAction } from './heroPlan.js';
import { plannedMovementAction, plannedPlacement } from './movementPlan.js';
import type { NpcConfig } from './params/schema.js';
import { forkChance, pickBest, searchBudget, RESOLVE_MAX_ACTIONS } from './search.js';

/** Where a candidate's resolution stops (beyond the end of the game). */
type Until = 'attack' | 'fightPhase';

/** The meter of the decision being made (set by `championAction`; the search is synchronous). */
let meter: StepMeter | null = null;

const SALT = { targets: 101, fightOrder: 202, charges: 303, pileIn: 404 } as const;

function prior(config: NpcConfig, name: string, fallback: number): number {
  return config.priors[name] ?? fallback;
}

function hashId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0;
  return h;
}

/**
 * Applies `action`, then answers every decision with the baseline until `until`: an attack
 * ends at the next `main` or `fightPick` (anyone's); the fight phase ends at the next `main`
 * decision that is not `player`'s own charge or combat phase. A turn never rolls over, so the
 * opponent's next turn is never played.
 */
function playOut(
  engine: Engine,
  state: GameState,
  action: Action,
  player: PlayerId,
  until: Until,
): GameState {
  let s = engine.apply(state, action).state;
  for (let i = 0; i < RESOLVE_MAX_ACTIONS; i++) {
    const d = engine.decision(s);
    if (!d) return s;
    if (d.kind === 'main') {
      if (until === 'attack') return s;
      if (d.player !== player) return s;
      if (d.phase !== 'charge' && d.phase !== 'combat') return s;
    } else if (until === 'attack' && d.kind === 'fightPick') return s;
    s = engine.apply(s, chooseAction(engine, s)).state;
  }
  return s;
}

/**
 * Expected melee damage the units of `player` could deal this combat phase to the enemies they
 * are in combat with (each unit at the enemy it hurts most), summed.
 */
function meleeDamage(engine: Engine, s: GameState, player: PlayerId): number {
  let total = 0;
  for (const u of unitsOf(s, player)) {
    if (u.status !== 'battlefield' || aliveCount(u) === 0) continue;
    const p = profileOf(engine.scenario, u);
    const champions = u.models.filter((m, i) => m.alive && p.models[i]?.champion).length;
    let best = 0;
    for (const e of enemiesInCombat(engine.scenario, s, u)) {
      const ep = profileOf(engine.scenario, e);
      let sum = 0;
      for (const w of p.weapons) {
        if (w.kind !== 'melee') continue;
        sum += expectedDamage(w, expectedAttacks(w, aliveCount(u), champions), {
          save: ep.save,
          ward: ep.ward,
        }).total;
      }
      if (sum > best) best = sum;
    }
    total += best;
  }
  return total;
}

function value(
  config: NpcConfig,
  engine: Engine,
  s: GameState,
  player: PlayerId,
  engaged: boolean,
): number {
  const them = opponent(player);
  let v =
    evaluate(config.weights, features(engine, s, player)) +
    prior(config, 'cpValue', 0) * (s.players[player].cp - s.players[them].cp);
  // After a charge no blow has been struck yet: value the combat it sets up (who hits harder).
  if (engaged) {
    v +=
      prior(config, 'engagedWeight', 0) *
      (meleeDamage(engine, s, player) - meleeDamage(engine, s, them));
  }
  return v;
}

/** What the champion searches at one decision: the candidates and how each is scored. */
export interface SearchPlan {
  player: PlayerId;
  /** The baseline's choice first. */
  candidates: Action[];
  until: Until;
  salt: number;
  engaged?: boolean;
  marginName?: string;
}

/**
 * The best of `candidates` (the baseline's choice first), by the mean value over forked
 * samples; a later candidate must beat the first by `switchMargin`.
 */
function searchCandidates(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  plan: SearchPlan,
): Action {
  const { player, candidates, until, salt, engaged = false, marginName = 'switchMargin' } = plan;
  const first = candidates[0]!;
  if (candidates.length < 2) return first;
  const samplesName = engaged
    ? 'chargeSamples'
    : until === 'fightPhase'
      ? 'fightSamples'
      : 'attackSamples';
  const samples = Math.max(1, Math.floor(prior(config, samplesName, prior(config, 'samples', 2))));
  const margin = prior(config, marginName, 0);
  const cap = meter ? meter.cap - meter.used : DECISION_NODES;
  const budget = searchBudget(Math.min(prior(config, 'nodes', 12), cap));
  const picked = pickBest(
    candidates,
    (action) => {
      let total = 0;
      for (let k = 0; k < samples; k++) {
        try {
          total += value(
            config,
            engine,
            playOut(engine, forkChance(state, salt, k), action, player, until),
            player,
            engaged,
          );
        } catch (e) {
          if (e instanceof IllegalActionError) return null;
          throw e;
        }
      }
      return total / samples - (action === first ? 0 : margin);
    },
    budget,
  );
  if (meter) meter.used += budget.used;
  return picked.best ?? first;
}

/** Whole-unit allocations: every weapon at one enemy, for the enemies all weapons can reach. */
function wholeUnitTargets(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  mode: 'shoot' | 'fight',
  max: number,
): Allocation[][] {
  const options = engine.targetOptions(state, unit.id, mode);
  if (options.length === 0) return [];
  const totals = new Map<string, number>();
  for (const t of options[0]!.targets) totals.set(t.unit, 0);
  for (const w of options) {
    for (const id of [...totals.keys()]) {
      const t = w.targets.find((x) => x.unit === id);
      if (!t) totals.delete(id);
      else totals.set(id, totals.get(id)! + t.expectedDamage);
    }
  }
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, max)
    .map(([id]) => options.map((w) => ({ weaponId: w.weaponId, target: id })));
}

const sameAllocations = (a: readonly Allocation[], b: readonly Allocation[]): boolean =>
  a.length === b.length &&
  a.every((x, i) => x.weaponId === b[i]!.weaponId && x.target === b[i]!.target);

/** The baseline's attack plus all-out-attack and whole-unit variants. */
function attackCandidates(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  unit: UnitState,
  mode: 'shoot' | 'fight',
  make: (allocations: Allocation[], allOutAttack: boolean) => Action,
  baseline: Action,
): Action[] {
  const base = bestAllocations(engine, state, unit, mode);
  if (base.allocations.length === 0) return [baseline];
  const baseAoa =
    (baseline.t === 'shoot' || baseline.t === 'targets') && baseline.allOutAttack === true;
  const out: Action[] = [baseline];
  if (canAllOutAttack(state, unit)) out.push(make(base.allocations, !baseAoa));
  const max = Math.max(1, Math.floor(prior(config, 'maxCandidates', 5))) - out.length;
  for (const alloc of wholeUnitTargets(engine, state, unit, mode, max)) {
    if (!sameAllocations(alloc, base.allocations)) out.push(make(alloc, baseAoa));
  }
  return out;
}

function shootPlan(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  player: PlayerId,
  baseline: Action,
): SearchPlan | null {
  if (baseline.t !== 'shoot') return null;
  const unit = state.units[baseline.unit]!;
  const candidates = attackCandidates(
    engine,
    state,
    config,
    unit,
    'shoot',
    (allocations, allOutAttack) => ({
      t: 'shoot',
      unit: unit.id,
      allocations,
      ...(allOutAttack ? { allOutAttack } : {}),
    }),
    baseline,
  );
  return { player, candidates, until: 'attack', salt: SALT.targets + hashId(unit.id) };
}

function fightTargetsPlan(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  d: Extract<Decision, { kind: 'targets' }>,
  baseline: Action,
): SearchPlan {
  const unit = state.units[d.unit]!;
  const candidates = attackCandidates(
    engine,
    state,
    config,
    unit,
    d.mode === 'shoot' ? 'shoot' : 'fight',
    (allocations, allOutAttack) => ({
      t: 'targets',
      allocations,
      ...(allOutAttack ? { allOutAttack } : {}),
    }),
    baseline,
  );
  return { player: d.player, candidates, until: 'attack', salt: SALT.targets + hashId(unit.id) };
}

function fightOrderPlan(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  d: Extract<Decision, { kind: 'fightPick' }>,
  baseline: Action,
): SearchPlan | null {
  if (baseline.t !== 'fight') return null;
  const max = Math.max(1, Math.floor(prior(config, 'fightCandidates', 3)));
  const others = unitsOf(state, d.player)
    .filter(
      (u) => u.id !== baseline.unit && engine.unitOptions(state, u.id).some((o) => o.t === 'fight'),
    )
    .map((u) => ({ u, v: bestAllocations(engine, state, u, 'fight').value }))
    .sort((a, b) => b.v - a.v || (a.u.id < b.u.id ? -1 : 1))
    .slice(0, max - 1)
    .map(({ u }): Action => ({ t: 'fight', unit: u.id }));
  return {
    player: d.player,
    candidates: [baseline, ...others],
    until: 'fightPhase',
    salt: SALT.fightOrder,
  };
}

function chargePlan(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  player: PlayerId,
  baseline: Action,
): SearchPlan | null {
  const max = Math.max(1, Math.floor(prior(config, 'chargeCandidates', 3)));
  const chargers = unitsOf(state, player)
    .filter((u) => engine.unitOptions(state, u.id).some((o) => o.t === 'charge'))
    .map((u) => ({ u, gap: nearestEnemy(engine, state, u)?.gap ?? Infinity }))
    // A 2D6 roll above 12 never succeeds; the nearest units first.
    .filter(({ gap }) => gap <= 12.5)
    .sort((a, b) => a.gap - b.gap || (a.u.id < b.u.id ? -1 : 1));
  if (chargers.length === 0) return null;
  const candidates: Action[] = [baseline];
  const add = (a: Action): void => {
    if (!candidates.some((c) => JSON.stringify(c) === JSON.stringify(a))) candidates.push(a);
  };
  for (const { u } of chargers) {
    if (candidates.length >= max) break;
    // A ranged unit stays out of melee, as in the baseline.
    if (isRanged(engine, u) && !u.isManifestation) continue;
    add({ t: 'charge', unit: u.id });
  }
  if (candidates.length < max) add({ t: 'pass' });
  return { player, candidates, until: 'attack', salt: SALT.charges, engaged: true };
}

function pileInPlan(d: Extract<Decision, { kind: 'place' }>, baseline: Action): SearchPlan | null {
  if (baseline.t !== 'place') return null;
  return {
    player: d.player,
    candidates: [baseline, { t: 'pass' }],
    until: 'attack',
    salt: SALT.pileIn + hashId(d.unit),
    marginName: 'pileInMargin',
  };
}

/**
 * What the champion would search at this decision under `config`'s switches, given the
 * baseline's choice: null where the baseline's choice stands. Self-play training (M5h) uses
 * the candidates for variety.
 */
export function searchPlan(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  baseline: Action,
): SearchPlan | null {
  const d = engine.decision(state);
  const on = config.features;
  if (!d) return null;
  if (on.targets && d.kind === 'main' && d.phase === 'shooting') {
    return shootPlan(engine, state, config, d.player, baseline);
  }
  if (on.targets && d.kind === 'targets') {
    return fightTargetsPlan(engine, state, config, d, baseline);
  }
  if (on.fightOrder && d.kind === 'fightPick') {
    return fightOrderPlan(engine, state, config, d, baseline);
  }
  if (on.charges && d.kind === 'main' && d.phase === 'charge') {
    return chargePlan(engine, state, config, d.player, baseline);
  }
  if (on.charges && d.kind === 'place' && d.reason === 'pileIn') {
    return pileInPlan(d, baseline);
  }
  return null;
}

/** The champion's action: the baseline's, replaced by a search result where a switch is on. */
export function championAction(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  steps?: StepMeter,
): Action {
  meter = steps ?? null;
  try {
    return championChoice(engine, state, config);
  } finally {
    meter = null;
  }
}

function championChoice(engine: Engine, state: GameState, config: NpcConfig): Action {
  const baseline = chooseAction(engine, state);
  if (config.features.deployment) {
    const d = engine.decision(state);
    if (d?.kind === 'place' && d.reason === 'deploy') {
      return plannedDeployAction(engine, state, config, d, baseline, meter);
    }
    if (d?.kind === 'priority') {
      return plannedPriorityAction(engine, state, config, d, baseline, meter);
    }
  }
  if (config.features.heroPhase) {
    const hero = plannedHeroAction(engine, state, config, baseline, meter);
    if (hero) return hero;
  }
  if (config.features.movement) {
    const d = engine.decision(state);
    if (d?.kind === 'main' && d.phase === 'movement') {
      return plannedMovementAction(engine, state, config, d.player, baseline);
    }
    if (d?.kind === 'place') {
      const placed = plannedPlacement(engine, state, config, d);
      if (placed) return placed;
    }
  }
  const plan = searchPlan(engine, state, config, baseline);
  return plan ? searchCandidates(engine, state, config, plan) : baseline;
}
