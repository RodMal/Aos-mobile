/**
 * BK6e and on: Blades of Khorne lists with the named characters a matched-play list can take
 * (Karanak, Skulltaker and the Claws of Karanak) play whole games against the built-in Sylvaneth
 * and Ogor Mawtribes lists, with the Khorne NPC hook answering first (as the app's NPC does) and
 * every invariant checked, so no named character's ability can leave the game stuck. The Legends
 * warscrolls (Valkia, Skarr Bloodwrath, Khorgos Khul, Khul Ascended, Scyla Anfingrimm and the
 * named warbands) cannot be in a legal list: the unit tests cover them. The games are spread over
 * the CI shards. BK7 adds the hunt with the other prayer lore, Blood Blessings of Khorne, so that
 * the NPC's Priests chant every prayer of both lores; BK7b adds the hunt with the manifestation
 * lore Judgements of Khorne, whose summons the Priests chant.
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../src/ai/baseline.js';
import {
  OGOR_MAWTRIBES_LVO_2026,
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
  faction: 'blades-of-khorne',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  factionTerrain: 'Skull Altar',
} as const;

/** The hunt: Karanak with its Flesh Hounds and Claws, Skulltaker and two Slaughterpriests. */
const HUNT: ArmyList = {
  ...BASE,
  tacticCards: [...BASE.tacticCards],
  id: 'bk6e-hunt',
  title: 'Blades of Khorne: the hunt',
  formation: 'Bloodbound Warhorde',
  prayerLore: 'Proclamations of Murder',
  units: [
    { name: 'Slaughterpriest', regiment: 0, general: true },
    { name: 'Blood Warriors', regiment: 0 },
    { name: 'Bloodreavers', regiment: 0 },
    { name: 'Karanak', regiment: 1 },
    { name: 'Claws of Karanak', regiment: 1 },
    { name: 'Flesh Hounds', regiment: 1 },
    { name: 'Flesh Hounds', regiment: 1 },
    { name: 'Skulltaker', regiment: 2 },
    { name: 'Bloodletters', regiment: 2 },
    { name: 'Bloodletters', regiment: 2 },
    { name: 'Slaughterpriest', regiment: 3 },
    { name: 'Wrathmongers', regiment: 3 },
  ],
};

/** The hunt with Blood Blessings of Khorne instead of Proclamations of Murder (BK7). */
const BLESSED_HUNT: ArmyList = {
  ...HUNT,
  units: [...HUNT.units],
  id: 'bk7-blessed-hunt',
  title: 'Blades of Khorne: the blessed hunt',
  prayerLore: 'Blood Blessings of Khorne',
};

/**
 * The hunt with the manifestation lore Judgements of Khorne beside Proclamations of Murder (BK7b),
 * so that its Priests chant the Bleeding Icon, the Hexgorger Skulls and the Wrath-axe.
 */
const JUDGED_HUNT: ArmyList = {
  ...HUNT,
  units: [...HUNT.units],
  id: 'bk7b-judged-hunt',
  title: 'Blades of Khorne: the judged hunt',
  manifestationLore: 'Judgements of Khorne',
};

const LISTS = [HUNT, BLESSED_HUNT, JUDGED_HUNT];

const MATCHUPS: [ArmyList, ArmyList][] = [
  [HUNT, SYLVANETH_LORDS_OF_THE_CLAN],
  [OGOR_MAWTRIBES_LVO_2026, HUNT],
  [BLESSED_HUNT, SYLVANETH_LORDS_OF_THE_CLAN],
  [OGOR_MAWTRIBES_LVO_2026, BLESSED_HUNT],
  [JUDGED_HUNT, SYLVANETH_LORDS_OF_THE_CLAN],
  [OGOR_MAWTRIBES_LVO_2026, JUDGED_HUNT],
];

describe('Blades of Khorne named characters play whole games', () => {
  it.each(LISTS)('$title is legal at 2000 points with no Regiment of Renown', (list) => {
    const check = checkList(list);
    expect(check.problems).toEqual([]);
    expect(check.legal).toBe(true);
    expect(check.points).toBeLessThanOrEqual(2000);
    expect(list.units.every((u) => u.regiment >= 0)).toBe(true);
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
