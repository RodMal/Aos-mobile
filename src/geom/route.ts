/**
 * The shortest way round obstacles for a base that moves without changing its angle.
 *
 * Each obstacle is first grown by the shape of the moving base (`grownOutline`), so the base
 * becomes a point and the route is a line that bends only at corners of the grown outlines.
 * `shortestRoute` searches those corners (A* over a visibility graph).
 */
import { innerLocalPolygon, type Footprint } from './footprint.js';
import type { ReadonlyPoint } from './polygon.js';

/** A convex region the centre of the moving base may not enter, counter-clockwise. */
export interface RouteObstacle {
  cx: number;
  cy: number;
  /** Radius around (cx, cy) that contains the region. */
  radius: number;
  /** Corners relative to (cx, cy); an edge lies inside a round outline, never outside it. */
  corners: readonly ReadonlyPoint[];
  /** Per edge k (corner k to k + 1): the unit normal pointing out, and its offset. */
  edges: readonly (readonly [nx: number, ny: number, offset: number])[];
}

/** The obstacles of one angle of the moving base. A base that turns has one layer per angle. */
export type RouteLayer = readonly RouteObstacle[];

/** Obstacles are this much smaller than the bases, so bases in contact never count as inside. */
const SLACK = 0.01;
const EPS = 1e-6;

type Outline = Pick<RouteObstacle, 'radius' | 'corners' | 'edges'>;
const outlineCache = new Map<string, Outline>();

function shapeKey(fp: Footprint): string | null {
  switch (fp.kind) {
    case 'circle':
      return `c${fp.r}`;
    case 'ellipse':
      return `e${fp.rx},${fp.ry},${fp.rotation}`;
    case 'rect':
      return `r${fp.hw},${fp.hh},${fp.rotation}`;
    case 'polygon':
      return null;
  }
}

/** The furthest point of a footprint, relative to its centre, in the direction (ux, uy). */
function support(fp: Footprint, ux: number, uy: number): ReadonlyPoint {
  if (fp.kind === 'circle') return [ux * fp.r, uy * fp.r];
  if (fp.kind === 'ellipse') {
    const t = (fp.rotation * Math.PI) / 180;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const lx = (ux * c + uy * s) * fp.rx;
    const ly = (-ux * s + uy * c) * fp.ry;
    const len = Math.hypot(lx, ly);
    const px = (lx * fp.rx) / len;
    const py = (ly * fp.ry) / len;
    return [px * c - py * s, px * s + py * c];
  }
  let best: ReadonlyPoint = [0, 0];
  let bestDot = -Infinity;
  for (const p of innerLocalPolygon(fp)) {
    const d = p[0] * ux + p[1] * uy;
    if (d > bestDot) {
      bestDot = d;
      best = p;
    }
  }
  return best;
}

function buildOutline(obstacle: Footprint, mover: Footprint, gap: number): Outline {
  const n = gap > 0 ? 48 : 32;
  const grow = gap - SLACK;
  const corners: ReadonlyPoint[] = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 2 * Math.PI;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    const o = support(obstacle, ux, uy);
    // The mover's far side is mirrored; every base shape is symmetric about its centre, but an
    // authored outline is not.
    const m = support(mover, -ux, -uy);
    const x = o[0] - m[0] + ux * grow;
    const y = o[1] - m[1] + uy * grow;
    const last = corners[corners.length - 1];
    if (!last || Math.hypot(x - last[0], y - last[1]) > EPS) corners.push([x, y]);
  }
  const first = corners[0]!;
  const last = corners[corners.length - 1]!;
  if (corners.length > 1 && Math.hypot(first[0] - last[0], first[1] - last[1]) <= EPS) {
    corners.pop();
  }
  let radius = 0;
  const edges = corners.map((p, k) => {
    radius = Math.max(radius, Math.hypot(p[0], p[1]));
    const q = corners[(k + 1) % corners.length]!;
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const nx = (q[1] - p[1]) / len;
    const ny = (p[0] - q[0]) / len;
    return [nx, ny, nx * p[0] + ny * p[1]] as const;
  });
  return { radius, corners, edges };
}

