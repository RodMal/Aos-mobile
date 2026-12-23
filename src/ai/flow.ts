/**
 * Model-by-model placements for multi-model units (GH227, behind `flowMoves`).
 *
 * `moveTowards` and the charge placements move a unit as one rigid block, so one base in the way
 * stops all twenty. `flowPlacement` keeps the models that fit where the block would put them and
 * lets the others flow round the obstacle: front models first, each takes its place in the
 * block or, when that is taken, the free spot nearest to it that touches a model already placed.
 * `engine.checkPlacement` has the last word: a spot it refuses is barred and the unit is laid
 * out again, a few times at most.
 *
 * Pure: no DOM, clock or randomness.
 */
import {
  COMBAT_RANGE,
  currentPlacement,
  isFactionTerrainUnit,
  modelFootprint,
  unitFootprints,
  unitsOf,
  type Engine,
  type GameState,
  type Placement,
  type UnitState,
} from '../engine/index.js';
import {
  COHERENCY_TWO_NEIGHBOURS_FROM,
  footprintGap,
  footprintOuterRadius,
  footprintsOverlap,
  type Footprint,
} from '../geom/index.js';

/** Units with fewer living models than this keep the rigid placements: they rarely get stuck. */
export const FLOW_MIN_MODELS = 3;

/** Times a layout is tried again with the spots the engine refused barred. */
const RETRIES = 4;
/** Directions tried round each placed model, and the gaps left to it (coherency is 1/2"). */
const RING = 12;
const RING_GAPS = [0.06, 0.4];
const COHERENCY = 0.5;

type ModelPlacement = Placement['models'][number];

interface Obstacle {
  fp: Footprint;
  r: number;
  /** Least gap a model must keep from it (0: bases may touch). */
  gap: number;
}

export interface FlowOptions {
  /** The shift of the whole block: where each model would like to be. */
  dx: number;
  dy: number;
  allowance: number;
  /** Models may end within 3" of the enemy (a charge). */
  charge?: boolean;
  /** Front of the block: models nearest this point are placed first. */
  towards: { x: number; y: number };
  /** Where this model goes, before any other and nowhere else (`chargeRoom.ts`). */
  lead?: ModelPlacement;
  /** Times to lay the unit out again round refused spots (default `RETRIES`). */
  retries?: number;
}

/** Every other base near enough to matter to a unit moving up to `allowance`. */
function obstacles(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  allowance: number,
  charge: boolean,
): Obstacle[] {
  const own = unitFootprints(engine.scenario, unit);
  const cx = own.reduce((s, f) => s + f.cx, 0) / own.length;
  const cy = own.reduce((s, f) => s + f.cy, 0) / own.length;
  const reach = Math.max(...own.map((f) => Math.hypot(f.cx - cx, f.cy - cy))) + allowance + 6;
  const out: Obstacle[] = [];
  for (const player of [0, 1] as const) {
    for (const other of unitsOf(state, player)) {
      if (other.id === unit.id || other.status !== 'battlefield') continue;
      const enemy =
        player !== unit.owner && !charge && !isFactionTerrainUnit(engine.scenario, other);
      for (const fp of unitFootprints(engine.scenario, other)) {
        const r = footprintOuterRadius(fp);
        if (Math.hypot(fp.cx - cx, fp.cy - cy) - r > reach) continue;
        out.push({ fp, r, gap: enemy ? COMBAT_RANGE + 0.02 : 0 });
      }
    }
  }
  return out;
}

const spotKey = (i: number, p: { x: number; y: number }): string =>
  `${i}:${p.x.toFixed(1)},${p.y.toFixed(1)}`;

