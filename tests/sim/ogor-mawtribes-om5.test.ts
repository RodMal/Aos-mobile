/**
 * OM5: an Ogor Mawtribes list carrying every OM5 enhancement plays a whole game in each battle
 * formation, with the Ogor NPC hook answering first (as the app's NPC does) and every invariant
 * checked, so no formation ability or enhancement can leave the game stuck. The games are spread
 * over the CI shards.
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../src/ai/baseline.js';
import {
  DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  SERAPHON_RAPTADON_HUNTERS,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from '../../src/data/lists.js';
import { packOrFallback } from '../../src/engine/extensions.js';
import { createEngine, createScenario } from '../../src/engine/index.js';
import { InvariantChecker } from './invariants.js';

const [SHARD, SHARDS] = (process.env.SIM_SHARD ?? '1/1').split('/').map(Number) as [number, number];
const MAX_STEPS = 20_000;

const listFor = (formation: string): ArmyList => ({
  id: `ogor-om5-${formation}`,
  title: `Ogor Mawtribes: ${formation}`,
  faction: 'ogor-mawtribes',
  formation,
  spellLore: 'Lore of Gut Magic',
  prayerLore: 'Lore of the Everwinter',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    {
      name: 'Butcher',
      regiment: 0,
      general: true,
      enhancements: ['Leave Not a Morsel', 'Key to the Larder'],
    },
    { name: 'Gluttons', regiment: 0, reinforced: true },
    { name: 'Gluttons', regiment: 0 },
    { name: 'Tyrant', regiment: 1, enhancements: ['Dreaded Far and Wide', 'Trophy Rack'] },
    { name: 'Ironguts', regiment: 1 },
    {
      name: 'Huskard on Thundertusk',
      regiment: 2,
      enhancements: ['The Crusherguts', 'Rusty Grater', 'Grumpy Alpha'],
    },
    { name: 'Stonehorn Beastriders', regiment: 2, enhancements: ['Horn Toss'] },
    { name: 'Thundertusk Beastriders', regiment: 2, enhancements: ['Mantle of Entrails'] },
    {
      name: 'Huskard on Stonehorn',
      regiment: 3,
      enhancements: ['A Choice Cut', 'Carvalox Hide', 'Extremely Obstinate'],
    },
    { name: 'Gluttons', regiment: 3 },
  ],
  factionTerrain: 'Mawpit',
});

const MATCHUPS: [ArmyList, ArmyList][] = [
  [listFor('Hunger-Filled Tribe'), SERAPHON_RAPTADON_HUNTERS],
  [SYLVANETH_LORDS_OF_THE_CLAN, listFor('Vanguard of the Mawpath')],
  [listFor('Hinterland Hunters'), DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD],
  [SERAPHON_RAPTADON_HUNTERS, listFor('Maw-Cult Fanatics')],
];

describe('Ogor Mawtribes OM5 formations and enhancements play whole games', () => {
  MATCHUPS.forEach((lists, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(`${lists[0].title} against ${lists[1].title}`, () => {
      const engine = createEngine(createScenario(lists));
      const checker = new InvariantChecker(engine);
      let state = engine.newGame(100 + i, { deploy: true });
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
