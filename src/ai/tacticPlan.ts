/**
 * Battle-tactic movement targets and plan-level scoring (G2, behind `tacticMovement`).
 *
 * Supplies candidate destinations (`tacticCandidates`) for units that can help complete the
 * current active tier of their army's Battle Tactic cards this turn, and scores a joint
 * movement plan (`tacticPlanScore`) inside `movementPlan.ts`'s beam search so multi-unit
 * tactics (such as Burning for Vengeance "Search Every Inch" and Siege of Ashes "Form a Wall")
 * coordinate across units.
 *
 * Pure: no DOM, React, clock or `Math.random`; never reads `state.rng` and never mutates `state`.
 */
import {
  DIST_EPS,
  hasKeyword,
  isFactionTerrainUnit,
  profileOf,
  unitCentre,
  type Engine,
  type GameState,
  type PlayerId,
  type UnitId,
  type UnitState,
} from '../engine/index.js';
import { isSupportHero } from './heuristics.js';
import { runwayShare, type Way } from './tacticRunway.js';
import { PURSUIT_SPOT } from './patterns.js';
import {
  distancePointToBoundary,
  pointInPolygon,
  type Polygon,
  type ReadonlyPoint,
} from '../geom/index.js';
import { activeObjectives } from '../rules/core/objectives.js';
import {
  BLAZING_ONSLAUGHT_ID,
  BURNING_FOR_VENGEANCE_ID,
  FLANKING_FIRESTORM_ID,
  LEGEND_OF_THE_PARCH_ID,
  SIEGE_OF_ASHES_ID,
  SMOKESCREEN_ID,
  enemyTerritories,
  friendlyTerritories,
  objectiveInEnemyTerritory,
  objectiveWhollyOutsideFriendlyTerritory,
  type ActiveTacticTier,
} from '../rules/core/tactics/shared.js';
import { ablazeOf, burnables, SCORCHED_EARTH_ID } from '../rules/core/tactics/scorchedEarth.js';

export interface TacticPoint {
  x: number;
  y: number;
}

export interface PlanUnitPos {
  unit: UnitState;
  at: TacticPoint;
  r: number;
  engaged: boolean;
  control: number;
  /** How likely the unit gets there, when that hangs on a run roll (default 1). */
  chance?: number;
}

export interface TacticMoveSpot {
  target: TacticPoint;
  distance: number;
  kind: 'normal' | 'run';
  /** Tie-break hint (not a substitute for joint plan completion). */
  bonus: number;
  /** A run that may fall short: how likely the roll is enough. */
  chance?: number;
  /** A run with At the Double, which counts as a 6. */
  double?: boolean;
}

/** How far a unit may be planned to go. */
export interface MoveReach {
  normal: number;
  /** A run with an average roll. */
  run: number | null;
  /** What a run adds its roll to, and whether At the Double can be used on it (RG9). */
  roll?: { base: number; double: boolean };
}

export interface ActiveCard {
  id: string;
  tier: ActiveTacticTier;
}

/** Something to set ablaze or hold, as a circle: a unit within `reach` of the centre contests it. */
interface TacticGoal extends TacticPoint {
  reach: number;
  outside: boolean;
}

export interface TacticPlanCtx {
  engine: Engine;
  state: GameState;
  player: PlayerId;
  cards: ActiveCard[];
  ownPolys: Polygon[];
  enemyPolys: Polygon[];
  wallAnchors: TacticPoint[];
  quarterCenters: TacticPoint[];
  foes: { at: TacticPoint; r: number; reach: number; control?: number }[];
  vpPoints: number;
  tacticVp: number;
  /** Reliable affray spots (behind `tacticSpots`): per-unit nearest qualifying spots and pairing. */
  spots: boolean;
  /** Support heroes get a Quick Pursuit spot just within 12" of the fugitive (M5z `burningHeroes`). */
  burningHeroes?: boolean;
  /** Grid points (1") in the 0–6" strip outside friendly territory, with their distance to it. */
  strip: { x: number; y: number; d: number }[];
  /** Scorched Earth: what is not ablaze yet, the Places of Power, and how far along it is. */
  burnables: TacticGoal[];
  places: TacticGoal[];
  ablaze: { had: number; hadOutside: number; left: number };
  /** Setting up for a tactic that takes more turns (`tacticRunway.ts`): its weight, 0 is off. */
  runway: number;
  /** What a turn's walk still to go leaves of a tactic's worth. */
  runwayKeep: number;
  /** What is left of it when it is not scored this turn, however near. */
  runwayLate: number;
  /** `homeGap` of each planned position, worked out once: a plan is scored thousands of times. */
  homeGaps: WeakMap<PlanUnitPos, number>;
  /** The ways to complete each card's tier, worked out once (`tacticRunway.ts`). */
  runwayWays: Map<string, readonly Way[]>;
}

const dist = (a: TacticPoint, b: TacticPoint): number => Math.hypot(a.x - b.x, a.y - b.y);

export function minDistToPolys(pt: ReadonlyPoint, polys: readonly Polygon[]): number {
  let best = Infinity;
  for (const poly of polys) {
    if (pointInPolygon(pt, poly)) return 0;
    best = Math.min(best, distancePointToBoundary(pt, poly));
  }
  return best;
}

/** Inches from the middle of a planned unit to friendly territory, 0 inside it. */
export function homeGap(tctx: TacticPlanCtx, p: PlanUnitPos): number {
  let gap = tctx.homeGaps.get(p);
  if (gap === undefined) {
    gap = minDistToPolys([p.at.x, p.at.y], tctx.ownPolys);
    tctx.homeGaps.set(p, gap);
  }
  return gap;
}

export function insideAny(pt: ReadonlyPoint, polys: readonly Polygon[]): boolean {
  return polys.some((poly) => pointInPolygon(pt, poly));
}

function clampBoard(pt: TacticPoint, w: number, h: number, margin: number): TacticPoint {
  return {
    x: Math.max(margin, Math.min(w - margin, pt.x)),
    y: Math.max(margin, Math.min(h - margin, pt.y)),
  };
}

function clearOfFoes(
  at: TacticPoint,
  r: number,
  foes: readonly { at: TacticPoint; r: number }[],
): boolean {
  return !foes.some((f) => dist(at, f.at) - r - f.r <= 3.3);
}

