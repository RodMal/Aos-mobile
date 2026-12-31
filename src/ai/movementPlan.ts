/**
 * Movement and objective planning (M5i), behind the `movement` switch.
 *
 * At each movement-phase decision the NPC plans the phase for the units it may move freely (not
 * in combat, not manifestations or faction terrain). Units the Seraphon plan directs
 * (`seraphonGoal`, I127) keep that plan: their only candidate is the baseline's move (with the
 * `seraphonPlanner` switch they are planned like the others, that move as their default).
 *
 * 1. Each unit gets candidate destinations: the baseline's own move (normal or run, as the
 *    baseline decides), hold, each objective no enemy contests within a normal move or a run
 *    (not for Monsters, and not when the baseline's move sets up a charge), a charge set-up on
 *    the enemy it hurts most, a screen in front of the friend most at risk, and, for a fragile
 *    Hero (`fragile`), away from enemy threat and a kiting spot in its range beyond the likely
 *    charge.
 * 2. Each candidate is scored from the spot it reaches (a straight-line estimate): what the unit
 *    can shoot or charge this turn, less (fragile Heroes only) what it would lose on the trade
 *    in the enemy's turn, plus `moveKeepBonus` for the baseline's own move.
 * 3. A greedy beam (width at most 3, `moveBeam`) assigns one unit at a time; a plan's value also
 *    counts the objectives it would control at the end of the turn (Into the Fire's VP in
 *    points, `moveVpPoints`, less the opponent's at `moveDenyWeight`), so two units do not both
 *    walk to one objective.
 *
 * The units then move in army order, as the baseline's do: a unit the plan leaves to the
 * baseline gets the baseline's own `movementAction` and placement, so with no departure the
 * planner plays exactly as the baseline. A departure is declared only once `moveTowards`
 * (`placement.ts`) finds a legal placement for it. The plan is made again at every decision,
 * and at the placement from the state before the declaration, so the NPC keeps no state.
 *
 * Measured on self-play seeds (I132): weighing the threat for every unit, or for Wizards,
 * Priests and Skinks, lost many games (the baseline's aggression wins), so those were narrowed.
 * Tunables are priors (`move*`) in `NpcConfig.priors`. Pure: no clock, no `Math.random`, never
 * reads `state.rng`.
 */
import { activeObjectives, isObjectiveRemoved } from '../rules/core/objectives.js';
import {
  ashCloudsBlocksEntry,
  enemyChargeableOutsideNeutral,
  objectiveReachableOutsideNeutral,
  pointStrictlyInNeutralTerritory,
} from '../rules/battleplans/hiddenUnderAshClouds.js';
import {
  aliveCount,
  controlScores,
  enemiesInCombat,
  expectedAttacks,
  expectedDamage,
  opponent,
  profileOf,
  isFactionTerrainUnit,
  unitCentre,
  unitDistance,
  unitFootprints,
  unitsOf,
  type Action,
  type Decision,
  type Engine,
  type GameState,
  type PlayerId,
  type UnitId,
  type UnitState,
} from '../engine/index.js';
import { sweepKind } from '../engine/sweep.js';
import { contestedObjective } from '../rules/core/objectives.js';
import { underdog } from '../rules/core/round.js';
import {
  CHARGE_GAP,
  destination,
  isRanged,
  movementAction,
  nearestEnemy,
  staysOutOfCombat,
} from './baseline.js';
import {
  behaviourOpts,
  hammerExposureAt,
  isMainHammer,
  teleportFocusMultiplier,
  type BehaviourOpts,
} from './heuristics.js';
import { opponentChargeRate } from './opponent.js';
import type { NpcConfig } from './params/schema.js';
import { moveTowards } from './placement.js';
import { seraphonGoal, seraphonRole } from './seraphonPlan.js';
import { ambushWorth, twoDiceChance } from './sylvaneth.js';
import {
  buildTacticPlanCtx,
  tacticCandidates,
  tacticCeiling,
  tacticPlanScore,
  type MoveReach,
  type PlanUnitPos,
  type TacticPlanCtx,
} from './tacticPlan.js';

type Point = { x: number; y: number };
type Kind = 'hold' | 'normal' | 'run' | 'retreat';
type Why =
  'hold' | 'default' | 'objective' | 'advance' | 'away' | 'kite' | 'setUp' | 'screen' | 'tactic';

interface Candidate {
  why: Why;
  kind: Kind;
  /** Where `moveTowards` heads, and how far at most. */
  target: Point;
  distance: number;
  /** The estimated centre after the move. */
  at: Point;
  /** Attack value, less the threat cost of a fragile Hero, plus bonuses, in points. */
  score: number;
  /** Control contributed to each objective from `at`. */
  control: Map<string, number>;
  /** The baseline's own choice: the baseline then declares and places the move itself. */
  base: boolean;
  /** An `advance`: the objective it is on its way to and what that is worth, counted once. */
  goal?: { id: string; worth: number };
  /** The unit standing at `at` (`plannedPositions`). */
  position?: PlanUnitPos;
  /** A run that may fall short of `at`: how likely it does not (RG9). */
  chance?: number;
  /** The run uses At the Double (RG9). */
  double?: boolean;
}

interface Planned {
  unit: UnitState;
  /** Fixed: the Seraphon plan moves it; its only candidate is the baseline's move. */
  fixed: boolean;
  candidates: Candidate[];
  /** Control it contributes now (taken off when it is planned elsewhere). */
  current: Map<string, number>;
}

interface Node {
  steps: { unit: number; cand: number }[];
  done: Set<number>;
  own: Map<string, number>;
  score: number;
}

