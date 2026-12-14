/**
 * CS3: the Cities of Sigmar list plays a whole game (five rounds) against each other list,
 * with the baseline NPC on both sides and every invariant checked. Cities of Sigmar takes
 * each side in turn. The matchups are spread over the CI shards.
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../src/ai/baseline.js';
import {
  CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS,
  DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  SERAPHON_SUNCLAW_KROAK,
  SERAPHON_SUNCLAW_STARHOST,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from '../../src/data/lists.js';
import { createEngine, createScenario } from '../../src/engine/index.js';
import { InvariantChecker } from './invariants.js';

const [SHARD, SHARDS] = (process.env.SIM_SHARD ?? '1/1').split('/').map(Number) as [number, number];
const MAX_STEPS = 20_000;
const COS = CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS;

const MATCHUPS: [ArmyList, ArmyList][] = [
  [COS, SYLVANETH_LORDS_OF_THE_CLAN],
  [SERAPHON_SUNCLAW_STARHOST, COS],
  [COS, SERAPHON_SUNCLAW_KROAK],
  [DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD, COS],
];

describe('Cities of Sigmar plays each other list (CS3)', () => {
  MATCHUPS.forEach((lists, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(`${lists[0].title} against ${lists[1].title}`, () => {
      const engine = createEngine(createScenario(lists));
      const checker = new InvariantChecker(engine);
      let state = engine.newGame(31 + i, { deploy: true });
      let turn = '';
      for (let step = 0; engine.decision(state); step++) {
        const now = `${state.round}:${state.turnIndex}`;
        checker.check(state, now !== turn);
        turn = now;
        state = engine.apply(state, chooseAction(engine, state)).state;
        if (step > MAX_STEPS) throw new Error('game did not end');
      }
      checker.check(state, true);
      expect(state.status).toBe('ended');
      expect(state.round).toBeGreaterThanOrEqual(5);
    });
  });
});
