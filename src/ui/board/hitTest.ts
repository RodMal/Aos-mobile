/** Touch hit testing in table space: which bases are under (or near) a finger. */
import { distancePointToBoundary, pointInPolygon, type Footprint } from '../../geom/index.js';
import type { Pt } from './view.js';

/** Distance in inches from `p` to the edge of a base; 0 when `p` is on or inside it. */
export function distanceToFootprint(fp: Footprint, p: Pt): number {
  const dx = p.x - fp.cx;
  const dy = p.y - fp.cy;
  if (fp.kind === 'circle') return Math.max(0, Math.hypot(dx, dy) - fp.r);
  if (fp.kind === 'polygon') {
    const q = [p.x, p.y] as const;
    return pointInPolygon(q, fp.outline) ? 0 : distancePointToBoundary(q, fp.outline);
  }
  const t = (-fp.rotation * Math.PI) / 180;
  const lx = dx * Math.cos(t) - dy * Math.sin(t);
  const ly = dx * Math.sin(t) + dy * Math.cos(t);
  if (fp.kind === 'rect') {
    return Math.hypot(Math.max(0, Math.abs(lx) - fp.hw), Math.max(0, Math.abs(ly) - fp.hh));
  }
  const k = Math.hypot(lx / fp.rx, ly / fp.ry);
  if (k <= 1) return 0;
  // Radial approximation: exact on the axes, close enough for picking elsewhere.
  return Math.hypot(lx, ly) * (1 - 1 / k);
}

export interface HitTarget<K> {
  key: K;
  footprints: readonly Footprint[];
  /** Drawn under the others (faction terrain): a tap inside both means the one on top. */
  under?: boolean;
}

export interface Hit<K> {
  key: K;
  /** Inches from the point to the nearest base of this target (0 when inside one). */
  distance: number;
  under?: boolean;
}

/** Targets with a base within `slop` inches of `p`, nearest first, the one on top at a tie. */
export function hitTest<K>(targets: readonly HitTarget<K>[], p: Pt, slop: number): Hit<K>[] {
  const hits: Hit<K>[] = [];
  for (const t of targets) {
    let best = Infinity;
    for (const fp of t.footprints) best = Math.min(best, distanceToFootprint(fp, p));
    if (best <= slop)
      hits.push({ key: t.key, distance: best, ...(t.under ? { under: true } : {}) });
  }
  return hits.sort((a, b) => a.distance - b.distance || Number(!!a.under) - Number(!!b.under));
}

export type AdjustDrag<K> = { kind: 'model'; key: K } | { kind: 'pan' };

/**
 * What a one-finger drag in Adjust mode does (F3): a press on a model's base (within the slop)
 * drags that model, the nearest one when several are close; a press anywhere else pans the
 * board, even when a model is already selected.
 */
export function adjustDrag<K>(hits: readonly Hit<K>[]): AdjustDrag<K> {
  return hits.length > 0 ? { kind: 'model', key: hits[0]!.key } : { kind: 'pan' };
}

export type PickResult<K> = { t: 'none' } | { t: 'one'; key: K } | { t: 'choose'; keys: K[] };

/**
 * What a tap means: nothing, one target, or several to choose between. A tap squarely
 * inside exactly one target's base picks it even when others are within the slop, and a model
 * standing on faction terrain is picked over the terrain.
 */
export function pick<K>(hits: readonly Hit<K>[]): PickResult<K> {
  if (hits.length === 0) return { t: 'none' };
  if (hits.length === 1) return { t: 'one', key: hits[0]!.key };
  const inside = hits.filter((h) => h.distance === 0);
  const onTop = inside.filter((h) => !h.under);
  if (inside.length === 1 || onTop.length === 1) {
    return { t: 'one', key: (onTop[0] ?? inside[0]!).key };
  }
  return { t: 'choose', keys: hits.map((h) => h.key) };
}

/**
 * Where a measuring tap lands on empty table: the centre of an objective or a table corner when
 * within `slop` inches (a corner or objective is what a player means), else the tap itself.
 */
export function snapPoint(
  table: { w: number; h: number },
  objectives: readonly { x: number; y: number }[],
  p: Pt,
  slop: number,
): Pt {
  const corners = [
    { x: 0, y: 0 },
    { x: table.w, y: 0 },
    { x: 0, y: table.h },
    { x: table.w, y: table.h },
  ];
  let best: Pt = p;
  let bestD = slop;
  for (const c of [...objectives, ...corners]) {
    const d = Math.hypot(c.x - p.x, c.y - p.y);
    if (d <= bestD) {
      best = { x: c.x, y: c.y };
      bestD = d;
    }
  }
  return best;
}
