import { beforeAll, describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { engine, scenario } from '../../game.js';
import type { GameEvent } from '../../engine/index.js';
import { missedTactics, scoreNow } from './scoreNow.js';
import { applyToSession, newSession, type Session } from './session.js';
import {
  doubleTurn,
  isTacticLine,
  leadChange,
  sessionEvents,
  turnScores,
  type TurnScore,
} from './turnScores.js';

const games: Session[] = [];
beforeAll(() => {
  for (const seed of [2, 8]) {
    let s = newSession(engine, seed, 0);
    while (engine.decision(s.state))
      s = applyToSession(engine, s, chooseAction(engine, s.state)).session;
    games.push(s);
  }
});

describe('what a turn is worth', () => {
  it('foretells the points each turn then scores, and changes nothing', () => {
    let checked = 0;
    for (const { history, state } of games)
      history.forEach(({ before, events }, i) => {
        const ended = events.some((e) => e.t === 'turnStart' || e.t === 'roundStart');
        const over = (history[i + 1]?.before ?? state).status === 'ended';
        // The answer that ended the turn, with nothing left to happen before the scoring.
        if (before.phase !== 'end' || !(ended || over) || before.stack.length > 0) return;
        const copy = JSON.stringify(before);
        const now = scoreNow(scenario, before, before.active);
        expect(JSON.stringify(before)).toBe(copy);
        const scored = events.filter((e) => e.t === 'score');
        const sum = (tactic: boolean) =>
          scored.filter((e) => isTacticLine(e) === tactic).reduce((n, e) => n + e.vp, 0);
        expect([now.objectives, now.tactics]).toEqual([sum(false), sum(true)]);
        checked++;
      });
    expect(checked).toBeGreaterThan(8);
  });

  it('names the battle tactics a turn left unscored', () => {
    const [s] = games as [Session];
    const turns = turnScores(sessionEvents(s));
    const mine = turns.find((t) => t.player === 0 && !t.lines.some(isTacticLine))!;
    const after = s.history.findLast(
      (h) => h.before.round === mine.round && h.before.active === 0,
    )!.before;
    expect(missedTactics(scenario, after, s.history, mine)).toMatch(
      /^Not scored: .+ \(.+\) and .+ \(.+\)\.$/,
    );
  });
});

describe('a turn taken by seizing the initiative', () => {
  it('says that battle tactics do not score, also when the priority roll was asked first', () => {
    let checked = 0;
    for (const s of games)
      for (const t of turnScores(sessionEvents(s))) {
        const text = missedTactics(scenario, s.state, s.history, t);
        if (text === null) continue;
        const seized = s.history.some(
          ({ before: b }) =>
            b.round === t.round && b.active === t.player && b.seizedThisRound === t.player,
        );
        expect(text.startsWith('No battle tactics')).toBe(seized && !!t.double);
        if (seized) checked++;
      }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('the story of the score as it is told', () => {
  it('finds the second of two turns in a row, until the next round begins', () => {
    const history = (...events: GameEvent[]) => ({ history: events.map((e) => ({ events: [e] })) });
    const turn = (round: number, player: 0 | 1): GameEvent => ({ t: 'turnStart', player, round });
    expect(doubleTurn(history(turn(1, 0), turn(1, 1), turn(2, 1)))).toBe(1);
    expect(doubleTurn(history(turn(1, 0), turn(1, 1), turn(2, 0)))).toBeNull();
    expect(doubleTurn(history(turn(1, 1), turn(2, 1), turn(2, 0)))).toBeNull();
    // The set-up may announce the first turn twice.
    expect(doubleTurn(history(turn(1, 0), turn(1, 0)))).toBeNull();
    expect(
      doubleTurn(history(turn(1, 0), turn(1, 1), turn(2, 1), { t: 'roundStart', round: 3 })),
    ).toBeNull();
    expect(doubleTurn(history())).toBeNull();
  });

  it('marks the same turns in the summaries', () => {
    for (const s of games) {
      const turns = turnScores(sessionEvents(s));
      turns.forEach((t, i) => expect(!!t.double).toBe(turns[i - 1]?.player === t.player));
    }
    expect(games.some((s) => turnScores(sessionEvents(s)).some((t) => t.double))).toBe(true);
  });

  it('says when the lead changes hands', () => {
    const turn = (before: [number, number], scored: [number, number]): TurnScore => ({
      round: 3,
      player: 1,
      lines: [],
      notes: [],
      turnTotal: scored,
      running: [before[0] + scored[0], before[1] + scored[1]],
    });
    expect(leadChange(turn([23, 18], [0, 10]), 0)).toBe('They take the lead, 28 to 23.');
    expect(leadChange(turn([23, 18], [0, 10]), 1)).toBe('You take the lead, 28 to 23.');
    expect(leadChange(turn([23, 18], [0, 5]), 0)).toBe('They draw level at 23.');
    expect(leadChange(turn([23, 18], [0, 3]), 0)).toBeNull();
    expect(leadChange(turn([0, 0], [0, 10]), 0)).toBeNull();
  });
});
