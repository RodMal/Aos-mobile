/**
 * GHB 2026-27 Hidden Under Ash-Clouds (Table 1, section 6):
 * - Twist: At the start of each battle round the underdog chooses whether the ash-clouds are
 *   low-lying for that round; with no underdog they keep their previous state (owner, 2026-12-02); they start low-lying during deployment.
 *   While low-lying, Rolling Ash-Clouds applies:
 *   - units and manifestations cannot be set up in neutral territory;
 *   - they cannot end a move in neutral territory unless the move started wholly in neutral
 *     territory;
 *   - a model or manifestation is not visible to another model more than 3" away unless a
 *     straight line can be drawn between points on their bases that does not cross neutral
 *     territory.
 * - Neutral territory is derived dynamically as the board minus both territories.
 * - Scoring (end of own turn): 3 VP for 1+ objective; 3 VP for 2+; 4 VP for more objectives
 *   than the opponent.
 */
import type { Battlefield, ObjectiveSpec } from '../../data/battlefield.js';
import {
  distancePointToBoundary,
  distancePointToSegment,
  footprintGap,
  footprintInsidePolygon,
  footprintOverlapsPolygon,
  footprintPolygon,
  GEOMETRY_EPS,
  pointInPolygon,
  pointStrictlyInPolygon,
  type Footprint,
  type Polygon,
  type ReadonlyPoint,
} from '../../geom/index.js';
import {
  aliveIndices,
  DIST_EPS,
  modelFootprint,
  opponent,
  profileOf,
  unitCentre,
  unitDistance,
  unitFootprints,
  unitsOf,
} from '../../engine/query.js';
import type { GameState, Scenario, UnitState, Violation } from '../../engine/types.js';
import { controlledCount } from '../core/objectives.js';
import { underdog } from '../core/round.js';
import { pushBattleplanChoice } from './choice.js';
import type { BattleplanRules, ScoreLine } from './types.js';

export const ASH_CLOUDS_KEY = 'ash-clouds';
export const ASH_CLOUDS_VISIBILITY_RANGE = 3;

const neutralCache = new WeakMap<Battlefield, { rectilinear: boolean; polys: Polygon[] }>();

function allTerritories(bf: Battlefield): Polygon[] {
  return [...bf.territories.A, ...bf.territories.B];
}

function isRectilinearPolygon(poly: Polygon): boolean {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    if (Math.abs(a[0] - b[0]) > 1e-6 && Math.abs(a[1] - b[1]) > 1e-6) return false;
  }
  return true;
}

function dedupSorted(vals: number[]): number[] {
  const sorted = [...vals].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) {
    if (out.length === 0 || v - out[out.length - 1]! > 1e-6) out.push(v);
  }
  return out;
}