/** Computes candidate points in the 0–6" strip outside friendly territory (for Form a Wall), preferring spots safest from enemy units. */
function computeWallAnchors(
  w: number,
  h: number,
  ownPolys: readonly Polygon[],
  foes: readonly { at: TacticPoint; r: number; reach: number }[],
): TacticPoint[] {
  const anchors: TacticPoint[] = [];
  const cx = w / 2;
  const cy = h / 2;
  const raw: { x: number; y: number; safe: number; cent: number }[] = [];
  for (let x = 3; x <= w - 3; x += 3) {
    for (let y = 3; y <= h - 3; y += 3) {
      const pt: ReadonlyPoint = [x, y];
      if (insideAny(pt, ownPolys)) continue;
      const d = minDistToPolys(pt, ownPolys);
      if (d >= 2.0 && d <= 3.6) {
        let minClearance = Infinity;
        for (const f of foes) {
          minClearance = Math.min(minClearance, Math.hypot(x - f.at.x, y - f.at.y) - f.r - f.reach);
        }
        raw.push({
          x,
          y,
          safe: Number.isFinite(minClearance) ? minClearance : 20,
          cent: Math.hypot(x - cx, y - cy),
        });
      }
    }
  }
  // Safest strip spots (outside enemy charge reach) first, then closer to board centre.
  raw.sort(
    (a, b) =>
      Number(b.safe > 1) - Number(a.safe > 1) ||
      (a.safe > 1 && b.safe > 1 ? a.cent - b.cent : b.safe - a.safe),
  );
  for (const p of raw) {
    if (anchors.some((a) => dist(a, p) < 7)) continue;
    anchors.push({ x: p.x, y: p.y });
    if (anchors.length >= 4) break;
  }
  return anchors;
}

/** Builds tactic planning context for `player`'s current movement phase. */
export function buildTacticPlanCtx(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  foes: readonly { at: TacticPoint; r: number; reach: number; control?: number }[],
  vpPoints: number,
  tacticVpWeight: number,
  spots = false,
  burningHeroes = false,
  runway = { weight: 0, keep: 0.7, late: 0.5 },
): TacticPlanCtx | null {
  // Seizing the initiative forfeits battle tactic scoring this turn.
  if (state.seizedThisRound === player && state.turnIndex === 0) return null;
  const { scenario } = engine;
  const progress = state.players[player].tacticProgress ?? {};
  const cards: ActiveCard[] = [];
  for (const card of scenario.armies[player].tacticCards) {
    const tier = progress[card.id] ?? 'affray';
    if (tier !== 'completed') cards.push({ id: card.id, tier });
  }
  if (cards.length === 0) return null;
  const ownPolys = friendlyTerritories(scenario, player);
  const enemyPolys = enemyTerritories(scenario, player);
  const { width: w, height: h } = scenario.battlefield;
  const cx = w / 2;
  const cy = h / 2;
  const scorched = scorchedGoals(engine, state, player, cards);
  return {
    ...scorched,
    engine,
    state,
    player,
    cards,
    ownPolys,
    enemyPolys,
    wallAnchors: cards.some((c) => c.id === SIEGE_OF_ASHES_ID && c.tier === 'affray')
      ? computeWallAnchors(w, h, ownPolys, foes)
      : [],
    quarterCenters: [
      { x: cx - 12, y: cy - 8 },
      { x: cx + 12, y: cy - 8 },
      { x: cx - 12, y: cy + 8 },
      { x: cx + 12, y: cy + 8 },
    ],
    foes: [...foes],
    vpPoints,
    tacticVp: tacticVpWeight * vpPoints,
    spots,
    ...(burningHeroes ? { burningHeroes } : {}),
    runway: runway.weight,
    runwayKeep: runway.keep,
    runwayLate: runway.late,
    homeGaps: new WeakMap(),
    runwayWays: new Map(),
    strip:
      spots && cards.some((c) => c.id === SIEGE_OF_ASHES_ID && c.tier === 'affray')
        ? computeStrip(w, h, ownPolys)
        : [],
  };
}

/** The goals of the Scorched Earth card, or none without it. */
function scorchedGoals(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  cards: readonly ActiveCard[],
): Pick<TacticPlanCtx, 'burnables' | 'places' | 'ablaze'> {
  if (!cards.some((c) => c.id === SCORCHED_EARTH_ID)) {
    return { burnables: [], places: [], ablaze: { had: 0, hadOutside: 0, left: 0 } };
  }
  const { scenario } = engine;
  const { terrain, objectives } = scenario.battlefield;
  // The short side of a feature's box: a unit that close contests it from any side.
  const reachOf = (id: string): number => {
    const o = objectives.find((x) => x.id === id);
    if (o) return o.radius;
    const t = terrain.find((x) => x.id === id)!;
    return (
      3 +
      Math.min(...t.polygon.map((p) => Math.hypot(p[0] - t.centre[0], p[1] - t.centre[1]))) * 0.6
    );
  };
  const all = burnables(scenario, state, player);
  const done = ablazeOf(state, player);
  const goal = (b: { id: string; x: number; y: number; outside: boolean }): TacticGoal => ({
    x: b.x,
    y: b.y,
    outside: b.outside,
    reach: reachOf(b.id),
  });
  const power = terrain.filter((t) => t.traits.includes('placeOfPower')).map((t) => t.id);
  return {
    burnables: all.filter((b) => !done.includes(b.id)).map(goal),
    places: all.filter((b) => power.includes(b.id)).map(goal),
    ablaze: {
      had: all.filter((b) => done.includes(b.id)).length,
      hadOutside: all.filter((b) => b.outside && done.includes(b.id)).length,
      left: all.filter((b) => b.outside && !done.includes(b.id)).length,
    },
  };
}

/** Strips by territory (the battlefield's polygon arrays are fixed), so each is built once. */
const STRIPS = new WeakMap<readonly Polygon[], { x: number; y: number; d: number }[]>();

/** Grid points (1" apart) outside friendly territory and within 6" of it, with their distance. */
function computeStrip(
  w: number,
  h: number,
  ownPolys: readonly Polygon[],
): { x: number; y: number; d: number }[] {
  const cached = STRIPS.get(ownPolys);
  if (cached) return cached;
  const out: { x: number; y: number; d: number }[] = [];
  STRIPS.set(ownPolys, out);
  for (let x = 0.5; x < w; x += 1) {
    for (let y = 0.5; y < h; y += 1) {
      const pt: ReadonlyPoint = [x, y];
      if (insideAny(pt, ownPolys)) continue;
      const d = minDistToPolys(pt, ownPolys);
      if (d > 0.2 && d < 5.9) out.push({ x, y, d });
    }
  }
  return out;
}

/**
 * The 1" grid point within `window` of `around` nearest `from` that satisfies `ok` and is on the
 * board and clear of enemy units, for a unit of radius `r`.
 */
