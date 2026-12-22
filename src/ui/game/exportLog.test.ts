import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { engine } from '../../game.js';
import { logText } from './exportLog.js';
import { applyToSession, newSession } from './session.js';

describe('the exported battle log (issue 228)', () => {
  it('holds the armies, the score and every line of a finished game', () => {
    let s = newSession(engine, 7, 0);
    expect(logText(s)).toContain('not finished');
    while (engine.decision(s.state)) {
      s = applyToSession(engine, s, chooseAction(engine, s.state)).session;
    }
    const text = logText(s);
    expect(text).toContain('Battleplan: Into the Fire');
    expect(text).toContain(`You: ${s.lists[0].title}`);
    expect(text).toContain(`${s.state.players[1].vp} VP`);
    expect(text).toMatch(/Result: (Victory|Defeat|A draw)/);
    expect(text).toContain('Seed: 7');
    expect(text).toContain('== Battle round 5 ==');
    expect(text).toMatch(/ {4}Hit rolls: \d/);
    expect(text).toContain('== Game over');
  }, 30_000);
});
