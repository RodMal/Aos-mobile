/**
 * Setting up for Battle Tactics that take more than one turn (RG9, behind the prior `moveRunway`).
 *
 * Most tactics ask several units to stand in different places at the end of one turn: a unit in
 * each quarter, two units in two corners. The movement plan only saw those it could finish this
 * turn, which for such a tactic is hardly ever. `runwayShare` tells what a plan leaves to do: it
 * gives each place the unit that is nearest to it, counts the turns those units still have to
 * walk, and takes the same share off for each, so every step towards a missing place counts.
 *
 * Pure: reads positions, never `state.rng`, and changes nothing.
 */
import { hasKeyword, profileOf } from '../engine/index.js';
import { activeObjectives } from '../rules/core/objectives.js';
import {
  BLAZING_ONSLAUGHT_ID,
  BURNING_FOR_VENGEANCE_ID,
  FLANKING_FIRESTORM_ID,
  LEGEND_OF_THE_PARCH_ID,
  SIEGE_OF_ASHES_ID,
  objectiveInEnemyTerritory,
  objectiveWhollyOutsideFriendlyTerritory,
} from '../rules/core/tactics/shared.js';
import {
  insideAny,
  isTacticUnit,
  minDistToPolys,
  nearestQuarterSpot,
  qualifyingQuarter,
  type ActiveCard,
  type PlanUnitPos,
  type TacticPlanCtx,
  type TacticPoint,
} from './tacticPlan.js';

/** Inches a run adds to a move, on average, less what goes round other units. */
const RUN = 2.5;
/** Turns a unit in combat loses before it can walk anywhere else. */
const ENGAGED = 0.7;
/** Inches a place held by more enemies than the unit can match counts as further away. */
const FIGHT = 6;

/** Inches a planned unit still has to go to fill a place; Infinity when it never can. */
type Place = (p: PlanUnitPos) => number;

/** `need` of `places`, each filled by a different unit. */
export interface PlaceSet {
  places: readonly Place[];
  need: number;
  /** Which units may fill them (default all). */
  may?: (p: PlanUnitPos) => boolean;
  /** Turns to walk to each place, worked out once for each planned position. */
  turns: WeakMap<PlanUnitPos, readonly number[] | null>;
}

/** A way to complete a tier: every set of places filled. */
export type Way = readonly PlaceSet[];

const gap = (a: TacticPoint, b: TacticPoint): number => Math.hypot(a.x - b.x, a.y - b.y);

const set = (places: readonly Place[], need: number, may?: PlaceSet['may']): PlaceSet => ({
  places,
  need,
  ...(may ? { may } : {}),
  turns: new WeakMap(),
});

/** Turns for `p` to walk to each place of `s`, or null when it may fill none. */
function turnsOf(tctx: TacticPlanCtx, s: PlaceSet, p: PlanUnitPos): readonly number[] | null {
  let turns = s.turns.get(p);
  if (turns === undefined) {
    if (!isTacticUnit(tctx.engine.scenario, p.unit) || (s.may && !s.may(p))) turns = null;
    else {
      const pace = Math.max(3, profileOf(tctx.engine.scenario, p.unit).move + RUN);
      turns = s.places.map((place) => {
        const d = place(p);
        return d <= 0 ? 0 : d / pace + (p.engaged ? ENGAGED : 0);
      });
    }
    s.turns.set(p, turns);
  }
  return turns;
}

/** Number of places filled in each mask of up to five. */
const FILLED = Array.from({ length: 32 }, (_, m) => m.toString(2).replaceAll('0', '').length);

/**
 * The fewest turns of walking, added up, that fill `s`; Infinity when `left` turns are too few.
 */
function turnsToFill(
  tctx: TacticPlanCtx,
  units: readonly PlanUnitPos[],
  s: PlaceSet,
  left: number,
): number {
  const n = s.places.length;
  if (n < s.need) return Infinity;
  const size = 1 << n;
  // cost[mask]: the least added turns with the places in `mask` filled.
  const cost = new Array<number>(size).fill(Infinity);
  cost[0] = 0;
  for (const u of units) {
    const turns = turnsOf(tctx, s, u);
    if (!turns) continue;
    // From full to empty, so a unit fills one place only.
    for (let mask = size - 1; mask > 0; mask--) {
      for (let k = 0; k < n; k++) {
        if (!(mask & (1 << k)) || turns[k]! > left) continue;
        const c = cost[mask ^ (1 << k)]! + turns[k]!;
        if (c < cost[mask]!) cost[mask] = c;
      }
    }
  }
  let best = Infinity;
  for (let mask = 0; mask < size; mask++) {
    if (FILLED[mask]! >= s.need && cost[mask]! < best) best = cost[mask]!;
  }
  return best;
}

