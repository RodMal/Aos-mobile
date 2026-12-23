/**
 * The last try at a charge that rolled far enough (`chargePlacement`): looks for room for one
 * model anywhere round each enemy base in reach, turning a base that is not round, and lets the
 * rest of the unit flow in behind it. The block and flow placements before it only try the
 * straight way in and a few angles, so a gap between two bases, or the far side of an enemy,
 * was missed and the charge given up.
 *
 * Pure: no DOM, clock or randomness.
 */
import {
  aliveIndices,
  blockingFootprints,
  isFactionTerrainUnit,
  modelFootprint,
  opponent,
  unitFootprints,
  unitsOf,
  type Engine,
  type GameState,
  type Placement,
  type UnitId,
  type UnitState,
} from '../engine/index.js';
import {
  footprintGap,
  footprintOuterRadius,
  footprintsOverlap,
  type Footprint,
} from '../geom/index.js';
import { flowPlacement } from './flow.js';

/** Directions tried round each enemy base. */
const STEPS = 36;
/** Gaps left to the enemy base: about touching, and as far as a charge may end (1/2"). */
const GAPS = [0.05, 0.499];
/** Spots tried for a lone model, and for a unit, whose every try lays out all its models. */
const MAX_SPOTS_SINGLE = 240;
const MAX_SPOTS_UNIT = 40;

export function chargeRoom(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  allowance: number,
  chargeOnly?: readonly UnitId[],
): Placement | null {
  const { scenario } = engine;
  const { width, height } = scenario.battlefield;
  const alive = aliveIndices(unit);
  const enemies = unitsOf(state, opponent(unit.owner))
    .filter((e) => !isFactionTerrainUnit(scenario, e) && (!chargeOnly || chargeOnly.includes(e.id)))
    .flatMap((e) => unitFootprints(scenario, e));
  const others = Object.values(state.units)
    .filter((u) => u.id !== unit.id && u.status === 'battlefield')
    .flatMap((u) => blockingFootprints(scenario, u));

  const size = Math.max(
    ...alive.map((i) => footprintOuterRadius(modelFootprint(scenario, unit, i))),
  );
  const reach = allowance + 0.5 + size;
  const spots: { m: Placement['models'][number]; travel: number; target: Footprint }[] = [];
  for (const target of enemies) {
    // Round the base, and straight at it from each model near enough: the shortest way in.
    const angles = alive
      .map((i) => unit.models[i]!)
      .filter(
        (m) => Math.hypot(m.x - target.cx, m.y - target.cy) <= reach + footprintOuterRadius(target),
      )
      .map((m) => Math.atan2(m.y - target.cy, m.x - target.cx));
    if (angles.length === 0) continue;
    const near = others.filter(
      (o) =>
        Math.hypot(o.cx - target.cx, o.cy - target.cy) <=
        footprintOuterRadius(o) + footprintOuterRadius(target) + 2 * size + 0.5,
    );
    for (let step = 0; step < STEPS; step++) angles.push((2 * Math.PI * step) / STEPS);
    for (const a of angles) {
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      // The model with the shortest way to this side of the base leads.
      const edge = footprintOuterRadius(target);
      const from = alive
        .map((i) => ({ i, ...unit.models[i]! }))
        .map((m) => ({
          m,
          d: Math.hypot(m.x - target.cx - ux * edge, m.y - target.cy - uy * edge),
        }))
        .sort((p, q) => p.d - q.d)[0]!;
      const { i, x, y, rot } = from.m;
      const round = modelFootprint(scenario, unit, i).kind === 'circle';
      const r = footprintOuterRadius(modelFootprint(scenario, unit, i));
      if (from.d - 2 * r > allowance) continue;
      for (const turn of round ? [0] : [0, 30, 60, 90, 120, 150]) {
        for (const gap of GAPS) {
          const at = (d: number): Placement['models'][number] => ({
            i,
            x: target.cx + ux * d,
            y: target.cy + uy * d,
            rot: rot + turn,
          });
          let d = edge + r + gap;
          for (let k = 0; k < 4; k++) {
            const over = footprintGap(modelFootprint(scenario, unit, i, at(d)), target) - gap;
            if (over < 0.01) break;
            d -= over;
          }
          const m = at(d);
          const travel = Math.hypot(m.x - x, m.y - y);
          if (travel > allowance) continue;
          const fp = modelFootprint(scenario, unit, i, m);
          if (m.x < 0 || m.y < 0 || m.x > width || m.y > height) continue;
          if (near.some((o) => footprintsOverlap(fp, o))) continue;
          spots.push({ m, travel, target });
        }
      }
    }
  }
  spots.sort((p, q) => p.travel - q.travel);
  const single = alive.length === 1;
  for (const { m, target } of spots.slice(0, single ? MAX_SPOTS_SINGLE : MAX_SPOTS_UNIT)) {
    if (single) {
      const p: Placement = { unit: unit.id, models: [m] };
      if (engine.checkPlacement(state, p).length === 0) return p;
      continue;
    }
    const from = unit.models[m.i]!;
    const p = flowPlacement(engine, state, unit, {
      dx: m.x - from.x,
      dy: m.y - from.y,
      allowance,
      charge: true,
      towards: { x: target.cx, y: target.cy },
      lead: m,
    });
    if (p) return p;
  }
  return null;
}
