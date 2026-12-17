/**
 * DT6b and DT6c: Disciples of Tzeentch lists with the Arcanite heroes and units (Magisters,
 * Tzaangor Shamans, Ogroid Thaumaturges, Tzaangor Enlightened, Skyfires and Jade Obelisks; the
 * Legends units, the Fatemaster on Disc and Eyes of the Nine, are left to the unit tests) play
 * whole games against other factions' built-in lists, with every invariant checked, so no new
 * ability can leave the game stuck. The games are spread over the CI shards.
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../src/ai/baseline.js';
import {
  BLADES_OF_KHORNE_KHORNATE_LEGION,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from '../../src/data/lists.js';
import { packOrFallback } from '../../src/engine/extensions.js';
import { createEngine, createScenario } from '../../src/engine/index.js';
import { checkList } from '../../src/rules/army/legality.js';
import { InvariantChecker } from './invariants.js';

const [SHARD, SHARDS] = (process.env.SIM_SHARD ?? '1/1').split('/').map(Number) as [number, number];
const MAX_STEPS = 20_000;

const BASE = {
  faction: 'disciples-of-tzeentch',
  spellLore: 'Lore of Fate',
  manifestationLore: 'Manifestations of Tzeentch',
  tacticCards: ['Burning for Vengeance', 'Flanking Firestorm'],
  factionTerrain: 'Argent Shard',
} as const;

/** The Magister on Disc, the Warflock and the Scourge of Aqshy Thaumaturge. */
const WARFLOCK: ArmyList = {
  ...BASE,
  tacticCards: [...BASE.tacticCards],
  id: 'dt6b-warflock',
  title: 'Disciples of Tzeentch: Arcanite Warflock',
  formation: 'Fated Blades',
  units: [
    { name: 'Magister on Disc of Tzeentch', regiment: 0, general: true },
    { name: 'Tzaangor Enlightened', regiment: 0 },
    { name: 'Tzaangor Skyfires', regiment: 0 },
    { name: 'Tzaangor Enlightened on Foot', regiment: 0 },
    { name: 'Tzaangor Shaman', regiment: 1 },
    { name: 'Tzaangors', regiment: 1 },
    { name: 'Jade Obelisk', regiment: 1 },
    { name: 'Ogroid Thaumaturge (Scourge of Aqshy)', regiment: 2 },
    { name: 'Tzaangors', regiment: 2 },
  ],
};

/** The Magister and the Ogroid Thaumaturge. */
const CABAL: ArmyList = {
  ...BASE,
  tacticCards: [...BASE.tacticCards],
  id: 'dt6b-cabal',
  title: 'Disciples of Tzeentch: Arcanite Cabal',
  formation: 'Denizens of the Silver Tower',
  units: [
    { name: 'Magister', regiment: 0, general: true },
    { name: 'Kairic Acolytes', regiment: 0 },
    { name: 'Jade Obelisk', regiment: 0 },
    { name: 'Ogroid Thaumaturge', regiment: 1 },
    { name: 'Tzaangors', regiment: 1 },
    { name: 'Tzaangor Enlightened on Foot', regiment: 1 },
    { name: 'Tzaangor Shaman', regiment: 2 },
    { name: 'Tzaangor Skyfires', regiment: 2 },
    { name: 'Tzaangor Enlightened', regiment: 2 },
  ],
};

const LISTS = [WARFLOCK, CABAL];

const MATCHUPS: [ArmyList, ArmyList][] = [
  [WARFLOCK, SYLVANETH_LORDS_OF_THE_CLAN],
  [BLADES_OF_KHORNE_KHORNATE_LEGION, CABAL],
];

describe('Disciples of Tzeentch Arcanite warscrolls play whole games (DT6b, DT6c)', () => {
  it.each(LISTS)('$title is legal at 2000 points with no Regiment of Renown', (list) => {
    const check = checkList(list);
    expect(check.problems).toEqual([]);
    expect(check.legal).toBe(true);
    expect(check.points).toBeLessThanOrEqual(2000);
  });

  MATCHUPS.forEach((lists, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(`${lists[0].title} against ${lists[1].title}`, () => {
      const engine = createEngine(createScenario(lists));
      const checker = new InvariantChecker(engine);
      let state = engine.newGame(870 + i, { deploy: true });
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
    });
  });
});
