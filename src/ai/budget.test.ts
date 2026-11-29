import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { createEngine, createScenario } from '../engine/index.js';
import { startGame } from '../engine/test-helpers.js';
import { DECISION_NODES, TURN_NODES, createTurnBudget } from './budget.js';
import { chooseNpcWithBudget, loadChampion } from './index.js';

const engine = createEngine(
  createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]),
);

describe('turn budget', () => {
  it('caps a decision and the whole turn, and resets on a new turn', () => {
    const s = startGame(engine, 1);
    const b = createTurnBudget(50, 120);
    const a = b.begin(s);
    expect(a.cap).toBe(50);
    a.used = 50;
    b.end(s, a);
    const c = b.begin(s);
    expect(c.cap).toBe(50);
    c.used = 50;
    b.end(s, c);
    expect(b.begin(s).cap).toBe(20);
    expect(b.remaining(s)).toBe(20);
    const next = { ...s, round: s.round + 1 };
    expect(b.begin(next).cap).toBe(50);
  });

  it('is sized for the phone: 50 steps a decision, 800 a turn', () => {
    expect(DECISION_NODES).toBe(50);
    expect(TURN_NODES).toBe(800);
  });

  it('never lets a decision exceed its cap and reports the steps spent', () => {
    const config = {
      ...loadChampion(),
      features: { targets: true, fightOrder: true, charges: true },
      priors: { ...loadChampion().priors, nodes: 1000 },
    };
    const turn = createTurnBudget(7, 20);
    let s = startGame(engine, 2);
    for (let i = 0; i < 400 && engine.decision(s); i++) {
      const { action, nodes } = chooseNpcWithBudget(engine, s, config, turn);
      expect(nodes).toBeLessThanOrEqual(7);
      s = engine.apply(s, action).state;
    }
  }, 30_000);
});