/** Values every term of the plan reads from the config, with their defaults. */
function priors(config: NpcConfig) {
  const p = config.priors;
  return {
    beam: Math.max(1, Math.min(3, Math.floor(p.moveBeam ?? 3))),
    /** Points one VP is worth. */
    vpPoints: p.moveVpPoints ?? 30,
    /** Weight of the opponent's objective VP next turn (they move first). */
    deny: p.moveDenyWeight ?? 0.5,
    attack: p.moveAttackWeight ?? 1,
    /** `attack` times this in the first `moveEarlyRounds` rounds (RG12). */
    early: p.moveEarlyAttack ?? 1,
    earlyRounds: p.moveEarlyRounds ?? 2,
    /** The longest charge planned for, in inches (RG12). */
    chargeGap: p.chargeGap ?? CHARGE_GAP,
    threat: p.moveThreatWeight ?? 1,
    /** Bonus for the baseline's own choice (so the plan departs from it only for a reason). */
    keep: p.moveKeepBonus ?? 10,
    /** Inches a run is assumed to add when planning (a D6 is 3.5 on average). */
    run: p.moveRunInches ?? 3,
    /** Share of the threat to a friend a screen takes on. */
    screen: p.moveScreenShare ?? 0.5,
    /** Monsters also take objective detours (off: they keep the baseline's aggression). */
    monsterObjectives: (p.moveMonsterObjectives ?? 0) > 0,
    /** Candidate kinds switched off (bit per `Why`, for measuring each one). */
    off: Math.floor(p.moveOff ?? 0),
    /** Battle-tactic and contested-objective movement planning (G2). */
    tacticMovement: Boolean(config.features.tacticMovement),
    /** Weight in VP of completing a Battle Tactic tier (default 5 VP). */
    tacticVpWeight: p.moveTacticVpWeight ?? 5,
    /** Reliable affray tactic spots (nearest qualifying spots and pairing; needs `tacticMovement`). */
    tacticSpots: Boolean(config.features.tacticSpots),
    /** Setting up for tactics that take more than this turn (RG9, needs `tacticMovement`). */
    runway: {
      weight: p.moveRunway ?? 0,
      keep: p.moveRunwayKeep ?? 0.7,
      late: p.moveRunwayLate ?? 0.5,
    },
    /** What the command point for At the Double is worth, in points; 0 never uses it (RG9). */
    double: p.moveDoubleCost ?? 0,
    /** What a Retreat to a tactic's place costs beside its damage, in points; 0 is never (RG9). */
    retreat: p.moveRetreatCost ?? 0,
    /** Quick Pursuit spots for support heroes (M5z, needs `tacticMovement`). */
    burningHeroes: Boolean(config.features.burningHeroes),
    /**
     * The planner also plans the units the Seraphon plan moves; that plan's move stays their
     * default candidate (with the keep bonus), so they depart from it only for a better plan.
     */
    seraphonPlanner: Boolean(config.features.seraphonPlanner),
    /** Protect main hammer from turn-1 multi-Monster + shooting exposure (G2). */
    protectHammer: Boolean(config.features.protectHammer),
    /** Focus teleport-away threats (G2). */
    focusTeleporters: Boolean(config.features.focusTeleporters),
    /** Deprioritise faction terrain (G2). */
    deprioritiseTerrain: Boolean(config.features.deprioritiseTerrain),
    /**
     * Weight of walking towards an objective more than one move away (GH227, `advance`); 0 is
     * off. With it on, a unit whose move would set up a charge may take an objective instead.
     */
    advance: config.features.objectiveAdvance ? (p.moveAdvanceWeight ?? 1) : 0,
    /** Units move front to back instead of in army order (GH227). */
    frontFirst: Boolean(config.features.frontFirst),
    opts: behaviourOpts(config),
  };
}

type Priors = ReturnType<typeof priors>;

const OFF_BITS: Partial<Record<Why, number>> = {
  objective: 1,
  away: 2,
  kite: 4,
  setUp: 8,
  screen: 16,
  tactic: 32,
};

const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Half the unit's extent: how far its models' bases reach from its centre. */
function spread(engine: Engine, unit: UnitState): number {
  const c = unitCentre(unit);
  let r = 0;
  for (const fp of unitFootprints(engine.scenario, unit)) {
    const size =
      fp.kind === 'circle'
        ? fp.r
        : fp.kind === 'ellipse'
          ? Math.max(fp.rx, fp.ry)
          : fp.kind === 'rect'
            ? Math.hypot(fp.hw, fp.hh)
            : 0;
    r = Math.max(r, Math.hypot(fp.cx - c.x, fp.cy - c.y) + size);
  }
  return r;
}

interface Side {
  unit: UnitState;
  c: Point;
  r: number;
  move: number;
  woundsLeft: number;
  perWound: number;
  engaged: boolean;
}

function side(engine: Engine, state: GameState, unit: UnitState): Side {
  const p = profileOf(engine.scenario, unit);
  const total = unit.models.length * p.health;
  return {
    unit,
    c: unitCentre(unit),
    r: spread(engine, unit),
    move: p.move,
    woundsLeft: Math.max(0, aliveCount(unit) * p.health - unit.damage),
    perWound: total > 0 ? p.points / total : 0,
    engaged: enemiesInCombat(engine.scenario, state, unit).length > 0,
  };
}

/** Expected damage of `a` on `t`, melee and ranged, and `a`'s longest ranged weapon. */
function damage(
  engine: Engine,
  a: UnitState,
  t: UnitState,
): { melee: number; ranged: number; range: number } {
  const p = profileOf(engine.scenario, a);
  const tp = profileOf(engine.scenario, t);
  const n = aliveCount(a);
  const champions = a.models.filter((m, i) => m.alive && p.models[i]?.champion).length;
  let melee = 0;
  let ranged = 0;
  let range = 0;
  for (const w of p.weapons) {
    const d = expectedDamage(w, expectedAttacks(w, n, champions), {
      save: tp.save,
      ward: tp.ward,
    }).total;
    if (w.kind === 'melee') melee += d;
    else {
      ranged += d;
      range = Math.max(range, w.range);
    }
  }
  return { melee, ranged, range };
}

/** Whether the planner moves this unit (the others keep the baseline's movement). */
function plannable(engine: Engine, state: GameState, unit: UnitState): boolean {
  const p = profileOf(engine.scenario, unit);
  if (unit.isManifestation || p.isManifestation || p.isFactionTerrain) return false;
  if (sweepKind(engine.scenario, unit)) return false;
  return enemiesInCombat(engine.scenario, state, unit).length === 0;
}

/**
 * True when the Seraphon plan has an opinion on this unit's move (it then keeps it). With
 * `seraphonPlanner` no unit is fixed: the plan's move is the default candidate, kept unless the
 * plan as a whole scores better elsewhere.
 */
function fixedByPlan(engine: Engine, state: GameState, unit: UnitState, pr: Priors): boolean {
  if (pr.seraphonPlanner) return false;
  const goal = seraphonGoal(engine.scenario, state, unit, pr.opts);
  if (goal === undefined) return false;
  // When battle-tactic planning is on, unparked Skink skirmishers may detour for 5 VP tactics.
  if (
    pr.tacticMovement &&
    seraphonRole(engine.scenario, state, unit) === 'skirmisher' &&
    goal !== null
  ) {
    return false;
  }
  return true;
}

/** The baseline's move kind for a goal (its run rule), as `movementAction` decides it. */
function baselineKind(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  goalDistance: number,
  canRun: boolean,
  opts?: BehaviourOpts,
): Kind {
  const move = profileOf(engine.scenario, unit).move;
  if (goalDistance > move + 2 && !isRanged(engine, unit) && canRun) {
    const near = nearestEnemy(engine, state, unit, Boolean(opts?.deprioritiseTerrain));
    if (!near || near.gap > move + (opts?.chargeGap ?? CHARGE_GAP)) return 'run';
  }
  return 'normal';
}

interface Ctx {
  engine: Engine;
  state: GameState;
  player: PlayerId;
  pr: Priors;
  mine: Side[];
  foes: Side[];
  /** Damage of each own unit on each enemy, and of each enemy on each own unit. */
  out: Map<string, Map<string, ReturnType<typeof damage>>>;
  into: Map<string, Map<string, ReturnType<typeof damage>>>;
  /** Control scores on each objective now: the army's and the enemy's. */
  ownControl: Map<string, number>;
  enemyControl: Map<string, number>;
  underdog: boolean;
  /** What each unit's Merciless Ambush is worth, as asked for (RG12). */
  ambush: Map<UnitId, number>;
  /** A failed charge can be re-rolled (Forward to Victory, RG12). */
  rerolls: boolean;
  /** Active battle-tactic planning context when `tacticMovement` is enabled. */
  tactic: TacticPlanCtx | null;
  /** `positionsNow`, made once. */
  positions?: Map<string, PlanUnitPos>;
}