/** One layout, or null when a model has nowhere to go. */
function layOut(
  engine: Engine,
  unit: UnitState,
  base: Placement,
  around: readonly Obstacle[],
  barred: ReadonlySet<string>,
  opts: FlowOptions,
): Placement | null {
  const { width, height } = engine.scenario.battlefield;
  const { dx, dy, towards } = opts;
  const limit = opts.allowance - 0.02;
  const order = [...base.models].sort(
    (a, b) =>
      Math.hypot(a.x - towards.x, a.y - towards.y) - Math.hypot(b.x - towards.x, b.y - towards.y) ||
      a.i - b.i,
  );
  // A unit of 7 or more needs two neighbours for each model (coherency).
  const neighbours = base.models.length >= COHERENCY_TWO_NEIGHBOURS_FROM ? 2 : 1;
  const placed: { m: ModelPlacement; fp: Footprint; r: number }[] = [];
  const { lead } = opts;
  if (lead) {
    if (barred.has(spotKey(lead.i, lead))) return null;
    const fp = modelFootprint(engine.scenario, unit, lead.i, lead);
    placed.push({ m: lead, fp, r: footprintOuterRadius(fp) });
  }
  for (const from of order) {
    if (from.i === lead?.i) continue;
    const ideal = { x: from.x + dx, y: from.y + dy };
    const r = footprintOuterRadius(modelFootprint(engine.scenario, unit, from.i, from));
    let best: { m: ModelPlacement; fp: Footprint; cost: number } | null = null;
    const consider = (x: number, y: number, touching = 1): void => {
      const cost = Math.hypot(x - ideal.x, y - ideal.y);
      if (best && cost >= best.cost) return;
      if (Math.hypot(x - from.x, y - from.y) > limit) return;
      if (x < r || y < r || x > width - r || y > height - r) return;
      const m = { ...from, x, y };
      if (barred.has(spotKey(from.i, m))) return;
      const fp = modelFootprint(engine.scenario, unit, from.i, m);
      let near = 0;
      for (const p of placed) {
        const far = Math.hypot(p.m.x - x, p.m.y - y) - p.r - r;
        if (far > COHERENCY) continue;
        if (footprintsOverlap(fp, p.fp)) return;
        if (near < touching && footprintGap(fp, p.fp) <= COHERENCY - 0.01) near++;
      }
      if (near < Math.min(touching, placed.length)) return;
      for (const o of around) {
        if (Math.hypot(o.fp.cx - x, o.fp.cy - y) - o.r - r >= o.gap) continue;
        if (o.gap > 0 ? footprintGap(fp, o.fp) < o.gap : footprintsOverlap(fp, o.fp)) return;
      }
      best = { m, fp, cost };
    };
    consider(ideal.x, ideal.y);
    if (!best) {
      // Shorter along the same line, then round the models already down.
      for (const f of [0.85, 0.7, 0.55, 0.4, 0.2, 0]) consider(from.x + dx * f, from.y + dy * f);
      for (const p of placed) {
        for (const gap of RING_GAPS) {
          for (let k = 0; k < RING; k++) {
            const a = (2 * Math.PI * k) / RING;
            const d = p.r + r + gap;
            consider(p.m.x + Math.cos(a) * d, p.m.y + Math.sin(a) * d, neighbours);
          }
        }
      }
    }
    const got = best as { m: ModelPlacement; fp: Footprint } | null;
    if (!got) return null;
    placed.push({ m: got.m, fp: got.fp, r });
  }
  return {
    unit: unit.id,
    models: base.models.map((b) => placed.find((p) => p.m.i === b.i)!.m),
  };
}

/** The unit shifted by (`dx`, `dy`) with blocked models flowing round what is in the way. */
export function flowPlacement(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  opts: FlowOptions,
): Placement | null {
  const base = currentPlacement(unit);
  if (base.models.length < FLOW_MIN_MODELS && !opts.lead) return null;
  const around = obstacles(engine, state, unit, opts.allowance, Boolean(opts.charge));
  const barred = new Set<string>();
  for (let k = 0; k < (opts.retries ?? RETRIES); k++) {
    const p = layOut(engine, unit, base, around, barred, opts);
    if (!p) return null;
    const problems = engine.checkPlacement(state, p);
    if (problems.length === 0) return p;
    const bad = new Set(problems.flatMap((v) => v.models ?? []));
    if (bad.size === 0) return null;
    for (const m of p.models) if (bad.has(m.i)) barred.add(spotKey(m.i, m));
  }
  return null;
}
