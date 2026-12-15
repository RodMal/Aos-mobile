import { describe, expect, it } from 'vitest';
import type { Decision, PlayerId } from '../../engine/index.js';
import { deciderLabel } from './decider.js';

const name = (p: PlayerId) => (p === 0 ? 'Sylvaneth' : 'Seraphon');

describe('deciderLabel (F2)', () => {
  it('names the human when they pick a unit to fight in the enemy turn', () => {
    const d: Decision = { kind: 'fightPick', player: 0, canPass: true };
    expect(deciderLabel(d, 1, 0, name)).toBe('Your choice');
  });

  it('names the other army when it decides in the human turn', () => {
    const d: Decision = { kind: 'fightPick', player: 1, canPass: true };
    expect(deciderLabel(d, 0, 0, name)).toBe('Seraphon choosing');
  });

  it('adds nothing when the player whose turn it is decides', () => {
    const d: Decision = { kind: 'main', player: 0, phase: 'hero' };
    expect(deciderLabel(d, 0, 0, name)).toBeNull();
    expect(deciderLabel({ ...d, player: 1 }, 1, 0, name)).toBeNull();
  });

  it('adds nothing when the game has ended', () => {
    expect(deciderLabel(null, 1, 0, name)).toBeNull();
  });
});