function nearestGridSpot(
  tctx: TacticPlanCtx,
  from: TacticPoint,
  r: number,
  around: TacticPoint,
  window: number,
  ok: (p: TacticPoint) => boolean,
): TacticPoint | null {
  const { width: w, height: h } = tctx.engine.scenario.battlefield;
  let best: TacticPoint | null = null;
  let bestD = Infinity;
  const x0 = Math.max(r + 0.5, Math.floor(around.x - window) + 0.5);
  const x1 = Math.min(w - r - 0.5, around.x + window);
  const y0 = Math.max(r + 0.5, Math.floor(around.y - window) + 0.5);
  const y1 = Math.min(h - r - 0.5, around.y + window);
  for (let x = x0; x <= x1; x += 1) {
    for (let y = y0; y <= y1; y += 1) {
      const p = { x, y };
      const d = dist(p, from);
      if (d >= bestD || !ok(p) || !clearOfFoes(p, r, tctx.foes)) continue;
      best = p;
      bestD = d;
    }
  }
  return best;
}

/**
 * For each active objective whose control range reaches the strip: the strip spot nearest its
 * centre for a unit of radius `r` (contesting it), and a second spot beside the first.
 */
function objectiveStripSpots(tctx: TacticPlanCtx, r: number): TacticPoint[] {
  const out: TacticPoint[] = [];
  for (const o of activeObjectives(tctx.engine.scenario, tctx.state)) {
    const first = nearestStripSpot(tctx, o, r);
    if (!first || dist(first, o) > o.radius) continue;
    out.push(first);
    const second = nearestStripSpot(tctx, o, r, { at: first, lo: 2 * r + 0.3, hi: 2 * r + 2.6 });
    if (second && dist(second, o) <= o.radius + r) out.push(second);
  }
  return out;
}

/**
 * The strip point nearest `from` where a unit of radius `r` stands wholly outside friendly
 * territory and wholly within 6" of it, clear of enemy units; with `near`, only points whose
 * centre is `lo`..`hi` from it (to stand beside a partner).
 */
function nearestStripSpot(
  tctx: TacticPlanCtx,
  from: TacticPoint,
  r: number,
  near?: { at: TacticPoint; lo: number; hi: number },
): TacticPoint | null {
  const { width: w, height: h } = tctx.engine.scenario.battlefield;
  let best: TacticPoint | null = null;
  let bestD = Infinity;
  for (const p of tctx.strip) {
    if (p.d < r + 0.1 || p.d + r > 5.9) continue;
    if (p.x < r + 0.5 || p.y < r + 0.5 || p.x > w - r - 0.5 || p.y > h - r - 0.5) continue;
    if (near) {
      const dn = dist(p, near.at);
      if (dn < near.lo || dn > near.hi) continue;
    }
    const d = dist(p, from);
    if (d >= bestD) continue;
    if (!clearOfFoes(p, r, tctx.foes)) continue;
    best = { x: p.x, y: p.y };
    bestD = d;
  }
  return best;
}

/** Quarter index 0..3 if a unit of radius `r` centred at `at` qualifies for Search Every Inch. */
export function qualifyingQuarter(at: TacticPoint, r: number, w: number, h: number): number {
  const cx = w / 2;
  const cy = h / 2;
  const pad = r + 0.15;
  if (Math.hypot(at.x - cx, at.y - cy) - r <= 9 + 0.1) return -1;
  if (Math.abs(at.x - cx) < pad || Math.abs(at.y - cy) < pad) return -1;
  if (at.x < pad || at.x > w - pad || at.y < pad || at.y > h - pad) return -1;
  const east = at.x > cx ? 1 : 0;
  const south = at.y > cy ? 2 : 0;
  return east + south;
}

/** True when a unit of radius `r` centred at `at` satisfies Form a Wall's strip geometry. */
function inWallStrip(at: TacticPoint, r: number, ownPolys: readonly Polygon[]): boolean {
  const pt: ReadonlyPoint = [at.x, at.y];
  if (insideAny(pt, ownPolys)) return false;
  const d = minDistToPolys(pt, ownPolys);
  return d >= r + 0.1 && d + r <= 5.95;
}

/** Nearest point inside quarter `q` that qualifies for Search Every Inch (>9" from centre). */
export function nearestQuarterSpot(
  from: TacticPoint,
  r: number,
  q: number,
  w: number,
  h: number,
): TacticPoint {
  const cx = w / 2;
  const cy = h / 2;
  const pad = r + 0.5;
  const minX = q % 2 === 0 ? pad : cx + pad;
  const maxX = q % 2 === 0 ? cx - pad : w - pad;
  const minY = q < 2 ? pad : cy + pad;
  const maxY = q < 2 ? cy - pad : h - pad;
  let x = Math.max(minX, Math.min(maxX, from.x));
  let y = Math.max(minY, Math.min(maxY, from.y));
  const minR = 9.5 + r;
  const dc = Math.hypot(x - cx, y - cy);
  if (dc < minR) {
    const dirX = dc > 0.1 ? (x - cx) / dc : q % 2 === 0 ? -0.8 : 0.8;
    const dirY = dc > 0.1 ? (y - cy) / dc : q < 2 ? -0.6 : 0.6;
    x = Math.max(minX, Math.min(maxX, cx + dirX * minR));
    y = Math.max(minY, Math.min(maxY, cy + dirY * minR));
  }
  return { x, y };
}

