import { describe, expect, it } from 'vitest';
import type { Footprint } from './footprint.js';
import { footprintsOverlap } from './geometry.js';
import { grownOutline, shortestRoute } from './route.js';
import type { ReadonlyPoint } from './polygon.js';

const disc = (cx: number, cy: number, r: number): Footprint => ({ kind: 'circle', cx, cy, r });
const round = (mover: Footprint, ...others: Footprint[]) => [
  others.map((o) => grownOutline(o, mover)),
];

/** The exact shortest way from (-d, 0) to (d, 0) round a disc of radius R at the origin. */
const aroundDisc = (d: number, R: number): number =>
  2 * Math.sqrt(d * d - R * R) + 2 * R * Math.asin(R / d);

describe('shortestRoute', () => {
  it('is the straight line when nothing is in the way', () => {
    const r = shortestRoute({ from: [0, 0], to: [6, 0], layers: [[]], maxLength: 6 });
    expect(r?.length).toBeCloseTo(6, 6);
    expect(r?.points).toHaveLength(2);
  });

  it.each([
    [0.5, 0.5],
    [0.63, 0.98],
    [1.2, 2.5],
  ])('goes round one base (radii %s and %s) by the exact length', (own, other) => {
    const mover = disc(0, 0, own);
    const d = own + other + 1;
    const exact = aroundDisc(d, own + other);
    const ask = (maxLength: number) =>
      shortestRoute({
        from: [-d, 0],
        to: [d, 0],
        layers: round(mover, disc(0, 0, other)),
        maxLength,
      });
    expect(Math.abs(ask(20)!.length - exact)).toBeLessThan(0.04);
    expect(ask(exact + 0.01)).not.toBeNull();
    expect(ask(exact - 0.05)).toBeNull();
  });

  it('starts and ends in base contact', () => {
    const mover = disc(0, 0, 0.5);
    const r = shortestRoute({
      from: [-1.5, 0],
      to: [1.5, 0],
      layers: round(mover, disc(0, 0, 1)),
      maxLength: 6,
    });
    expect(Math.abs(r!.length - Math.PI * 1.5)).toBeLessThan(0.04);
  });

  it('finds no way through a gap narrower than the base, and one through a wider gap', () => {
    const mover = disc(0, 0, 0.5);
    const wall = (gap: number) => [
      ...[0, 1, 2, 3, 4].map((k) => disc(0, gap / 2 + 1 + k * 2, 1)),
      ...[0, 1, 2, 3, 4].map((k) => disc(0, -gap / 2 - 1 - k * 2, 1)),
    ];
    const ask = (gap: number) =>
      shortestRoute({
        from: [-3, 0],
        to: [3, 0],
        layers: round(mover, ...wall(gap)),
        maxLength: 8,
      });
    expect(ask(0.9)).toBeNull();
    expect(ask(1.1)!.length).toBeCloseTo(6, 3);
  });

  it('never lets an oval base cut across another base, whatever its angle', () => {
    for (const rotation of [0, 30, 90, 140]) {
      const mover: Footprint = { kind: 'ellipse', cx: 0, cy: 0, rx: 1.2, ry: 0.7, rotation };
      const others: Footprint[] = [
        { kind: 'ellipse', cx: 0, cy: 0.3, rx: 2, ry: 1.4, rotation: 20 },
        { kind: 'rect', cx: 1, cy: -3, hw: 1, hh: 0.6, rotation: 45 },
      ];
      const r = shortestRoute({
        from: [-5, 0],
        to: [5, 0],
        layers: round(mover, ...others),
        maxLength: 20,
      })!;
      expect(r.length).toBeGreaterThan(10);
      for (let k = 1; k < r.points.length; k++) {
        const a: ReadonlyPoint = r.points[k - 1]!;
        const b: ReadonlyPoint = r.points[k]!;
        for (let f = 0; f <= 1; f += 0.05) {
          // A hair smaller than the base: a line may touch the bases it goes round.
          const at: Footprint = {
            ...mover,
            rx: 1.15,
            ry: 0.65,
            cx: a[0] + (b[0] - a[0]) * f,
            cy: a[1] + (b[1] - a[1]) * f,
          };
          expect(others.some((o) => footprintsOverlap(at, o))).toBe(false);
        }
      }
    }
  });

  it('lets a base turn on the way when it does not fit at the angle it ends with', () => {
    const long = (rotation: number): Footprint => ({
      kind: 'rect',
      cx: 0,
      cy: 0,
      hw: 1.5,
      hh: 0.5,
      rotation,
    });
    const walls = [disc(0, 1.6, 1), disc(0, -1.6, 1), disc(0, 3.6, 1), disc(0, -3.6, 1)];
    const layer = (rotation: number) => walls.map((w) => grownOutline(w, long(rotation)));
    const ask = (layers: ReturnType<typeof layer>[]) =>
      shortestRoute({ from: [-4, 0], to: [4, 0], layers, maxLength: 9 });
    expect(ask([layer(90)])).toBeNull();
    expect(ask([layer(0), layer(90)])!.length).toBeCloseTo(8, 6);
  });
});