function context(engine: Engine, state: GameState, player: PlayerId, pr: Priors): Ctx {
  const live = (u: UnitState) => {
    const p = profileOf(engine.scenario, u);
    return (
      u.status === 'battlefield' &&
      aliveCount(u) > 0 &&
      !p.isFactionTerrain &&
      !p.isManifestation &&
      !u.isManifestation
    );
  };
  const mine = unitsOf(state, player)
    .filter(live)
    .map((u) => side(engine, state, u));
  const foes = unitsOf(state, opponent(player))
    .filter(live)
    .map((u) => side(engine, state, u));
  const out = new Map<string, Map<string, ReturnType<typeof damage>>>();
  const into = new Map<string, Map<string, ReturnType<typeof damage>>>();
  for (const m of mine) {
    out.set(m.unit.id, new Map(foes.map((f) => [f.unit.id, damage(engine, m.unit, f.unit)])));
    into.set(m.unit.id, new Map(foes.map((f) => [f.unit.id, damage(engine, f.unit, m.unit)])));
  }
  const ownControl = new Map<string, number>();
  const enemyControl = new Map<string, number>();
  for (const [id, s] of controlScores(engine.scenario, state)) {
    ownControl.set(id, s[player]);
    enemyControl.set(id, s[opponent(player)]);
  }
  const tactic = pr.tacticMovement
    ? buildTacticPlanCtx(
        engine,
        state,
        player,
        foes.map((f) => ({
          at: f.c,
          r: f.r,
          reach: f.engaged ? 0 : f.move + CHARGE_GAP,
          control: aliveCount(f.unit) * profileOf(engine.scenario, f.unit).control,
        })),
        pr.vpPoints,
        pr.tacticVpWeight,
        pr.tacticSpots,
        pr.burningHeroes,
        pr.runway,
      )
    : null;
  return {
    engine,
    state,
    player,
    pr,
    mine,
    foes,
    out,
    into,
    ownControl,
    enemyControl,
    underdog: underdog(state) === player,
    ambush: new Map(),
    rerolls: Boolean(pr.opts.chargeReroll) && state.players[player].cp > 0,
    tactic,
  };
}

/**
 * Points `m` is expected to lose on the trade in the enemy's turn if it stands at `at`: for each
 * enemy that can charge or shoot it, what that enemy takes off it less what `m` strikes back in
 * melee (never below 0), so a unit that wins its fights is not afraid of them.
 */
function threatCost(ctx: Ctx, m: Side, at: Point): number {
  let cost = 0;
  for (const f of ctx.foes) {
    const d = ctx.into.get(m.unit.id)!.get(f.unit.id)!;
    const back = ctx.out.get(m.unit.id)!.get(f.unit.id)!;
    // The real edge-to-edge gap now, moved along with the centre.
    const edges = dist(m.c, f.c) - unitDistance(ctx.engine.scenario, m.unit, f.unit);
    const gap = dist(at, f.c) - edges;
    const reply = Math.min(back.melee, f.woundsLeft) * f.perWound;
    if (d.melee > 0) {
      const need = gap - (f.engaged ? 0 : f.move);
      // Scaled by how often the owner charges from that far (M5m; 1 without a model).
      const p = (need <= 2 ? 1 : twoDiceChance(Math.ceil(need))) * opponentChargeRate(need);
      const lost = Math.min(d.melee, m.woundsLeft) * m.perWound;
      cost += p * Math.max(0, lost - reply);
    }
    if (d.ranged > 0 && gap <= (f.engaged ? 0 : f.move) + d.range) {
      cost += Math.min(d.ranged, m.woundsLeft) * m.perWound;
    }
  }
  return Math.min(cost, m.woundsLeft * m.perWound);
}

/** `ambushWorth` of `unit`, worked out once a plan. */
function ambushOf(ctx: Ctx, unit: UnitState): number {
  let v = ctx.ambush.get(unit.id);
  if (v === undefined) {
    v = ambushWorth(ctx.engine, ctx.state, unit);
    ctx.ambush.set(unit.id, v);
  }
  return v;
}

/** Points `m` is expected to take off the enemy this turn from `at` (none after a run). */
function attackValue(ctx: Ctx, m: Side, at: Point, kind: Kind): number {
  if (kind === 'run') return 0;
  const ranged = staysOutOfCombat(ctx.engine, ctx.state, m.unit);
  let best = ctx.pr.opts.ambushStrike ? ambushOf(ctx, m.unit) : 0;
  for (const f of ctx.foes) {
    const d = ctx.out.get(m.unit.id)!.get(f.unit.id)!;
    const gap = dist(at, f.c) - m.r - f.r;
    let v = 0;
    if (d.ranged > 0 && gap <= d.range) v += Math.min(d.ranged, f.woundsLeft);
    // The baseline charges a melee unit when the gap is at most CHARGE_GAP.
    if (!ranged && d.melee > 0 && gap <= ctx.pr.chargeGap) {
      const roll = twoDiceChance(Math.max(2, Math.ceil(gap - 0.5)));
      const chance = ctx.rerolls ? roll + (1 - roll) * roll : roll;
      v += chance * Math.min(d.melee, f.woundsLeft);
    }
    const mult = ctx.pr.focusTeleporters ? teleportFocusMultiplier(ctx.engine.scenario, f.unit) : 1;
    best = Math.max(best, v * f.perWound * mult);
  }
  return best;
}

/** Control `m` would contribute to each objective with its centre at `at`. */
function controlAt(ctx: Ctx, m: Side, at: Point): Map<string, number> {
  const p = profileOf(ctx.engine.scenario, m.unit);
  const out = new Map<string, number>();
  if (p.control <= 0) return out;
  const n = aliveCount(m.unit);
  let best: { id: string; d: number; radius: number } | null = null;
  for (const o of activeObjectives(ctx.engine.scenario, ctx.state)) {
    const d = dist(at, o);
    if (!best || d < best.d) best = { id: o.id, d, radius: o.radius };
  }
  if (!best) return out;
  let share: number;
  if (n === 1) share = best.d <= best.radius + m.r ? 1 : 0;
  else {
    const s = Math.max(m.r, 0.5);
    share = Math.max(0, Math.min(1, (best.radius + s - best.d) / (2 * s)));
  }
  if (share > 0) out.set(best.id, share * n * p.control + (ctx.underdog ? 3 : 0));
  return out;
}

/** Control `unit` contributes now, model by model. */
function controlNow(ctx: Ctx, unit: UnitState): Map<string, number> {
  const p = profileOf(ctx.engine.scenario, unit);
  const out = new Map<string, number>();
  if (p.control <= 0) return out;
  unit.models.forEach((model, i) => {
    if (!model.alive) return;
    const o = contestedObjective(ctx.engine.scenario, unit, i, ctx.state);
    if (o) out.set(o.id, (out.get(o.id) ?? 0) + p.control);
  });
  if (ctx.underdog) for (const k of out.keys()) out.set(k, out.get(k)! + 3);
  return out;
}

/**
 * A Hero that should not be charged: not a Monster, and more damage at range than in melee.
 * (Weighing the threat for every ranged unit, Skinks included, or for Wizard and Priest Heroes
 * lost games on the self-play seeds, so it was narrowed: I132.)
 */
export function fragile(engine: Engine, unit: UnitState): boolean {
  const kw = profileOf(engine.scenario, unit).keywords ?? [];
  return kw.includes('HERO') && !kw.includes('MONSTER') && isRanged(engine, unit);
}

/** Where a straight move of up to `reach` towards `target` (at most `distance`) ends. */
function reachTowards(from: Point, target: Point, distance: number, reach: number): Point {
  const len = dist(from, target);
  if (len < 1e-6) return { ...from };
  const step = Math.min(len, distance, reach);
  return {
    x: from.x + ((target.x - from.x) / len) * step,
    y: from.y + ((target.y - from.y) / len) * step,
  };
}