function deriveNeutralData(bf: Battlefield): { rectilinear: boolean; polys: Polygon[] } {
  const hit = neutralCache.get(bf);
  if (hit) return hit;

  const territories = allTerritories(bf);
  const rectilinear = territories.every(isRectilinearPolygon);
  if (!rectilinear) {
    const res = { rectilinear: false, polys: [] };
    neutralCache.set(bf, res);
    return res;
  }

  const rawX = [0, bf.width];
  const rawY = [0, bf.height];
  for (const poly of territories) {
    for (const [x, y] of poly) {
      rawX.push(Math.max(0, Math.min(bf.width, x)));
      rawY.push(Math.max(0, Math.min(bf.height, y)));
    }
  }
  const xs = dedupSorted(rawX);
  const ys = dedupSorted(rawY);

  // Build horizontal neutral runs per row, then merge identical-x-span runs vertically.
  interface Rect {
    x0: number;
    x1: number;
    y0: number;
    y1: number;
  }
  let active = new Map<string, Rect>();
  const finished: Rect[] = [];

  for (let r = 0; r + 1 < ys.length; r++) {
    const y0 = ys[r]!;
    const y1 = ys[r + 1]!;
    const ym = (y0 + y1) / 2;
    const rowRuns: [number, number][] = [];
    let runStart: number | null = null;

    for (let c = 0; c + 1 < xs.length; c++) {
      const x0 = xs[c]!;
      const x1 = xs[c + 1]!;
      const mid: ReadonlyPoint = [(x0 + x1) / 2, ym];
      const inTerr = territories.some((poly) => pointInPolygon(mid, poly));
      if (!inTerr) {
        if (runStart === null) runStart = x0;
      } else if (runStart !== null) {
        rowRuns.push([runStart, x0]);
        runStart = null;
      }
    }
    if (runStart !== null) rowRuns.push([runStart, xs[xs.length - 1]!]);

    const nextActive = new Map<string, Rect>();
    for (const [x0, x1] of rowRuns) {
      const key = `${x0}:${x1}`;
      const prev = active.get(key);
      if (prev) {
        prev.y1 = y1;
        nextActive.set(key, prev);
        active.delete(key);
      } else {
        nextActive.set(key, { x0, x1, y0, y1 });
      }
    }
    for (const rect of active.values()) finished.push(rect);
    active = nextActive;
  }
  for (const rect of active.values()) finished.push(rect);

  const polys: Polygon[] = finished.map((r) => [
    [r.x0, r.y0],
    [r.x1, r.y0],
    [r.x1, r.y1],
    [r.x0, r.y1],
  ]);
  const res = { rectilinear: true, polys };
  neutralCache.set(bf, res);
  return res;
}

/**
 * Neutral territory polygons derived as the board minus both players' territories.
 * Returns maximal axis-aligned rectangles for rectilinear battlefields (all 12 GHB maps).
 */
export function neutralTerritories(bf: Battlefield): Polygon[] {
  return deriveNeutralData(bf).polys;
}

function pointOnBoard(bf: Battlefield, pt: ReadonlyPoint): boolean {
  return (
    pt[0] >= -GEOMETRY_EPS &&
    pt[0] <= bf.width + GEOMETRY_EPS &&
    pt[1] >= -GEOMETRY_EPS &&
    pt[1] <= bf.height + GEOMETRY_EPS
  );
}

/** True when `pt` lies strictly inside neutral territory (on the board and outside both territories). */
export function pointStrictlyInNeutralTerritory(bf: Battlefield, pt: ReadonlyPoint): boolean {
  if (!pointOnBoard(bf, pt)) return false;
  return !allTerritories(bf).some((poly) => pointInPolygon(pt, poly));
}

function splitParamsAgainstPolygon(p: ReadonlyPoint, q: ReadonlyPoint, poly: Polygon): number[] {
  const ts = [0, 1];
  const rx = q[0] - p[0];
  const ry = q[1] - p[1];
  const len2 = rx * rx + ry * ry;
  if (len2 === 0) return ts;
  const project = (v: ReadonlyPoint): number => ((v[0] - p[0]) * rx + (v[1] - p[1]) * ry) / len2;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    if (distancePointToSegment(a, p, q) <= GEOMETRY_EPS) ts.push(project(a));
    const sx = b[0] - a[0];
    const sy = b[1] - a[1];
    const denom = rx * sy - ry * sx;
    if (denom !== 0) {
      const t = ((a[0] - p[0]) * sy - (a[1] - p[1]) * sx) / denom;
      const u = ((a[0] - p[0]) * ry - (a[1] - p[1]) * rx) / denom;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
    }
  }
  return [...new Set(ts.map((t) => Math.min(1, Math.max(0, t))))].sort((x, y) => x - y);
}

