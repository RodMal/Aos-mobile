import { describe, expect, it } from 'vitest';
import type { GameEvent, GameState } from '../../engine/index.js';
import { diceMoment } from './diceMoment.js';

const units = {
  '0:1': { name: 'Dryads', owner: 0 },
  '1:1': { name: 'Lord Kroak', owner: 1 },
} as unknown as GameState['units'];

const cast = (over: Partial<Extract<GameEvent, { t: 'cast' }>>): GameEvent => ({
  t: 'cast',
  unit: '1:1',
  ability: "Comet's Call",
  dice: [5, 4],
  total: 11,
  targetValue: 7,
  success: true,
  miscast: false,
  ...over,
});

describe('diceMoment', () => {
  it('shows a charge roll, with one die when only one was rolled', () => {
    const roll: GameEvent = { t: 'chargeRoll', unit: '0:1', dice: [6, 3], success: true };
    expect(diceMoment([roll], units)).toEqual({
      title: 'Dryads: charge',
      dice: [6, 3],
      total: 9,
      verdict: 'In range',
      good: true,
      player: 0,
    });
    const one: GameEvent = { ...roll, dice: [2, 0], oneDie: true, success: false };
    expect(diceMoment([one], units)).toMatchObject({ dice: [2], total: 2, good: false });
  });

  it('says how far a Merciless Ambush reaches, not that a charge is in range', () => {
    const roll: GameEvent = {
      t: 'chargeRoll',
      unit: '0:1',
      dice: [2, 1],
      success: true,
      ambushReach: 3,
    };
    expect(diceMoment([roll], units)).toMatchObject({
      title: 'Dryads: Merciless Ambush',
      verdict: 'Set up within 3"',
    });
  });

  it('says what a failed charge needed, when the dice shown bear it out', () => {
    const roll: GameEvent = { t: 'chargeRoll', unit: '0:1', dice: [4, 3], success: false };
    const verdict = (dice: number, need: number) =>
      diceMoment([roll], units, () => ({ dice, need }))!.verdict;
    expect(verdict(2, 9)).toBe('Charge failed, needed 9');
    expect(verdict(3, 9)).toBe('Charge failed');
    expect(verdict(2, 6)).toBe('Charge failed');
  });

  it('shows a big spell with its bonus, and leaves small and fixed casts to the log', () => {
    expect(diceMoment([cast({})], units)).toMatchObject({
      title: "Lord Kroak: Comet's Call (7+)",
      total: 11,
      verdict: 'Cast',
      player: 1,
    });
    expect(diceMoment([cast({ miscast: true })], units)).toMatchObject({
      verdict: 'Miscast',
      good: false,
    });
    expect(diceMoment([cast({ targetValue: 5 })], units)).toBeNull();
    expect(diceMoment([cast({ fixed: true, dice: [0, 0] })], units)).toBeNull();
    expect(diceMoment([], units)).toBeNull();
  });
});