function candidates(ctx: Ctx, m: Side, fixed: boolean, allowance: MoveReach): Candidate[] {
  const { engine, state, pr } = ctx;
  const unit = m.unit;
  const frail = fragile(engine, unit);
  const hammerT1 =
    pr.protectHammer && state.round === 1 && isMainHammer(engine.scenario, state, unit);
  const ashBlocked = ashCloudsBlocksEntry(engine.scenario, state, unit);
  const out: Candidate[] = [];
  const add = (
    why: Why,
    kind: Kind,
    target: Point,
    distance: number,
    bonus = 0,
    base = false,
    goal?: Candidate['goal'],
    dice: Pick<Candidate, 'chance' | 'double'> = {},
  ): void => {
    if (pr.off & (OFF_BITS[why] ?? 0)) return;
    const sure = dice.double || dice.chance !== undefined;
    const run = sure ? allowance.roll!.base + 6 : (allowance.run ?? 0);
    const reach = kind === 'run' ? run : kind === 'normal' ? allowance.normal : 0;
    const at = kind === 'hold' ? m.c : reachTowards(m.c, target, distance, reach);
    if (kind !== 'hold' && dist(at, m.c) < 0.5) return;
    if (
      ashBlocked &&
      kind !== 'hold' &&
      !base &&
      pointStrictlyInNeutralTerritory(engine.scenario.battlefield, [at.x, at.y])
    ) {
      return;
    }
    let exposurePenalty = 0;
    if (hammerT1) {
      const canChargeHere =
        kind !== 'run' && ctx.foes.some((f) => dist(at, f.c) - m.r - f.r <= CHARGE_GAP);
      if (!canChargeHere && hammerExposureAt(engine.scenario, state, unit, at).exposed) {
        exposurePenalty = 250;
      }
    }
    // Only a fragile unit weighs the enemy's threat: the others play the baseline's aggression.
    const score =
      pr.attack * (state.round <= pr.earlyRounds ? pr.early : 1) * attackValue(ctx, m, at, kind) -
      (frail ? pr.threat * threatCost(ctx, m, at) : 0) -
      exposurePenalty +
      bonus;
    out.push({
      why,
      kind,
      target,
      distance,
      at,
      score,
      control: controlAt(ctx, m, at),
      base,
      ...(goal ? { goal } : {}),
      ...dice,
    });
  };
  const canRun = allowance.run !== null;
  // The baseline's own choice (its move, or holding where it would not move).
  const goal = destination(engine, state, unit, pr.opts);
  let charges = false;
  if (goal) {
    const kind = baselineKind(engine, state, unit, goal.distance, canRun, pr.opts);
    add('default', kind, goal, goal.distance, pr.keep, true);
    if (!fixed) add('hold', 'hold', m.c, 0);
    const end = out[0]?.at;
    charges =
      kind === 'normal' &&
      end !== undefined &&
      !staysOutOfCombat(engine, state, unit) &&
      ctx.foes.some((f) => dist(end, f.c) - m.r - f.r <= pr.chargeGap);
  }
  if (!out.some((c) => c.base)) add('hold', 'hold', m.c, 0, pr.keep, true);
  if (fixed) return out.filter((c) => c.base);

  // Each objective within a normal move or a run that no enemy contests (or, when `tacticMovement`
  // is on, an enemy-contested objective this unit can out-control), unless the baseline's move
  // already sets up a charge.
  const unitProf = profileOf(engine.scenario, unit);
  const monster = (unitProf.keywords ?? []).includes('MONSTER');
  const unitMaxControl = aliveCount(unit) * unitProf.control + (ctx.underdog ? 3 : 0);
  if ((!charges || pr.advance > 0) && (pr.monsterObjectives || !monster)) {
    for (const o of activeObjectives(engine.scenario, state)) {
      if (state.objectives.find((x) => x.id === o.id)?.stable === false) continue;
      if (ashBlocked && !objectiveReachableOutsideNeutral(engine.scenario.battlefield, o)) {
        continue;
      }
      const enemyCtrl = ctx.enemyControl.get(o.id) ?? 0;
      let targetPt: Point = o;
      if (enemyCtrl > 0) {
        if (!pr.tacticMovement) continue;
        const curOwn = ctx.ownControl.get(o.id) ?? 0;
        const alreadyHeld = state.objectives.find((x) => x.id === o.id)?.controller === ctx.player;
        const needed = alreadyHeld ? enemyCtrl : enemyCtrl + 1;
        if (curOwn + unitMaxControl < needed) continue;
        // Aim at the friendly rim of the objective so we can contest without entering 3" combat.
        const dCenter = dist(m.c, o) || 1;
        const pull = Math.min(o.radius * 0.65, dCenter * 0.5);
        targetPt = {
          x: o.x + ((m.c.x - o.x) / dCenter) * pull,
          y: o.y + ((m.c.y - o.y) / dCenter) * pull,
        };
      }
      const d = dist(m.c, targetPt);
      if (d < 0.5) continue;
      // The nearer of two objectives worth the same is taken (a tie-break, not a cost).
      const near = -0.1 * d;
      if (d - o.radius - m.r <= allowance.normal) add('objective', 'normal', targetPt, d, near);
      else if (canRun && d - o.radius - m.r <= allowance.run!) {
        add('objective', 'run', targetPt, d, near);
      } else if (pr.advance > 0) {
        // On the way to it: worth its share of the VP over the turns it takes to arrive.
        const pace = canRun ? allowance.run! : allowance.normal;
        const turns = Math.ceil((d - o.radius - m.r) / Math.max(1, pace));
        const left = engine.scenario.rounds - state.round;
        if (turns - 1 > left) continue;
        const held = state.objectives.find((x) => x.id === o.id)?.controller === ctx.player;
        if (held && (ctx.ownControl.get(o.id) ?? 0) > 0) continue;
        add('advance', canRun ? 'run' : 'normal', targetPt, d, near, false, {
          id: o.id,
          worth: (pr.advance * pr.vpPoints * 4) / turns,
        });
      }
    }
  }

  // Away from the enemy threat, a full move (fragile units only).
  if (frail && threatCost(ctx, m, m.c) > 0) {
    let ax = 0;
    let ay = 0;
    for (const f of ctx.foes) {
      const d = ctx.into.get(unit.id)!.get(f.unit.id)!;
      const w = d.melee + d.ranged;
      const len = dist(m.c, f.c) || 1;
      ax += ((m.c.x - f.c.x) / len) * w;
      ay += ((m.c.y - f.c.y) / len) * w;
    }
    const len = Math.hypot(ax, ay);
    if (len > 0) {
      const away = { x: m.c.x + (ax / len) * 30, y: m.c.y + (ay / len) * 30 };
      add('away', 'normal', away, allowance.normal);
    }
  }

  const ranged = isRanged(engine, unit);
  const meleeFoe = (f: Side): number => {
    const d = ctx.out.get(unit.id)!.get(f.unit.id)!;
    const mult = pr.focusTeleporters ? teleportFocusMultiplier(engine.scenario, f.unit) : 1;
    return Math.min(d.melee, f.woundsLeft) * f.perWound * mult;
  };
  if (ranged && frail) {
    // Kite: in range of the best target, beyond the likely charge of the nearest enemy.
    let best: { f: Side; v: number; range: number } | null = null;
    for (const f of ctx.foes) {
      const d = ctx.out.get(unit.id)!.get(f.unit.id)!;
      const v = Math.min(d.ranged, f.woundsLeft) * f.perWound;
      if (d.range > 0 && (!best || v > best.v)) best = { f, v, range: d.range };
    }
    if (best && best.v > 0) {
      // Beyond the target's Move plus the longest charge roll (12), as far as its range allows.
      const gap = Math.min(best.range - 0.5, best.f.move + 12.5);
      const len = dist(m.c, best.f.c) || 1;
      // Centre to centre less the real edge-to-edge gap: what a straight move along the line
      // adds to the gap one for one.
      const edges = len - unitDistance(engine.scenario, unit, best.f.unit);
      const spot = {
        x: best.f.c.x + ((m.c.x - best.f.c.x) / len) * (gap + edges),
        y: best.f.c.y + ((m.c.y - best.f.c.y) / len) * (gap + edges),
      };
      const d = dist(m.c, spot);
      if (d <= allowance.normal + 0.25) add('kite', 'normal', spot, d);
    }
  } else {
    // Charge set-up: towards the enemy it hurts most, stopping 3.5" short (as the baseline).
    let best: { f: Side; v: number } | null = null;
    for (const f of ctx.foes) {
      if (ashBlocked && !enemyChargeableOutsideNeutral(engine.scenario, f.unit)) continue;
      const gap = dist(m.c, f.c) - m.r - f.r;
      if (gap > allowance.normal + pr.chargeGap) continue;
      const v = meleeFoe(f);
      if (v > 0 && (!best || v > best.v)) best = { f, v };
    }
    if (best) {
      const gap = dist(m.c, best.f.c) - m.r - best.f.r;
      if (gap - 3.5 >= 0.5) add('setUp', 'normal', best.f.c, gap - 3.5);
    }
  }

  // Screen: in front of the friend most at risk, towards the enemy that threatens it most.
  let ward: { friend: Side; foe: Side; cost: number } | null = null;
  for (const friend of ctx.mine) {
    if (friend.unit.id === unit.id) continue;
    for (const f of ctx.foes) {
      const d = ctx.into.get(friend.unit.id)!.get(f.unit.id)!;
      const gap = dist(friend.c, f.c) - friend.r - f.r;
      const need = gap - f.move;
      if (d.melee <= 0 || need > 12) continue;
      // Scaled by how often the owner charges from that far (M5m; 1 without a model).
      const p = (need <= 2 ? 1 : twoDiceChance(Math.ceil(need))) * opponentChargeRate(need);
      const cost = Math.min(p * d.melee, friend.woundsLeft) * friend.perWound;
      if (!ward || cost > ward.cost) ward = { friend, foe: f, cost };
    }
  }
  if (ward && ward.cost > 0) {
    const { friend, foe } = ward;
    const len = dist(friend.c, foe.c) || 1;
    const off = friend.r + m.r + 1;
    if (len > off + foe.r + 3) {
      const spot = {
        x: friend.c.x + ((foe.c.x - friend.c.x) / len) * off,
        y: friend.c.y + ((foe.c.y - friend.c.y) / len) * off,
      };
      const d = dist(m.c, spot);
      const screenMult =
        pr.protectHammer && state.round === 1 && isMainHammer(engine.scenario, state, friend.unit)
          ? 1.5
          : 1;
      if (d <= allowance.normal + 0.25) {
        add('screen', 'normal', spot, d, pr.screen * screenMult * ward.cost);
      }
    }
  }

  // Battle-tactic movement spots (G2, behind `tacticMovement`).
  if (ctx.tactic) {
    const allPos: PlanUnitPos[] = ctx.mine.map((x) => ({
      unit: x.unit,
      at: x.c,
      r: x.r,
      engaged: x.engaged,
      control: aliveCount(x.unit) * profileOf(engine.scenario, x.unit).control,
    }));
    for (const spot of tacticCandidates(ctx.tactic, unit, m.c, m.r, allowance, allPos)) {
      const { chance, double } = spot;
      const dice = { ...(chance ? { chance } : {}), ...(double ? { double } : {}) };
      const bonus = spot.bonus - (double ? pr.double : 0);
      add('tactic', spot.kind, spot.target, spot.distance, bonus, false, undefined, dice);
    }
  }
  return out;
}

