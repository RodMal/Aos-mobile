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
import { liveTacticCheck } from '../rules/core/battleTactics.js';
import { battleplanRules } from '../rules/battleplans/index.js';
import {
  IllegalActionError,
  aliveCount,
  enemiesInCombat,
  expectedAttacks,
  expectedDamage,
  isFactionTerrainUnit,
  opponent,
  profileOf,
  unitsOf,
  type Action,
  type Allocation,
  type Decision,
  type Engine,
  type GameState,
  type PlayerId,
  type UnitId,
  type UnitState,
} from '../engine/index.js';
import { commandBlocker } from '../engine/eligibility.js';
import {
  bestAllocations,
  canAllOutAttack,
  chooseAction,
  nearestEnemy,
  staysOutOfCombat,
} from './baseline.js';
import { DECISION_NODES, type StepMeter } from './budget.js';
import { plannedDeployAction, plannedPriorityAction } from './deployPlan.js';
import { evaluate, features } from './evaluate.js';
import { plannedHeroAction } from './heroPlan.js';
import {
  behaviourOpts,
  supportHeroChargeUnsafe,
  teleportFocusMultiplier,
  type BehaviourOpts,
} from './heuristics.js';
import { plannedMovementAction, plannedPlacement, planDuty } from './movementPlan.js';
import type { NpcConfig } from './params/schema.js';
import { hasChargeRoom } from './placement.js';
import { opponentPolicy } from './opponent.js';
import { forkChance, pickBest, searchBudget, RESOLVE_MAX_ACTIONS, type Policy } from './search.js';

/**
 * Where a candidate's resolution stops (beyond the end of the game). `reply` (M5l) plays on
 * through the opponent's next turn (its shooting and fight phases and its end-of-turn scoring).
 */
type Until = 'attack' | 'fightPhase' | 'reply';

/** The meter of the decision being made (set by `championAction`; the search is synchronous). */
let meter: StepMeter | null = null;

/** Who answers the opponent's decisions in a `reply` look-ahead (set by `championAction`). */
let opponentModel: Policy = chooseAction;

/**
 * Called after each search that compared candidates, with what was offered and what was picked
 * (training counts these into the search-order priors; M5l). Null outside training.
 */
export type SearchObserver = (group: string, kinds: readonly string[], picked: number) => void;
let observer: SearchObserver | null = null;

/** Sets (or clears, with null) the search observer. */
export function observeSearch(fn: SearchObserver | null): void {
  observer = fn;
}

const SALT = { targets: 101, fightOrder: 202, charges: 303, pileIn: 404, reply: 505 } as const;

function prior(config: NpcConfig, name: string, fallback: number): number {
  return config.priors[name] ?? fallback;
}

function hashId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0;
  return h;
}

/** A turn's place in the game: two per battle round. */
const turnKey = (s: GameState): number => 2 * s.round + s.turnIndex;

/**
 * Applies `action`, then answers every decision with the baseline until `until`: an attack
 * ends at the next `main` or `fightPick` (anyone's); the fight phase ends at the next `main`
 * decision that is not `player`'s own charge or combat phase. With those two a turn never rolls
 * over, so the opponent's next turn is never played. `reply` plays on until the opponent's next
 * turn has ended (its decisions answered by `opponentModel`, `player`'s by the baseline).
 */
function playOut(
  engine: Engine,
  state: GameState,
  action: Action,
  player: PlayerId,
  until: Until,
  opts?: BehaviourOpts,
): GameState {
  if (until === 'reply') return playReply(engine, state, action, player, opts);
  let s = engine.apply(state, action).state;
  for (let i = 0; i < RESOLVE_MAX_ACTIONS; i++) {
    const d = engine.decision(s);
    if (!d) return s;
    if (d.kind === 'main') {
      if (until === 'attack') return s;
      if (d.player !== player) return s;
      if (d.phase !== 'charge' && d.phase !== 'combat') return s;
    } else if (until === 'attack' && d.kind === 'fightPick') return s;
    const act = d.player === player ? chooseAction(engine, s, opts) : opponentPolicy()(engine, s);
    s = engine.apply(s, act).state;
  }
  return s;
}

/** Actions a `reply` look-ahead may answer before it stops (a loop guard over two turns). */
const REPLY_MAX_ACTIONS = 4 * RESOLVE_MAX_ACTIONS;

/**
 * The `reply` look-ahead (M5l): applies `action`, then plays the rest of `player`'s turn with
 * the baseline and the opponent's next turn with `opponentModel` (the baseline by default),
 * stopping once that turn has ended, so its shooting, fights and end-of-turn scoring count.
 * A double turn for `player` in between is played too. Stops at the end of the game.
 */
