import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { engine } from '../../game.js';
import type { GameEvent } from '../../engine/index.js';
import { turnScores } from './turnScores.js';

describe('turn scoring breakdown', () => {
  it("lists what the end of a turn did to an army with that turn's scores", () => {
    const text = 'Endless Growth: Spirit of Durthu heals 3 (2 damage left).';
    const turns = turnScores([
      { t: 'turnStart', player: 0, round: 1 },
      { t: 'note', text: 'Something else.' },
      { t: 'note', text, turnEnd: 0 },
      { t: 'score', player: 0, vp: 3, reason: 'Controlled at least 1 objective (1 held)' },
      { t: 'turnStart', player: 1, round: 1 },
      { t: 'gameEnd', winner: 0, vp: [3, 0] },
    ]);
    expect(turns.map((t) => t.notes)).toEqual([[{ player: 0, text }], []]);
  });

  it('groups score events by turn with turn totals and running totals', () => {
    const events: GameEvent[] = [
      { t: 'turnStart', player: 0, round: 1 },
      { t: 'score', player: 0, vp: 3, reason: 'Controlled at least 1 objective (1 held)' },
      {
        t: 'score',
        player: 0,
        vp: 4,
        reason: 'Controlled more objectives than the opponent (1 to 0)',
      },
      { t: 'turnStart', player: 1, round: 1 },
      { t: 'score', player: 1, vp: 5, reason: 'Flanking Firestorm — Affray' },
      { t: 'gameEnd', winner: 0, vp: [7, 5] },
    ];
    expect(turnScores(events)).toEqual([
      {
        round: 1,
        player: 0,
        lines: [
          { player: 0, vp: 3, reason: 'Controlled at least 1 objective (1 held)' },
          { player: 0, vp: 4, reason: 'Controlled more objectives than the opponent (1 to 0)' },
        ],
        notes: [],
        turnTotal: [7, 0],
        running: [7, 0],
      },
      {
        round: 1,
        player: 1,
        lines: [{ player: 1, vp: 5, reason: 'Flanking Firestorm — Affray' }],
        notes: [],
        turnTotal: [0, 5],
        running: [7, 5],
      },
    ]);
  });

  it('leaves out the first turn the set-up announced when the other player took it', () => {
    const events: GameEvent[] = [
      { t: 'roundStart', round: 1 },
      { t: 'turnStart', player: 0, round: 1 },
      { t: 'phaseStart', phase: 'hero', player: 0 },
      { t: 'turnStart', player: 1, round: 1 },
      { t: 'phaseStart', phase: 'hero', player: 1 },
      { t: 'phaseStart', phase: 'movement', player: 1 },
      { t: 'turnStart', player: 0, round: 1 },
    ];
    expect(turnScores(events).map((t) => t.player)).toEqual([1]);
  });

  it('finishes the last turn of a round when the next round starts, before its choices', () => {
    const events: GameEvent[] = [
      // The session announces the first round and turn; the engine may announce them again.
      { t: 'roundStart', round: 1 },
      { t: 'turnStart', player: 0, round: 1 },
      { t: 'roundStart', round: 1 },
      { t: 'turnStart', player: 0, round: 1 },
      { t: 'turnStart', player: 1, round: 1 },
      { t: 'score', player: 1, vp: 3, reason: 'Controlled at least 1 objective (1 held)' },
      // Alarielle's owner is asked for a season here; the priority roll and turn come later.
      { t: 'roundStart', round: 2 },
    ];
    const turns = turnScores(events);
    expect(turns.map((t) => [t.round, t.player])).toEqual([
      [1, 0],
      [1, 1],
    ]);
    expect(turns[1]!.running).toEqual([0, 3]);
    expect(turnScores([...events, { t: 'turnStart', player: 1, round: 2 }])).toHaveLength(2);
  });

  it('in a whole game, every VP is on a line and the running totals end at the final score', () => {
    let s = engine.newGame(3);
    const events: GameEvent[] = [{ t: 'turnStart', player: s.active, round: 1 }];
    while (engine.decision(s)) {
      const r = engine.apply(s, chooseAction(engine, s));
      events.push(...r.events);
      s = r.state;
    }
    const turns = turnScores(events);
    expect(turns).toHaveLength(10);
    const last = turns[turns.length - 1]!;
    expect(last.running).toEqual([s.players[0].vp, s.players[1].vp]);
    for (const t of turns) {
      for (const l of t.lines) {
        expect(l.reason.length).toBeGreaterThan(5);
        expect(l.vp).toBeGreaterThan(0);
      }
    }
  }, 30_000);
});
