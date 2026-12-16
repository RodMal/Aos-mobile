/**
 * The NPC's model of its opponent, the owner (M5m). Learned from the owner's finished games
 * (`src/ai/memory.ts`): how often the owner charges by distance, which kinds of unit the owner
 * attacks, and how the owner spends commands in reactions.
 *
 * The model is used in two places:
 * - `modelPolicy` answers the owner's decisions in the champion's look-aheads (`resolve`, the
 *   charge and fight play-outs, the hero-phase and priority simulations): the baseline's answer,
 *   changed only where the owner's games clearly disagree with it.
 * - `chargeRate` scales the charge threat the movement planner fears from an enemy unit.
 *
 * Without a model (`withOpponent` never called) the champion plays exactly as before: the owner
 * is answered by the baseline and every charge in reach is feared.
 *
 * Pure: plain JSON in, no clock, no `Math.random`, never reads `state.rng`.
 */
import {
  hasKeyword,
  unitDistance,
  unitsOf,
  opponent as other,
  type Action,
  type Engine,
  type GameState,
  type PlayerId,
  type UnitState,
} from '../engine/index.js';
import { CHARGE_GAP, chooseAction, isRanged, staysOutOfCombat } from './baseline.js';
import type { Policy } from './search.js';

/** A decayed count: `[times it happened, times it could have]`. */
export type Count = [number, number];

/** Upper bounds (edge-to-edge inches to the nearest enemy) of the charge-rate buckets. */
export const CHARGE_BUCKETS = [2, 4, 6, 8, 10, 12] as const;

/** Kinds of target the owner attacks. */
export const TARGET_KINDS = ['hero', 'monster', 'ranged', 'other'] as const;
export type TargetKind = (typeof TARGET_KINDS)[number];

export interface OpponentModel {
  /** Per `CHARGE_BUCKETS` bucket: charges declared, chances (a melee unit able to charge). */
  charge: Count[];
  /** Per target kind: attacks at that kind, attacks where that kind could be targeted. */
  targets: Record<string, Count>;
  /** Per command (reactions): times used, times offered. */
  commands: Record<string, Count>;
}

export function emptyModel(): OpponentModel {
  return { charge: CHARGE_BUCKETS.map(() => [0, 0] as Count), targets: {}, commands: {} };
}

/** The bucket index of a charge gap (gaps beyond 12" land in the last bucket). */
export function chargeBucket(gap: number): number {
  const i = CHARGE_BUCKETS.findIndex((b) => gap <= b);
  return i < 0 ? CHARGE_BUCKETS.length - 1 : i;
}

/** The kind of target a unit is, for the owner's attack preferences. */
export function targetKind(engine: Engine, unit: UnitState): TargetKind {
  if (hasKeyword(engine.scenario, unit, 'HERO')) return 'hero';
  if (hasKeyword(engine.scenario, unit, 'MONSTER')) return 'monster';
  return isRanged(engine, unit) ? 'ranged' : 'other';
}

/** Evidence needed (decayed count of chances) before the policy departs from the baseline. */
export const MIN_EVIDENCE = 3;

/** Smoothed rate: `(hits + prior * m) / (chances + m)`. */
function rate(c: Count | undefined, prior: number, m = 2): number {
  const [hits, chances] = c ?? [0, 0];
  return (hits + prior * m) / (chances + m);
}

/** The edge-to-edge gap from `unit` to its nearest enemy (as the baseline measures it). */
function nearestGap(engine: Engine, state: GameState, unit: UnitState): number {
  let best = Infinity;
  for (const e of unitsOf(state, other(unit.owner))) {
    best = Math.min(best, unitDistance(engine.scenario, unit, e));
  }
  return best;
}

/**
 * Melee units of `player` that may declare a charge now: those the baseline would charge with
 * (`staysOutOfCombat`, so a Stegadon the Seraphon plan sends in counts, D1h).
 */
export function chargeCandidates(engine: Engine, state: GameState, player: PlayerId): UnitState[] {
  return unitsOf(state, player).filter(
    (u) =>
      !u.isManifestation &&
      !staysOutOfCombat(engine, state, u) &&
      engine.unitOptions(state, u.id).some((o) => o.t === 'charge'),
  );
}

/**
 * Records what `player` did at this decision into `model` (mutated). `seen` holds the charge
 * chances already counted (one per unit per turn).
 */
