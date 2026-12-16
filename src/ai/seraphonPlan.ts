/**
 * The Seraphon game plan (M5t): where each Seraphon unit goes and when it charges. Strategy from
 * the Seraphon research notes in docs/research (a top tournament player's plan; its inferred
 * parts are tendencies, not facts). Every rule is keyed by keyword, so it plays any legal Seraphon list:
 *
 * - **Roles.** The Slann (`SLANN`) casts from behind the hammer. The hammer is the Kroxigor unit
 *   (`KROXIGOR`) worth the most points (else the most valuable `MONSTER`); other Kroxigor and
 *   Monsters are secondary hammers. Saurus units that are not Heroes (`SAURUS`) are the anvils
 *   that hold objectives. Skinks that are not Heroes or Monsters (`SKINK`) score forward
 *   objectives. Other Heroes are support (the baseline moves them).
 * - **Objectives.** An anvil that holds an objective an enemy is about to walk onto stays on it
 *   and lets the enemy charge. The army plays for its home objectives, the central one and one
 *   flank (it overloads the flank nearer its middle instead of splitting).
 * - **The hammer** goes for the central fight, never chasing a cheap unit on a flank, and guards
 *   the Slann (it stands between him and the nearest threat) while nothing central is in reach.
 * - **Secondary hammers** clear enemy units that are wholly within the army's territory (arrivals
 *   from reserve), else join the central fight.
 * - **Charges** go in together, not piecemeal: a unit does not charge alone into an enemy that
 *   out-fights it. Anvils holding an objective do not charge out, and no unit charges a 3+ save
 *   enemy with Anti-charge alone with Rend 1 or less (it baits the charge instead).
 *
 * Measured against the baseline on selfplay seeds (M5t PR): the objective parking and charge
 * rules as first written (park on any objective an enemy could reach in 14", never charge alone)
 * cost the Seraphon about 10 points of win rate against the Sylvaneth, so each is narrowed to
 * the case where it is clearly right.
 *
 * Pure and deterministic: no dice, no search, nothing from `state.rng`. Each entry point returns
 * `undefined` for a unit the plan has no opinion on, and the baseline then decides.
 */
import { isCoreSeraphonArmy } from '../rules/factions/seraphon.js';
import { GAUNTLET_OF_SERPENTS_ID } from '../rules/factions/seraphonExtension.js';
import {
  abilitiesOf,
  aliveIndices,
  hasKeyword,
  isFactionTerrainUnit,
  opponent,
  profileOf,
  unitCentre,
  unitBounds,
  unitDistance,
  unitsOf,
  type GameState,
  type PlayerId,
  type Scenario,
  type UnitState,
} from '../engine/index.js';
import type { ObjectiveSpec } from '../data/battlefield.js';
import { pointStrictlyInPolygon, type Polygon } from '../geom/polygon.js';
import { battleplanRules } from '../rules/battleplans/index.js';
import { activeObjectives, contestedObjective } from '../rules/core/objectives.js';
import {
  ashCloudsBlocksEntry,
  enemyChargeableOutsideNeutral,
  objectiveReachableOutsideNeutral,
} from '../rules/battleplans/hiddenUnderAshClouds.js';
import {
  enemyTerritories,
  friendlyTerritories,
  unitWhollyWithinPolygons,
} from '../rules/core/tactics/shared.js';
import { hammerExposureAt, type BehaviourOpts } from './heuristics.js';

export type SeraphonRole =
  'slann' | 'hammer' | 'bastion' | 'secondHammer' | 'anvil' | 'skirmisher' | 'support';

/** A goal for the move: a point and how far to go towards it. Null: stay put. */
export type Goal = { x: number; y: number; distance: number } | null;

/** An enemy this close to the central objective (edge to edge) is in the central fight. */
const CENTRAL_REACH = 12;
/** A unit worth less than this share of the hammer's points is too cheap to chase on a flank. */
const BAIT_SHARE = 0.5;
/** How far the hammer looks for a fight (beyond its move), as the baseline does. */
const FIGHT_LOOK = 12;
/** The hammer stands this far from the Slann's centre, towards the threat. */
const GUARD_GAP = 3;
/** The Slann stays this far behind the hammer, away from the threat. */
const SLANN_BEHIND = 4;
/** A charge is in reach at this gap (a 2D6 roll of 7, as in the baseline). */
const CHARGE_GAP = 7.5;