/** Generates reachable tactic-driven movement candidates for one unit. */
export function tacticCandidates(
  tctx: TacticPlanCtx,
  unit: UnitState,
  from: TacticPoint,
  r: number,
  allowance: MoveReach,
  allMine: readonly PlanUnitPos[],
): TacticMoveSpot[] {
  const { engine, state, player } = tctx;
  const { scenario } = engine;
  const { width: w, height: h } = scenario.battlefield;
  const cx = w / 2;
  const cy = h / 2;
  const isMonster = hasKeyword(scenario, unit, 'MONSTER');
  const isHero = hasKeyword(scenario, unit, 'HERO');
  const supportHero = isSupportHero(scenario, unit);
  const inEnemyThreat = (pt: TacticPoint): boolean =>
    tctx.foes.some((f) => dist(pt, f.at) - r - f.r <= f.reach);
  const startInThreat = inEnemyThreat(from);
  const spots: TacticMoveSpot[] = [];
  const far: { target: TacticPoint; d: number; card: string }[] = [];
  let current = '';
  const sure: TacticMoveSpot[] = [];
  /** The card each of `spots` is for. */
  const of: string[] = [];
  const keepFar = (target: TacticPoint, d: number): void => {
    if (tctx.runway <= 0 || far.some((f) => dist(f.target, target) < 6)) return;
    far.push({ target, d, card: current });
  };

  const push = (target: TacticPoint, bonus = 0, allowRun = true, risky = false): void => {
    const clamped = clampBoard(target, w, h, Math.max(1, r + 0.5));
    if (!clearOfFoes(clamped, r, tctx.foes)) return;
    // Do not walk a safe support Hero straight into enemy charge threat just for a tactic spot.
    // With `runway` the plan weighs that threat against the tactic (`threatCost`).
    if (tctx.runway <= 0 && supportHero && !risky && !startInThreat && inEnemyThreat(clamped)) {
      return;
    }
    const d = dist(from, clamped);
    if (d < 0.5) return;
    if (spots.some((s) => dist(s.target, clamped) < 1.5)) return;
    if (d <= allowance.normal) {
      spots.push({ target: clamped, distance: d, kind: 'normal', bonus });
      of.push(current);
    } else if (allowRun && allowance.roll && d <= allowance.roll.base + 6) {
      // The roll it takes: likely enough to try, or a sure thing with At the Double.
      const need = Math.max(1, Math.ceil(d - allowance.roll.base));
      const at = { target: clamped, distance: d, kind: 'run', bonus } as const;
      if (need <= LAST_RUN_ROLL) {
        spots.push(need > 1 ? { ...at, chance: (7 - need) / 6 } : at);
        of.push(current);
      }
      if (need > 1 && allowance.roll.double && sure.length < SURE_SPOTS) {
        sure.push({ ...at, double: true });
      }
      if (need > LAST_RUN_ROLL) keepFar(clamped, d);
    } else if (allowRun && allowance.run !== null && d <= allowance.run) {
      spots.push({ target: clamped, distance: d, kind: 'run', bonus });
      of.push(current);
    } else keepFar(clamped, d);
  };

  for (const card of tctx.cards) {
    current = card.id;
    if (card.id === BURNING_FOR_VENGEANCE_ID) {
      if (card.tier === 'affray') {
        // Search Every Inch: cover any missing large quarter >9" from centre.
        const coveredNow = new Set<number>();
        for (const u of allMine) {
          if (u.unit.id === unit.id) continue;
          const q = qualifyingQuarter(u.at, u.r, w, h);
          if (q >= 0) coveredNow.add(q);
        }
        // Prefer non-Monsters unless only 1 quarter is missing.
        if (!isMonster || coveredNow.size >= 3 || tctx.runway > 0) {
          for (let q = 0; q < 4; q++) {
            if (coveredNow.has(q)) continue;
            let spot = nearestQuarterSpot(from, r, q, w, h);
            if (tctx.runway > 0 && !clearOfFoes(spot, r, tctx.foes)) {
              // An enemy stands there: the nearest spot of that quarter that is free.
              const middle = {
                x: q % 2 === 0 ? w / 4 : (3 * w) / 4,
                y: q < 2 ? h / 4 : (3 * h) / 4,
              };
              const ok = (p: TacticPoint): boolean => qualifyingQuarter(p, r, w, h) === q;
              const free = nearestGridSpot(tctx, from, r, middle, w / 4, ok);
              if (!free) continue;
              spot = free;
            }
            push(spot, -0.05 * dist(from, spot));
          }
        }
      } else if (card.tier === 'strike') {
        // Quick Pursuit: 3+ non-engaged units within 12" of enemy fugitive.
        const fid = state.players[player].fugitiveUnit;
        const fug = fid ? state.units[fid] : undefined;
        if (fug && fug.status === 'battlefield') {
          const fc = tctx.foes.find((_, idx) => idx >= 0) ? undefined : undefined;
          void fc;
          const alive = fug.models.filter((m) => m.alive);
          if (alive.length > 0) {
            const fx = alive.reduce((s, m) => s + m.x, 0) / alive.length;
            const fy = alive.reduce((s, m) => s + m.y, 0) / alive.length;
            const d = Math.hypot(from.x - fx, from.y - fy);
            const ux = (from.x - fx) / (d || 1);
            const uy = (from.y - fy) / (d || 1);
            if (tctx.burningHeroes && supportHero) {
              // M5z: a support hero runs to just within 12" of the fugitive, out of combat.
              const at = PURSUIT_SPOT + r;
              if (d > at + 0.5) push({ x: fx + ux * at, y: fy + uy * at }, 0.5, true, true);
            } else if (d > 11.5) {
              push({ x: fx + ux * 9.5, y: fy + uy * 9.5 }, 0);
            }
          }
        }
      } else if (card.tier === 'domination') {
        const fid = state.players[player].fugitiveUnit;
        const fug = fid ? state.units[fid] : undefined;
        if (!fug || fug.status !== 'battlefield') {
          const outside = activeObjectives(scenario, state)
            .filter((o) => objectiveWhollyOutsideFriendlyTerritory(scenario, player, o))
            .sort((a, b) => dist(from, a) - dist(from, b))[0];
          if (outside) push(outside, 0);
        }
      }
    } else if (card.id === SIEGE_OF_ASHES_ID) {
      if (card.tier === 'affray') {
        // Form a Wall: 2+ units wholly outside friendly territory, wholly within 6" of it,
        // and within 3" of each other.
        if (r <= 2.8 && !isMonster && tctx.spots) {
          // The nearest strip spot, and a spot beside each partner's nearest strip spot, so two
          // units planned one after the other meet in the strip.
          // Strip spots that also contest an objective come first (the wall then holds it).
          for (const o of objectiveStripSpots(tctx, r)) push(o, 1.5);
          const own = nearestStripSpot(tctx, from, r);
          if (own) push(own, 0.5);
          for (const f of allMine) {
            if (f.unit.id === unit.id || f.engaged || f.r > 2.8) continue;
            if (hasKeyword(scenario, f.unit, 'MONSTER') || !isTacticUnit(scenario, f.unit))
              continue;
            const theirs = inWallStrip(f.at, f.r, tctx.ownPolys)
              ? f.at
              : nearestStripSpot(tctx, f.at, f.r);
            if (!theirs || dist(theirs, f.at) > 14) continue;
            const beside = nearestStripSpot(tctx, from, r, {
              at: theirs,
              lo: r + f.r + 0.3,
              hi: r + f.r + 2.6,
            });
            if (beside) push(beside, 1);
          }
        }
        if (r <= 2.8 && !isMonster) {
          // If another friendly unit is already in the strip, join within 2.5" of it first.
          const existing = allMine.filter(
            (u) => u.unit.id !== unit.id && inWallStrip(u.at, u.r, tctx.ownPolys),
          );
          for (const ex of existing) {
            const dir = Math.atan2(from.y - ex.at.y, from.x - ex.at.x);
            for (const off of [0, Math.PI / 2, -Math.PI / 2]) {
              const step = r + ex.r + 1.0;
              const spot = {
                x: ex.at.x + Math.cos(dir + off) * step,
                y: ex.at.y + Math.sin(dir + off) * step,
              };
              if (inWallStrip(spot, r, tctx.ownPolys)) push(spot, 2);
            }
          }
          // Otherwise try the precomputed frontline strip anchors (plus a side offset for pairing).
          for (const anchor of tctx.wallAnchors) {
            if (inWallStrip(anchor, r, tctx.ownPolys)) {
              push(anchor, -0.05 * dist(from, anchor));
            }
            for (const dy of [2.5, -2.5]) {
              const beside = { x: anchor.x, y: anchor.y + dy };
              if (inWallStrip(beside, r, tctx.ownPolys)) {
                push(beside, -0.05 * dist(from, beside));
              }
            }
          }
        }
      } else if (card.tier === 'domination') {
        // Repel the Attackers: 3+ non-engaged units within 3" of board centre.
        const dc = dist(from, { x: cx, y: cy });
        if (dc > 2.5) {
          const ux = (from.x - cx) / (dc || 1);
          const uy = (from.y - cy) / (dc || 1);
          push({ x: cx + ux * 2.2, y: cy + uy * 2.2 }, 0);
        }
      }
    } else if (card.id === FLANKING_FIRESTORM_ID) {
      if (card.tier === 'affray' && !unit.setUpThisTurn && tctx.spots) {
        // The nearest spot contesting each objective or terrain feature from more than 6" from
        // friendly territory (the side of a flank objective away from home counts).
        for (const o of activeObjectives(scenario, state)) {
          const spot = nearestGridSpot(
            tctx,
            from,
            r,
            o,
            o.radius + r + 1,
            (p) =>
              dist(p, o) <= o.radius + r - 0.3 &&
              minDistToPolys([p.x, p.y], tctx.ownPolys) > 6.3 + r,
          );
          if (spot) push(spot, 0.5);
        }
        for (const t of scenario.battlefield.terrain) {
          const tc = { x: t.centre[0], y: t.centre[1] };
          const spot = nearestGridSpot(
            tctx,
            from,
            r,
            tc,
            8 + r,
            (p) =>
              !pointInPolygon([p.x, p.y], t.polygon) &&
              distancePointToBoundary([p.x, p.y], t.polygon) <= 2.7 + r &&
              dist(p, tc) <= 4.4 + r &&
              minDistToPolys([p.x, p.y], tctx.ownPolys) > 6.3 + r,
          );
          if (spot) push(spot, 0.3);
        }
      }
      if (card.tier === 'affray' && !unit.setUpThisTurn) {
        // Ambuscade: 2+ controlled objectives or terrain features >6" from friendly territory.
        const objs = activeObjectives(scenario, state).filter(
          (o) => minDistToPolys([o.x, o.y], tctx.ownPolys) > 6.5 + r,
        );
        for (const o of objs) push(o, -0.05 * dist(from, o));
        for (const t of scenario.battlefield.terrain) {
          if (minDistToPolys(t.centre, tctx.ownPolys) <= 6.5 + r) continue;
          const tc = { x: t.centre[0], y: t.centre[1] };
          const d = dist(from, tc) || 1;
          // Stand 1.5" outside terrain centre so we contest within 3" without landing on spires.
          const spot = {
            x: tc.x + ((from.x - tc.x) / d) * 2.5,
            y: tc.y + ((from.y - tc.y) / d) * 2.5,
          };
          if (minDistToPolys([spot.x, spot.y], tctx.ownPolys) > 6.1 + r) {
            push(spot, -0.05 * dist(from, spot));
          }
        }
      } else if (card.tier === 'strike' && !unit.setUpThisTurn && !isMonster) {
        // Surround the Enemy: 2+ units within 9" of different corners, wholly outside friendly territory.
        const corners: TacticPoint[] = [
          { x: 5, y: 5 },
          { x: w - 5, y: 5 },
          { x: 5, y: h - 5 },
          { x: w - 5, y: h - 5 },
        ].filter(
          (pt) =>
            !insideAny([pt.x, pt.y], tctx.ownPolys) &&
            minDistToPolys([pt.x, pt.y], tctx.ownPolys) > r + 0.5,
        );
        for (const c of corners) push(c, -0.05 * dist(from, c));
      } else if (card.tier === 'domination') {
        const enemyObjs = activeObjectives(scenario, state).filter((o) =>
          objectiveInEnemyTerritory(scenario, player, o),
        );
        for (const o of enemyObjs) push(o, isHero ? 2 : 0);
      }
    } else if (card.id === LEGEND_OF_THE_PARCH_ID) {
      if (card.tier === 'strike' && isHero) {
        // Command from the Front: all friendly Heroes within 9" of an enemy.
        const nearestFoe = [...tctx.foes].sort((a, b) => dist(from, a.at) - dist(from, b.at))[0];
        if (nearestFoe) {
          const d = dist(from, nearestFoe.at) - r - nearestFoe.r;
          if (d > 8.5) {
            const len = dist(from, nearestFoe.at) || 1;
            const want = Math.max(0, d - 7.5);
            push(
              {
                x: from.x + ((nearestFoe.at.x - from.x) / len) * want,
                y: from.y + ((nearestFoe.at.y - from.y) / len) * want,
              },
              0,
              false,
            );
          }
        }
      } else if (card.tier === 'domination' && isHero) {
        // Hero of Legend: Hero contesting an unheld outside objective.
        for (const o of activeObjectives(scenario, state)) {
          if (!objectiveWhollyOutsideFriendlyTerritory(scenario, player, o)) continue;
          if (state.turnStartObjectives?.[o.id] === player) continue;
          push(o, 1);
        }
      }
    } else if (card.id === BLAZING_ONSLAUGHT_ID) {
      if (card.tier === 'strike' || card.tier === 'domination') {
        const hid = state.players[player].hideoutTerrain;
        const hideout = hid ? scenario.battlefield.terrain.find((t) => t.id === hid) : undefined;
        if (hideout) {
          const hc = { x: hideout.centre[0], y: hideout.centre[1] };
          const d = dist(from, hc) || 1;
          push({
            x: hc.x + ((from.x - hc.x) / d) * 2.5,
            y: hc.y + ((from.y - hc.y) / d) * 2.5,
          });
        }
      }
    } else if (card.id === SCORCHED_EARTH_ID) {
      // Set Ablaze: the nearest things not yet ablaze. Ignite: the Places of Power.
      if (unit.shot || unit.fought) continue;
      const goals =
        card.tier === 'strike'
          ? tctx.places
          : tctx.burnables.filter((b) => b.outside || card.tier === 'affray');
      const near = goals
        .map((b) => ({ b, d: dist(from, b) }))
        .sort((a, z) => a.d - z.d)
        .slice(0, 3);
      for (const { b, d } of near) {
        // Just inside the 3" that contests it, on the near side.
        const back = Math.min(d, b.reach + r - 1);
        push({
          x: b.x + ((from.x - b.x) / (d || 1)) * back,
          y: b.y + ((from.y - b.y) / (d || 1)) * back,
        });
      }
    } else if (card.id === SMOKESCREEN_ID && card.tier === 'domination') {
      for (const o of activeObjectives(scenario, state)) {
        if (objectiveInEnemyTerritory(scenario, player, o)) push(o, 0);
      }
    }
  }

  current = BLAZING_ONSLAUGHT_ID;
  if (tctx.runway > 0) for (const spot of hideoutSpot(tctx, from, r)) push(spot);
  if (tctx.runway <= 0) return spots.slice(0, tctx.spots ? 6 : 4);
  // Each card its share, so that the first does not crowd out the second.
  const near = tctx.cards.flatMap((card) =>
    spots.filter((_, i) => of[i] === card.id).slice(0, RUNWAY_NEAR),
  );
  // Setting off for a spot more than a move away: as far as this turn takes it.
  const kind = allowance.run !== null ? 'run' : 'normal';
  const pace = allowance.run ?? allowance.normal;
  const off = tctx.cards.flatMap((card) => {
    // Two units meet in the wall's strip wherever it is nearest: no need to look further.
    if (card.id === SIEGE_OF_ASHES_ID && card.tier === 'affray' && near.length > 0) return [];
    return far
      .filter((f) => f.card === card.id)
      .sort((a, b) => a.d - b.d)
      .slice(0, RUNWAY_SPOTS)
      .flatMap(({ target, d }): TacticMoveSpot[] => {
        const bonus = -0.05 * d;
        const setOff: TacticMoveSpot = { target, distance: pace, kind, bonus };
        return kind === 'run'
          ? [setOff, { target, distance: allowance.normal, kind: 'normal', bonus }]
          : [setOff];
      });
  });
  return [...near, ...sure, ...off];
}

