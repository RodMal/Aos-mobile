import { describe, expect, it } from 'vitest';
import type { Footprint } from '../../geom/index.js';
import { arrowBetween } from './arrows.js';

const base = (cx: number, cy: number, r = 1): Footprint => ({ kind: 'circle', cx, cy, r });

describe('arrowBetween', () => {
  it('runs from edge to edge between the nearest bases', () => {
    expect(arrowBetween([base(0, 0), base(5, 0)], [base(15, 0), base(20, 0)])).toEqual({
      x1: 6,
      y1: 0,
      x2: 14,
      y2: 0,
    });
  });

  it('still shows between bases that touch', () => {
    const seg = arrowBetween([base(0, 0)], [base(2, 0)])!;
    expect(seg.x2 - seg.x1).toBeCloseTo(1.5);
    expect((seg.x1 + seg.x2) / 2).toBeCloseTo(1);
  });

  it('is nothing when a side has left the table', () => {
    expect(arrowBetween([], [base(0, 0)])).toBeNull();
    expect(arrowBetween([base(3, 3)], [base(3, 3)])).toBeNull();
  });
});
