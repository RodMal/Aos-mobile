import { describe, expect, it } from 'vitest';
import { engine } from '../../game.js';
import type { GameState, ReactionOption } from '../../engine/index.js';
import { rerollDeclined } from './rerolls.js';
import type { HistoryEntry } from './session.js';

const base = engine.newGame(1);
const option = (kind: 'hit' | 'wound' | 'save', unit = '0:2', die = 1): ReactionOption => ({
  ability: 'glamourweave',
  unit,
  cost: 0,
  reroll: { kind, die, weapon: 'Guardian Sword', target: '1:1' },
});
const asked = (o: ReactionOption, phase: GameState['phase'] = 'shooting'): GameState => ({
  ...base,
  phase,
  stack: [{ t: 'reaction', player: 0, options: [o], trigger: 'reroll' }],
});
const answer = (before: GameState, action: HistoryEntry['action']): HistoryEntry => ({
  action,
  actor: 0,
  before,
  events: [],
});

describe('Glamourweave asks once per kind of roll in a phase (issue 225)', () => {
  const kept = [answer(asked(option('hit')), { t: 'pass' })];

  it('does not ask again about a kind of roll the player kept this phase', () => {
    const later = option('hit', '0:2', 2);
    expect(rerollDeclined([], asked(later), later)).toBe(false);
    expect(rerollDeclined(kept, asked(later), later)).toBe(true);
  });

  it('still asks about another kind of roll and another unit', () => {
    for (const o of [option('wound'), option('save'), option('hit', '0:4')]) {
      expect(rerollDeclined(kept, asked(o), o)).toBe(false);
    }
  });

  it('asks again in the next phase, and is not fooled by other passes', () => {
    const o = option('hit');
    expect(rerollDeclined(kept, asked(o, 'combat'), o)).toBe(false);
    const other = [answer({ ...base, phase: 'shooting', stack: [] }, { t: 'pass' })];
    expect(rerollDeclined(other, asked(o), o)).toBe(false);
  });
});