/** Spots within a move a unit is offered for each card. */
const RUNWAY_NEAR = 4;
/** The highest run roll a plan counts on. */
const LAST_RUN_ROLL = 5;
/** Spots a unit is offered At the Double for. */
const SURE_SPOTS = 3;
/** Spots more than a move away a unit may set off for, for each card. */
const RUNWAY_SPOTS = 2;

/** Where a unit of radius `r` contests the enemy hideout (Blazing Onslaught, Strike onwards). */
function hideoutSpot(tctx: TacticPlanCtx, from: TacticPoint, r: number): TacticPoint[] {
  if (!tctx.cards.some((c) => c.id === BLAZING_ONSLAUGHT_ID && c.tier !== 'affray')) return [];
  const id = tctx.state.players[tctx.player].hideoutTerrain;
  const t = tctx.engine.scenario.battlefield.terrain.find((x) => x.id === id);
  if (!t) return [];
  const c = { x: t.centre[0], y: t.centre[1] };
  const d = dist(from, c) || 1;
  const back = Math.min(d, HIDEOUT_REACH + r - 1);
  return [{ x: c.x + ((from.x - c.x) / d) * back, y: c.y + ((from.y - c.y) / d) * back }];
}

/** Centre to edge: a unit this near the hideout's centre contests it. */
const HIDEOUT_REACH = 4.4;