/**
 * The region the centre of `mover` must keep out of so that the two bases stay more than `gap`
 * apart (0: so that they do not overlap). A concave outline counts as its convex hull.
 */
export function grownOutline(obstacle: Footprint, mover: Footprint, gap = 0): RouteObstacle {
  const ka = shapeKey(obstacle);
  const kb = shapeKey(mover);
  const key = ka && kb ? `${ka}|${kb}|${gap}` : null;
  let outline = key ? outlineCache.get(key) : undefined;
  if (!outline) {
    outline = buildOutline(obstacle, mover, gap);
    if (key) {
      if (outlineCache.size > 4096) outlineCache.clear();
      outlineCache.set(key, outline);
    }
  }
  return { cx: obstacle.cx, cy: obstacle.cy, ...outline };
}

function inside(o: RouteObstacle, x: number, y: number): boolean {
  const lx = x - o.cx;
  const ly = y - o.cy;
  if (lx * lx + ly * ly >= o.radius * o.radius) return false;
  for (const [nx, ny, off] of o.edges) if (nx * lx + ny * ly >= off - EPS) return false;
  return true;
}

/** True when the segment passes through the inside of `o` (touching its outline does not). */
function crosses(o: RouteObstacle, ax: number, ay: number, bx: number, by: number): boolean {
  const px = ax - o.cx;
  const py = ay - o.cy;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, -(px * dx + py * dy) / len2)) : 0;
  const qx = px + dx * t;
  const qy = py + dy * t;
  if (qx * qx + qy * qy >= o.radius * o.radius) return false;
  let t0 = 0;
  let t1 = 1;
  for (const [nx, ny, off] of o.edges) {
    const start = nx * px + ny * py - (off - EPS);
    const slope = nx * dx + ny * dy;
    if (Math.abs(slope) < 1e-12) {
      if (start >= 0) return false;
      continue;
    }
    const at = -start / slope;
    if (slope < 0) t0 = Math.max(t0, at);
    else t1 = Math.min(t1, at);
    if (t0 >= t1) return false;
  }
  return true;
}

interface Node {
  x: number;
  y: number;
  layer: number;
  /** The corners either side of this one, when it is a corner. */
  prev?: ReadonlyPoint;
  next?: ReadonlyPoint;
}

/** A taut line only bends round a corner: both neighbours lie on one side of it. */
function grazes(n: Node, dx: number, dy: number): boolean {
  if (!n.prev || !n.next) return true;
  const a = dx * (n.prev[1] - n.y) - dy * (n.prev[0] - n.x);
  const b = dx * (n.next[1] - n.y) - dy * (n.next[0] - n.x);
  return (a >= -EPS && b >= -EPS) || (a <= EPS && b <= EPS);
}

export interface RouteRequest {
  from: ReadonlyPoint;
  to: ReadonlyPoint;
  /**
   * The obstacles for each angle of the base: the first at the start, the last at the end (one
   * layer when it does not turn). It may turn at the start, at the end or at a corner.
   */
  layers: readonly RouteLayer[];
  /** Routes longer than this are not looked for. */
  maxLength: number;
  /** Where the centre may be, for corners near the edge of the table. */
  allowed?: (x: number, y: number) => boolean;
}

