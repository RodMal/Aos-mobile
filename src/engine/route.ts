/**
 * The way a model takes to its new place: straight when nothing is in the way, else the shortest
 * way round other models, tall terrain and (for moves that must stay out of them) the combat
 * ranges of enemy units. The length of that way is what counts toward its move (I826).
 */
import {
  footprintGapAtLeast,
  grownOutline,
  halfExtents,
  shortestRoute,
  type Footprint,
  type RouteObstacle,
} from '../geom/index.js';
import { climbHeight } from '../data/battlefield.js';
import {
  passesThroughEnemyModels,
  passesThroughModels,
  pilesInThroughEnemyModels,
} from './abilities/effects.js';
import { ignorableEnemies, nearbyEnemyFootprints, type PlaceRules } from './movement.js';
import { blockingFootprints, COMBAT_RANGE, DIST_EPS, modelFootprint, unitBounds } from './query.js';
import { moveCost, pathBlockedModels } from './terrain.js';
import { flies, mayEndMoveInCombat } from './sweep.js';
import type { GameState, Placement, Scenario, UnitState } from './types.js';

type PlacedModel = Placement['models'][number];

/** How finely a model's straight-line path is sampled, in inches. */
const PATH_STEP = 0.5;

/** How much further than the allowance the distance shown to the player is worked out. */
const SHOWN_BEYOND = 6;

/** The enemy combat ranges a normal move, run, retreat or Power Through keeps out of. */
export function passesCombatRange(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  rules: PlaceRules,
): {
  enemies: readonly Footprint[];
  /** True when the ranges matter on the way, not only at the end of the move. */
  matterOnTheWay: boolean;
  at: (fp: Footprint) => boolean;
  /** True when the straight line to `m` passes through one of them. */
  onTheWay: (m: PlacedModel) => boolean;
} {
  const enemies = nearbyEnemyFootprints(scenario, state, unit, rules.allowance + COMBAT_RANGE, [
    ...(rules.reason === 'powerThrough' ? (rules.engagedWith ?? []) : []),
    ...ignorableEnemies(scenario, state, unit),
  ]);
  const at = (fp: Footprint): boolean =>
    enemies.some((e) => !footprintGapAtLeast(fp, e, COMBAT_RANGE + DIST_EPS));
  // A retreating, Power Through, or leave-combat move may start inside combat range, and a
  // flying unit ignores it on the way, so only the end position matters for them.
  const matterOnTheWay =
    rules.reason !== 'retreat' &&
    rules.reason !== 'powerThrough' &&
    !rules.allowLeaveCombat &&
    (Boolean(rules.neverInCombat) || !flies(scenario, state, unit));
  const onTheWay = (m: PlacedModel): boolean => {
    if (!matterOnTheWay || enemies.length === 0) return false;
    const from = unit.models[m.i]!;
    const dist = Math.hypot(m.x - from.x, m.y - from.y);
    const steps = Math.floor(dist / PATH_STEP);
    for (let s = 1; s <= steps; s++) {
      const f = (s * PATH_STEP) / dist;
      const pos = { x: from.x + (m.x - from.x) * f, y: from.y + (m.y - from.y) * f, rot: m.rot };
      if (at(modelFootprint(scenario, unit, m.i, pos))) return true;
    }
    return false;
  };
  return { enemies, matterOnTheWay, at, onTheWay };
}

/** True when this move keeps out of enemy combat ranges at all (a charge or pile-in does not). */
export function keepsOutOfCombat(scenario: Scenario, unit: UnitState, rules: PlaceRules): boolean {
  return (
    (rules.reason === 'normal' ||
      rules.reason === 'run' ||
      rules.reason === 'retreat' ||
      rules.reason === 'powerThrough') &&
    // Scything Blade: the move can end in combat.
    !(rules.reason === 'normal' && mayEndMoveInCombat(scenario, unit)) &&
    !rules.throughCombat
  );
}

/** True when this move is a pile-in by a unit that can pile in through enemy models. */
export function pilesThroughEnemies(
  scenario: Scenario,
  unit: UnitState,
  rules: PlaceRules,
): boolean {
  return rules.reason === 'pileIn' && pilesInThroughEnemyModels(scenario, unit);
}

/**
 * The length of the shortest way round to a model's new place, or null when there is none within
 * `reach` (the allowance unless given). The obstacles are gathered once, on first use, and every
 * answer is kept, so asking twice about a model costs nothing.
 */
