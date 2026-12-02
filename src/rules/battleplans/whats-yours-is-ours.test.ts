import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { cloneState } from '../../engine/engine.js';
import { createEngine, createScenario } from '../../engine/index.js';
import { startGame } from '../../engine/test-helpers.js';
import { RngCursor } from '../../engine/rng.js';
import { beginRound } from '../../engine/turns.js';
import { battlefieldForPlan, battleplanRules } from './index.js';
import { ALL_THE_RAGE_KEY, covetedPairForRound } from './whatsYoursIsOurs.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_PLACEHOLDER], {
  battlefield: battlefieldForPlan('whats-yours-is-ours'),
});
const engine = createEngine(scenario);
const bp = battleplanRules('whats-yours-is-ours');

const idsByKind = (kind: string) =>
  scenario.battlefield.objectives.filter((o) => o.kind === kind).map((o) => o.id);

describe("What's Yours Is Ours battleplan (GHB 2026-27 section 5)", () => {
  it('odd/even default coveted pair is Golden Lions on odd rounds and Sun Seekers on even rounds', () => {
    const s = cloneState(startGame(engine, 1));
    s.round = 1;
    expect(covetedPairForRound(s)).toBe('golden-lions');
    s.round = 2;
    expect(covetedPairForRound(s)).toBe('sun-seekers');
    s.round = 3;
    expect(covetedPairForRound(s)).toBe('golden-lions');
    s.round = 4;
    expect(covetedPairForRound(s)).toBe('sun-seekers');
  });

  it('All the Rage: underdog chooses coveted pair at round start (reverts next round); skipped when no underdog; NPC picks better pair', () => {
    // No underdog -> beginRound starts turn directly without battleplanChoice.
    const noUd = cloneState(startGame(engine, 1));
    noUd.round = 2;
    noUd.players[0].vp = 5;
    noUd.players[1].vp = 5;
    noUd.stack = [];
    beginRound({ scenario, s: noUd, events: [], rng: new RngCursor(noUd.rng) });
    expect(engine.decision(noUd)?.kind).not.toBe('battleplanChoice');

    // Player 0 is the underdog in round 2 (default pair = Sun Seekers).
    const s = cloneState(startGame(engine, 1));
    s.round = 2;
    s.players[0].vp = 0;
    s.players[1].vp = 6;
    s.stack = [];
    // Give player 0 both Golden Lions objectives so NPC prefers overriding to Golden Lions.
    for (const o of s.objectives) o.controller = null;
    for (const id of idsByKind('golden-lions')) {
      s.objectives.find((o) => o.id === id)!.controller = 0;
    }
    beginRound({ scenario, s, events: [], rng: new RngCursor(s.rng) });
    expect(engine.decision(s)).toMatchObject({
      kind: 'battleplanChoice',
      player: 0,
      key: ALL_THE_RAGE_KEY,
    });

    // NPC chooses Golden Lions since player 0 holds both.
    const npcPick = chooseAction(engine, s);
    expect(npcPick).toEqual({ t: 'choose', value: 'golden-lions' });

    const after = engine.apply(s, npcPick).state;
    expect(covetedPairForRound(after)).toBe('golden-lions');
    expect(after.covetedPairOverride).toEqual({ round: 2, kind: 'golden-lions' });
    // After resolving All the Rage, startTurn ran via roundBegin settle.
    expect(after.phase).toBe('hero');

    // Next battle round reverts to the round's odd/even default.
    const nextRound = cloneState(after);
    nextRound.round = 3;
    expect(covetedPairForRound(nextRound)).toBe('golden-lions');
    nextRound.round = 4;
    expect(covetedPairForRound(nextRound)).toBe('sun-seekers');
  });

  it('scoring: 3 VP for 1+ objective, 3 VP for controlling both of coveted pair, 4 VP for more than opponent', () => {
    const s = cloneState(startGame(engine, 1));
    s.round = 1; // odd -> Golden Lions coveted
    for (const o of s.objectives) o.controller = null;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([]);

    const [lion1, lion2] = idsByKind('golden-lions');
    const [sun1, sun2] = idsByKind('sun-seekers');

    // 1 Golden Lion vs 1 Sun Seeker -> 3 VP for 1+ only (not both coveted, not more).
    s.objectives.find((o) => o.id === lion1)!.controller = 0;
    s.objectives.find((o) => o.id === sun1)!.controller = 1;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (1 held)' },
    ]);

    // Both Golden Lions vs both Sun Seekers (tied 2-2) -> 3 VP for 1+ and 3 VP for coveted pair.
    s.objectives.find((o) => o.id === lion2)!.controller = 0;
    s.objectives.find((o) => o.id === sun2)!.controller = 1;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (2 held)' },
      { vp: 3, reason: 'Controlled both Golden Lions objectives (coveted pair)' },
    ]);
    // Opponent holds both Sun Seekers, which are NOT coveted in round 1.
    expect(bp.endOfTurnScore(s, 1, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (2 held)' },
    ]);

    // Override coveted pair to Sun Seekers in round 1 -> now player 1 scores the coveted pair.
    s.covetedPairOverride = { round: 1, kind: 'sun-seekers' };
    expect(bp.endOfTurnScore(s, 1, scenario)).toContainEqual({
      vp: 3,
      reason: 'Controlled both Sun Seekers objectives (coveted pair)',
    });
    expect(bp.endOfTurnScore(s, 0, scenario).some((l) => l.reason.includes('coveted pair'))).toBe(
      false,
    );

    // 4 VP for more objectives than opponent.
    s.objectives.find((o) => o.id === 'scions-of-the-comet')!.controller = 0;
    expect(bp.endOfTurnScore(s, 0, scenario)).toContainEqual({
      vp: 4,
      reason: 'Controlled more objectives than the opponent (3 to 2)',
    });
  });
});