/** Within `reach` of `at`, edge to edge. */
const within =
  (at: TacticPoint, reach: number): Place =>
  (p) =>
    gap(p.at, at) - p.r - reach;

/**
 * How near `positions` are to completing `card`'s tier on a later turn, 0 (out of reach, or not a
 * matter of position) to 1 (everyone in place).
 */
export function runwayShare(
  tctx: TacticPlanCtx,
  card: ActiveCard,
  positions: readonly PlanUnitPos[],
  enemyControl: ReadonlyMap<string, number>,
): number {
  // Own turns after this one.
  const left = tctx.engine.scenario.rounds - tctx.state.round;
  if (left <= 0) return 0;
  const turns = turnsTo(tctx, card, positions, enemyControl, left);
  return Math.max(0, 1 - (1 - tctx.runwayKeep) * turns);
}

/** Turns of walking left, added up over the units it takes, on the shortest way to the tier. */
function turnsTo(
  tctx: TacticPlanCtx,
  card: ActiveCard,
  positions: readonly PlanUnitPos[],
  enemyControl: ReadonlyMap<string, number>,
  left: number,
): number {
  let ways = tctx.runwayWays.get(card.id);
  if (!ways) tctx.runwayWays.set(card.id, (ways = waysTo(tctx, card, positions, enemyControl)));
  let best = Infinity;
  for (const way of ways) {
    let turns = 0;
    for (const s of way) turns += turnsToFill(tctx, positions, s, left);
    best = Math.min(best, turns);
  }
  return best;
}

