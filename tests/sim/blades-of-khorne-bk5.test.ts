/**
 * BK5 and on: Blades of Khorne lists with each battle formation and every heroic trait, artefact
 * and Brazen Mutation (and the Bloodbound heroes and units of BK6 and BK6b) play whole games
 * against the built-in Sylvaneth and Ogor Mawtribes lists, with the Khorne NPC hook answering
 * first (as the app's NPC does) and every invariant checked, so no new ability can leave the game
 * stuck. The games are spread over the CI shards.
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
  prayerLore: 'Blood Blessings of Khorne',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  factionTerrain: 'Skull Altar',
} as const;

/** Brass Stampede: Magical Scorn, Ar'gath, the King of Blades and Scorpion Tails. */
const STAMPEDE: ArmyList = {
  ...BASE,
  tacticCards: [...BASE.tacticCards],
  id: 'bk5-stampede',
  title: 'Blades of Khorne: Brass Stampede',
  formation: 'Brass Stampede',
  units: [
    {
      name: 'Mighty Lord of Khorne',
      regiment: 0,
      general: true,
      enhancements: ['Magical Scorn', "Ar'gath, the King of Blades"],
    },
    { name: 'Mighty Skullcrushers', regiment: 0, enhancements: ['Scorpion Tails'] },
    { name: 'Mighty Skullcrushers', regiment: 0 },
    { name: 'Blood Warriors', regiment: 0 },
    { name: 'Wrath of Khorne Bloodthirster', regiment: 1 },
    { name: 'Bloodcrushers', regiment: 1 },
    { name: 'Bloodcrushers', regiment: 1 },
    { name: 'Flesh Hounds', regiment: 1 },
    { name: 'Skullgrinder', regiment: 2 },
    { name: 'Bloodreavers', regiment: 2 },
    { name: 'Bloodreavers', regiment: 2 },
    { name: 'Khorgorath', regiment: 2 },
  ],
};

/** Khornate Legion: Skull Collector, Butcher's Blade and Brass Flesh. */
const LEGION: ArmyList = {
  ...BASE,
  tacticCards: [...BASE.tacticCards],
  id: 'bk5-legion',
  title: 'Blades of Khorne: Khornate Legion',
  formation: 'Khornate Legion',
  units: [
    { name: 'Wrath of Khorne Bloodthirster', regiment: 0, general: true },
    { name: 'Bloodletters', regiment: 0 },
    { name: 'Bloodletters', regiment: 0 },
    { name: 'Flesh Hounds', regiment: 0 },
    { name: 'Bloodcrushers', regiment: 0 },
    {
      name: 'Mighty Lord of Khorne',
      regiment: 1,
      enhancements: ['Skull Collector', "Butcher's Blade"],
    },
    { name: 'Blood Warriors', regiment: 1, enhancements: ['Brass Flesh'] },
    { name: 'Bloodreavers', regiment: 1 },
    { name: 'Skullreapers', regiment: 1 },
    { name: 'Slaughterpriest', regiment: 2 },
    { name: 'Wrathmongers', regiment: 2 },
    { name: 'Bloodreavers', regiment: 2 },
  ],
};

/** Murderhost: Frenzied Taskmaster, Collar of Contempt, Blade-Limbs and a Realmgore Ritualist. */
const MURDERHOST: ArmyList = {
  ...BASE,
  tacticCards: [...BASE.tacticCards],
  id: 'bk5-murderhost',
  title: 'Blades of Khorne: Murderhost',
  formation: 'Murderhost',
  units: [
    { name: 'Wrath of Khorne Bloodthirster', regiment: 0, general: true },
    { name: 'Bloodletters', regiment: 0 },
    { name: 'Bloodletters', regiment: 0 },
    { name: 'Flesh Hounds', regiment: 0 },
    { name: 'Bloodcrushers', regiment: 0 },
    { name: 'Skullgrinder', regiment: 1, enhancements: ['Frenzied Taskmaster'] },
    { name: 'Blood Warriors', regiment: 1 },
    { name: 'Bloodreavers', regiment: 1, enhancements: ['Blade-Limbs'] },
    { name: 'Bloodsecrator', regiment: 2, enhancements: ['Collar of Contempt'] },
    { name: 'Blood Warriors', regiment: 2 },
    { name: 'Bloodreavers', regiment: 2 },
    { name: 'Realmgore Ritualist', regiment: 3 },
  ],
};

/** Bloodbound Warhorde: Bloodbound heroes and units. */
const WARHORDE: ArmyList = {
  ...BASE,
  tacticCards: [...BASE.tacticCards],
  id: 'bk5-warhorde',
  title: 'Blades of Khorne: Bloodbound Warhorde',
  formation: 'Bloodbound Warhorde',
  units: [
    { name: 'Mighty Lord of Khorne', regiment: 0, general: true },
    { name: 'Blood Warriors', regiment: 0 },
    { name: 'Blood Warriors', regiment: 0 },
    { name: 'Skullreapers', regiment: 0 },
    { name: 'Wrathmongers', regiment: 0 },
    { name: 'Slaughterpriest', regiment: 1 },
    { name: 'Bloodreavers', regiment: 1 },
    { name: 'Bloodreavers', regiment: 1 },
    { name: 'Khorgorath', regiment: 1 },
    { name: 'Bloodstoker', regiment: 2 },
    { name: 'Mighty Skullcrushers', regiment: 2 },
    { name: 'Deathbringer', regiment: 3 },
    { name: 'Blood Warriors (Scourge of Aqshy)', regiment: 3 },
  ],
};

const LISTS = [STAMPEDE, LEGION, MURDERHOST, WARHORDE];

const MATCHUPS: [ArmyList, ArmyList][] = [
  [STAMPEDE, SYLVANETH_LORDS_OF_THE_CLAN],
  [OGOR_MAWTRIBES_LVO_2026, LEGION],
  [MURDERHOST, OGOR_MAWTRIBES_LVO_2026],
  [SYLVANETH_LORDS_OF_THE_CLAN, WARHORDE],
];

describe('Blades of Khorne formations, enhancements and Bloodbound play whole games', () => {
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
      let state = engine.newGame(750 + i, { deploy: true });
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
