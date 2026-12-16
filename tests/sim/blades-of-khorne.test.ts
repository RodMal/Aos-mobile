/**
 * BK3: the owner's Blades of Khorne list (Khornate Legion) plays a whole game (five rounds)
 * against each other faction's built-in list, taking each side in turn.
 *
 * BK4: a Blades of Khorne list plays whole games against the built-in Sylvaneth and Ogor
 * Mawtribes lists.
 *
 * Both with the Khorne NPC hook answering first (as the app's NPC does) and every invariant
 * checked, so no Blood Tithe or Skull Altar ability can leave the game stuck. The games are
 * spread over the CI shards.
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../src/ai/baseline.js';
import {
  BLADES_OF_KHORNE_KHORNATE_LEGION,
  CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS,
  DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  OGOR_MAWTRIBES_LVO_2026,
  SERAPHON_RAPTADON_HUNTERS,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from '../../src/data/lists.js';
import { packOrFallback } from '../../src/engine/extensions.js';
import { createEngine, createScenario } from '../../src/engine/index.js';
import type { PlayerId } from '../../src/engine/types.js';
import { checkList } from '../../src/rules/army/legality.js';
import { KHORNE_PACK_ID, type KhorneState } from '../../src/rules/factions/bladesOfKhorne.js';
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

const BK = BLADES_OF_KHORNE_KHORNATE_LEGION;
const BK3_MATCHUPS: [ArmyList, ArmyList][] = [
  [BK, SYLVANETH_LORDS_OF_THE_CLAN],
  [SERAPHON_RAPTADON_HUNTERS, BK],
  [BK, DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD],
  [CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS, BK],
  [BK, OGOR_MAWTRIBES_LVO_2026],
];

describe("The owner's Blades of Khorne list plays each other faction (BK3)", () => {
  BK3_MATCHUPS.forEach((lists, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(`${lists[0].title} against ${lists[1].title}`, () => {
      const state = playToEnd(lists, 41 + i);
      expect(state.status).toBe('ended');
      expect(state.round).toBeGreaterThanOrEqual(5);
    });
  });
});

/** A legal 2000-point Blades of Khorne list with the Skull Altar (no Regiment of Renown). */
const KHORNE: ArmyList = {
  id: 'bk4-sim',
  title: 'Blades of Khorne: BK4 test host',
  faction: 'blades-of-khorne',
  formation: 'Murderhost',
  prayerLore: 'Blood Blessings of Khorne',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Wrath of Khorne Bloodthirster', regiment: 0, general: true },
    { name: 'Bloodletters', regiment: 0 },
    { name: 'Bloodletters', regiment: 0 },
    { name: 'Khorgorath', regiment: 0 },
    { name: 'Slaughterpriest', regiment: 1 },
    { name: 'Blood Warriors', regiment: 1 },
    { name: 'Blood Warriors', regiment: 1 },
    { name: 'Bloodreavers', regiment: 1 },
    { name: 'Mighty Lord of Khorne', regiment: 2 },
    { name: 'Mighty Skullcrushers', regiment: 2 },
    { name: 'Wrathmongers', regiment: 2 },
    { name: 'Bloodreavers', regiment: 2 },
  ],
  factionTerrain: 'Skull Altar',
};

const MATCHUPS: [ArmyList, ArmyList][] = [
  [KHORNE, SYLVANETH_LORDS_OF_THE_CLAN],
  [OGOR_MAWTRIBES_LVO_2026, KHORNE],
  [SYLVANETH_LORDS_OF_THE_CLAN, KHORNE],
  [KHORNE, OGOR_MAWTRIBES_LVO_2026],
];

describe('Blades of Khorne BK4 abilities play whole games', () => {
  it('the test list is legal at 2000 points (no Regiment of Renown: every unit is in a regiment)', () => {
    const check = checkList(KHORNE);
    expect(check.problems).toEqual([]);
    expect(check.legal).toBe(true);
    expect(check.points).toBeLessThanOrEqual(2000);
    expect(KHORNE.units.every((u) => u.regiment >= 0)).toBe(true);
  });

  MATCHUPS.forEach((lists, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(`${lists[0].title} against ${lists[1].title}`, () => {
      const state = playToEnd(lists, 700 + i);
      expect(state.status).toBe('ended');
      // The Khorne army earned blood tithe and unlocked Blood Tithe abilities with it.
      const khorne: PlayerId = lists[0] === KHORNE ? 0 : 1;
      const st = state.players[khorne].ext?.[KHORNE_PACK_ID] as KhorneState | undefined;
      expect(st?.unlocked?.length ?? 0).toBeGreaterThan(0);
    });
  });
});
