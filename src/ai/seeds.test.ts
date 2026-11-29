import { describe, expect, it } from 'vitest';
import { GATE_SEEDS } from './gate.js';
import { heldOutSeed, HELD_OUT_SEED_COUNT, isHeldOutSeed, refuseHeldOut } from './seeds.js';
import { trainingGameSeed } from './train/index.js';

describe('held-out seeds', () => {
  it('the gate plays only held-out seeds', () => {
    expect(GATE_SEEDS).toBeLessThanOrEqual(HELD_OUT_SEED_COUNT);
    for (let i = 1; i <= GATE_SEEDS; i++) expect(isHeldOutSeed(heldOutSeed(i))).toBe(true);
    expect(() => heldOutSeed(0)).toThrow();
  });
  it('selfplay and train refuse the range, and accept ordinary seeds', () => {
    expect(() => refuseHeldOut(heldOutSeed(5), 'pnpm train')).toThrow(/held-out/);
    expect(() => refuseHeldOut(1, 'pnpm train')).not.toThrow();
    expect(isHeldOutSeed(1999999999)).toBe(false);
  });
  it('training games never use a held-out seed', () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (let g = 0; g < 500; g++) expect(isHeldOutSeed(trainingGameSeed(seed, g))).toBe(false);
    }
  });
});