export function observeDecision(
  engine: Engine,
  state: GameState,
  action: Action,
  player: PlayerId,
  model: OpponentModel,
  seen: Set<string>,
): void {
  const d = engine.decision(state);
  if (!d || d.player !== player) return;
  if (d.kind === 'main' && d.phase === 'charge') {
    const turn = `${state.round}:${state.turnIndex}`;
    for (const u of chargeCandidates(engine, state, player)) {
      const key = `${turn}:${u.id}`;
      const b = chargeBucket(nearestGap(engine, state, u));
      if (!seen.has(key)) {
        seen.add(key);
        model.charge[b]![1]++;
      }
      if (action.t === 'charge' && action.unit === u.id) model.charge[b]![0]++;
    }
    return;
  }
  if (d.kind === 'reaction') {
    const offered = new Set<string>();
    for (const o of d.options) if (o.command) offered.add(o.command);
    for (const c of offered) {
      const n = (model.commands[c] ??= [0, 0]);
      n[1]++;
      if (action.t === 'command' && action.command === c) n[0]++;
    }
    return;
  }
  const attack =
    d.kind === 'targets' && action.t === 'targets'
      ? { unit: d.unit, mode: d.mode, allocations: action.allocations }
      : d.kind === 'main' && action.t === 'shoot'
        ? { unit: action.unit, mode: 'shoot' as const, allocations: action.allocations }
        : null;
  if (!attack || attack.allocations.length === 0) return;
  const options = engine.targetOptions(state, attack.unit, attack.mode);
  for (const a of attack.allocations) {
    const legal = options.find((w) => w.weaponId === a.weaponId);
    if (!legal) continue;
    const kinds = new Set(
      legal.targets.flatMap((t) =>
        state.units[t.unit] ? [targetKind(engine, state.units[t.unit]!)] : [],
      ),
    );
    if (kinds.size < 2) continue; // no choice of kind
    const picked = state.units[a.target];
    if (!picked) continue;
    const pk = targetKind(engine, picked);
    for (const k of kinds) {
      const n = (model.targets[k] ??= [0, 0]);
      n[1]++;
      if (k === pk) n[0]++;
    }
  }
}

/**
 * The baseline's own charge rate by bucket (it charges a melee unit within 7.5"): the prior the
 * owner's rates are smoothed towards.
 */
const BASELINE_CHARGE = [1, 1, 1, 0.75, 0, 0];

/** The owner's smoothed charge rate in each bucket. */
export function chargeRates(model: OpponentModel): number[] {
  return CHARGE_BUCKETS.map((_, i) => rate(model.charge[i], BASELINE_CHARGE[i]!));
}

/**
 * Where the policy charges unlike the baseline: the owner's observed (unsmoothed) rate in the
 * bucket is at least `CHARGE_MORE` (charges almost always) or at most `CHARGE_LESS` (almost
 * never). In between the baseline decides, so a model learned from the baseline plays as it.
 *
 * Each departure is a disagreement with the baseline's own rule (charge when the nearest enemy
 * is within `CHARGE_GAP`), so it applies only on that rule's other side: the policy declines a
 * charge from within `CHARGE_GAP` and adds one from beyond it. A charge the baseline declares
 * from beyond `CHARGE_GAP` (a Stegadon after Stegadon Charge, 3D6, D1h) or holds back from
 * within it (the Seraphon plan's checks, Lead the Stampede last) has a reason of its own that
 * the owner's rate by distance says nothing about, so the baseline decides it.
 */
const CHARGE_MORE = 0.9;
const CHARGE_LESS = 0.1;
/**
 * Commands the owner uses at least `CMD_MORE` of the times they are offered are used; those it
 * used at most `CMD_LESS` of the times are declined. (The baseline's own rates sit between:
 * it spends CP only when it can spare them.)
 */
const CMD_MORE = 0.75;
const CMD_LESS = 0.02;

/** The observed rate of a count with enough evidence, else null. */
function observed(c: Count | undefined): number | null {
  return c && c[1] >= MIN_EVIDENCE ? c[0] / c[1] : null;
}
/** A target kind the owner picks at least this often when it could is preferred. */
const TARGET_MORE = 0.75;

function chargeAction(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  base: Action,
  model: OpponentModel,
): Action {
  const seen = (b: number) => observed(model.charge[b]);
  const units = chargeCandidates(engine, state, player);
  const bucket = (u: UnitState) => chargeBucket(nearestGap(engine, state, u));
  if (base.t === 'charge') {
    const u = state.units[base.unit];
    if (!u || staysOutOfCombat(engine, state, u)) return base;
    const gap = nearestGap(engine, state, u);
    if (gap > CHARGE_GAP) return base;
    const r = seen(chargeBucket(gap));
    if (r === null || r > CHARGE_LESS) return base;
    // The owner would not charge from here: another unit the owner would charge with, or end.
    const alt = units.find((x) => {
      const rx = seen(bucket(x));
      return x.id !== u.id && rx !== null && rx >= CHARGE_MORE;
    });
    return alt ? { t: 'charge', unit: alt.id } : { t: 'pass' };
  }
  if (base.t !== 'pass') return base;
  const eager = units.find((u) => {
    const gap = nearestGap(engine, state, u);
    return gap > CHARGE_GAP && (seen(chargeBucket(gap)) ?? 0) >= CHARGE_MORE;
  });
  return eager ? { t: 'charge', unit: eager.id } : base;
}

