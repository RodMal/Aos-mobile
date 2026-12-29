import { describe, expect, it } from 'vitest';
import { createEngine, createScenario, type Action } from '../../engine/index.js';
import { SIM_LISTS } from '../../data/lists.js';
import { chooseAction } from '../baseline.js';
import { loadChampion } from '../index.js';
import { habitPolicy, habitsOf, type HabitGame, type Habits } from './habits.js';

const game = (mine: Record<string, number>): HabitGame => ({ actions: [{}, mine], seat: 1 });

describe('habitsOf', () => {
  it('averages uses by round over the games, abilities, commands, runs and charges only', () => {
    const { uses } = habitsOf(
      [
        game({ '1.hero.ability.a': 2, '2.hero.ability.a': 1, '1.movement.place': 9 }),
        game({ '1.movement.move.run': 1, '1.movement.move.normal': 3, '1.charge.charge': 2 }),
      ],
      [],
    );
    expect(uses).toEqual({
      'hero.ability.a': [1, 0.5, 0, 0, 0],
      'movement.move.run': [0.5, 0, 0, 0, 0],
      'charge.charge': [1, 0, 0, 0, 0],
    });
  });

  it('names what the champion does and the players hardly ever do', () => {
    const own = [game({ '1.hero.ability.a': 1, '1.hero.ability.b': 4, '1.hero.command.c': 0.5 })];
    // Used a quarter as often: b. Used as often: a. The champion itself hardly uses c.
    expect(habitsOf([game({ '1.hero.ability.a': 1, '1.hero.ability.b': 1 })], own).avoid).toEqual([
      'hero.ability.b',
    ]);
  });
});

describe('habitPolicy', () => {
  const engine = createEngine(createScenario(SIM_LISTS));
  const { weights } = loadChampion();

  /** What both sides did in round 1 when both play `habits` on top of the baseline. */
  function roundOne(habits: Habits): { t: string; phase: string; kind?: string }[] {
    const sides = [0, 1].map(() => habitPolicy(chooseAction, habits, weights));
    const out: { t: string; phase: string; kind?: string }[] = [];
    let s = engine.newGame(11);
    for (let d = engine.decision(s); d && s.round < 2; d = engine.decision(s)) {
      const a: Action = sides[d.player]!(engine, s);
      out.push({ t: a.t, phase: s.phase, ...('kind' in a ? { kind: a.kind } : {}) });
      s = engine.apply(s, a).state;
    }
    return out;
  }

  it('runs only as often as the players do', () => {
    const runs = (rate: number) =>
      roundOne({ uses: { 'movement.move.run': [rate, 0, 0, 0, 0] }, avoid: [] }).filter(
        (a) => a.kind === 'run',
      ).length;
    expect(runs(0)).toBe(0);
    expect(runs(9)).toBeGreaterThan(0);
    // Each side has a rate of its own.
    expect(runs(1)).toBeLessThanOrEqual(2);
  });

  it('plays the same game twice from the same seed', () => {
    const habits = { uses: { 'charge.charge': [2, 2, 2, 2, 2] }, avoid: [] };
    expect(roundOne(habits)).toEqual(roundOne(habits));
  });
});