/** Into the Fire's end-of-turn VP for holding `mine` objectives against `theirs`. */
function objectiveVp(mine: number, theirs: number): number {
  return (mine >= 1 ? 3 : 0) + (mine >= 2 ? 3 : 0) + (mine > theirs ? 4 : 0);
}

function objectiveTerm(ctx: Ctx, own: Map<string, number>, enemy: Map<string, number>): number {
  const hasPrimary = ctx.state.objectives.some((o) => o.primary !== undefined);
  if (hasPrimary) {
    let mineTotal = 0;
    let theirsTotal = 0;
    let mineSecondary = 0;
    let theirsSecondary = 0;
    let minePrimary = false;
    let theirsPrimary = false;
    for (const o of ctx.state.objectives) {
      if (isObjectiveRemoved(ctx.state, o.id)) continue;
      const a = own.get(o.id) ?? 0;
      const b = enemy.get(o.id) ?? 0;
      const controller = a > b ? ctx.player : b > a ? opponent(ctx.player) : o.controller;
      if (controller === ctx.player) {
        mineTotal++;
        if (o.primary) minePrimary = true;
        else mineSecondary++;
      } else if (controller !== null && controller !== undefined) {
        theirsTotal++;
        if (o.primary) theirsPrimary = true;
        else theirsSecondary++;
      }
    }
    const myVp =
      (minePrimary ? 3 : 0) + (mineSecondary >= 2 ? 3 : 0) + (mineTotal > theirsTotal ? 4 : 0);
    const theirVp =
      (theirsPrimary ? 3 : 0) + (theirsSecondary >= 2 ? 3 : 0) + (theirsTotal > mineTotal ? 4 : 0);
    return ctx.pr.vpPoints * (myVp - ctx.pr.deny * theirVp);
  }
  let mine = 0;
  let theirs = 0;
  for (const o of ctx.state.objectives) {
    if (isObjectiveRemoved(ctx.state, o.id) || o.stable === false) continue;
    const a = own.get(o.id) ?? 0;
    const b = enemy.get(o.id) ?? 0;
    const controller = a > b ? ctx.player : b > a ? opponent(ctx.player) : o.controller;
    if (controller === ctx.player) mine++;
    else if (controller !== null && controller !== undefined) theirs++;
  }
  return ctx.pr.vpPoints * (objectiveVp(mine, theirs) - ctx.pr.deny * objectiveVp(theirs, mine));
}

/** Kept per unit while planning: its candidates and what it contributes now. */
function planned(ctx: Ctx, unit: UnitState, allowance: MoveReach): Planned {
  const m = ctx.mine.find((x) => x.unit.id === unit.id) ?? side(ctx.engine, ctx.state, unit);
  const fixed = fixedByPlan(ctx.engine, ctx.state, unit, ctx.pr);
  return {
    unit,
    fixed,
    candidates: candidates(ctx, m, fixed, allowance),
    current: controlNow(ctx, unit),
  };
}

