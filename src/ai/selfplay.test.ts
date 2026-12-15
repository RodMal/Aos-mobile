import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { createEngine, createScenario } from '../engine/index.js';
import { chooseAction } from './baseline.js';
import { playMatch } from './selfplay.js';

const engine = createEngine(
  createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]),
);

describe('playMatch', () => {
  it('baseline vs baseline on seed 1 is the game game-hashes plays', () => {
    let state = engine.newGame(1);
    let steps = 0;
    while (engine.decision(state)) {
      state = engine.apply(state, chooseAction(engine, state)).state;
      steps++;
    }
    const r = playMatch(engine, 1, ['baseline', 'baseline']);
    expect(JSON.stringify(r.finalState)).toBe(JSON.stringify(state));
    expect(r.steps).toBe(steps);
    expect(r.truncated).toBe(false);
    expect([r.sides[0].vp, r.sides[1].vp]).toEqual([state.players[0].vp, state.players[1].vp]);
    expect(r.sides[0].decisions + r.sides[1].decisions).toBe(steps);
  }, 20_000); // two whole games; the sim suite (tests/sim) holds the speed budget

  it('records timings only with a clock, and repeats exactly', () => {
    let t = 0;
    const timed = playMatch(engine, 2, ['baseline', 'baseline'], { now: () => (t += 1) });
    const plain = playMatch(engine, 2, ['baseline', 'baseline']);
    expect(plain.sides[0].decisionMs).toEqual([]);
    expect(timed.sides[0].decisionMs.length).toBe(timed.sides[0].decisions);
    expect(timed.sides[0].turnMs.length).toBeGreaterThan(0);
    expect(timed.winner).toBe(plain.winner);
    expect(JSON.stringify(timed.finalState)).toBe(JSON.stringify(plain.finalState));
  }, 20_000); // two whole games

  it('plays a deploy-mode game when { deploy: true } is passed', () => {
    const quick = playMatch(engine, 4, ['baseline', 'baseline']);
    const deployed = playMatch(engine, 4, ['baseline', 'baseline'], { deploy: true });
    expect(deployed.truncated).toBe(false);
    expect(deployed.finalState.status).toBe('ended');
    // Deploy mode runs the deployment decisions first (at least 20 extra decisions).
    expect(deployed.steps).not.toBe(quick.steps);
    expect(deployed.finalState.deploymentFinishedFirst).not.toBeUndefined();
  }, 20_000); // two whole games; the sim suite (tests/sim) holds the speed budget
});
