/**
 * DT8: the NPC plays Disciples of Tzeentch. The owner's list (Malevolent Schemers) plays a whole
 * game against each other faction's built-in list, in the seat the DT3 games leave to the other
 * army, with every pack hook answering first (as the app's NPC does) and every invariant checked.
 * The Tzeentch hook masks the Fatemaster at deployment (I573) and uses the army's own rules in
 * every game; none of its choices can leave the game stuck. The games are spread over the CI
 * shards.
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
import type { PlayerId } from '../../src/engine/types.js';
import {
  DISCIPLES_OF_TZEENTCH_NPC,
  TZEENTCH_PACK_ID,
  type TzeentchState,
} from '../../src/rules/factions/disciplesOfTzeentch.js';
import { InvariantChecker } from './invariants.js';

const [SHARD, SHARDS] = (process.env.SIM_SHARD ?? '1/1').split('/').map(Number) as [number, number];
const MAX_STEPS = 20_000;
const FATEMASTER = 'Fatemaster';

/**
 * Plays a game to the end with the pack hooks first, checking every invariant; counts the
 * Tzeentch hook's answers and notes whether the Fatemaster was masked after deployment.
 */
function playToEnd(lists: [ArmyList, ArmyList], seed: number, seat: PlayerId) {
  const engine = createEngine(createScenario(lists));
  const checker = new InvariantChecker(engine);
  let state = engine.newGame(seed, { deploy: true });
  let turn = '';
  let answers = 0;
  let fatemasterMasked = false;
  for (let step = 0; engine.decision(state); step++) {
    const now = `${state.round}:${state.turnIndex}`;
    checker.check(state, now !== turn);
    turn = now;
    if (DISCIPLES_OF_TZEENTCH_NPC.chooseAction(engine, state, seat)) answers++;
    state = engine.apply(state, packOrFallback(engine, state, chooseAction)).state;
    const masked = (state.players[seat].ext?.[TZEENTCH_PACK_ID] as TzeentchState | undefined)
      ?.masked;
    if (masked?.some((id) => state.units[id]?.name.startsWith(FATEMASTER))) {
      fatemasterMasked = true;
    }
    if (step > MAX_STEPS) throw new Error('game did not end');
  }
  checker.check(state, true);
  return { state, answers, fatemasterMasked };
}

const DT = DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS;
const DT8_MATCHUPS: [ArmyList, ArmyList][] = [
  [SYLVANETH_LORDS_OF_THE_CLAN, DT],
  [DT, SERAPHON_RAPTADON_HUNTERS],
  [DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD, DT],
  [DT, CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS],
  [OGOR_MAWTRIBES_LVO_2026, DT],
  [DT, BLADES_OF_KHORNE_KHORNATE_LEGION],
];

describe('The NPC plays Disciples of Tzeentch (DT8)', () => {
  DT8_MATCHUPS.forEach((lists, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(`${lists[0].title} against ${lists[1].title}`, () => {
      const seat: PlayerId = lists[0] === DT ? 0 : 1;
      const { state, answers, fatemasterMasked } = playToEnd(lists, 61 + i, seat);
      expect(state.status).toBe('ended');
      expect(state.round).toBeGreaterThanOrEqual(5);
      expect(fatemasterMasked).toBe(true);
      expect(answers).toBeGreaterThan(5);
    });
  });
});
