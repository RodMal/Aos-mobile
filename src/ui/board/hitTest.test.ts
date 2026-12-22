import { describe, expect, it } from 'vitest';
import type { Footprint } from '../../geom/index.js';
import { adjustDrag, distanceToFootprint, hitTest, pick, snapPoint } from './hitTest.js';

const circle = (cx: number, cy: number, r = 0.5): Footprint => ({ kind: 'circle', cx, cy, r });

describe('distanceToFootprint', () => {
  it('measures circles edge to edge', () => {
    expect(distanceToFootprint(circle(0, 0, 1), { x: 3, y: 0 })).toBeCloseTo(2);
    expect(distanceToFootprint(circle(0, 0, 1), { x: 0.5, y: 0 })).toBe(0);
  });

  it('respects ellipse rotation', () => {
    const fp: Footprint = { kind: 'ellipse', cx: 0, cy: 0, rx: 3, ry: 1, rotation: 90 };
    // Rotated 90 degrees: the long axis runs along y.
    expect(distanceToFootprint(fp, { x: 0, y: 2.5 })).toBe(0);
    expect(distanceToFootprint(fp, { x: 2, y: 0 })).toBeCloseTo(1);
  });

  it('measures rectangles', () => {
    const fp: Footprint = { kind: 'rect', cx: 0, cy: 0, hw: 2, hh: 1, rotation: 0 };
    expect(distanceToFootprint(fp, { x: 5, y: 5 })).toBeCloseTo(5);
    expect(distanceToFootprint(fp, { x: 1, y: 0.5 })).toBe(0);
  });
});

describe('hitTest and pick', () => {
  const targets = [
    { key: 'a', footprints: [circle(0, 0), circle(1.2, 0)] },
    { key: 'b', footprints: [circle(3, 0)] },
  ];

  it('returns targets within the slop, nearest first', () => {
    const hits = hitTest(targets, { x: 2.1, y: 0 }, 1);
    expect(hits.map((h) => h.key)).toEqual(['b', 'a']);
  });

  it('picks the one target a tap is inside', () => {
    expect(pick(hitTest(targets, { x: 0, y: 0 }, 1))).toEqual({ t: 'one', key: 'a' });
  });

  it('asks to choose when the tap is between targets', () => {
    expect(pick(hitTest(targets, { x: 2.1, y: 0 }, 1))).toEqual({ t: 'choose', keys: ['b', 'a'] });
  });

  it('picks a model standing on faction terrain over the terrain, whatever their order', () => {
    const onWood = [
      { key: 'wood', footprints: [circle(0, 0), circle(1, 0), circle(2, 0)], under: true },
      { key: 'wizard', footprints: [circle(1, 0)] },
    ];
    for (const order of [onWood, [...onWood].reverse()]) {
      const hits = hitTest(order, { x: 1, y: 0 }, 0.5);
      expect(hits.map((h) => h.key)).toEqual(['wizard', 'wood']);
      expect(pick(hits)).toEqual({ t: 'one', key: 'wizard' });
      expect(pick(hitTest(order, { x: -0.3, y: 0 }, 0.1))).toEqual({ t: 'one', key: 'wood' });
    }
  });

  it('returns none far from everything', () => {
    expect(pick(hitTest(targets, { x: 20, y: 0 }, 1))).toEqual({ t: 'none' });
  });
});

describe('snapPoint', () => {
  const table = { w: 60, h: 44 };
  const objs = [{ x: 30, y: 22 }];
  it('snaps to a corner or an objective within the slop, else keeps the tap', () => {
    expect(snapPoint(table, objs, { x: 1, y: 1.2 }, 2)).toEqual({ x: 0, y: 0 });
    expect(snapPoint(table, objs, { x: 59, y: 43 }, 2)).toEqual({ x: 60, y: 44 });
    expect(snapPoint(table, objs, { x: 30.5, y: 21.5 }, 2)).toEqual({ x: 30, y: 22 });
    expect(snapPoint(table, objs, { x: 10, y: 10 }, 2)).toEqual({ x: 10, y: 10 });
  });
});

describe('adjustDrag', () => {
  const targets = [
    { key: 'a', footprints: [circle(0, 0)] },
    { key: 'b', footprints: [circle(1.5, 0)] },
  ];
  it('drags the model under the press, the nearest when two are close', () => {
    const inside = hitTest(targets, { x: 0.1, y: 0 }, 0.3);
    expect(adjustDrag(inside)).toEqual({ kind: 'model', key: 'a' });
    const between = hitTest(targets, { x: 0.9, y: 0 }, 0.5);
    expect(adjustDrag(between)).toEqual({ kind: 'model', key: 'b' });
  });
  it('pans when the press is off every model', () => {
    expect(adjustDrag(hitTest(targets, { x: 10, y: 10 }, 0.3))).toEqual({ kind: 'pan' });
    expect(adjustDrag([])).toEqual({ kind: 'pan' });
  });
});