function reactionAction(
  state: GameState,
  d: Extract<ReturnType<Engine['decision']>, { kind: 'reaction' }>,
  base: Action,
  model: OpponentModel,
): Action {
  const cp = state.players[d.player].cp;
  const r = (c: string) => observed(model.commands[c]);
  if (base.t === 'command') {
    const used = r(base.command);
    if (used === null || used > CMD_LESS) return base;
  } else if (base.t !== 'pass') {
    return base;
  }
  const use = d.options.find(
    (o) =>
      o.command &&
      cp >= o.cost &&
      !(base.t === 'command' && o.command === base.command) &&
      (r(o.command) ?? 0) >= CMD_MORE,
  );
  if (use) return { t: 'command', command: use.command!, unit: use.unit };
  return { t: 'pass' };
}

/** The kind the owner clearly prefers to attack, or null. */
export function preferredTarget(model: OpponentModel): TargetKind | null {
  let best: TargetKind | null = null;
  let bestRate = TARGET_MORE;
  for (const k of TARGET_KINDS) {
    const c = model.targets[k];
    if (!c || c[1] < MIN_EVIDENCE) continue;
    const v = rate(c, 0.5);
    if (v >= bestRate) {
      best = k;
      bestRate = v;
    }
  }
  return best;
}

function retarget(
  engine: Engine,
  state: GameState,
  unit: string,
  mode: 'shoot' | 'fight',
  allocations: readonly { weaponId: string; target: string }[],
  kind: TargetKind,
): { weaponId: string; target: string }[] | null {
  const options = engine.targetOptions(state, unit, mode);
  let changed = false;
  const out = allocations.map((a) => {
    const current = state.units[a.target];
    if (current && targetKind(engine, current) === kind) return a;
    const legal = options.find((w) => w.weaponId === a.weaponId);
    const pick = legal?.targets.find(
      (t) => state.units[t.unit] && targetKind(engine, state.units[t.unit]!) === kind,
    );
    if (!pick) return a;
    changed = true;
    return { weaponId: a.weaponId, target: pick.unit };
  });
  return changed ? out : null;
}

/** True when the engine accepts `action` now. */
function legal(engine: Engine, state: GameState, action: Action): boolean {
  try {
    engine.apply(state, action);
    return true;
  } catch {
    return false;
  }
}

/**
 * A policy for the owner: the baseline, except where the model clearly disagrees with it (each
 * departure needs `MIN_EVIDENCE` and a rate well away from the baseline's).
 */
export function modelPolicy(model: OpponentModel): Policy {
  const prefer = preferredTarget(model);
  return (engine, state) => {
    const base = chooseAction(engine, state);
    const d = engine.decision(state);
    if (!d) return base;
    if (d.kind === 'main' && d.phase === 'charge') {
      return chargeAction(engine, state, d.player, base, model);
    }
    if (d.kind === 'reaction') return reactionAction(state, d, base, model);
    if (prefer && base.t === 'targets' && d.kind === 'targets') {
      const allocations = retarget(engine, state, d.unit, d.mode, base.allocations, prefer);
      const alt: Action | null = allocations ? { ...base, allocations } : null;
      return alt && legal(engine, state, alt) ? alt : base;
    }
    if (prefer && base.t === 'shoot') {
      const allocations = retarget(engine, state, base.unit, 'shoot', base.allocations, prefer);
      const alt: Action | null = allocations ? { ...base, allocations } : null;
      return alt && legal(engine, state, alt) ? alt : base;
    }
    return base;
  };
}

/** What the champion assumes about its opponent during one decision. */
export interface OpponentContext {
  /** Answers the opponent's decisions in look-aheads. */
  policy: Policy;
  /** Chance the opponent declares a charge that needs `gap` inches (1 without a model). */
  chargeRate(gap: number): number;
}

/** The champion's opponent context from a learned model. */
export function opponentContext(model: OpponentModel): OpponentContext {
  const rates = chargeRates(model);
  return {
    policy: modelPolicy(model),
    chargeRate: (gap) => {
      const b = chargeBucket(gap);
      return (model.charge[b]?.[1] ?? 0) >= MIN_EVIDENCE ? rates[b]! : 1;
    },
  };
}

let current: OpponentContext | null = null;

/** Runs `fn` with `ctx` as the opponent context (the search is synchronous). */
export function withOpponent<T>(ctx: OpponentContext | null | undefined, fn: () => T): T {
  if (!ctx) return fn();
  const before = current;
  current = ctx;
  try {
    return fn();
  } finally {
    current = before;
  }
}

/** Who answers the opponent's decisions in look-aheads: the model, else the baseline. */
export function opponentPolicy(): Policy {
  return current?.policy ?? chooseAction;
}

/** The chance the opponent charges across `gap` inches: 1 without a model. */
export function opponentChargeRate(gap: number): number {
  return current ? current.chargeRate(gap) : 1;
}