/** The length and corners (both ends included) of the shortest route, or null. */
export function shortestRoute(
  req: RouteRequest,
): { length: number; points: ReadonlyPoint[] } | null {
  const [ax, ay] = req.from;
  const [bx, by] = req.to;
  const max = req.maxLength + EPS;
  if (Math.hypot(bx - ax, by - ay) > max) return null;
  // Only what a route of this length can touch: the sum of distances to both ends is bounded.
  const layers = req.layers.map((l) =>
    l.filter(
      (o) =>
        Math.hypot(o.cx - ax, o.cy - ay) + Math.hypot(o.cx - bx, o.cy - by) - 2 * o.radius <= max,
    ),
  );
  const lastLayer = layers.length - 1;
  const free = (layer: number, x: number, y: number): boolean =>
    !layers[layer]!.some((o) => inside(o, x, y));
  if (!free(0, ax, ay) || !free(lastLayer, bx, by)) return null;

  const nodes: Node[] = [];
  layers.forEach((_, layer) => nodes.push({ x: ax, y: ay, layer }, { x: bx, y: by, layer }));
  layers.forEach((obstacles, layer) => {
    for (const o of obstacles) {
      const n = o.corners.length;
      for (let k = 0; k < n; k++) {
        const x = o.cx + o.corners[k]![0];
        const y = o.cy + o.corners[k]![1];
        if (Math.hypot(x - ax, y - ay) + Math.hypot(x - bx, y - by) > max) continue;
        if (req.allowed && !req.allowed(x, y)) continue;
        if (!free(layer, x, y)) continue;
        const p = o.corners[(k + n - 1) % n]!;
        const q = o.corners[(k + 1) % n]!;
        nodes.push({
          x,
          y,
          layer,
          prev: [o.cx + p[0], o.cy + p[1]],
          next: [o.cx + q[0], o.cy + q[1]],
        });
      }
    }
  });

  const goal = 2 * lastLayer + 1;
  const best = new Array<number>(nodes.length).fill(Infinity);
  const parent = new Array<number>(nodes.length).fill(-1);
  const done = new Array<boolean>(nodes.length).fill(false);
  const turned = new Array<boolean>(nodes.length).fill(false);
  const toGoal = nodes.map((n) => Math.hypot(n.x - bx, n.y - by));
  best[0] = 0;
  for (;;) {
    let cur = -1;
    let curF = Infinity;
    for (let k = 0; k < nodes.length; k++) {
      if (done[k]) continue;
      const f = best[k]! + toGoal[k]!;
      if (f < curF) {
        curF = f;
        cur = k;
      }
    }
    if (cur < 0 || curF > max) return null;
    if (cur === goal) break;
    done[cur] = true;
    const c = nodes[cur]!;
    const obstacles = layers[c.layer]!;
    const freeBend = turned[cur]!;
    for (let k = 0; k < nodes.length; k++) {
      const n = nodes[k]!;
      if (done[k] || n.layer !== c.layer) continue;
      const dx = n.x - c.x;
      const dy = n.y - c.y;
      const g = best[cur]! + Math.hypot(dx, dy);
      if (g >= best[k]! || g + toGoal[k]! > max) continue;
      if (!grazes(n, dx, dy) || (!freeBend && !grazes(c, dx, dy))) continue;
      if (obstacles.some((o) => crosses(o, c.x, c.y, n.x, n.y))) continue;
      best[k] = g;
      parent[k] = cur;
    }
    // Turn on the spot to another angle, where the base fits at both.
    for (let layer = 0; layer <= lastLayer; layer++) {
      if (layer === c.layer || !free(layer, c.x, c.y)) continue;
      const twin = cur < 2 * layers.length ? 2 * layer + (cur % 2) : nodes.length;
      if (twin === nodes.length) {
        if (freeBend) continue; // it turned here already
        nodes.push({ x: c.x, y: c.y, layer });
        best.push(Infinity);
        parent.push(-1);
        done.push(false);
        turned.push(true);
        toGoal.push(toGoal[cur]!);
      }
      if (best[cur]! < best[twin]!) {
        best[twin] = best[cur]!;
        parent[twin] = cur;
      }
    }
  }
  const points: ReadonlyPoint[] = [];
  for (let k = goal; k >= 0; k = parent[k]!) {
    const n = nodes[k]!;
    const last = points[points.length - 1];
    if (!last || Math.hypot(last[0] - n.x, last[1] - n.y) > EPS) points.push([n.x, n.y]);
  }
  points.reverse();
  return { length: best[goal]!, points };
}
