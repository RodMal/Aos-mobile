import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { cloneState } from '../../engine/engine.js';
import { createEngine, createScenario, unitsOf } from '../../engine/index.js';
import { RngCursor } from '../../engine/rng.js';
import { startGame } from '../../engine/test-helpers.js';
import { beginRound } from '../../engine/turns.js';
import {
  activeObjectives,
  contestedObjective,
  controlScores,
  controlledCount,
  resolveControl,
} from '../core/objectives.js';
import { TO_THE_SHIPS_KEY } from './escapeFromTheCoast.js';
import { battlefieldForPlan, battleplanRules } from './index.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_PLACEHOLDER], {
  battlefield: battlefieldForPlan('escape-from-the-coast'),
});
const engine = createEngine(scenario);
const bp = battleplanRules('escape-from-the-coast');

describe('Escape from the Coast battleplan (GHB 2026-27 section 11)', () => {
  it('To the Ships!: offers only Heldenhain and Sun Seekers to underdog, removes picked objective from control/scoring/active list', () => {
    const s = cloneState(startGame(engine, 1));
    s.round = 2;
    s.players[0].vp = 0;
    s.players[1].vp = 5;
    s.stack = [];
    // Give opponent control of Heldenhain (45,22) and Sun Seekers 2 (45,33, inside defender territory y 33-44).
    for (const o of s.objectives) o.controller = null;
    s.objectives.find((o) => o.id === 'heldenhain')!.controller = 1;
    s.objectives.find((o) => o.id === 'sun-seekers-2')!.controller = 1;

    beginRound({ scenario, s, events: [], rng: new RngCursor(s.rng) });
    const d = engine.decision(s);
    expect(d).toMatchObject({
      kind: 'battleplanChoice',
      player: 0,
      key: TO_THE_SHIPS_KEY,
    });
    if (d?.kind !== 'battleplanChoice') throw new Error('expected battleplanChoice');

    // Only Heldenhain and Sun Seekers are offered (never Golden Lions or Scions).
    const offeredIds = d.options.map((o) => o.id).sort();
    expect(offeredIds).toEqual(['heldenhain', 'sun-seekers-1', 'sun-seekers-2']);

    // NPC removes the opponent-held objective nearest opponent territory (sun-seekers-2 at (45,33)).
    const npcPick = chooseAction(engine, s);
    expect(npcPick).toEqual({ t: 'choose', value: 'sun-seekers-2' });

    const after = engine.apply(s, npcPick).state;
    expect(after.removedObjectives).toContain('sun-seekers-2');
    expect(after.objectives.find((o) => o.id === 'sun-seekers-2')!.controller).toBeNull();
    expect(activeObjectives(scenario, after).some((o) => o.id === 'sun-seekers-2')).toBe(false);

    // A unit standing on the removed objective does not contest or control it.
    const dryads = unitsOf(after, 0).find((u) => u.name === 'Dryads')!;
    const removedSpec = scenario.battlefield.objectives.find((o) => o.id === 'sun-seekers-2')!;
    dryads.models[0]!.x = removedSpec.x;
    dryads.models[0]!.y = removedSpec.y;
    expect(contestedObjective(scenario, dryads, 0, after)).toBeNull();
    expect(controlScores(scenario, after).has('sun-seekers-2')).toBe(false);
    expect(resolveControl(scenario, after).some((c) => c.id === 'sun-seekers-2')).toBe(false);
  });

  it('To the Ships!: NPC passes when opponent holds no eligible objective, and prompt is skipped with no underdog', () => {
    const s = cloneState(startGame(engine, 1));
    s.round = 2;
    s.players[0].vp = 0;
    s.players[1].vp = 5;
    s.stack = [];
    for (const o of s.objectives) o.controller = null;
    // Opponent only holds Golden Lions (not removable).
    s.objectives.find((o) => o.id === 'golden-lions-1')!.controller = 1;

    beginRound({ scenario, s, events: [], rng: new RngCursor(s.rng) });
    expect(engine.decision(s)?.kind).toBe('battleplanChoice');
    expect(chooseAction(engine, s)).toEqual({ t: 'pass' });

    // Tied VP -> no underdog -> no prompt.
    const tied = cloneState(startGame(engine, 1));
    tied.round = 2;
    tied.players[0].vp = 5;
    tied.players[1].vp = 5;
    tied.stack = [];
    beginRound({ scenario, s: tied, events: [], rng: new RngCursor(tied.rng) });
    expect(engine.decision(tied)?.kind).not.toBe('battleplanChoice');
  });

  it('scoring: 3 VP for 1+, 3 VP for 2+, 4 VP for more than opponent, ignoring removed objectives', () => {
    const s = cloneState(startGame(engine, 1));
    for (const o of s.objectives) o.controller = null;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([]);

    // Player 0 holds 1, opponent holds 1 -> 3 VP for 1+.
    s.objectives[0]!.controller = 0;
    s.objectives[1]!.controller = 1;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (1 held)' },
    ]);

    // Player 0 holds 2, opponent holds 1 -> 3 + 3 + 4 = 10 VP.
    s.objectives[2]!.controller = 0;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (2 held)' },
      { vp: 3, reason: 'Controlled 2 or more objectives (2 held)' },
      { vp: 4, reason: 'Controlled more objectives than the opponent (2 to 1)' },
    ]);

    // Removing one of player 0's objectives drops player 0 to 1 active objective (tied 1-1).
    s.removedObjectives = [s.objectives[2]!.id];
    expect(controlledCount(s, 0)).toBe(1);
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (1 held)' },
    ]);
  });
});