/**
 * Scores how many Battle Tactic VP the joint planned positions `positions` (for all living
 * friendly non-terrain units) would achieve at the end of this turn, plus a small intermediate
 * coordination hint during beam expansion so multi-unit tactics stay on the beam frontier.
 */
export function tacticPlanScore(
  tctx: TacticPlanCtx,
  positions: readonly PlanUnitPos[],
  ownControl: ReadonlyMap<string, number>,
  enemyControl: ReadonlyMap<string, number>,
  /** True while the beam still has unplanned units left (allows coordination hints). */
  partial: boolean,
): number {
  const { tacticVp } = tctx;
  let score = 0;
  for (const card of tctx.cards) {
    const now = (at: readonly PlanUnitPos[]): number =>
      tierScore(tctx, card, at, ownControl, enemyControl, partial);
    let worth = now(positions);
    if (tctx.runway > 0) {
      // Not this turn, or only if the runs roll high enough: what is left for the turns to come.
      const chance = worth >= tacticVp ? likely(positions, (at) => now(at) >= tacticVp) : 0;
      if (chance < 1) {
        const share = runwayShare(tctx, card, positions, enemyControl);
        const later = tacticVp * tctx.runway * tctx.runwayLate * share;
        worth = chance > 0 ? chance * worth + (1 - chance) * later : Math.max(worth, later);
      }
    }
    score += worth;
  }
  return score;
}

/** The most `tacticPlanScore` can come to for a whole plan. */
export function tacticCeiling(tctx: TacticPlanCtx): number {
  // Scorched Earth counts what burns towards its next tactic on top of the tactic itself.
  const most = (card: ActiveCard): number => (card.id === SCORCHED_EARTH_ID ? 2.5 : 1);
  const cards = tctx.cards.reduce((n, card) => n + most(card), 0);
  return cards * tctx.tacticVp * Math.max(1, tctx.runway * tctx.runwayLate);
}

/** How likely `positions` meet `met`: every run it takes must roll high enough. */
function likely(
  positions: readonly PlanUnitPos[],
  met: (at: readonly PlanUnitPos[]) => boolean,
): number {
  const runs = positions.filter((p) => (p.chance ?? 1) < 1);
  if (runs.length === 0 || met(positions.filter((p) => !runs.includes(p)))) return 1;
  let chance = 1;
  for (const r of runs) {
    if (!met(positions.filter((p) => p !== r))) chance *= r.chance!;
  }
  return chance;
}

