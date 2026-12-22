/** Where an arrow between two units starts and ends, in table inches. Pure. */
import { boundingRadius, type Footprint } from '../../geom/index.js';

export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * From the edge of the nearest base of `from` to the edge of the nearest base of `to`, so the
 * arrow covers neither unit. Null when a side has no base on the table. Bases that touch still get
 * a short arrow, from the middle of one towards the middle of the other.
 */
export function arrowBetween(from: readonly Footprint[], to: readonly Footprint[]): Segment | null {
  let best: { a: Footprint; b: Footprint; d: number } | null = null;
  for (const a of from)
    for (const b of to) {
      const d = Math.hypot(b.cx - a.cx, b.cy - a.cy);
      if (!best || d < best.d) best = { a, b, d };
    }
  if (!best || best.d === 0) return null;
  const { a, b, d } = best;
  const ux = (b.cx - a.cx) / d;
  const uy = (b.cy - a.cy) / d;
  let start = boundingRadius(a);
  let end = d - boundingRadius(b);
  if (end - start < 1) {
    const mid = d / 2;
    start = Math.max(0, mid - 0.75);
    end = Math.min(d, mid + 0.75);
  }
  return {
    x1: a.cx + ux * start,
    y1: a.cy + uy * start,
    x2: a.cx + ux * end,
    y2: a.cy + uy * end,
  };
}