function playReply(
  engine: Engine,
  state: GameState,
  action: Action,
  player: PlayerId,
  opts?: BehaviourOpts,
): GameState {
  const them = opponent(player);
  const start = turnKey(state);
  let theirs: number | null = null;
  let s = engine.apply(state, action).state;
  for (let i = 0; i < REPLY_MAX_ACTIONS; i++) {
    const d = engine.decision(s);
    if (!d) return s;
    const k = turnKey(s);
    if (theirs !== null && k !== theirs) return s;
    if (k !== start && theirs === null && s.active === them && d.kind !== 'priority') theirs = k;
    if (k - start > 4) return s;
    const act = d.player === player ? chooseAction(engine, s, opts) : opponentModel(engine, s);
    s = engine.apply(s, act).state;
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
  /** The kind of decision (phase and option type), for the search-order priors (M5l). */
  group?: string;
  /** Each candidate's kind within `group` (parallel to `candidates`). */
  kinds?: string[];
}

/** The prior key of a candidate kind's pick rate: `order.<group>.<kind>`. */
export const orderKey = (group: string, kind: string): string => `order.${group}.${kind}`;

/**
 * The plan's candidates in search order (M5l): the baseline's choice stays first (the others are
 * measured against it), the rest by the pick rate learned for their kind
 * (`priors['order.<group>.<kind>']`, fitted by `pnpm train`), highest first; ties and kinds
 * without a prior keep the plan's order.
 */
export function orderedCandidates(config: NpcConfig, plan: SearchPlan): Action[] {
  const { candidates, group, kinds } = plan;
  if (!group || !kinds || candidates.length < 3) return candidates;
  const rate = (i: number) => config.priors[orderKey(group, kinds[i]!)] ?? 0;
  const rest = candidates.slice(1).map((c, j) => ({ c, i: j + 1, r: rate(j + 1) }));
  rest.sort((a, b) => b.r - a.r || a.i - b.i);
  return [candidates[0]!, ...rest.map((x) => x.c)];
}

/**
 * The best of `candidates` (the baseline's choice first), by the mean value over forked
 * samples; a later candidate must beat the first by `switchMargin`. With the `reply` switch a
 * charge is scored after the opponent's next turn instead (M5l).
 */
function searchCandidates(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  plan: SearchPlan,
): Action {
  const { player, salt, marginName = 'switchMargin' } = plan;
  const { until, engaged = false } = plan;
  const candidates = orderedCandidates(config, plan);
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
  const opts = behaviourOpts(config);
  const scoreOf = (action: Action, to: Until, n: number, eng: boolean): number | null => {
    let total = 0;
    for (let k = 0; k < n; k++) {
      try {
        total += value(
          config,
          engine,
          playOut(engine, forkChance(state, salt, k), action, player, to, opts),
          player,
          eng,
        );
      } catch (e) {
        if (e instanceof IllegalActionError) return null;
        throw e;
      }
    }
    return total / n;
  };
  const picked = pickBest(
    candidates,
    (action) => {
      const v = scoreOf(action, until, samples, engaged);
      return v === null ? null : v - (action === first ? 0 : margin);
    },
    budget,
  );
  if (meter) meter.used += budget.used;
  let best = picked.best ?? first;
  if (engaged && best !== first) {
    best = replyVeto(engine, state, config, player, best, first, 'charge', salt);
  }
  if (observer && plan.group && plan.kinds) {
    observer(plan.group, plan.kinds, plan.candidates.indexOf(best));
  }
  return best;
}

/** Bits of `priors.replyOff` that switch the `reply` look-ahead off for one kind of plan. */
const REPLY_OFF = { charge: 1, move: 2 } as const;

/**
 * The `reply` switch (M5l): a plan made at the end of movement (a planned move's placement) or
 * in the charge phase (a charge declaration) that departs from the baseline's choice must also
 * be better after the opponent's next turn (its shooting and fights, by `opponentModel`),
 * averaged over `replySamples` forked samples; otherwise the baseline's choice stands. Costs two
 * search steps; with fewer left in the decision's budget, `chosen` stands unchecked.
 */
function replyVeto(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  player: PlayerId,
  chosen: Action,
  baseline: Action,
  kind: keyof typeof REPLY_OFF,
  salt: number = SALT.reply,
): Action {
  if (!config.features.reply) return chosen;
  if (Math.floor(prior(config, 'replyOff', 0)) & REPLY_OFF[kind]) return chosen;
  if (JSON.stringify(chosen) === JSON.stringify(baseline)) return chosen;
  const left = Math.min(
    meter ? meter.cap - meter.used : DECISION_NODES,
    prior(config, 'nodes', 12),
  );
  if (left < 2) return chosen;
  if (meter) meter.used += 2;
  const n = Math.max(1, Math.floor(prior(config, 'replySamples', 1)));
  const opts = behaviourOpts(config);
  const score = (action: Action): number | null => {
    let total = 0;
    for (let k = 0; k < n; k++) {
      try {
        const after = playReply(engine, forkChance(state, salt, k), action, player, opts);
        total += value(config, engine, after, player, false);
      } catch (e) {
        if (e instanceof IllegalActionError) return null;
        throw e;
      }
    }
    return total / n;
  };
  const mine = score(chosen);
  if (mine === null) return baseline;
  const theirs = score(baseline);
  if (theirs === null) return chosen;
  const margin = prior(config, kind === 'move' ? 'replyMoveMargin' : 'replyMargin', 0);
  return mine < theirs + margin ? baseline : chosen;
}

/** Whole-unit allocations: every weapon at one enemy, for the enemies all weapons can reach. */
function wholeUnitTargets(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  mode: 'shoot' | 'fight',
  max: number,
  opts?: BehaviourOpts,
): Allocation[][] {
  const options = engine.targetOptions(state, unit.id, mode);
  if (options.length === 0) return [];
  // Weapons of which only one attacks at a time count as one: the best of them at each enemy.
  const byGroup = new Map<string, typeof options>();
  for (const w of options) {
    const key = w.exclusive ?? w.weaponId;
    byGroup.set(key, [...(byGroup.get(key) ?? []), w]);
  }
  const groups = [...byGroup.values()];
  const best = (group: typeof options, id: string) =>
    group
      .flatMap((w) => w.targets.filter((t) => t.unit === id).map((t) => ({ w, t })))
      .sort((a, b) => b.t.expectedDamage - a.t.expectedDamage)[0];
  const totals = new Map<string, number>();
  for (const w of options) for (const t of w.targets) totals.set(t.unit, 0);
  for (const group of groups) {
    for (const id of [...totals.keys()]) {
      const hit = best(group, id);
      if (!hit) totals.delete(id);
      else totals.set(id, totals.get(id)! + hit.t.expectedDamage);
    }
  }
  const rank = (id: string, dmg: number): number => {
    const u = state.units[id]!;
    const last = opts?.deprioritiseTerrain || mode === 'shoot';
    if (last && isFactionTerrainUnit(engine.scenario, u)) return dmg * 0.01;
    if (opts?.focusTeleporters) return dmg * teleportFocusMultiplier(engine.scenario, u);
    return dmg;
  };
  return [...totals.entries()]
    .sort((a, b) => rank(b[0], b[1]) - rank(a[0], a[1]) || (a[0] < b[0] ? -1 : 1))
    .slice(0, max)
    .map(([id]) => groups.map((g) => ({ weaponId: best(g, id)!.w.weaponId, target: id })));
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
): { candidates: Action[]; kinds: string[] } {
  const opts = behaviourOpts(config);
  const base = bestAllocations(engine, state, unit, mode, opts);
  if (base.allocations.length === 0) return { candidates: [baseline], kinds: ['base'] };
  const baseAoa =
    (baseline.t === 'shoot' || baseline.t === 'targets') && baseline.allOutAttack === true;
  const out: Action[] = [baseline];
  const kinds = ['base'];
  if (
    canAllOutAttack(state, unit) &&
    !commandBlocker(engine.scenario, state, unit.owner, 'allOutAttack', unit)
  ) {
    out.push(make(base.allocations, !baseAoa));
    kinds.push('aoa');
  }
  const max = Math.max(1, Math.floor(prior(config, 'maxCandidates', 5))) - out.length;
  wholeUnitTargets(engine, state, unit, mode, max, opts).forEach((alloc, i) => {
    if (sameAllocations(alloc, base.allocations)) return;
    out.push(make(alloc, baseAoa));
    kinds.push(`whole${i + 1}`);
  });
  return { candidates: out, kinds };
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
  const { candidates, kinds } = attackCandidates(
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
  return {
    player,
    candidates,
    until: 'attack',
    salt: SALT.targets + hashId(unit.id),
    group: 'shoot',
    kinds,
  };
}

function fightTargetsPlan(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  d: Extract<Decision, { kind: 'targets' }>,
  baseline: Action,
): SearchPlan {
  const unit = state.units[d.unit]!;
  const { candidates, kinds } = attackCandidates(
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
  return {
    player: d.player,
    candidates,
    until: 'attack',
    salt: SALT.targets + hashId(unit.id),
    group: d.mode === 'shoot' ? 'shootTargets' : 'fightTargets',
    kinds,
  };
}

function fightOrderPlan(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  d: Extract<Decision, { kind: 'fightPick' }>,
  baseline: Action,
): SearchPlan | null {
  if (baseline.t !== 'fight') return null;
  const opts = behaviourOpts(config);
  const max = Math.max(1, Math.floor(prior(config, 'fightCandidates', 3)));
  const others = unitsOf(state, d.player)
    .filter(
      (u) => u.id !== baseline.unit && engine.unitOptions(state, u.id).some((o) => o.t === 'fight'),
    )
    .map((u) => ({ u, v: bestAllocations(engine, state, u, 'fight', opts).value }))
    .sort((a, b) => b.v - a.v || (a.u.id < b.u.id ? -1 : 1))
    .slice(0, max - 1)
    .map(({ u }): Action => ({ t: 'fight', unit: u.id }));
  return {
    player: d.player,
    candidates: [baseline, ...others],
    until: 'fightPhase',
    salt: SALT.fightOrder,
    group: 'fightOrder',
    kinds: ['base', ...others.map((_, i) => `alt${i + 1}`)],
  };
}

/** What the last board looked like, and which of its units had room to charge there. */
const CHARGE_ROOM = new WeakMap<Engine, { board: string; room: Map<UnitId, boolean> }>();

/**
 * `hasChargeRoom` on a 12, remembered while no model moves and no effect changes: the search is
 * long for a unit of forty, and a charge phase asks it again at every decision.
 */
function roomToCharge(
  engine: Engine,
  state: GameState,
  unit: UnitId,
  opts: BehaviourOpts,
): boolean {
  const models = Object.values(state.units).flatMap((u) =>
    u.status === 'battlefield'
      ? [u.id, u.charged, ...u.models.flatMap((m) => (m.alive ? [m.x, m.y, m.rot] : [0]))]
      : [],
  );
  const board = JSON.stringify([models, state.effects ?? [], opts]);
  let last = CHARGE_ROOM.get(engine);
  if (last?.board !== board) {
    last = { board, room: new Map() };
    CHARGE_ROOM.set(engine, last);
  }
  const known = last.room.get(unit);
  if (known !== undefined) return known;
  const room = hasChargeRoom(engine, state, unit, 12, opts);
  last.room.set(unit, room);
  return room;
}

/**
 * `player`'s units that could reach an enemy with a charge but have no room to end one, even on a
 * 12: other bases stand in the way. Declaring it would only throw the charge away.
 */
export function walledOff(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  opts: BehaviourOpts,
): UnitId[] {
  return unitsOf(state, player)
    .filter((u) => {
      if (!engine.unitOptions(state, u.id).some((o) => o.t === 'charge')) return false;
      if (staysOutOfCombat(engine, state, u)) return false;
      const gap = nearestEnemy(engine, state, u, true)?.gap ?? Infinity;
      return gap <= 12.5 && !roomToCharge(engine, state, u.id, opts);
    })
    .map((u) => u.id);
}

/**
 * `player`'s units that a Battle Tactic met now would be lost without (RG9): standing still earns
 * its VP at the end of the turn, a charge may carry them off their spot or get them killed.
 */
export function onTacticDuty(engine: Engine, state: GameState, player: PlayerId): UnitId[] {
  const { scenario } = engine;
  if (state.seizedThisRound === player && state.turnIndex === 0) return [];
  const met = scenario.armies[player].tacticCards.filter(
    (card) => liveTacticCheck(scenario, state, player, card.id)?.met,
  );
  if (met.length === 0) return [];
  return unitsOf(state, player)
    .filter((u) => {
      if (u.status !== 'battlefield') return false;
      const gone = { ...u, status: 'destroyed' as const };
      const without = { ...state, units: { ...state.units, [u.id]: gone } };
      return met.some((card) => !liveTacticCheck(scenario, without, player, card.id)?.met);
    })
    .map((u) => u.id);
}

function chargePlan(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  player: PlayerId,
  baseline: Action,
  noRoom: readonly UnitId[] = [],
): SearchPlan | null {
  const opts = behaviourOpts(config);
  const max = Math.max(1, Math.floor(prior(config, 'chargeCandidates', 3)));
  const chargers = unitsOf(state, player)
    .filter((u) => !noRoom.includes(u.id))
    .filter((u) => engine.unitOptions(state, u.id).some((o) => o.t === 'charge'))
    .map((u) => {
      const near = nearestEnemy(engine, state, u, Boolean(opts.deprioritiseTerrain));
      return { u, near, gap: near?.gap ?? Infinity };
    })
    // A 2D6 roll above 12 never succeeds; the nearest units first.
    .filter(({ gap }) => gap <= 12.5)
    .sort((a, b) => a.gap - b.gap || (a.u.id < b.u.id ? -1 : 1));
  if (chargers.length === 0) return null;
  const candidates: Action[] = [baseline];
  const kinds = ['base'];
  const add = (a: Action, kind: string): void => {
    if (candidates.some((c) => JSON.stringify(c) === JSON.stringify(a))) return;
    candidates.push(a);
    kinds.push(kind);
  };
  // Kinds: `charge<n>` for the n-th nearest charger, `pass`.
  chargers.forEach(({ u, near }, i) => {
    if (candidates.length >= max) return;
    // A ranged unit stays out of melee, as in the baseline.
    if (staysOutOfCombat(engine, state, u)) return;
    if (opts.safeHeroes && near && supportHeroChargeUnsafe(engine.scenario, state, u, near.enemy)) {
      return;
    }
    add({ t: 'charge', unit: u.id }, `charge${i + 1}`);
  });
  if (candidates.length < max) add({ t: 'pass' }, 'pass');
  return {
    player,
    candidates,
    until: 'attack',
    salt: SALT.charges,
    engaged: true,
    group: 'charge',
    kinds,
  };
}

function pileInPlan(d: Extract<Decision, { kind: 'place' }>, baseline: Action): SearchPlan | null {
  if (baseline.t !== 'place') return null;
  return {
    player: d.player,
    candidates: [baseline, { t: 'pass' }],
    until: 'attack',
    salt: SALT.pileIn + hashId(d.unit),
    marginName: 'pileInMargin',
    group: 'pileIn',
    kinds: ['base', 'pass'],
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
  noRoom?: readonly UnitId[],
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
    return chargePlan(engine, state, config, d.player, baseline, noRoom);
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
  replyModel?: Policy,
): Action {
  meter = steps ?? null;
  opponentModel = replyModel ?? opponentPolicy();
  try {
    return championChoice(engine, state, config);
  } finally {
    meter = null;
    opponentModel = chooseAction;
  }
}

/** `engine` offering no abilities of `units`: they stay for a Battle Tactic the plan completes. */
function withoutAbilities(engine: Engine, units: readonly UnitId[]): Engine {
  return {
    ...engine,
    unitOptions: (s, id) => {
      const options = engine.unitOptions(s, id);
      return units.includes(id) ? options.filter((o) => o.t !== 'ability') : options;
    },
  };
}

function championChoice(engine: Engine, state: GameState, config: NpcConfig): Action {
  const decision = engine.decision(state);
  if (decision) {
    const bpAction = battleplanRules(engine.scenario.battlefield.id).npcAction?.(
      engine,
      state,
      decision,
    );
    if (bpAction) return bpAction;
  }
  const opts = behaviourOpts(config);
  const charging = decision?.kind === 'main' && decision.phase === 'charge';
  const noRoom = [
    ...(charging && opts.smartCharge ? walledOff(engine, state, decision.player, opts) : []),
    ...(charging && (config.priors.moveRunway ?? 0) > 0
      ? onTacticDuty(engine, state, decision.player)
      : []),
  ];
  const baseOpts = noRoom.length > 0 ? { ...opts, noRoom } : opts;
  let baseline = chooseAction(engine, state, baseOpts);
  if (
    config.features.movement &&
    (config.priors.moveRunway ?? 0) > 0 &&
    decision?.kind === 'main' &&
    decision.phase === 'movement' &&
    baseline.t === 'ability'
  ) {
    const { unit, target } = baseline;
    const duty = planDuty(engine, state, config, decision.player);
    if (duty.includes(unit) || (target !== undefined && duty.includes(target))) {
      baseline = chooseAction(withoutAbilities(engine, duty), state, { ...baseOpts, stay: duty });
    }
  }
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
      if (placed) return replyVeto(engine, state, config, d.player, placed, baseline, 'move');
    }
  }
  const plan = searchPlan(engine, state, config, baseline, noRoom);
  return plan ? searchCandidates(engine, state, config, plan) : baseline;
}
