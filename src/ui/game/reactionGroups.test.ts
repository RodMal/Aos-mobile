import { describe, expect, it } from 'vitest';
import type { GameState, ReactionOption } from '../../engine/index.js';
import { choiceUnit, reactionGroups, reactionTargets, reactionTitle } from './reactionGroups.js';

describe('reactionGroups', () => {
  it('puts every unit of a command in one row', () => {
    const options: ReactionOption[] = [
      { command: 'redeploy', unit: '0:1', cost: 1 },
      { ability: 'scythingBlade', unit: 'm:0:x', cost: 0 },
      { command: 'redeploy', unit: '0:2', cost: 1 },
    ];
    const rows = reactionGroups(options);
    expect(rows.map((r) => [r.name, r.cost, r.choices.length])).toEqual([
      ['Redeploy', 1, 2],
      ['Scything Blade', 0, 1],
    ]);
    expect(rows[0]!.choices[1]!.action).toEqual({ t: 'command', command: 'redeploy', unit: '0:2' });
    expect(rows[0]!.effect).toContain('D6');
  });

  it('gives an ability with targets one choice for each target, tapped by the target', () => {
    const rows = reactionGroups([
      { ability: 'groundshaker', unit: '0:1', cost: 0, targets: ['1:1', '1:2'] },
      { ability: 'pack', abilityId: 'a', name: 'Roar', unit: '0:3', cost: 0, targets: ['1:2'] },
      { ability: 'pack', abilityId: 'b', name: 'Howl', unit: '0:3', cost: 0 },
    ]);
    expect(rows.map((r) => r.name)).toEqual(['Groundshaker', 'Roar', 'Howl']);
    expect(rows[0]!.choices.map(choiceUnit)).toEqual(['1:1', '1:2']);
    expect(rows[1]!.choices[0]!.action).toEqual({
      t: 'ability',
      unit: '0:3',
      abilityId: 'a',
      target: '1:2',
    });
    expect(rows[2]!.choices.map(choiceUnit)).toEqual(['0:3']);
  });

  it('keeps an ability that picks several targets as one row of its own', () => {
    const o: ReactionOption = {
      ability: 'oubliette',
      unit: 'm:0:s',
      cost: 0,
      targets: ['1:1', '1:2'],
      maxTargets: 2,
    };
    expect(reactionGroups([o])[0]).toMatchObject({ multi: o, choices: [] });
  });

  it('leaves out what has a prompt of its own', () => {
    expect(reactionGroups([{ ability: 'fightThroughThePain', unit: '0:1', cost: 0 }])).toEqual([]);
  });
});

describe('reactionTargets', () => {
  const state = (frame: unknown) =>
    ({
      stack: [frame, { t: 'reaction' }],
      units: { '0:1': {}, '0:2': {} },
    }) as unknown as GameState;

  it('names the units being shot at, once each', () => {
    const allocations = [
      { weapon: 'a', target: '0:1' },
      { weapon: 'b', target: '0:1' },
      { weapon: 'c', target: '0:2' },
    ];
    expect(reactionTargets(state({ t: 'resolve', allocations }))).toEqual(['0:1', '0:2']);
  });

  it('names the target of a spell, and nobody for a move', () => {
    expect(reactionTargets(state({ t: 'spell', target: '0:2' }))).toEqual(['0:2']);
    expect(reactionTargets(state({ t: 'endPhase' }))).toEqual([]);
  });
});

describe('reactionTitle', () => {
  it('says what kind of thing is happening', () => {
    expect(reactionTitle('shoot:1:5')).toBe('Enemy shooting');
    expect(reactionTitle('phase:movement')).toBe('End of the phase');
    expect(reactionTitle('start:combat')).toBe('Start of combat');
  });
});
