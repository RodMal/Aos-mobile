import { describe, expect, it } from 'vitest';
import { RngCursor } from '../../engine/rng.js';
import { fitLogistic, scaleTo, solve } from './fit.js';

describe('solve', () => {
  it('solves a small system with pivoting', () => {
    const x = solve(
      [
        [0, 2, 1],
        [1, 1, 0],
        [3, 0, 1],
      ],
      [5, 3, 4],
    );
    expect(x.map((v) => Number(v.toFixed(9)))).toEqual([1, 2, 1]);
  });
});

describe('fitLogistic', () => {
  // Labels drawn from a known model: the fit should find its weights.
  const rng = new RngCursor(42);
  const truth = [1.5, -0.8, 0.3];
  const xs: number[][] = [];
  const ys: number[] = [];
  for (let i = 0; i < 4000; i++) {
    const x = [rng.next() * 4 - 2, rng.next() * 10 - 5, 1];
    const p = 1 / (1 + Math.exp(-x.reduce((s, v, j) => s + v * truth[j]!, 0)));
    xs.push(x);
    ys.push(rng.next() < p ? 1 : 0);
  }

  it('recovers the weights of the model that drew the labels', () => {
    const w = fitLogistic(xs, ys, { l2: 0 });
    w.forEach((v, j) => expect(v).toBeCloseTo(truth[j]!, 0));
  });

  it('shrinks the weights as the penalty grows, and repeats exactly', () => {
    const a = fitLogistic(xs, ys, { l2: 0.01 });
    const b = fitLogistic(xs, ys, { l2: 1 });
    expect(Math.abs(b[0]!)).toBeLessThan(Math.abs(a[0]!));
    expect(fitLogistic(xs, ys, { l2: 0.01 })).toEqual(a);
  });

  it('stays finite on separable data', () => {
    const w = fitLogistic(
      [
        [1, 1],
        [-1, 1],
        [2, 1],
        [-2, 1],
      ],
      [1, 0, 1, 0],
    );
    expect(w.every(Number.isFinite)).toBe(true);
    expect(w[0]).toBeGreaterThan(0);
  });
});

describe('scaleTo', () => {
  it('is the least-squares factor', () => {
    expect(scaleTo([1, 2, 3], [2, 4, 6])).toBe(2);
    expect(scaleTo([0, 0], [1, 2])).toBe(0);
  });
});