/** `tacticPlanScore` of one card, for this turn alone. */
function tierScore(
  tctx: TacticPlanCtx,
  card: ActiveCard,
  positions: readonly PlanUnitPos[],
  ownControl: ReadonlyMap<string, number>,
  enemyControl: ReadonlyMap<string, number>,
  partial: boolean,
): number {
  const { engine, state, player, tacticVp } = tctx;
  const { scenario } = engine;
  const { width: w, height: h } = scenario.battlefield;
  const cx = w / 2;
  const cy = h / 2;
  let score = 0;
  if (card.id === BURNING_FOR_VENGEANCE_ID) {
    if (card.tier === 'affray') {
      const covered = new Set<number>();
      let setUpUsed = 0;
      for (const p of positions) {
        const q = qualifyingQuarter(p.at, p.r, w, h);
        if (q < 0 || covered.has(q)) continue;
        if (p.unit.setUpThisTurn) {
          if (setUpUsed >= 1) continue;
          setUpUsed++;
        }
        covered.add(q);
      }
      if (covered.size >= 4) score += tacticVp;
      else if (partial && covered.size >= 2) score += covered.size * (tacticVp * 0.12);
    } else if (card.tier === 'strike') {
      const fid = state.players[player].fugitiveUnit;
      const fug = fid ? state.units[fid] : undefined;
      if (!fug || fug.status !== 'battlefield') {
        score += tacticVp;
      } else {
        const alive = fug.models.filter((m) => m.alive);
        if (alive.length > 0) {
          const fx = alive.reduce((s, m) => s + m.x, 0) / alive.length;
          const fy = alive.reduce((s, m) => s + m.y, 0) / alive.length;
          const near = positions.filter(
            (p) => !p.engaged && Math.hypot(p.at.x - fx, p.at.y - fy) - p.r <= 12.2,
          ).length;
          if (near >= 3) score += tacticVp;
          else if (partial && near >= 2) score += tacticVp * 0.15;
        }
      }
    } else if (card.tier === 'domination') {
      const fid = state.players[player].fugitiveUnit;
      const fug = fid ? state.units[fid] : undefined;
      if (!fug || fug.status !== 'battlefield') {
        const met = activeObjectives(scenario, state).some(
          (o) =>
            objectiveWhollyOutsideFriendlyTerritory(scenario, player, o) &&
            positions.filter((p) => dist(p.at, o) <= o.radius + p.r).length >= 3,
        );
        if (met) score += tacticVp;
      }
    }
  } else if (card.id === SIEGE_OF_ASHES_ID) {
    if (card.tier === 'affray') {
      const wallers = positions.filter((p) => {
        // As `inWallStrip`.
        const d = homeGap(tctx, p);
        return d >= p.r + 0.1 && d + p.r <= 5.95;
      });
      let paired = false;
      for (let i = 0; i < wallers.length && !paired; i++) {
        for (let j = i + 1; j < wallers.length; j++) {
          const a = wallers[i]!;
          const b = wallers[j]!;
          const gap = dist(a.at, b.at) - a.r - b.r;
          // Two units planned onto one spot do not both fit on it (RG9).
          if (tctx.runway > 0 && gap < -0.3) continue;
          if (gap <= 3.1) {
            paired = true;
            break;
          }
        }
      }
      if (paired) score += tacticVp;
      else if (partial && wallers.length >= 1) score += tacticVp * 0.16;
    } else if (card.tier === 'strike' && tctx.runway > 0) {
      if (outpostCharge(tctx, positions, ownControl, enemyControl)) {
        score += tacticVp * OUTPOST_CHANCE;
      }
    } else if (card.tier === 'domination') {
      const nearCentre = positions.filter(
        (p) => !p.engaged && dist(p.at, { x: cx, y: cy }) - p.r <= 3.1,
      ).length;
      if (nearCentre >= 3) score += tacticVp;
      else if (partial && nearCentre >= 2) score += tacticVp * 0.15;
    }
  } else if (card.id === FLANKING_FIRESTORM_ID) {
    if (card.tier === 'affray') {
      const far = positions.filter((p) => !p.unit.setUpThisTurn && homeGap(tctx, p) > 6 + p.r);
      const usedUnits = new Set<UnitId>();
      let count = 0;
      for (const o of activeObjectives(scenario, state)) {
        const a = ownControl.get(o.id) ?? 0;
        const b = enemyControl.get(o.id) ?? 0;
        const cur = state.objectives.find((x) => x.id === o.id)?.controller ?? null;
        const ctrl = a > b ? player : b > a ? (player === 0 ? 1 : 0) : cur;
        if (ctrl !== player) continue;
        const hit = far.find((p) => !usedUnits.has(p.unit.id) && dist(p.at, o) <= o.radius + p.r);
        if (hit) {
          usedUnits.add(hit.unit.id);
          count++;
        }
      }
      for (const t of scenario.battlefield.terrain) {
        const tc = { x: t.centre[0], y: t.centre[1] };
        const hit = far.find((p) => !usedUnits.has(p.unit.id) && dist(p.at, tc) <= 4.5 + p.r);
        if (hit) {
          usedUnits.add(hit.unit.id);
          count++;
        }
      }
      if (count >= 2) score += tacticVp;
      else if (partial && count === 1) score += tacticVp * 0.15;
    } else if (card.tier === 'strike') {
      const corners: TacticPoint[] = [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: w, y: h },
        { x: 0, y: h },
      ];
      const elig = positions.filter(
        (p) => !p.unit.setUpThisTurn && homeGap(tctx, p) > p.r + DIST_EPS,
      );
      const used = new Set<UnitId>();
      let matched = 0;
      for (const c of corners) {
        const hit = elig.find((p) => !used.has(p.unit.id) && dist(p.at, c) - p.r <= 9);
        if (hit) {
          used.add(hit.unit.id);
          matched++;
        }
      }
      if (matched >= 2) score += tacticVp;
      else if (partial && matched === 1) score += tacticVp * 0.15;
    } else if (card.tier === 'domination') {
      const mineIn = positions.filter((p) => insideAny([p.at.x, p.at.y], tctx.enemyPolys)).length;
      const theirsIn = tctx.foes.filter((f) => insideAny([f.at.x, f.at.y], tctx.enemyPolys)).length;
      const heroIn = positions.some(
        (p) => hasKeyword(scenario, p.unit, 'HERO') && insideAny([p.at.x, p.at.y], tctx.enemyPolys),
      );
      if (mineIn > theirsIn && heroIn) score += tacticVp;
    }
  } else if (card.id === LEGEND_OF_THE_PARCH_ID) {
    if (card.tier === 'strike') {
      const heroes = positions.filter((p) => hasKeyword(scenario, p.unit, 'HERO'));
      const heroSlain = (state.unitsDestroyedThisTurn ?? []).some(
        (d) => d.owner === player && d.isHero,
      );
      if (
        heroes.length >= 2 &&
        !heroSlain &&
        heroes.every((h) => tctx.foes.some((f) => dist(h.at, f.at) - h.r - f.r <= 9.1))
      ) {
        score += tacticVp;
      }
    } else if (card.tier === 'domination') {
      const heroes = positions.filter((p) => hasKeyword(scenario, p.unit, 'HERO'));
      const met = activeObjectives(scenario, state).some((o) => {
        if (!objectiveWhollyOutsideFriendlyTerritory(scenario, player, o)) return false;
        if (state.turnStartObjectives?.[o.id] === player) return false;
        const a = ownControl.get(o.id) ?? 0;
        const b = enemyControl.get(o.id) ?? 0;
        const cur = state.objectives.find((x) => x.id === o.id)?.controller ?? null;
        const ctrl = a > b ? player : b > a ? (player === 0 ? 1 : 0) : cur;
        return ctrl === player && heroes.some((h) => dist(h.at, o) <= o.radius + h.r);
      });
      if (met) score += tacticVp;
    }
  } else if (card.id === BLAZING_ONSLAUGHT_ID && tctx.runway > 0) {
    if (card.tier !== 'affray' && holdsHideout(tctx, positions)) {
      const slain = (state.unitsDestroyedThisTurn ?? []).filter((d) => d.owner !== player).length;
      score += card.tier === 'strike' || slain >= 2 ? tacticVp : tacticVp * 0.3;
    }
  } else if (card.id === SCORCHED_EARTH_ID) {
    score += scorchedScore(tctx, positions, card.tier);
  } else if (card.id === SMOKESCREEN_ID && card.tier === 'domination') {
    const enemyObjs = activeObjectives(scenario, state).filter((o) =>
      objectiveInEnemyTerritory(scenario, player, o),
    );
    if (
      enemyObjs.length > 0 &&
      enemyObjs.every((o) => {
        const a = ownControl.get(o.id) ?? 0;
        const b = enemyControl.get(o.id) ?? 0;
        const cur = state.objectives.find((x) => x.id === o.id)?.controller ?? null;
        const ctrl = a > b ? player : b > a ? (player === 0 ? 1 : 0) : cur;
        return ctrl === player;
      })
    ) {
      score += tacticVp;
    }
  }
  return score;
}

