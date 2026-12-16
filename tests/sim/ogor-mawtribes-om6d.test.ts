/**
 * OM6d: Beastclaw-heavy Ogor Mawtribes lists (every OM6d warscroll ability) play whole games,
 * with the Ogor NPC hook answering first (as the app's NPC does) and every invariant checked, so
 * no Beastclaw ability can leave the game stuck. The games are spread over the CI shards.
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

/** Frostlord on Stonehorn, Huskard on Thundertusk, an Icebrow Hunter with Frost Sabres, a Mantrapper. */
const BEASTCLAW_A: ArmyList = {
  id: 'test-ogor-beastclaw-a',
  title: 'Ogor Mawtribes: Beastclaw (Stonehorn)',
  faction: 'ogor-mawtribes',
  formation: 'Hinterland Hunters',
  spellLore: 'Lore of Gut Magic',
  prayerLore: 'Lore of the Everwinter',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Frostlord on Stonehorn', regiment: 0, general: true },
    { name: 'Stonehorn Beastriders', regiment: 0 },
    { name: 'Mournfang Pack', regiment: 0 },
    { name: 'Huskard on Thundertusk', regiment: 1 },
    { name: 'Thundertusk Beastriders', regiment: 1 },
    { name: 'Icefall Yhetees', regiment: 1 },
    { name: 'Icebrow Hunter', regiment: 2 },
    { name: 'Frost Sabres', regiment: 2 },
    { name: 'Frost Sabres', regiment: 2 },
    { name: 'Mantrapper', regiment: 3 },
    { name: 'Frost Sabres', regiment: 3 },
  ],
};

/** Both Frostlords on Thundertusk, a Huskard on Stonehorn, Yhetees and a Mantrapper. */
const BEASTCLAW_B: ArmyList = {
  id: 'test-ogor-beastclaw-b',
  title: 'Ogor Mawtribes: Beastclaw (Thundertusk)',
  faction: 'ogor-mawtribes',
  formation: 'Hunger-Filled Tribe',
  spellLore: 'Lore of Gut Magic',
  prayerLore: 'Lore of the Everwinter',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Frostlord on Thundertusk', regiment: 0, general: true },
    { name: 'Thundertusk Beastriders', regiment: 0 },
    { name: 'Icefall Yhetees', regiment: 0 },
    { name: 'Frostlord on Thundertusk (Scourge of Aqshy)', regiment: 1 },
    { name: 'Mournfang Pack', regiment: 1 },
    { name: 'Huskard on Stonehorn', regiment: 2 },
    { name: 'Stonehorn Beastriders', regiment: 2 },
    { name: 'Mantrapper', regiment: 3 },
    { name: 'Icefall Yhetees', regiment: 3 },
  ],
};

const MATCHUPS: [ArmyList, ArmyList][] = [
  [BEASTCLAW_A, SERAPHON_RAPTADON_HUNTERS],
  [SYLVANETH_LORDS_OF_THE_CLAN, BEASTCLAW_B],
  [BEASTCLAW_B, SERAPHON_RAPTADON_HUNTERS],
  [SYLVANETH_LORDS_OF_THE_CLAN, BEASTCLAW_A],
];

describe('Ogor Mawtribes OM6d warscrolls play whole games', () => {
  it('the Beastclaw lists are legal at 2000 points', () => {
    for (const list of [BEASTCLAW_A, BEASTCLAW_B]) {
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
      let state = engine.newGame(400 + i, { deploy: true });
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