/** Where each unit stands now, for battle-tactic scoring: the same objects for one plan. */
function positionsNow(ctx: Ctx): Map<string, PlanUnitPos> {
  ctx.positions ??= new Map(
    ctx.mine.map((m) => [
      m.unit.id,
      {
        unit: m.unit,
        at: m.c,
        r: m.r,
        engaged: m.engaged,
        control: aliveCount(m.unit) * profileOf(ctx.engine.scenario, m.unit).control,
      },
    ]),
  );
  return ctx.positions;
}

/**
 * The joint planned unit positions for battle-tactic scoring. A candidate's position is made
 * once, so what is worked out for it (`tacticRunway.ts`) is worked out once too.
 */
function plannedPositions(
  ctx: Ctx,
  units: readonly Planned[],
  steps: readonly { unit: number; cand: number }[],
): PlanUnitPos[] {
  const now = positionsNow(ctx);
  const moved = new Map<string, PlanUnitPos>();
  for (const s of steps) {
    const p = units[s.unit]!;
    const c = p.candidates[s.cand]!;
    const stands = now.get(p.unit.id);
    if (stands)
      moved.set(
        p.unit.id,
        (c.position ??= {
          ...stands,
          at: c.at,
          engaged: stands.engaged && c.kind !== 'retreat',
          ...(c.chance ? { chance: c.chance } : {}),
        }),
      );
  }
  return ctx.mine.map((m) => moved.get(m.unit.id) ?? now.get(m.unit.id)!);
}

/** What the plan's advances are worth: each objective once, by the unit that gets there first. */
function goalsWorth(units: readonly Planned[], steps: Node['steps']): number {
  const best = new Map<string, number>();
  let doubles = 0;
  for (const s of steps) {
    const { goal, double } = units[s.unit]!.candidates[s.cand]!;
    if (double) doubles++;
    if (goal) best.set(goal.id, Math.max(best.get(goal.id) ?? 0, goal.worth));
  }
  // A command once a phase: two units cannot both use At the Double.
  let sum = doubles > 1 ? -1e6 : 0;
  for (const v of best.values()) sum += v;
  return sum;
}

/** Moves `units[forced]` first when given; returns the steps of the best plan. */
function beam(ctx: Ctx, units: Planned[], forced?: number): Node['steps'] {
  const own = ctx.ownControl;
  const enemy = ctx.enemyControl;
  const holdScore = (p: Planned): number => {
    const h = p.candidates.find((c) => c.kind === 'hold');
    return h ? h.score : Math.max(...p.candidates.map((c) => c.score));
  };
  const base = units.reduce((s, p) => s + holdScore(p), 0);
  const initialTactic = ctx.tactic
    ? tacticPlanScore(ctx.tactic, plannedPositions(ctx, units, []), own, enemy, units.length > 0)
    : 0;
  let frontier: Node[] = [
    {
      steps: [],
      done: new Set(),
      own,
      score: base + objectiveTerm(ctx, own, enemy) + initialTactic,
    },
  ];
  for (let depth = 0; depth < units.length; depth++) {
    const children: Node[] = [];
    const seen = new Set<string>();
    const partial = depth < units.length - 1;
    for (const node of frontier) {
      units.forEach((p, ui) => {
        if (node.done.has(ui)) return;
        if (depth === 0 && forced !== undefined && ui !== forced) return;
        p.candidates.forEach((c, ci) => {
          const next = new Map(node.own);
          for (const [id, v] of p.current) next.set(id, (next.get(id) ?? 0) - v);
          for (const [id, v] of c.control) next.set(id, (next.get(id) ?? 0) + v);
          const steps = [...node.steps, { unit: ui, cand: ci }];
          const key = steps
            .map((s) => `${s.unit}:${s.cand}`)
            .sort()
            .join(',');
          if (seen.has(key)) return;
          seen.add(key);
          const done = new Set(node.done);
          done.add(ui);
          let unitsScore = base;
          for (const s of steps) {
            const q = units[s.unit]!;
            unitsScore += q.candidates[s.cand]!.score - holdScore(q);
          }
          unitsScore += goalsWorth(units, steps);
          const tacticScore = ctx.tactic
            ? tacticPlanScore(ctx.tactic, plannedPositions(ctx, units, steps), next, enemy, partial)
            : 0;
          children.push({
            steps,
            done,
            own: next,
            score: unitsScore + objectiveTerm(ctx, next, enemy) + tacticScore,
          });
        });
      });
    }
    if (children.length === 0) break;
    children.sort((a, b) => b.score - a.score);
    frontier = children.slice(0, ctx.pr.beam);
  }
  const steps = frontier[0]?.steps ?? [];
  return ctx.tactic && ctx.pr.runway.weight > 0 && forced === undefined
    ? improve(ctx, units, steps)
    : steps;
}

/** How much dearer tactics are while looking for a plan that completes one. */
const EAGER = 4;

/**
 * The beam plans one unit after the other, so it misses a tactic that only several moves together
 * complete (RG9). Climbs from its plan, then from the plan found by prizing tactics more, and
 * keeps the better of the two at what tactics are really worth.
 */
function improve(ctx: Ctx, units: readonly Planned[], start: Node['steps']): Node['steps'] {
  const plain = climb(ctx, units, start);
  if (!plain) return start;
  const tactic = { ...ctx.tactic!, tacticVp: ctx.tactic!.tacticVp * EAGER };
  const eager = climb({ ...ctx, tactic }, units, plain.steps)!;
  if (eager.steps.every((s, i) => s.cand === plain.steps[i]!.cand)) return plain.steps;
  const back = climb(ctx, units, eager.steps)!;
  return back.value > plain.value ? back.steps : plain.steps;
}

/** Passes over the plan: changing one unit's move, then two together, while that gains. */
const IMPROVE_PASSES = 3;

/**
 * From `start`, changes one unit's candidate at a time, then the candidates of two units at once
 * (those that go for a tactic or an objective, or stay), as long as the plan's whole score rises.
 */
function climb(
  ctx: Ctx,
  units: readonly Planned[],
  start: Node['steps'],
): { steps: Node['steps']; value: number } | null {
  const pick = units.map((_, ui) => start.find((s) => s.unit === ui)?.cand ?? -1);
  if (pick.includes(-1)) return null;
  const steps = (): Node['steps'] => pick.map((cand, unit) => ({ unit, cand }));
  const ceiling = tacticCeiling(ctx.tactic!);
  /** The plan's whole score, or -Infinity when no tactic could lift it above `floor`. */
  const value = (floor = -Infinity): number => {
    const own = new Map(ctx.ownControl);
    let sum = 0;
    units.forEach((p, ui) => {
      const c = p.candidates[pick[ui]!]!;
      for (const [id, v] of p.current) own.set(id, (own.get(id) ?? 0) - v);
      for (const [id, v] of c.control) own.set(id, (own.get(id) ?? 0) + v);
      sum += c.score;
    });
    const plan = steps();
    sum += goalsWorth(units, plan) + objectiveTerm(ctx, own, ctx.enemyControl);
    if (sum + ceiling <= floor) return -Infinity;
    const at = plannedPositions(ctx, units, plan);
    return sum + tacticPlanScore(ctx.tactic!, at, own, ctx.enemyControl, false);
  };
  const joint = units.map((p) =>
    p.candidates.flatMap((c, k) =>
      c.why === 'tactic' || c.why === 'objective' || c.why === 'hold' ? [k] : [],
    ),
  );
  let best = value();
  for (let pass = 0; pass < IMPROVE_PASSES; pass++) {
    const before = best;
    for (let a = 0; a < units.length; a++) {
      for (let k = 0; k < units[a]!.candidates.length; k++) {
        const was = pick[a]!;
        if (k === was) continue;
        pick[a] = k;
        const v = value(best);
        if (v > best + 1e-6) best = v;
        else pick[a] = was;
      }
    }
    // Two moves together gain at most the tactics they complete: anything dearer is not tried.
    const most = 2 * ctx.tactic!.tacticVp;
    const score = (ui: number, k: number): number => units[ui]!.candidates[k]!.score;
    for (let a = 0; a < units.length; a++) {
      for (let b = a + 1; b < units.length; b++) {
        const was = [pick[a]!, pick[b]!] as const;
        let kept: readonly [number, number] = was;
        for (const i of joint[a]!) {
          for (const j of joint[b]!) {
            if (i === kept[0] || j === kept[1]) continue;
            if (score(a, i) + score(b, j) < score(a, kept[0]) + score(b, kept[1]) - most) continue;
            pick[a] = i;
            pick[b] = j;
            const v = value(best);
            if (v > best + 1e-6) {
              best = v;
              kept = [i, j];
            }
          }
        }
        [pick[a], pick[b]] = kept;
      }
    }
    if (best <= before + 1e-6) break;
  }
  return { steps: steps(), value: best };
}