/** How often a planned charge onto the outpost comes off: a 7 on 2D6, about. */
const OUTPOST_CHANCE = 0.5;
/** Edge to edge, the furthest a planned charge starts from its target. */
const OUTPOST_CHARGE = 7;

/**
 * Outpost Territory (Siege of Ashes, Strike): an objective in enemy territory we control, with a
 * unit on it that has not moved and another near enough to charge an enemy beside it.
 */
function outpostCharge(
  tctx: TacticPlanCtx,
  positions: readonly PlanUnitPos[],
  ownControl: ReadonlyMap<string, number>,
  enemyControl: ReadonlyMap<string, number>,
): boolean {
  const { engine, state, player } = tctx;
  return activeObjectives(engine.scenario, state).some((o) => {
    if (!objectiveInEnemyTerritory(engine.scenario, player, o)) return false;
    if ((ownControl.get(o.id) ?? 0) < (enemyControl.get(o.id) ?? 0)) return false;
    const now = (p: PlanUnitPos): TacticPoint => unitCentre(p.unit);
    const guard = positions.find(
      (p) =>
        p.unit.moved === null && dist(p.at, now(p)) < 0.3 && dist(p.at, o) <= o.radius + p.r - 0.5,
    );
    if (!guard) return false;
    const targets = tctx.foes.filter((f) => dist(f.at, o) - f.r <= o.radius + 1);
    return positions.some(
      (p) =>
        p !== guard &&
        !p.engaged &&
        targets.some((f) => dist(p.at, f.at) - p.r - f.r <= OUTPOST_CHARGE),
    );
  });
}

/** Whether the planned positions control the enemy hideout. */
function holdsHideout(tctx: TacticPlanCtx, positions: readonly PlanUnitPos[]): boolean {
  const id = tctx.state.players[tctx.player].hideoutTerrain;
  const t = tctx.engine.scenario.battlefield.terrain.find((x) => x.id === id);
  if (!t) return false;
  const c = { x: t.centre[0], y: t.centre[1] };
  const control = (us: readonly { at: TacticPoint; r: number; control?: number }[]): number =>
    us
      .filter((u) => dist(u.at, c) <= HIDEOUT_REACH + u.r)
      .reduce((n, u) => n + (u.control ?? 0), 0);
  return control(positions) > control(tctx.foes);
}

/** Of a tactic's VP: what each thing set ablaze on the way to it is worth. */
const ABLAZE_SHARE = 0.3;

/** Scorched Earth: what the planned positions set ablaze at the end of the turn, and its tactics. */
function scorchedScore(
  tctx: TacticPlanCtx,
  positions: readonly PlanUnitPos[],
  tier: ActiveTacticTier,
): number {
  const { tacticVp } = tctx;
  // A unit in combat attacks this turn, so it sets nothing ablaze.
  const free = positions.filter((p) => !p.engaged && !p.unit.shot && !p.unit.fought);
  const used = new Set<UnitId>();
  let arrived = 0;
  let lit = 0;
  let litOutside = 0;
  const goals = [...tctx.burnables].sort((a, b) => Number(b.outside) - Number(a.outside));
  for (const b of goals) {
    if (lit >= 3) break;
    const by = free.find(
      (p) =>
        !used.has(p.unit.id) &&
        !(p.unit.setUpThisTurn && arrived > 0) &&
        dist(p.at, b) <= b.reach + p.r,
    );
    if (!by) continue;
    used.add(by.unit.id);
    if (by.unit.setUpThisTurn) arrived++;
    lit++;
    if (b.outside) litOutside++;
  }
  const { had, hadOutside, left } = tctx.ablaze;
  let score = 0;
  if (tier === 'affray') {
    const need = 3 - had;
    if (lit >= need && hadOutside + litOutside >= 2) score += tacticVp;
    else score += tacticVp * ABLAZE_SHARE * Math.min(lit, need);
  } else if (tier === 'strike') {
    const held = tctx.places.filter((t) =>
      positions.some((p) => dist(p.at, t) <= t.reach + p.r),
    ).length;
    score += (tacticVp * ABLAZE_SHARE * held) / Math.max(1, tctx.places.length);
  } else if (litOutside >= left) score += tacticVp;
  // What burns now counts toward Incinerate later.
  if (tier !== 'affray') score += (tacticVp * litOutside) / Math.max(3, 2 * left);
  return score;
}

/** True when `unit` is a non-terrain non-manifestation army unit eligible for tactics. */
export function isTacticUnit(scenario: Engine['scenario'], unit: UnitState): boolean {
  const p = profileOf(scenario, unit);
  return (
    unit.status === 'battlefield' &&
    !unit.isManifestation &&
    !isFactionTerrainUnit(scenario, unit) &&
    !p.isManifestation
  );
}