/** True when `fp` has any area inside neutral territory (touching the border from outside does not count). */
export function footprintInNeutralTerritory(bf: Battlefield, fp: Footprint): boolean {
  const data = deriveNeutralData(bf);
  if (data.rectilinear) {
    return data.polys.some((poly) => footprintOverlapsPolygon(fp, poly));
  }
  // General fallback for non-rectilinear territories: test centre, vertices, and split edge midpoints.
  if (pointStrictlyInNeutralTerritory(bf, [fp.cx, fp.cy])) return true;
  const poly = footprintPolygon(fp);
  const territories = allTerritories(bf);
  for (const v of poly) {
    if (pointStrictlyInNeutralTerritory(bf, v)) return true;
  }
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const ts = [0, 1];
    for (const terr of territories) ts.push(...splitParamsAgainstPolygon(p, q, terr));
    ts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < ts.length; k++) {
      if (ts[k + 1]! - ts[k]! <= 1e-9) continue;
      const t = (ts[k]! + ts[k + 1]!) / 2;
      if (
        pointStrictlyInNeutralTerritory(bf, [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * True when `fp` lies wholly within neutral territory (on the board and not overlapping either
 * player's territory).
 */
export function footprintWhollyInNeutralTerritory(bf: Battlefield, fp: Footprint): boolean {
  const board: Polygon = [
    [0, 0],
    [bf.width, 0],
    [bf.width, bf.height],
    [0, bf.height],
  ];
  if (!footprintInsidePolygon(fp, board)) return false;
  return !allTerritories(bf).some((poly) => footprintOverlapsPolygon(fp, poly));
}

/** True when every living model of `unit` lies wholly within neutral territory. */
export function unitWhollyInNeutralTerritory(scenario: Scenario, unit: UnitState): boolean {
  const fps = unitFootprints(scenario, unit);
  if (fps.length === 0) return false;
  return fps.every((fp) => footprintWhollyInNeutralTerritory(scenario.battlefield, fp));
}

/** True when at least one living model of `unit` overlaps neutral territory. */
export function unitInNeutralTerritory(scenario: Scenario, unit: UnitState): boolean {
  const fps = unitFootprints(scenario, unit);
  return fps.some((fp) => footprintInNeutralTerritory(scenario.battlefield, fp));
}

/** True when straight segment `a -> b` enters the interior of neutral territory. */
export function segmentCrossesNeutralTerritory(
  bf: Battlefield,
  a: ReadonlyPoint,
  b: ReadonlyPoint,
): boolean {
  if (pointStrictlyInNeutralTerritory(bf, a) || pointStrictlyInNeutralTerritory(bf, b)) return true;
  const data = deriveNeutralData(bf);
  if (data.rectilinear) {
    if (data.polys.length === 0) return false;
    for (const poly of data.polys) {
      const ts = splitParamsAgainstPolygon(a, b, poly);
      for (let k = 0; k + 1 < ts.length; k++) {
        if (ts[k + 1]! - ts[k]! <= 1e-9) continue;
        const t = (ts[k]! + ts[k + 1]!) / 2;
        const m: ReadonlyPoint = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        if (pointStrictlyInPolygon(m, poly) || pointStrictlyInNeutralTerritory(bf, m)) return true;
      }
    }
    return false;
  }
  const ts = [0, 1];
  for (const terr of allTerritories(bf)) ts.push(...splitParamsAgainstPolygon(a, b, terr));
  ts.sort((x, y) => x - y);
  for (let k = 0; k + 1 < ts.length; k++) {
    if (ts[k + 1]! - ts[k]! <= 1e-9) continue;
    const t = (ts[k]! + ts[k + 1]!) / 2;
    const m: ReadonlyPoint = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    if (pointStrictlyInNeutralTerritory(bf, m)) return true;
  }
  return false;
}

/**
 * Exact points on the outline of `fp` (never outside the base), including axis extremes for
 * circles and ellipses so lines grazing neutral corners are tested accurately.
 */
function sampleBaseBoundary(fp: Footprint): ReadonlyPoint[] {
  if (fp.kind === 'circle') {
    const pts: ReadonlyPoint[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      pts.push([fp.cx + fp.r * Math.cos(a), fp.cy + fp.r * Math.sin(a)]);
    }
    return pts;
  }
  if (fp.kind === 'ellipse') {
    const t = (fp.rotation * Math.PI) / 180;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const pts: ReadonlyPoint[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const lx = fp.rx * Math.cos(a);
      const ly = fp.ry * Math.sin(a);
      pts.push([fp.cx + lx * c - ly * s, fp.cy + lx * s + ly * c]);
    }
    return pts;
  }
  if (fp.kind === 'rect') {
    const t = (fp.rotation * Math.PI) / 180;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const local: ReadonlyPoint[] = [
      [-fp.hw, -fp.hh],
      [0, -fp.hh],
      [fp.hw, -fp.hh],
      [fp.hw, 0],
      [fp.hw, fp.hh],
      [0, fp.hh],
      [-fp.hw, fp.hh],
      [-fp.hw, 0],
    ];
    return local.map(([lx, ly]) => [fp.cx + lx * c - ly * s, fp.cy + lx * s + ly * c]);
  }
  return [...fp.outline];
}

/**
 * Rolling Ash-Clouds visibility check: returns true when visibility between `attackerFp` and
 * `targetFp` is BLOCKED (ash-clouds low-lying, bases > 3" apart, and no straight line between
 * points on the two bases avoids crossing neutral territory).
 */
export function ashCloudsBlocksVisibility(
  scenario: Scenario,
  state: GameState,
  attackerFp: Footprint,
  targetFp: Footprint,
): boolean {
  if (!state.ashCloudsLowLying) return false;
  if (footprintGap(attackerFp, targetFp) <= ASH_CLOUDS_VISIBILITY_RANGE + DIST_EPS) return false;

  const bf = scenario.battlefield;
  const aCentre: ReadonlyPoint = [attackerFp.cx, attackerFp.cy];
  const tCentre: ReadonlyPoint = [targetFp.cx, targetFp.cy];
  if (!segmentCrossesNeutralTerritory(bf, aCentre, tCentre)) return false;

  const aPts = sampleBaseBoundary(attackerFp).filter(
    (p) => !pointStrictlyInNeutralTerritory(bf, p),
  );
  if (aPts.length === 0) return true;
  const tPts = sampleBaseBoundary(targetFp).filter((p) => !pointStrictlyInNeutralTerritory(bf, p));
  if (tPts.length === 0) return true;

  for (const p of aPts) {
    for (const q of tPts) {
      if (!segmentCrossesNeutralTerritory(bf, p, q)) return false;
    }
  }
  return true;
}

/**
 * True when Rolling Ash-Clouds currently prevents `unit` from ending a move in neutral territory
 * (i.e. on Hidden Under Ash-Clouds, clouds are low-lying, and `unit` is NOT wholly in neutral).
 */
export function ashCloudsBlocksEntry(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): boolean {
  if (!state.ashCloudsLowLying) return false;
  if (scenario.battlefield.id !== 'hidden-under-ash-clouds') return false;
  return !unitWhollyInNeutralTerritory(scenario, unit);
}

/**
 * True when `obj` can be contested by a model standing outside neutral territory
 * (false for objectives deep inside neutral territory like Scions at (30, 22)).
 */
export function objectiveReachableOutsideNeutral(bf: Battlefield, obj: ObjectiveSpec): boolean {
  const pt: ReadonlyPoint = [obj.x, obj.y];
  if (!pointStrictlyInNeutralTerritory(bf, pt)) return true;
  const polys = neutralTerritories(bf);
  if (polys.length === 0) return true;
  const distToEdge = Math.min(...polys.map((poly) => distancePointToBoundary(pt, poly)));
  return distToEdge <= obj.radius + DIST_EPS;
}

/**
 * True when an outside-neutral unit can legally end a charge within 1/2" of `enemy`
 * (false when every living model of `enemy` lies more than 1/2" deep inside neutral territory).
 */
export function enemyChargeableOutsideNeutral(scenario: Scenario, enemy: UnitState): boolean {
  const bf = scenario.battlefield;
  const polys = neutralTerritories(bf);
  if (polys.length === 0) return true;
  for (const fp of unitFootprints(scenario, enemy)) {
    if (!footprintWhollyInNeutralTerritory(bf, fp)) return true;
    const c: ReadonlyPoint = [fp.cx, fp.cy];
    const r =
      fp.kind === 'circle'
        ? fp.r
        : fp.kind === 'ellipse'
          ? Math.max(fp.rx, fp.ry)
          : fp.kind === 'rect'
            ? Math.hypot(fp.hw, fp.hh)
            : 1;
    const distToEdge = Math.min(...polys.map((poly) => distancePointToBoundary(c, poly)));
    if (distToEdge - r <= 0.5 + DIST_EPS) return true;
  }
  return false;
}

function modelPairVisibleWithClouds(
  scenario: Scenario,
  state: GameState,
  attacker: UnitState,
  target: UnitState,
  lowLying: boolean,
): boolean {
  const probe: GameState = { ...state, ashCloudsLowLying: lowLying };
  for (const ai of aliveIndices(attacker)) {
    const aFp = modelFootprint(scenario, attacker, ai);
    for (const ti of aliveIndices(target)) {
      const tFp = modelFootprint(scenario, target, ti);
      if (!ashCloudsBlocksVisibility(scenario, probe, aFp, tFp)) return true;
    }
  }
  return false;
}

/**
 * Measures shooting and charge threat blocked by low-lying clouds from `shooterSide` against
 * `defenderSide`. Used by the NPC underdog to choose low-lying vs high ash-clouds.
 */
function threatBlockedByLowClouds(
  scenario: Scenario,
  state: GameState,
  attackerSide: 0 | 1,
  defenderSide: 0 | 1,
): { shooting: number; charges: number } {
  let shooting = 0;
  let charges = 0;
  const attackers = unitsOf(state, attackerSide).filter(
    (u) => !profileOf(scenario, u).isFactionTerrain,
  );
  const defenders = unitsOf(state, defenderSide).filter(
    (u) => !profileOf(scenario, u).isFactionTerrain,
  );
  const bf = scenario.battlefield;

  for (const atk of attackers) {
    const ap = profileOf(scenario, atk);
    const maxRanged = Math.max(
      0,
      ...ap.weapons.filter((w) => w.kind === 'ranged').map((w) => w.range),
    );
    const hasMelee = ap.weapons.some((w) => w.kind === 'melee');
    const atkWhollyNeutral = unitWhollyInNeutralTerritory(scenario, atk);

    for (const def of defenders) {
      const gap = unitDistance(scenario, atk, def);
      const defPts = profileOf(scenario, def).points;

      if (maxRanged > 0 && gap <= maxRanged + 0.5) {
        const visibleHigh = modelPairVisibleWithClouds(scenario, state, atk, def, false);
        const visibleLow = modelPairVisibleWithClouds(scenario, state, atk, def, true);
        if (visibleHigh && !visibleLow) {
          shooting += defPts;
        }
      }

      if (hasMelee && !atkWhollyNeutral && gap <= ap.move + 12.5) {
        const ac = unitCentre(atk);
        const dc = unitCentre(def);
        const mid: ReadonlyPoint = [(ac.x + dc.x) / 2, (ac.y + dc.y) / 2];
        if (
          !enemyChargeableOutsideNeutral(scenario, def) ||
          unitInNeutralTerritory(scenario, def) ||
          pointStrictlyInNeutralTerritory(bf, mid)
        ) {
          charges += defPts;
        }
      }
    }
  }
  return { shooting, charges };
}

export const HIDDEN_UNDER_ASH_CLOUDS_RULES: BattleplanRules = {
  id: 'hidden-under-ash-clouds',
  name: 'Hidden Under Ash-Clouds',
  terrainId: 'hidden-under-ash-clouds',

  initState(_scenario, state) {
    state.ashCloudsLowLying = true;
  },

  startOfRound(ctx) {
    const ud = underdog(ctx.s);
    if (ud === null) {
      const low = ctx.s.ashCloudsLowLying ?? true;
      ctx.s.ashCloudsLowLying = low;
      ctx.events.push({
        t: 'note',
        text: `Hidden Under Ash-Clouds: no underdog, so the ash-clouds stay ${
          low ? 'low-lying' : 'high'
        } for battle round ${ctx.s.round}.`,
      });
      return;
    }

    pushBattleplanChoice(ctx, {
      battleplanId: 'hidden-under-ash-clouds',
      player: ud,
      key: ASH_CLOUDS_KEY,
      title: 'Rolling Ash-Clouds',
      prompt: 'As the underdog, choose whether the ash-clouds are low-lying for this battle round.',
      options: [
        {
          id: 'low',
          label: 'Low-lying ash-clouds',
          detail:
            'No set-ups or end-of-move in neutral territory (unless starting wholly there); visibility beyond 3" cannot cross neutral territory.',
        },
        {
          id: 'high',
          label: 'High ash-clouds',
          detail: 'Rolling Ash-Clouds does not apply this battle round.',
        },
      ],
      min: 1,
      max: 1,
      defaults: ['low'],
    });
  },

  onChoice(ctx, frame, ids) {
    if (frame.key !== ASH_CLOUDS_KEY) return;
    const low = ids[0] === 'low';
    ctx.s.ashCloudsLowLying = low;
    ctx.events.push({
      t: 'note',
      text: low
        ? `Rolling Ash-Clouds: the ash-clouds are low-lying for battle round ${ctx.s.round}.`
        : `Rolling Ash-Clouds: the ash-clouds rise for battle round ${ctx.s.round} (no neutral-territory restrictions).`,
    });
  },

  placementViolations(scenario, state, unit, placement, isSetUp): Violation[] {
    if (!state.ashCloudsLowLying) return [];
    if (!isSetUp && unitWhollyInNeutralTerritory(scenario, unit)) return [];

    const bad = placement.models
      .filter((m) =>
        footprintInNeutralTerritory(scenario.battlefield, modelFootprint(scenario, unit, m.i, m)),
      )
      .map((m) => m.i);
    if (bad.length === 0) return [];
    return [
      {
        code: 'BLOCKED',
        message: isSetUp
          ? 'Cannot be set up in neutral territory while the ash-clouds are low-lying.'
          : 'Cannot end a move in neutral territory while the ash-clouds are low-lying (unless starting wholly in neutral territory).',
        models: bad.sort((a, b) => a - b),
      },
    ];
  },

  isFootprintBlockedForSetUp(scenario, state, fp): boolean {
    if (!state.ashCloudsLowLying) return false;
    return footprintInNeutralTerritory(scenario.battlefield, fp);
  },

  blocksModelVisibility(scenario, state, attackerFp, targetFp): boolean {
    return ashCloudsBlocksVisibility(scenario, state, attackerFp, targetFp);
  },

  endOfTurnScore(state, player) {
    const opp = opponent(player);
    const mine = controlledCount(state, player);
    const theirs = controlledCount(state, opp);
    const out: ScoreLine[] = [];
    const held = `${mine} held`;
    if (mine >= 1) out.push({ vp: 3, reason: `Controlled at least 1 objective (${held})` });
    if (mine >= 2) out.push({ vp: 3, reason: `Controlled 2 or more objectives (${held})` });
    if (mine > theirs) {
      out.push({
        vp: 4,
        reason: `Controlled more objectives than the opponent (${mine} to ${theirs})`,
      });
    }
    return out;
  },

  npcAction(engine, state, d) {
    if (d.kind !== 'battleplanChoice' || d.key !== ASH_CLOUDS_KEY) return null;
    const opp = opponent(d.player);
    const enemyThreat = threatBlockedByLowClouds(engine.scenario, state, opp, d.player);
    const ownThreat = threatBlockedByLowClouds(engine.scenario, state, d.player, opp);
    const netProtection =
      enemyThreat.shooting - ownThreat.shooting + (enemyThreat.charges - ownThreat.charges);
    return { t: 'choose', value: netProtection > 0 ? 'low' : 'high' };
  },
};