export function detourFinder(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  rules: PlaceRules,
  reach = rules.allowance,
): (m: PlacedModel) => number | null {
  const answers = new Map<number, number | null>();
  const layers = new Map<string, RouteObstacle[]>();
  let solid: Footprint[] | undefined;
  let ranges: readonly Footprint[] = [];

  const gather = (): void => {
    solid = [];
    if (!flies(scenario, state, unit)) {
      const throughAll = passesThroughModels(state, unit);
      const throughEnemies =
        passesThroughEnemyModels(state, unit) || pilesThroughEnemies(scenario, unit, rules);
      const own = unitBounds(scenario, unit);
      for (const id of state.unitOrder) {
        const other = state.units[id]!;
        if (throughAll || other.id === unit.id || other.status !== 'battlefield') continue;
        if (throughEnemies && other.owner !== unit.owner) continue;
        const b = unitBounds(scenario, other);
        if (Math.hypot(b.x - own.x, b.y - own.y) - b.r - own.r > reach) continue;
        solid.push(...blockingFootprints(scenario, other));
      }
      // Going round a spire costs no climb.
      for (const t of scenario.battlefield.terrain) {
        if (climbHeight(t) === 0) continue;
        const [cx, cy] = t.centre;
        solid.push({ kind: 'polygon', cx, cy, rotation: 0, outline: t.polygon });
      }
    }
    if (keepsOutOfCombat(scenario, unit, rules)) {
      const range = passesCombatRange(scenario, state, unit, rules);
      if (range.matterOnTheWay) ranges = range.enemies;
    }
  };

  const layerFor = (mover: Footprint, key: string): RouteObstacle[] => {
    let layer = layers.get(key);
    if (!layer) {
      layer = [
        ...solid!.map((o) => grownOutline(o, mover)),
        ...ranges.map((o) => grownOutline(o, mover, COMBAT_RANGE)),
      ];
      layers.set(key, layer);
    }
    return layer;
  };

  return (m) => {
    const known = answers.get(m.i);
    if (known !== undefined) return known;
    if (!solid) gather();
    const from = unit.models[m.i]!;
    const start = modelFootprint(scenario, unit, m.i);
    const end = modelFootprint(scenario, unit, m.i, m);
    const shape = JSON.stringify(baseShape(start));
    const turns = start.kind !== 'circle' && Math.abs(from.rot - m.rot) > 1e-6;
    const { width, height } = scenario.battlefield;
    const a = halfExtents(start);
    const b = halfExtents(end);
    const hx = Math.min(a.hx, b.hx) - DIST_EPS;
    const hy = Math.min(a.hy, b.hy) - DIST_EPS;
    const route = shortestRoute({
      from: [from.x, from.y],
      to: [m.x, m.y],
      layers: turns
        ? [layerFor(start, `${shape}${from.rot}`), layerFor(end, `${shape}${m.rot}`)]
        : [layerFor(end, `${shape}${m.rot}`)],
      maxLength: reach + DIST_EPS,
      allowed: (x, y) => x >= hx && x <= width - hx && y >= hy && y <= height - hy,
    });
    const length = route?.length ?? null;
    answers.set(m.i, length);
    return length;
  };
}

/** What tells two base shapes apart, wherever they stand. */
function baseShape(fp: Footprint): readonly (string | number)[] {
  switch (fp.kind) {
    case 'circle':
      return [fp.kind, fp.r];
    case 'ellipse':
      return [fp.kind, fp.rx, fp.ry];
    case 'rect':
      return [fp.kind, fp.hw, fp.hh];
    case 'polygon':
      return [fp.kind];
  }
}

/** How far each model travels to its place in `placement`, by model index, for the player to see. */
export function travelDistances(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  placement: Placement,
  rules: PlaceRules,
): Map<number, number> {
  const out = new Map<number, number>();
  const barred = new Set(
    pathBlockedModels(scenario, state, unit, placement, pilesThroughEnemies(scenario, unit, rules)),
  );
  const range = keepsOutOfCombat(scenario, unit, rules)
    ? passesCombatRange(scenario, state, unit, rules)
    : null;
  const detour = detourFinder(scenario, state, unit, rules, rules.allowance + SHOWN_BEYOND);
  for (const m of placement.models) {
    const straight = moveCost(scenario, state, unit, m.i, m);
    const mustGoRound = barred.has(m.i) || Boolean(range?.onTheWay(m));
    if (!mustGoRound && straight.climb === 0) {
      out.set(m.i, straight.total);
      continue;
    }
    const round = detour(m);
    if (round === null) out.set(m.i, straight.total);
    else out.set(m.i, mustGoRound ? round : Math.min(round, straight.total));
  }
  return out;
}
