/**
 * BK6c and on: a daemon-heavy Blades of Khorne list (the Bloodmaster, Herald on Blood Throne,
 * Bloodletters, Bloodcrushers, Flesh Hounds and Skull Cannons) and a Bloodthirster-heavy list
 * (every Bloodthirster and Skarbrand) play whole games against the built-in Sylvaneth and Ogor
 * Mawtribes lists, with the Khorne NPC hook answering first (as the app's NPC does) and every
 * invariant checked, so no daemon ability can leave the game stuck. The games are spread over the
 * CI shards.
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

/**
 * Daemons: the BK6c daemon heroes and units and two Skull Cannons. The Skullmaster is a Legends
 * warscroll, which a matched-play list cannot take, so it is tested in the unit tests alone.
 */
const DAEMONS: ArmyList = {
  ...BASE,
  tacticCards: [...BASE.tacticCards],
  id: 'bk6c-daemons',
  title: 'Blades of Khorne: daemon host',
  formation: 'Murderhost',
  units: [
    { name: 'Bloodmaster, Herald of Khorne', regiment: 0, general: true },
    { name: 'Bloodletters', regiment: 0 },
    { name: 'Bloodletters', regiment: 0 },
    { name: 'Flesh Hounds', regiment: 0 },
    { name: 'Skull Cannon', regiment: 0 },
    { name: 'Herald of Khorne on Blood Throne', regiment: 1 },
    { name: 'Bloodcrushers', regiment: 1 },
    { name: 'Bloodcrushers', regiment: 1 },
    { name: 'Bloodletters (Scourge of Aqshy)', regiment: 1 },
    { name: 'Wrath of Khorne Bloodthirster', regiment: 2 },
    { name: 'Flesh Hounds', regiment: 2 },
    { name: 'Skull Cannon', regiment: 2 },
  ],
};

/** Bloodthirsters: Skarbrand and the three Greater Daemons of Khorne. */
const THIRSTERS: ArmyList = {
  ...BASE,
  tacticCards: [...BASE.tacticCards],
  id: 'bk6c-thirsters',
  title: 'Blades of Khorne: Bloodthirsters',
  formation: 'Murderhost',
  units: [
    { name: 'Skarbrand', regiment: 0, general: true },
    { name: 'Bloodletters', regiment: 0 },
    { name: 'Wrath of Khorne Bloodthirster', regiment: 1 },
    { name: 'Bloodletters', regiment: 1 },
    { name: 'Bloodthirster of Unfettered Fury', regiment: 2 },
    { name: 'Bloodthirster of Insensate Rage', regiment: 3 },
  ],
};

const LISTS = [DAEMONS, THIRSTERS];

const MATCHUPS: [ArmyList, ArmyList][] = [
  [DAEMONS, SYLVANETH_LORDS_OF_THE_CLAN],
  [OGOR_MAWTRIBES_LVO_2026, DAEMONS],
  [THIRSTERS, OGOR_MAWTRIBES_LVO_2026],
  [SYLVANETH_LORDS_OF_THE_CLAN, THIRSTERS],
];

describe('Blades of Khorne daemons and Bloodthirsters play whole games', () => {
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
      let state = engine.newGame(760 + i, { deploy: true });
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