/** The ways to complete `card`'s tier, as places to stand in. */
function waysTo(
  tctx: TacticPlanCtx,
  card: ActiveCard,
  positions: readonly PlanUnitPos[],
  enemyControl: ReadonlyMap<string, number>,
): Way[] {
  const { engine, state, player } = tctx;
  const { scenario } = engine;
  const { width: w, height: h } = scenario.battlefield;
  const objectives = activeObjectives(scenario, state);
  /** An objective the enemy holds with more than the unit brings takes a fight first. */
  const contest = (o: { id: string; x: number; y: number; radius: number }): Place => {
    const enemy = enemyControl.get(o.id) ?? 0;
    return (p) => Math.max(0, gap(p.at, o) - p.r - o.radius) + (p.control > enemy ? 0 : FIGHT);
  };
  const hero = (p: PlanUnitPos): boolean => hasKeyword(scenario, p.unit, 'HERO');
  const free = (p: PlanUnitPos): boolean => !p.engaged;

  if (card.id === BURNING_FOR_VENGEANCE_ID) {
    if (card.tier === 'affray') {
      const quarter =
        (q: number): Place =>
        (p) =>
          qualifyingQuarter(p.at, p.r, w, h) === q
            ? 0
            : Math.max(0.5, gap(p.at, nearestQuarterSpot(p.at, p.r, q, w, h)));
      return [[set([0, 1, 2, 3].map(quarter), 4)]];
    }
    const fid = state.players[player].fugitiveUnit;
    const fugitive = fid ? state.units[fid] : undefined;
    const alive = fugitive?.status === 'battlefield' ? fugitive.models.filter((m) => m.alive) : [];
    if (alive.length > 0) {
      const at = {
        x: alive.reduce((s, m) => s + m.x, 0) / alive.length,
        y: alive.reduce((s, m) => s + m.y, 0) / alive.length,
      };
      const strike = card.tier === 'strike';
      const place = within(at, strike ? 11.5 : 3);
      return [[set([place, place, place], 3, strike ? free : undefined)]];
    }
    if (card.tier === 'strike') return [];
    return objectives
      .filter((o) => objectiveWhollyOutsideFriendlyTerritory(scenario, player, o))
      .map((o) => [set([contest(o), contest(o), contest(o)], 3)]);
  }

  if (card.id === SIEGE_OF_ASHES_ID) {
    if (card.tier === 'affray') {
      const strip: Place = (p) => {
        if (p.r > 2.8) return Infinity;
        const d = minDistToPolys([p.at.x, p.at.y], tctx.ownPolys);
        if (d === 0) return toEdge(tctx, p.at) + p.r + 0.2;
        if (d < p.r + 0.1) return p.r + 0.1 - d;
        return Math.max(0, d + p.r - 5.9);
      };
      return [[set([strip, strip], 2)]];
    }
    if (card.tier === 'strike') {
      // One unit there already, to stand still next turn, and one near enough to charge in.
      return objectives
        .filter((o) => objectiveInEnemyTerritory(scenario, player, o))
        .map((o) => [set([contest(o), within(o, o.radius + 9)], 2)]);
    }
    const centre = within({ x: w / 2, y: h / 2 }, 3);
    return [[set([centre, centre, centre], 3, free)]];
  }

  if (card.id === FLANKING_FIRESTORM_ID) {
    if (card.tier === 'affray') {
      const outside = (pt: TacticPoint, r: number): boolean =>
        minDistToPolys([pt.x, pt.y], tctx.ownPolys) > 6 - r;
      const spots = [
        ...objectives.filter((o) => outside(o, o.radius)).map(contest),
        ...scenario.battlefield.terrain
          .map((t) => ({ x: t.centre[0], y: t.centre[1] }))
          .filter((t) => outside(t, 2))
          .map((t) => within(t, 4.4)),
      ].map((place): Place => (p) => {
        const short = 6.1 + p.r - minDistToPolys([p.at.x, p.at.y], tctx.ownPolys);
        return Math.max(place(p), short);
      });
      // Only the five places someone is nearest to.
      const nearest = spots
        .map((place) => ({ place, d: Math.min(...positions.map(place), Infinity) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 5)
        .map((x) => x.place);
      return [[set(nearest, 2)]];
    }
    if (card.tier === 'strike') {
      const corners = [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: w, y: h },
        { x: 0, y: h },
      ].map((c): Place => (p) => {
        // The unit must be wholly outside its own territory.
        const inside = p.r + 0.1 - minDistToPolys([p.at.x, p.at.y], tctx.ownPolys);
        return Math.max(gap(p.at, c) - p.r - 8.8, inside);
      });
      return [[set(corners, 2)]];
    }
    const into: Place = (p) =>
      insideAny([p.at.x, p.at.y], tctx.enemyPolys)
        ? 0
        : minDistToPolys([p.at.x, p.at.y], tctx.enemyPolys) + p.r;
    const theirs = tctx.foes.filter((f) => insideAny([f.at.x, f.at.y], tctx.enemyPolys)).length;
    if (theirs > 4) return [];
    return [[set([into], 1, hero), set(Array<Place>(theirs + 1).fill(into), theirs + 1)]];
  }

  if (card.id === BLAZING_ONSLAUGHT_ID && card.tier !== 'affray') {
    const id = state.players[player].hideoutTerrain;
    const t = scenario.battlefield.terrain.find((x) => x.id === id);
    if (!t) return [];
    const at = { x: t.centre[0], y: t.centre[1] };
    const guard = tctx.foes
      .filter((f) => gap(f.at, at) - f.r <= 4.4)
      .reduce((n, f) => n + (f.control ?? 0), 0);
    return [
      [set([(p) => Math.max(0, gap(p.at, at) - p.r - 4.4) + (p.control > guard ? 0 : FIGHT)], 1)],
    ];
  }

  if (card.id === LEGEND_OF_THE_PARCH_ID && card.tier === 'domination') {
    return objectives
      .filter((o) => objectiveWhollyOutsideFriendlyTerritory(scenario, player, o))
      .map((o) => [set([contest(o)], 1, hero)]);
  }
  return [];
}

/** From a point inside friendly territory: how far it is to its edge. */
function toEdge(tctx: TacticPlanCtx, at: TacticPoint): number {
  let best = Infinity;
  for (let k = 0; k < 16; k++) {
    const a = (Math.PI * k) / 8;
    for (let d = 1; d < Math.min(best, 24); d += 1) {
      if (insideAny([at.x + Math.cos(a) * d, at.y + Math.sin(a) * d], tctx.ownPolys)) continue;
      best = d;
      break;
    }
  }
  return best;
}
