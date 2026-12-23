import { beforeAll, describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { engine, scenario } from '../../game.js';
import { harms } from './harm.js';
import { applyToSession, newSession, type Session } from './session.js';
import { gameStory } from './story.js';
import { isTacticLine } from './turnScores.js';

describe('the story of a finished game', () => {
  let lost: Session;
  beforeAll(() => {
    lost = newSession(engine, 2, 0);
    while (engine.decision(lost.state))
      lost = applyToSession(engine, lost, chooseAction(engine, lost.state)).session;
  });
  const line = (s: Session, label: string) =>
    gameStory(scenario, s).lines.find((l) => l.label === label);

  it('splits all the points between objectives and battle tactics', () => {
    const [o, t] = [line(lost, 'Objectives')!, line(lost, 'Battle tactics')!];
    expect(o.score![0] + t.score![0]).toBe(lost.state.players[0].vp);
    expect(o.score![1] + t.score![1]).toBe(lost.state.players[1].vp);
  });

  it('says by how much the player lost, and the other side the same as a win', () => {
    const by = lost.state.players[1].vp - lost.state.players[0].vp;
    expect(by).toBeGreaterThan(0);
    expect(gameStory(scenario, lost).headline).toMatch(`You lost by ${by} points`);
    expect(gameStory(scenario, { ...lost, humanPlayer: 1 }).headline).toMatch(
      `You won by ${by} points`,
    );
    const drawn = { ...lost, state: { ...lost.state, winner: 'draw' as const } };
    expect(gameStory(scenario, drawn).headline).toBe('Level on points.');
  });

  it('names where the gap opened, the next tactics and the best units', () => {
    expect(line(lost, 'Objectives')!.text).toMatch(/^From round \d on, you ended your turns/);
    expect(line(lost, 'Battle tactics')!.text).toMatch(/of 6 steps.* Still open: .+ \(.+\)/);
    expect(line(lost, 'The turn that decided it')!.text).toMatch(/^Round \d, their turn/);
    const most = Math.max(
      ...lost.state.unitOrder.map((id) =>
        harms(lost.history)
          .filter((h) => h.by === id && lost.state.units[h.unit]!.owner === 1)
          .reduce((sum, h) => sum + h.amount, 0),
      ),
    );
    expect(line(lost, 'Your best unit')!.text).toContain(`${most} damage`);
    for (const l of gameStory(scenario, lost).lines) expect(l.text).not.toMatch(/undefined|NaN/);
  });

  it('has something to say about a game that ended before a turn was played', () => {
    const s = newSession(engine, 2, 0);
    const over = { ...s, state: { ...s.state, status: 'ended' as const, winner: 1 as const } };
    const story = gameStory(scenario, over);
    expect(story.headline).toBe('You lost.');
    expect(story.lines.map((l) => l.label)).toEqual(['Objectives', 'Battle tactics']);
  });

  it('tells a tactic from an objective by its score line', () => {
    const is = (reason: string) => isTacticLine({ player: 0, vp: 5, reason });
    expect(is('Blazing Onslaught — Affray: Master of Arms')).toBe(true);
    expect(is('Controlled 2 or more objectives (2 held)')).toBe(false);
  });
});