/** Wounds a Retreat takes off, on average (D3). */
const RETREAT_DAMAGE = 2;

/**
 * A unit in combat: it stays and fights, or retreats to a place a Battle Tactic needs (RG9). That
 * costs the damage of the Retreat and what the unit would have dealt more than it takes.
 */
function retreating(ctx: Ctx, unit: UnitState): Planned | null {
  const { engine, state, pr } = ctx;
  if (!ctx.tactic || pr.runway.weight <= 0 || pr.retreat <= 0) return null;
  const { scenario } = engine;
  const p = profileOf(scenario, unit);
  if (unit.isManifestation || p.isManifestation || p.isFactionTerrain) return null;
  if (sweepKind(scenario, unit) || fixedByPlan(engine, state, unit, pr)) return null;
  const move = engine
    .unitOptions(state, unit.id)
    .find((o) => o.t === 'move' && o.kind === 'retreat');
  const m = ctx.mine.find((x) => x.unit.id === unit.id);
  if (!m || move?.t !== 'move') return null;
  const foes = enemiesInCombat(scenario, state, unit);
  let dealt = 0;
  let taken = 0;
  for (const f of ctx.foes) {
    if (!foes.some((e) => e.id === f.unit.id)) continue;
    const out = ctx.out.get(unit.id)!.get(f.unit.id)!;
    dealt = Math.max(dealt, Math.min(out.melee, f.woundsLeft) * f.perWound);
    taken += Math.min(ctx.into.get(unit.id)!.get(f.unit.id)!.melee, m.woundsLeft) * m.perWound;
  }
  const cost =
    pr.retreat +
    Math.min(RETREAT_DAMAGE, m.woundsLeft) * m.perWound +
    pr.attack * Math.max(0, dealt - Math.min(taken, m.woundsLeft * m.perWound));
  const current = controlNow(ctx, unit);
  const stay: Candidate = {
    why: 'hold',
    kind: 'hold',
    target: m.c,
    distance: 0,
    at: m.c,
    score: 0,
    control: current,
    base: true,
  };
  const reach = { normal: move.allowance, run: null };
  const spots = tacticCandidates(ctx.tactic, unit, m.c, m.r, reach, [...positionsNow(ctx).values()])
    .filter((x) => x.distance <= move.allowance && dist(m.c, x.target) <= move.allowance)
    .map((x): Candidate => {
      const { target } = x;
      const control = controlAt(ctx, m, target);
      const score = x.bonus - cost;
      const at = target;
      return {
        why: 'tactic',
        kind: 'retreat',
        target,
        distance: x.distance,
        at,
        score,
        control,
        base: false,
      };
    });
  return spots.length > 0 ? { unit, fixed: false, candidates: [stay, ...spots], current } : null;
}

/** The units the plan moves, with what each may do; `rolled` has its run roll already. */
function plannedUnits(ctx: Ctx, rolled?: { id: UnitId; reach: number }): Planned[] {
  const { engine, state, pr } = ctx;
  return unitsOf(state, ctx.player).flatMap((unit): Planned[] => {
    if (!plannable(engine, state, unit)) {
      const out = retreating(ctx, unit);
      return out ? [out] : [];
    }
    const allowance =
      unit.id === rolled?.id
        ? { normal: 0, run: rolled.reach }
        : allowanceOf(engine, state, unit, pr);
    return allowance ? [planned(ctx, unit, allowance)] : [];
  });
}

function allowanceOf(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  pr: Priors,
): MoveReach | null {
  const opts = engine.unitOptions(state, unit.id);
  const normal = opts.find((o) => o.t === 'move' && o.kind === 'normal');
  if (!normal || normal.t !== 'move') return null;
  const run = opts.find((o) => o.t === 'move' && o.kind === 'run');
  return {
    normal: normal.allowance,
    run: run && run.t === 'move' ? run.allowance + pr.run : null,
    ...(run && run.t === 'move' && pr.runway.weight > 0
      ? {
          roll: {
            base: run.allowance,
            double:
              pr.double > 0 && opts.some((o) => o.t === 'command' && o.command === 'atTheDouble'),
          },
        }
      : {}),
  };
}

/**
 * The movement-phase action of the planner, given the baseline's: the baseline's own special
 * moves (set-ups, ambushes, replacements, retreats, sweeps) stand; otherwise the next unit of
 * the best plan moves, then the units the planner leaves to the baseline.
 */
export function plannedMovementAction(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  player: PlayerId,
  baseline: Action,
): Action {
  const special =
    baseline.t !== 'pass' &&
    !(
      baseline.t === 'move' &&
      (baseline.kind === 'normal' || baseline.kind === 'run') &&
      plannable(engine, state, state.units[baseline.unit]!)
    );
  if (special) return baseline;
  return nextMove(engine, state, config, player)?.action ?? { t: 'pass' };
}

/** The army with the units nearest the enemy first, so nobody waits behind one yet to move. */
function frontFirst(ctx: Ctx): UnitState[] {
  const { engine, state, player } = ctx;
  const foes = unitsOf(state, player === 0 ? 1 : 0)
    .filter((u) => u.status === 'battlefield' && !isFactionTerrainUnit(engine.scenario, u))
    .map(unitCentre);
  const gap = (u: UnitState): number => {
    if (u.status !== 'battlefield') return Infinity;
    const c = unitCentre(u);
    return Math.min(Infinity, ...foes.map((f) => Math.hypot(f.x - c.x, f.y - c.y)));
  };
  return unitsOf(state, player)
    .map((unit, i) => ({ unit, i, gap: gap(unit) }))
    .sort((a, b) => (a.gap === b.gap ? a.i - b.i : a.gap - b.gap))
    .map((x) => x.unit);
}

/**
 * The next movement action under the best plan, in army order as the baseline moves: a unit the
 * plan leaves to the baseline (its own choice, or a unit the planner does not move) gets the
 * baseline's `movementAction`; a unit the plan sends elsewhere is declared once its placement
 * is known to be legal (otherwise it is left out and the plan made again). `c` is null where
 * the baseline decides. With no departure from the baseline this is the baseline's action.
 */