const isSeraphon = (scenario: Scenario, u: UnitState): boolean =>
  hasKeyword(scenario, u, 'SERAPHON');

function onTable(scenario: Scenario, u: UnitState): boolean {
  return (
    u.status === 'battlefield' &&
    !u.isManifestation &&
    !isFactionTerrainUnit(scenario, u) &&
    aliveIndices(u).length > 0
  );
}

const army = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  unitsOf(state, player).filter((u) => onTable(scenario, u));

/** Melee output (mean attacks times damage), to rank the hammers. */
function meleeOutput(scenario: Scenario, u: UnitState): number {
  const n = aliveIndices(u).length;
  return (
    profileOf(scenario, u)
      .weapons.filter((w) => w.kind === 'melee')
      .reduce((s, w) => s + mean(w.attacks) * mean(w.damage), 0) * n
  );
}
function mean(d: { n: number; sides: number; plus: number }): number {
  return d.n * ((d.sides + 1) / 2) + d.plus;
}

/** The hammer: the Kroxigor unit worth the most points, else the most valuable Monster. */
export function seraphonHammer(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState | null {
  const units = army(scenario, state, player).filter((u) => isSeraphon(scenario, u));
  const rank = (pool: UnitState[]) =>
    pool.sort(
      (a, b) =>
        profileOf(scenario, b).points - profileOf(scenario, a).points || (a.id < b.id ? -1 : 1),
    )[0] ?? null;
  const krox = units.filter((u) => hasKeyword(scenario, u, 'KROXIGOR'));
  if (krox.length > 0) return rank(krox);
  return rank(
    units.filter((u) => hasKeyword(scenario, u, 'MONSTER') && !hasKeyword(scenario, u, 'SLANN')),
  );
}

/** The unit's job in the plan; null for a unit that is not a Seraphon unit on the table. */
export function seraphonRole(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): SeraphonRole | null {
  if (!onTable(scenario, unit) || !isSeraphon(scenario, unit)) return null;
  if (!isCoreSeraphonArmy(scenario, unit.owner)) return null;
  const kw = (k: string) => hasKeyword(scenario, unit, k);
  if (kw('SLANN')) return 'slann';
  if (seraphonHammer(scenario, state, unit.owner)?.id === unit.id) return 'hammer';
  if (abilitiesOf(scenario, unit).some((a) => a.id === GAUNTLET_OF_SERPENTS_ID)) return 'bastion';
  if (kw('KROXIGOR') || kw('MONSTER'))
    return meleeOutput(scenario, unit) > 0 ? 'secondHammer' : 'support';
  if (kw('HERO')) return 'support';
  if (kw('SAURUS')) return 'anvil';
  if (kw('SKINK')) return 'skirmisher';
  return null;
}

// ─── Objectives ─────────────────────────────────────────────────────────────────

function inside(o: ObjectiveSpec, polys: readonly Polygon[]): boolean {
  return polys.some((p) => pointStrictlyInPolygon([o.x, o.y], p));
}

/** The objective nearest the middle of the battlefield. */
export function centralObjective(scenario: Scenario): ObjectiveSpec | null {
  const { width, height, objectives } = scenario.battlefield;
  let best: ObjectiveSpec | null = null;
  let bestD = Infinity;
  for (const o of objectives) {
    const d = Math.hypot(o.x - width / 2, o.y - height / 2);
    if (d < bestD - 1e-9) {
      best = o;
      bestD = d;
    }
  }
  return best;
}

/** The friendly units' centre, weighted by points (the army's middle). */
function armyCentre(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): { x: number; y: number } {
  let x = 0;
  let y = 0;
  let w = 0;
  for (const u of army(scenario, state, player)) {
    const p = Math.max(1, profileOf(scenario, u).points);
    const c = unitCentre(u);
    x += c.x * p;
    y += c.y * p;
    w += p;
  }
  return w > 0 ? { x: x / w, y: y / w } : { x: 0, y: 0 };
}

/**
 * The objectives the army plays for: those in its own territory, the central one, and one flank
 * (of the objectives in neither territory, the nearest the army's middle; ties by id). The army
 * overloads that flank and leaves the other alone.
 */
export function planObjectives(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): ObjectiveSpec[] {
  const own = friendlyTerritories(scenario, player);
  const theirs = enemyTerritories(scenario, player);
  const active = activeObjectives(scenario, state).filter(
    (o) =>
      state.objectives.find((x) => x.id === o.id)?.stable !== false &&
      (!state.ashCloudsLowLying ||
        scenario.battlefield.id !== 'hidden-under-ash-clouds' ||
        objectiveReachableOutsideNeutral(scenario.battlefield, o)),
  );
  const centre = centralObjective(scenario);
  const activeCentre = centre && active.some((o) => o.id === centre.id) ? centre : null;
  const primary = active.find((o) => state.objectives.find((x) => x.id === o.id)?.primary === true);
  const home = active.filter((o) => inside(o, own));
  const mid = armyCentre(scenario, state, player);
  const flanks = active
    .filter((o) => o !== activeCentre && !inside(o, own) && !inside(o, theirs))
    .sort(
      (a, b) =>
        Math.hypot(a.x - mid.x, a.y - mid.y) - Math.hypot(b.x - mid.x, b.y - mid.y) ||
        (a.id < b.id ? -1 : 1),
    );
  const out = [...home];
  if (primary && !out.includes(primary)) out.push(primary);
  if (activeCentre && !out.includes(activeCentre)) out.push(activeCentre);
  if (flanks[0] && !out.includes(flanks[0])) out.push(flanks[0]);
  return out;
}

/** The active objective one of the unit's models contests, if any. */
function contested(scenario: Scenario, state: GameState, unit: UnitState): ObjectiveSpec | null {
  for (const i of aliveIndices(unit)) {
    const o = contestedObjective(scenario, unit, i, state);
    if (o) return o;
  }
  return null;
}

/** The goal for moving a unit onto objective `o` (its centre into the control range). */
function toObjective(unit: UnitState, o: ObjectiveSpec): Goal {
  const c = unitCentre(unit);
  const distance = Math.hypot(o.x - c.x, o.y - c.y) - o.radius / 2;
  return distance >= 0.5 ? { x: o.x, y: o.y, distance } : null;
}

/** An enemy this close (centre to the control range) can walk onto an objective next turn. */
const CONTEST_REACH = 6;
/** An enemy this close (edge to edge) to the Slann threatens him next turn: a move and a charge. */
const SLANN_THREAT = 14;

/**
 * Secure: the army controls the objective and no enemy is about to walk onto it. Control stays
 * with the last side to win it, so a secure objective needs nobody standing on it.
 */
export function objectiveSecure(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  o: ObjectiveSpec,
): boolean {
  const controller = state.objectives.find((x) => x.id === o.id)?.controller ?? null;
  if (controller !== player) return false;
  return !foes(scenario, state, player).some(
    (e) => gapToObjective(scenario, e, o) <= CONTEST_REACH,
  );
}

/**
 * The unit holds `o` for the army: no other friendly unit contesting it has as much control
 * (models times Control characteristic).
 */
function mainHolder(scenario: Scenario, state: GameState, unit: UnitState, o: ObjectiveSpec) {
  const oc = (u: UnitState) => aliveIndices(u).length * profileOf(scenario, u).control;
  return !army(scenario, state, unit.owner).some(
    (u) => u.id !== unit.id && contested(scenario, state, u)?.id === o.id && oc(u) >= oc(unit),
  );
}

// ─── Enemies ────────────────────────────────────────────────────────────────────

const foes = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  army(scenario, state, opponent(player));

/** Edge-to-edge gap from the unit to the objective's control range (0 when contesting). */
function gapToObjective(scenario: Scenario, u: UnitState, o: ObjectiveSpec): number {
  const c = unitCentre(u);
  return Math.max(0, Math.hypot(o.x - c.x, o.y - c.y) - o.radius);
}

/** An enemy in the central fight: near the central objective, or on an objective the plan wants. */
export function inCentralFight(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  enemy: UnitState,
  plan: readonly ObjectiveSpec[] = planObjectives(scenario, state, player),
): boolean {
  const centre = centralObjective(scenario);
  if (centre && gapToObjective(scenario, enemy, centre) <= CENTRAL_REACH) return true;
  const o = contested(scenario, state, enemy);
  return !!o && plan.some((p) => p.id === o.id);
}

/** A cheap enemy on a flank: one the hammer must not be baited by. */
export function isBait(
  scenario: Scenario,
  state: GameState,
  hammer: UnitState,
  enemy: UnitState,
  plan: readonly ObjectiveSpec[] = planObjectives(scenario, state, hammer.owner),
): boolean {
  const cheap = profileOf(scenario, enemy).points < BAIT_SHARE * profileOf(scenario, hammer).points;
  return cheap && !inCentralFight(scenario, state, hammer.owner, enemy, plan);
}

/** Enemy units wholly within the player's territory (arrivals from reserve and raiders). */
export function intruders(scenario: Scenario, state: GameState, player: PlayerId): UnitState[] {
  const own = friendlyTerritories(scenario, player);
  return foes(scenario, state, player).filter((e) => unitWhollyWithinPolygons(scenario, e, own));
}

/** The approach to fight `enemy`: stop just outside 3" (as the baseline does). */
function approach(scenario: Scenario, unit: UnitState, enemy: UnitState): Goal {
  const distance = unitDistance(scenario, unit, enemy) - 3.5;
  return distance >= 0.5 ? { ...unitCentre(enemy), distance } : null;
}

/** The most valuable enemy among `pool` within `reach` of the unit (ties: the nearest, then id). */
function bestFoe(scenario: Scenario, unit: UnitState, pool: UnitState[], reach: number) {
  return (
    pool
      .map((e) => ({ e, gap: unitDistance(scenario, unit, e) }))
      .filter((x) => x.gap <= reach)
      .sort(
        (a, b) =>
          profileOf(scenario, b.e).points - profileOf(scenario, a.e).points ||
          a.gap - b.gap ||
          (a.e.id < b.e.id ? -1 : 1),
      )[0]?.e ?? null
  );
}

/** The nearest enemy to a point (ties by id). */
function nearestTo(pool: UnitState[], p: { x: number; y: number }): UnitState | null {
  let best: UnitState | null = null;
  let bestD = Infinity;
  for (const e of pool) {
    const c = unitCentre(e);
    const d = Math.hypot(c.x - p.x, c.y - p.y);
    if (d < bestD - 1e-9) {
      best = e;
      bestD = d;
    }
  }
  return best;
}

/** The goal for a point `gap` inches from `from` towards (positive) or away from `to`. */
function offset(
  unit: UnitState,
  from: { x: number; y: number },
  to: { x: number; y: number },
  gap: number,
): Goal {
  const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const x = from.x + ((to.x - from.x) / len) * gap;
  const y = from.y + ((to.y - from.y) / len) * gap;
  const c = unitCentre(unit);
  const distance = Math.hypot(x - c.x, y - c.y);
  return distance >= 0.5 ? { x, y, distance } : null;
}

// ─── Movement ───────────────────────────────────────────────────────────────────

/** Where `unit` would end up after moving up to `reach` inches along `goal`. */
function projectedSpot(unit: UnitState, goal: Goal, reach: number): { x: number; y: number } {
  const c = unitCentre(unit);
  if (!goal) return c;
  const dx = goal.x - c.x;
  const dy = goal.y - c.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return c;
  const step = Math.min(len, goal.distance, reach);
  return { x: c.x + (dx / len) * step, y: c.y + (dy / len) * step };
}

/**
 * Safe fallback goal when advancing the main hammer in turn 1 would expose it alone to multiple
 * enemy Monsters / shooting: guard the Slann if unexposed, else hold behind the front line or
 * step behind the nearest friendly screen.
 */
function safeHammerGoal(
  scenario: Scenario,
  state: GameState,
  hammer: UnitState,
  move: number,
): Goal {
  const guard = guardSlann(scenario, state, hammer);
  if (
    guard &&
    !hammerExposureAt(scenario, state, hammer, projectedSpot(hammer, guard, move)).exposed
  ) {
    return guard;
  }
  const c = unitCentre(hammer);
  if (!hammerExposureAt(scenario, state, hammer, c).exposed) return null;
  // Already exposed where it stands: step behind a friendly screen or back away from Monsters.
  const monsters = foes(scenario, state, hammer.owner).filter((e) =>
    hasKeyword(scenario, e, 'MONSTER'),
  );
  const threat = nearestTo(monsters.length > 0 ? monsters : foes(scenario, state, hammer.owner), c);
  if (!threat) return null;
  return offset(hammer, c, unitCentre(threat), -move);
}

/**
 * Where a Seraphon unit's plan takes it this turn: a goal, null to stay put, or `undefined` when
 * the plan has no opinion (the baseline decides).
 */
export function seraphonGoal(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  opts?: BehaviourOpts,
): Goal | undefined {
  const role = seraphonRole(scenario, state, unit);
  if (!role) return undefined;
  const player = unit.owner;
  const enemies = foes(scenario, state, player);
  const move = profileOf(scenario, unit).move;
  switch (role) {
    case 'anvil':
      // Park on an objective it holds for the army, and make the enemy charge.
      return parked(scenario, state, unit) ? null : undefined;
    case 'hammer': {
      const plan = planObjectives(scenario, state, player);
      const central = enemies.filter(
        (e) =>
          inCentralFight(scenario, state, player, e, plan) &&
          !isBait(scenario, state, unit, e, plan),
      );
      const target = nearestFoe(scenario, unit, central, move + FIGHT_LOOK);
      if (target) {
        const goal = approach(scenario, unit, target);
        if (opts?.protectHammer && state.round === 1) {
          const endAt = projectedSpot(unit, goal, move);
          const curGap = unitDistance(scenario, unit, target);
          const moved = Math.hypot(endAt.x - unitCentre(unit).x, endAt.y - unitCentre(unit).y);
          const canChargeNow = curGap - moved <= CHARGE_GAP;
          if (!canChargeNow && hammerExposureAt(scenario, state, unit, endAt).exposed) {
            return safeHammerGoal(scenario, state, unit, move);
          }
        }
        return goal;
      }
      if (opts?.protectHammer && state.round === 1) {
        const guard = guardSlann(scenario, state, unit);
        if (
          guard &&
          hammerExposureAt(scenario, state, unit, projectedSpot(unit, guard, move)).exposed
        ) {
          return safeHammerGoal(scenario, state, unit, move);
        }
        return (
          guard ??
          (hammerExposureAt(scenario, state, unit, unitCentre(unit)).exposed
            ? safeHammerGoal(scenario, state, unit, move)
            : undefined)
        );
      }
      return guardSlann(scenario, state, unit) ?? undefined;
    }
    case 'secondHammer':
    case 'bastion': {
      const plan = planObjectives(scenario, state, player);
      const target = bestFoe(scenario, unit, intruders(scenario, state, player), Infinity);
      if (target) return approach(scenario, unit, target);
      const central = enemies.filter((e) => inCentralFight(scenario, state, player, e, plan));
      const fight = bestFoe(scenario, unit, central, move + FIGHT_LOOK);
      if (fight) return approach(scenario, unit, fight);
      return role === 'bastion' ? amidMonsters(scenario, state, unit) : undefined;
    }
    case 'slann':
      return behindHammer(scenario, state, unit);
    case 'skirmisher': {
      if (contested(scenario, state, unit)) return null;
      const o = forwardObjective(scenario, state, unit);
      return o ? toObjective(unit, o) : undefined;
    }
    case 'support':
      return undefined;
  }
}

/**
 * A Skink's objective: the nearest forward objective (outside the army's territory) the army
 * does not hold, those no enemy contests first (ties by id). Null when there is none.
 */
export function forwardObjective(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ObjectiveSpec | null {
  const own = friendlyTerritories(scenario, unit.owner);
  const enemyOn = new Set(
    foes(scenario, state, unit.owner).map((e) => contested(scenario, state, e)?.id),
  );
  const c = unitCentre(unit);
  const ashBlocked = ashCloudsBlocksEntry(scenario, state, unit);
  const pool = activeObjectives(scenario, state).filter((o) => {
    const os = state.objectives.find((x) => x.id === o.id);
    if (ashBlocked && !objectiveReachableOutsideNeutral(scenario.battlefield, o)) return false;
    return os?.stable !== false && !inside(o, own) && os?.controller !== unit.owner;
  });
  return (
    pool.sort(
      (a, b) =>
        Number(enemyOn.has(a.id)) - Number(enemyOn.has(b.id)) ||
        Number(state.objectives.find((x) => x.id === b.id)?.primary === true) -
          Number(state.objectives.find((x) => x.id === a.id)?.primary === true) ||
        Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y) ||
        (a.id < b.id ? -1 : 1),
    )[0] ?? null
  );
}

/**
 * The hammer's guard post: between the Slann and the nearest enemy, so a charge into the Slann
 * must also tag it. Undefined without a Slann or while no enemy threatens him.
 */
function guardSlann(scenario: Scenario, state: GameState, hammer: UnitState): Goal | undefined {
  const slann = army(scenario, state, hammer.owner).find((u) => hasKeyword(scenario, u, 'SLANN'));
  if (!slann) return undefined;
  const s = unitCentre(slann);
  const threat = nearestTo(foes(scenario, state, hammer.owner), s);
  if (!threat) return undefined;
  if (unitDistance(scenario, threat, slann) > SLANN_THREAT) return undefined;
  return offset(hammer, s, unitCentre(threat), GUARD_GAP + slannReach(scenario, slann));
}

function slannReach(scenario: Scenario, u: UnitState): number {
  return unitBounds(scenario, u).r;
}

/** A bastion stops within this distance of the other Monsters' middle. */
const BASTION_SLACK = 3;

/**
 * The bastion's post (a Bastiladon, D1h): the middle of the army's other Monsters, so an enemy
 * that charges one of them is within 12" of it (Gauntlet of Serpents) and the army stays wholly
 * within 12" of a Monster (Living Bastions). Undefined without another Monster on the table.
 */
function amidMonsters(scenario: Scenario, state: GameState, unit: UnitState): Goal | undefined {
  const others = army(scenario, state, unit.owner).filter(
    (u) => u.id !== unit.id && hasKeyword(scenario, u, 'MONSTER'),
  );
  if (others.length === 0) return undefined;
  const x = others.reduce((s, u) => s + unitCentre(u).x, 0) / others.length;
  const y = others.reduce((s, u) => s + unitCentre(u).y, 0) / others.length;
  const c = unitCentre(unit);
  const distance = Math.hypot(x - c.x, y - c.y) - BASTION_SLACK;
  return distance >= 0.5 ? { x, y, distance } : null;
}

/** The Slann's post: behind the hammer, away from the nearest enemy. Undefined without a hammer. */
function behindHammer(scenario: Scenario, state: GameState, slann: UnitState): Goal | undefined {
  const hammer = seraphonHammer(scenario, state, slann.owner);
  if (!hammer) return undefined;
  const h = unitCentre(hammer);
  const threat = nearestTo(foes(scenario, state, slann.owner), h);
  if (!threat) return undefined;
  return offset(slann, h, unitCentre(threat), -SLANN_BEHIND);
}

// ─── Charges ────────────────────────────────────────────────────────────────────

/** The enemy's melee weapons have Anti-charge against `unit` (battleplan twist or weapon). */
export function hasAntiCharge(
  scenario: Scenario,
  state: GameState,
  enemy: UnitState,
  unit: UnitState,
): boolean {
  const charging = { ...unit, charged: true };
  const bp = battleplanRules(scenario.battlefield.id);
  return profileOf(scenario, enemy).weapons.some(
    (w) =>
      w.kind === 'melee' &&
      (w.abilities.some((a) => a.t === 'anti' && a.keyword === 'CHARGE') ||
        (
          bp.attackModifiers?.(scenario, state, {
            attacker: enemy,
            target: charging,
            weapon: w,
            mode: 'fight',
          }) ?? []
        ).some((m) => m.stat === 'rend' && m.value > 0)),
  );
}

const bestMeleeRend = (scenario: Scenario, u: UnitState): number =>
  Math.max(
    0,
    ...profileOf(scenario, u)
      .weapons.filter((w) => w.kind === 'melee')
      .map((w) => w.rend),
  );

/** Whether a friendly unit is in combat with `enemy`. */
function engagedByFriend(scenario: Scenario, state: GameState, unit: UnitState, enemy: UnitState) {
  return army(scenario, state, unit.owner).some(
    (u) => u.id !== unit.id && unitDistance(scenario, u, enemy) <= 3,
  );
}

/** Whether another friendly melee unit that has not charged can also reach `enemy`. */
function friendCanJoin(scenario: Scenario, state: GameState, unit: UnitState, enemy: UnitState) {
  return army(scenario, state, unit.owner).some(
    (u) =>
      u.id !== unit.id &&
      !u.chargeDeclared &&
      !u.charged &&
      meleeOutput(scenario, u) > 0 &&
      !hasKeyword(scenario, u, 'SLANN') &&
      unitDistance(scenario, u, enemy) <= CHARGE_GAP,
  );
}

/**
 * Parked: an anvil contesting an objective it holds for the army (no friend there has as much
 * control) that is not secure (not yet the army's, or an enemy is about to walk onto it).
 */
export function parked(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  const on = contested(scenario, state, unit);
  return (
    !!on &&
    state.objectives.find((x) => x.id === on.id)?.stable !== false &&
    mainHolder(scenario, state, unit, on) &&
    !objectiveSecure(scenario, state, unit.owner, on)
  );
}

/**
 * Whether a Seraphon unit should charge `enemy` (the nearest, as the baseline picks): true, false,
 * or `undefined` for a unit the plan has no opinion on.
 */
export function seraphonChargeOk(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  enemy: UnitState,
): boolean | undefined {
  if (
    ashCloudsBlocksEntry(scenario, state, unit) &&
    !enemyChargeableOutsideNeutral(scenario, enemy)
  ) {
    return false;
  }
  const role = seraphonRole(scenario, state, unit);
  if (!role) return undefined;
  // An anvil holding an objective lets the enemy come to it.
  if (role === 'anvil' && parked(scenario, state, unit)) return false;
  if (role === 'hammer' && isBait(scenario, state, unit, enemy)) return false;
  const together =
    engagedByFriend(scenario, state, unit, enemy) || friendCanJoin(scenario, state, unit, enemy);
  // Do not charge a 3+ save Anti-charge enemy head-on with Rend 1 or less: bait it instead.
  if (
    !together &&
    profileOf(scenario, enemy).save <= 3 &&
    bestMeleeRend(scenario, unit) <= 1 &&
    hasAntiCharge(scenario, state, enemy, unit)
  ) {
    return false;
  }
  // Together, not piecemeal: alone only into an enemy it out-fights.
  return together || meleeOutput(scenario, enemy) <= meleeOutput(scenario, unit);
}

/**
 * A unit the plan sends into combat even though it shoots better than it fights (`isRanged`): the
 * hammers. A Stegadon's Charge weapons, Lead the Stampede and Thunderous Charge all want charges
 * (D1h).
 */
export function seraphonMeleeCharger(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): boolean {
  const role = seraphonRole(scenario, state, unit);
  return role === 'hammer' || role === 'secondHammer';
}

/** The nearest enemy among `pool` within `reach` of the unit (ties by id). */
function nearestFoe(scenario: Scenario, unit: UnitState, pool: UnitState[], reach: number) {
  return (
    pool
      .map((e) => ({ e, gap: unitDistance(scenario, unit, e) }))
      .filter((x) => x.gap <= reach)
      .sort((a, b) => a.gap - b.gap || (a.e.id < b.e.id ? -1 : 1))[0]?.e ?? null
  );
}
