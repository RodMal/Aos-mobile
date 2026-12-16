/**
 * OM6b and OM6c: Ogor Mawtribes lists of Gutbuster heroes, units and war machines (every OM6b
 * and OM6c warscroll ability) play whole games, with the Ogor NPC hook answering first (as the
 * app's NPC does) and every invariant checked, so no warscroll ability can leave the game stuck.
 * The games are spread over the CI shards.
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../src/ai/baseline.js';
import {
  SERAPHON_RAPTADON_HUNTERS,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from '../../src/data/lists.js';
import { packOrFallback } from '../../src/engine/extensions.js';
import { createEngine, createScenario } from '../../src/engine/index.js';
import { checkList } from '../../src/rules/army/legality.js';
import { InvariantChecker } from './invariants.js';

const [SHARD, SHARDS] = (process.env.SIM_SHARD ?? '1/1').split('/').map(Number) as [number, number];
const MAX_STEPS = 20_000;

/** Tyrant, Butcher, Slaughtermaster, Firebelly, the Great Mawpot and the Scraplauncher. */
const GUTBUSTERS_A: ArmyList = {
  id: 'test-ogor-gutbusters-a',
  title: 'Ogor Mawtribes: Gutbusters (heroes)',
  faction: 'ogor-mawtribes',
  formation: 'Hunger-Filled Tribe',
  spellLore: 'Lore of Gut Magic',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Tyrant', regiment: 0, general: true },
    { name: 'Ironguts', regiment: 0 },
    { name: 'Ironblaster', regiment: 0 },
    { name: 'Slaughtermaster', regiment: 1 },
    { name: 'Cleavers', regiment: 1 },
    { name: 'Firebelly', regiment: 2 },
    { name: 'Gnoblars', regiment: 2 },
    { name: 'Gnoblar Scraplauncher', regiment: 2 },
    { name: 'Butcher', regiment: 3 },
    { name: 'Maneaters', regiment: 3 },
  ],
  factionTerrain: 'Great Mawpot',
};

/** The same heroes with the Gutseers and Leadbelchers. */
const GUTBUSTERS_B: ArmyList = {
  id: 'test-ogor-gutbusters-b',
  title: 'Ogor Mawtribes: Gutbusters (Gutseers)',
  faction: 'ogor-mawtribes',
  formation: 'Vanguard of the Mawpath',
  spellLore: 'Lore of Gut Magic',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Tyrant', regiment: 0, general: true },
    { name: 'Ironguts', regiment: 0 },
    { name: 'Leadbelchers', regiment: 0 },
    { name: 'Ironblaster', regiment: 0 },
    { name: 'Slaughtermaster', regiment: 1 },
    { name: 'Cleavers', regiment: 1 },
    { name: 'Gutseers', regiment: 1 },
    { name: 'Butcher', regiment: 2 },
    { name: 'Maneaters', regiment: 2 },
    { name: 'Firebelly', regiment: 3 },
    { name: 'Gnoblars', regiment: 3 },
  ],
  factionTerrain: 'Great Mawpot',
};

const MATCHUPS: [ArmyList, ArmyList][] = [
  [GUTBUSTERS_A, SERAPHON_RAPTADON_HUNTERS],
  [SYLVANETH_LORDS_OF_THE_CLAN, GUTBUSTERS_B],
  [GUTBUSTERS_B, SERAPHON_RAPTADON_HUNTERS],
];

describe('Ogor Mawtribes OM6b and OM6c warscrolls play whole games', () => {
  it('the Gutbuster lists are legal at 2000 points', () => {
    for (const list of [GUTBUSTERS_A, GUTBUSTERS_B]) {
      const check = checkList(list);
      expect(check.problems).toEqual([]);
      expect(check.legal).toBe(true);
      expect(check.points).toBeLessThanOrEqual(2000);
    }
  });

  MATCHUPS.forEach((lists, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(`${lists[0].title} against ${lists[1].title}`, () => {
      const engine = createEngine(createScenario(lists));
      const checker = new InvariantChecker(engine);
      let state = engine.newGame(300 + i, { deploy: true });
      let turn = '';
      for (let step = 0; engine.decision(state); step++) {
        const now = `${state.round}:${state.turnIndex}`;
        checker.check(state, now !== turn);
        turn = now;
        state = engine.apply(state, packOrFallback(engine, state, chooseAction)).state;
        if (step > MAX_STEPS) throw new Error('game did not end');
      }
      checker.check(state, true);
      expect(state.status).toBe('ended');
      expect(state.round).toBeGreaterThanOrEqual(5);
    });
  });
});
