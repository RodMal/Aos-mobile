/**
 * NH3: the Nighthaunt list (Quicksilver Gheists), and three armies of the units it leaves out,
 * play whole games (five rounds) against the other factions' built-in lists, with every pack's NPC
 * hook answering first (as the app's NPC does) and every invariant checked. The games are spread
 * over the CI shards.
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../src/ai/baseline.js';
import {
  BLADES_OF_KHORNE_KHORNATE_LEGION,
  CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS,
  DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
  KHAZALITE_HOLDS_BOATS_AND_HOES,
  NIGHTHAUNT_QUICKSILVER_GHEISTS,
  OGOR_MAWTRIBES_LVO_2026,
  SERAPHON_RAPTADON_HUNTERS,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from '../../src/data/lists.js';
import { packOrFallback } from '../../src/engine/extensions.js';
import { createEngine, createScenario } from '../../src/engine/index.js';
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

const NH = NIGHTHAUNT_QUICKSILVER_GHEISTS;
/** The units the built-in list leaves out, so that the whole faction plays. */
const host = (formation: string, units: string[]): ArmyList => ({
  id: 'nighthaunt-sim',
  title: `Nighthaunt sim: ${units[0]}`,
  faction: 'nighthaunt',
  formation,
  spellLore: 'Lore of the Underworlds',
  manifestationLore: 'Infernal Sorceries',
  tacticCards: ['Siege of Ashes', 'Legend of the Parch'],
  units: units.map((name, i) => ({ name, regiment: 0, ...(i === 0 ? { general: true } : {}) })),
  factionTerrain: 'Nexus of Grief',
});
const MATCHUPS: [ArmyList, ArmyList][] = [
  [NH, SYLVANETH_LORDS_OF_THE_CLAN],
  [SERAPHON_RAPTADON_HUNTERS, NH],
  [NH, DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD],
  [CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS, NH],
  [NH, OGOR_MAWTRIBES_LVO_2026],
  [BLADES_OF_KHORNE_KHORNATE_LEGION, NH],
  [NH, DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS],
  [KHAZALITE_HOLDS_BOATS_AND_HOES, NH],
  [
    host('Quicksilver Gheists', [
      'Nagash, Supreme Lord of the Undead',
      'Reikenor the Grimhailer',
      'Awlrach the Drowner',
      'Spirit Torment',
      'Chainghasts',
      'Spirit Hosts',
      'Spirit Hosts (Scourge of Aqshy)',
      'Myrmourn Banshees',
    ]),
    SYLVANETH_LORDS_OF_THE_CLAN,
  ],
  [
    KHAZALITE_HOLDS_BOATS_AND_HOES,
    host('Royal Procession', [
      'Kurdoss Valentian, the Craven King',
      'Craventhrone Guard',
      'Lord Executioner',
      'Scriptor Mortis',
      'Lord Vitriolic',
      'Black Coach',
      'Pyregheists',
      'Dreadscythe Harridans',
      'Knight of Shrouds',
    ]),
  ],
  [
    host('Shrieker Host', [
      'Tomb Banshee',
      'Cairn Wraith',
      'Grimghast Reapers',
      "The Headsmen's Curse",
      'Thorns of the Briar Queen',
      'Glaivewraith Stalkers',
      'Guardian of Souls',
      'Myrmourn Banshees',
      'Chainrasps',
    ]),
    DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  ],
];

describe('Nighthaunt plays whole games (NH3)', () => {
  MATCHUPS.forEach((lists, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(`${lists[0].title} against ${lists[1].title}`, () => {
      const state = playToEnd(lists, 41 + i);
      expect(state.status).toBe('ended');
      expect(state.round).toBeGreaterThanOrEqual(5);
    });
  });
});
