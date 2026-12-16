/**
 * DT3: the owner's Disciples of Tzeentch list (Malevolent Schemers) plays a whole game (five
 * rounds) against each other faction's built-in list, taking each side in turn, with the other
 * factions' NPC hooks answering first (as the app's NPC does) and every invariant checked. The
 * faction's abilities come in DT4 to DT7; until then its units play with their warscrolls'
 * weapons only. The games are spread over the CI shards.
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../src/ai/baseline.js';
import {
  BLADES_OF_KHORNE_KHORNATE_LEGION,
  CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS,
  DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
  OGOR_MAWTRIBES_LVO_2026,
  SERAPHON_RAPTADON_HUNTERS,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from '../../src/data/lists.js';
import { packOrFallback } from '../../src/engine/extensions.js';
import { createEngine, createScenario } from '../../src/engine/index.js';
import { InvariantChecker } from './invariants.js';

const [SHARD, SHARDS] = (process.env.SIM_SHARD ?? '1/1').split('/').map(Number) as [number, number];
const MAX_STEPS = 20_000;

/** Plays a game to the end with the pack hooks first, checking every invariant. */
function playToEnd(lists: [ArmyList, ArmyList], seed: number) {
  const engine = createEngine(createScenario(lists));
  const checker = new InvariantChecker(engine);
  let state = engine.newGame(seed, { deploy: true });
  let turn = '';
  for (let step = 0; engine.decision(state); step++) {
    const now = `${state.round}:${state.turnIndex}`;
    checker.check(state, now !== turn);
    turn = now;
    state = engine.apply(state, packOrFallback(engine, state, chooseAction)).state;
    if (step > MAX_STEPS) throw new Error('game did not end');
  }
  checker.check(state, true);
  return state;
}

const DT = DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS;
const DT3_MATCHUPS: [ArmyList, ArmyList][] = [
  [DT, SYLVANETH_LORDS_OF_THE_CLAN],
  [SERAPHON_RAPTADON_HUNTERS, DT],
  [DT, DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD],
  [CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS, DT],
  [DT, OGOR_MAWTRIBES_LVO_2026],
  [BLADES_OF_KHORNE_KHORNATE_LEGION, DT],
];

describe("The owner's Disciples of Tzeentch list plays each other faction (DT3)", () => {
  DT3_MATCHUPS.forEach((lists, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(`${lists[0].title} against ${lists[1].title}`, () => {
      const state = playToEnd(lists, 41 + i);
      expect(state.status).toBe('ended');
      expect(state.round).toBeGreaterThanOrEqual(5);
    });
  });
});