function nextMove(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  player: PlayerId,
): NextMove | null {
  if ((config.priors.moveRunway ?? 0) <= 0) return findMove(engine, state, config, player);
  // Nothing here reads the dice, so the plan does not hang on them.
  const { rng: _rng, stack: _stack, ...rest } = state;
  const key = JSON.stringify(rest);
  if (last?.engine !== engine || last.config !== config || last.key !== key) {
    last = { engine, config, key, move: findMove(engine, state, config, player) };
  }
  return last.move;
}

interface NextMove {
  unit: UnitState;
  c: Candidate | null;
  action: Action;
}

/** The last plan: a move is planned when it is declared and again, the same, when it is placed. */
let last: { engine: Engine; config: NpcConfig; key: string; move: NextMove | null } | null = null;

function findMove(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  player: PlayerId,
): NextMove | null {
  const pr = priors(config);
  const ctx = context(engine, state, player, pr);
  const free = new Map(plannedUnits(ctx).map((p) => [p.unit.id, p]));
  const blocked = new Set<string>();
  for (let tries = 0; tries <= free.size; tries++) {
    const pool = [...free.values()].filter((p) => !blocked.has(p.unit.id));
    const chosen = new Map<string, Candidate>();
    for (const s of beam(ctx, pool)) {
      chosen.set(pool[s.unit]!.unit.id, pool[s.unit]!.candidates[s.cand]!);
    }
    let retry = false;
    const order = pr.frontFirst ? frontFirst(ctx) : unitsOf(state, player);
    // A tactic that hangs on a run roll: roll first, so that the others can still plan for it.
    const rolls = (u: UnitState): number =>
      chosen.get(u.id)?.double || (chosen.get(u.id)?.chance ?? 1) < 1 ? 0 : 1;
    if (pr.runway.weight > 0) order.sort((a, b) => rolls(a) - rolls(b));
    for (const unit of order) {
      const c = chosen.get(unit.id);
      if (!c || c.base) {
        const action = movementAction(engine, state, unit, pr.opts);
        if (action) return { unit, c: null, action };
        continue;
      }
      if (c.kind === 'hold') continue;
      const action = declare(engine, state, unit, c, behaviourOpts(config));
      if (action) return { unit, c, action };
      blocked.add(unit.id);
      retry = true;
      break;
    }
    if (!retry) return null;
  }
  return null;
}

/**
 * The units the best plan needs where it puts them for a Battle Tactic it completes this turn
 * (RG9): an ability that takes one of them elsewhere would throw the tactic away.
 */
export function planDuty(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  player: PlayerId,
): UnitId[] {
  const pr = priors(config);
  if (pr.runway.weight <= 0) return [];
  const ctx = context(engine, state, player, pr);
  const { tactic } = ctx;
  if (!tactic) return [];
  const units = plannedUnits(ctx);
  const steps = beam(ctx, units);
  const own = new Map(ctx.ownControl);
  for (const s of steps) {
    const p = units[s.unit]!;
    for (const [id, v] of p.current) own.set(id, (own.get(id) ?? 0) - v);
    for (const [id, v] of p.candidates[s.cand]!.control) own.set(id, (own.get(id) ?? 0) + v);
  }
  const positions = plannedPositions(ctx, units, steps);
  const met = (at: readonly PlanUnitPos[]): number =>
    tacticPlanScore({ ...tactic, runway: 0 }, at, own, ctx.enemyControl, false);
  const all = met(positions);
  if (all < tactic.tacticVp) return [];
  return positions
    .filter((p) => met(positions.filter((q) => q !== p)) <= all - tactic.tacticVp * 0.9)
    .map((p) => p.unit.id);
}

/** Each free unit's candidates and scores at a movement decision (for tests and tuning). */
export function movementCandidates(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  player: PlayerId,
): { unit: string; why: Why; kind: Kind; score: number; at: Point }[] {
  const pr = priors(config);
  const ctx = context(engine, state, player, pr);
  const out: { unit: string; why: Why; kind: Kind; score: number; at: Point }[] = [];
  for (const { unit, candidates } of plannedUnits(ctx)) {
    for (const c of candidates) {
      out.push({ unit: unit.id, why: c.why, kind: c.kind, score: c.score, at: c.at });
    }
  }
  return out;
}

/** The move declaration for a planned candidate, or null when no legal placement exists. */
function declare(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  c: Candidate,
  opts: BehaviourOpts,
): Action | null {
  const action: Action = { t: 'move', unit: unit.id, kind: c.kind as 'normal' | 'run' | 'retreat' };
  if (c.double) return { ...action, atTheDouble: true };
  if (c.kind === 'run') return action;
  const declared = engine.apply(state, action).state;
  return moveTowards(engine, declared, unit.id, c.target, c.distance, opts) ? action : null;
}

/** Where the best plan takes `id` now that its run is rolled and it can go `reach` (RG9). */
function afterRoll(
  engine: Engine,
  before: GameState,
  config: NpcConfig,
  player: PlayerId,
  id: UnitId,
  reach: number,
): Candidate | null {
  const pr = priors(config);
  const ctx = context(engine, before, player, pr);
  const pool = plannedUnits(ctx, { id, reach });
  const step = beam(ctx, pool).find((s) => pool[s.unit]!.unit.id === id);
  const c = step ? pool[step.unit]!.candidates[step.cand]! : null;
  return c && !c.base && c.kind === 'run' ? c : null;
}

/**
 * The placement for a move the planner sent somewhere the baseline would not (null where the
 * baseline places it). A move changes nothing until it is placed, so the state before the
 * declaration is rebuilt (the placement frame taken off; for a run, the unit not yet marked as
 * having run) and the same plan made again: the unit goes where its declaration was decided,
 * within the real allowance (the run roll is known now).
 */
export function plannedPlacement(
  engine: Engine,
  state: GameState,
  config: NpcConfig,
  d: Extract<Decision, { kind: 'place' }>,
): Action | null {
  const retreats = d.reason === 'retreat' && (config.priors.moveRetreatCost ?? 0) > 0;
  if (d.reason !== 'normal' && d.reason !== 'run' && !retreats) return null;
  // Only the moves the planner declared: its own movement phase (a Redeploy is the baseline's).
  if (state.phase !== 'movement' || state.active !== d.player) return null;
  const unit = state.units[d.unit]!;
  if (!retreats && !plannable(engine, state, unit)) return null;
  const before: GameState = {
    ...state,
    stack: state.stack.slice(0, -1),
    units:
      d.reason === 'run' ? { ...state.units, [unit.id]: { ...unit, moved: null } } : state.units,
  };
  const again = engine.decision(before);
  if (again?.kind !== 'main' || again.phase !== 'movement' || again.player !== d.player) {
    return null;
  }
  if (d.reason === 'run' && (config.priors.moveRunway ?? 0) > 0) {
    const c = afterRoll(engine, before, config, d.player, unit.id, d.allowance);
    if (c) {
      const opts = behaviourOpts(config);
      const placement = moveTowards(engine, state, unit.id, c.target, c.distance, opts);
      return placement ? { t: 'place', placement } : null;
    }
  }
  const next = nextMove(engine, before, config, d.player);
  if (!next?.c || next.unit.id !== unit.id || next.c.kind !== d.reason) return null;
  const placement = moveTowards(
    engine,
    state,
    unit.id,
    next.c.target,
    next.c.distance,
    behaviourOpts(config),
  );
  return placement ? { t: 'place', placement } : null;
}
