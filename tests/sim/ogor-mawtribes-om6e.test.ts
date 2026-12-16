/**
 * OM6e: Ogor Mawtribes lists from the 2026 range and the named characters (Kragnos, Morga, Grell,
 * the Tyrant on Glutthorn, Maulbeasts, the Bloodpelt Hunter) play whole games, with the Ogor NPC
 * hook answering first (as the app's NPC does) and every invariant checked, so no OM6e ability
 * can leave the game stuck. Gorlok Blackpowder and the Hrothgorn Mantrapper are Legends, so a
 * third list that is legal but for them plays too. The games are spread over the CI shards.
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

const BASE: Omit<ArmyList, 'id' | 'title' | 'units'> = {
  faction: 'ogor-mawtribes',
  formation: 'Hunger-Filled Tribe',
  spellLore: 'Lore of Gut Magic',
  prayerLore: 'Lore of the Everwinter',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
};

/** Kragnos and Morga, Grell Firefist, the Bloodpelt Hunter and both Maulbeast units. */
const NAMED: ArmyList = {
  ...BASE,
  id: 'test-ogor-named',
  title: 'Ogor Mawtribes: Kragnos and Morga',
  units: [
    { name: 'Kragnos, the End of Empires', regiment: 0, general: true },
    { name: 'Maulbeast Cavalry', regiment: 0 },
    { name: 'Morga the Mighty, Overtyrant', regiment: 1 },
    { name: 'Maulbeast Raiders', regiment: 1 },
    { name: 'Grell Firefist', regiment: 2 },
    { name: 'Gnoblars', regiment: 2 },
    { name: 'Bloodpelt Hunter', regiment: 3 },
    { name: 'Frost Sabres', regiment: 3 },
  ],
};

/** The Tyrant on Glutthorn with Maulbeasts, Grell Firefist and the Bloodpelt Hunter. */
const GLUTTHORN: ArmyList = {
  ...BASE,
  id: 'test-ogor-glutthorn',
  title: 'Ogor Mawtribes: Tyrant on Glutthorn',
  units: [
    { name: 'Tyrant on Glutthorn', regiment: 0, general: true },
    { name: 'Maulbeast Cavalry', regiment: 0 },
    { name: 'Ironguts', regiment: 0 },
    { name: 'Grell Firefist', regiment: 1 },
    { name: 'Gnoblars', regiment: 1 },
    { name: 'Bloodpelt Hunter', regiment: 2 },
    { name: 'Maulbeast Raiders', regiment: 2 },
    { name: 'Frostlord on Stonehorn', regiment: 3 },
    { name: 'Frost Sabres', regiment: 3 },
    { name: 'Frost Sabres', regiment: 3 },
  ],
};

/** Gorlok Blackpowder and the Hrothgorn Mantrapper (Legends), with Morga and the Glutthorn. */
const LEGENDS: ArmyList = {
  ...BASE,
  id: 'test-ogor-legends',
  title: 'Ogor Mawtribes: Gorlok and Hrothgorn',
  units: [
    { name: 'Tyrant on Glutthorn', regiment: 0, general: true },
    { name: 'Maulbeast Cavalry', regiment: 0 },
    { name: 'Gnoblars', regiment: 0 },
    { name: 'Gorlok Blackpowder', regiment: 1 },
    { name: 'Hrothgorn Mantrapper', regiment: 2 },
    { name: 'Morga the Mighty, Overtyrant', regiment: 3 },
    { name: 'Ironguts', regiment: 3 },
    { name: 'Maulbeast Raiders', regiment: 3 },
  ],
};

const MATCHUPS: [ArmyList, ArmyList][] = [
  [NAMED, SERAPHON_RAPTADON_HUNTERS],
  [SYLVANETH_LORDS_OF_THE_CLAN, NAMED],
  [GLUTTHORN, SYLVANETH_LORDS_OF_THE_CLAN],
  [SERAPHON_RAPTADON_HUNTERS, LEGENDS],
];

describe('Ogor Mawtribes OM6e warscrolls play whole games', () => {
  it('the 2026-range lists are legal at 2000 points (no Regiment of Renown: every unit is in a regiment)', () => {
    for (const list of [NAMED, GLUTTHORN]) {
      const check = checkList(list);
      expect(check.problems).toEqual([]);
      expect(check.legal).toBe(true);
      expect(check.points).toBeLessThanOrEqual(2000);
      expect(list.units.every((u) => u.regiment >= 0)).toBe(true);
    }
    // The Legends list is legal but for its two Legends heroes.
    const legends = checkList(LEGENDS);
    expect(legends.points).toBeLessThanOrEqual(2000);
    expect(legends.problems.map((p) => p.message)).toEqual([
      "Gorlok Blackpowder can't be taken in a list.",
      "Hrothgorn Mantrapper can't be taken in a list.",
    ]);
  });

  MATCHUPS.forEach((lists, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(`${lists[0].title} against ${lists[1].title}`, () => {
      const engine = createEngine(createScenario(lists));
      const checker = new InvariantChecker(engine);
      let state = engine.newGame(600 + i, { deploy: true });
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
