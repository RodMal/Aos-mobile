/**
 * KH3: the owner's Khazalite Holds list (Boats and Hoes) plays a whole game (five
 * rounds) against each other faction's built-in list, taking each side in turn, with the other
 * factions' NPC hooks answering first (as the app's NPC does) and every invariant checked. Until the
 * faction has its own hook (KH8), the baseline NPC plays it. The games are spread over the CI shards.
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../src/ai/baseline.js';
import {
  BLADES_OF_KHORNE_KHORNATE_LEGION,
  CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS,
  DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
  KHAZALITE_HOLDS_BOATS_AND_HOES,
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

const KH = KHAZALITE_HOLDS_BOATS_AND_HOES;
/** Every unit the owner's list leaves out, so that all of the faction plays (KH6c to KH6e). */
const lodge = (units: string[]): ArmyList => ({
  id: 'khazalite-holds-sim',
  title: `Khazalite Holds sim: ${units[0]}`,
  faction: 'khazalite-holds',
  formation: 'War Callers',
  spellLore: 'Reverberations of the Runes',
  prayerLore: 'Vulkyn Gifts',
  manifestationLore: 'Magmic Invocations',
  tacticCards: ['Siege of Ashes', 'Legend of the Parch'],
  units: units.map((name, i) => ({ name, regiment: 0, ...(i === 0 ? { general: true } : {}) })),
  factionTerrain: 'Magmic Battleforge',
});
const LODGE_MATCHUPS: [ArmyList, ArmyList][] = [
  [
    lodge([
      'Auric Runefather on Magmadroth',
      'Auric Runesmiter on Magmadroth',
      'Auric Runeson on Magmadroth',
      'Auric Runeson on Magmadroth (Scourge of Aqshy)',
      'Vulkyn Flameseekers (Scourge of Aqshy)',
      'Hearthguard Berzerkers',
    ]),
    SERAPHON_RAPTADON_HUNTERS,
  ],
  [
    DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
    lodge([
      'Auric Runefather',
      'Auric Runeson',
      'Auric Runemaster',
      'Auric Flamekeeper',
      'Battlesmith',
      'Grimwrath Berzerker',
      'Doomseeker',
      'Grimhold Exile',
      'Vulkite Berzerkers with Bladed Slingshields',
      'Vulkite Berzerkers with Fyresteel Weapons',
      'Hearthguard Berzerkers',
      'Auric Hearthguard',
    ]),
  ],
  [
    lodge([
      'Hjulda Drakkblud',
      'Thrynn',
      'Runewright',
      'Ormyr and Ashtongue',
      'The Chosen Axes',
      'Vulkyn Flameseekers',
      'Clangunners with Thrundok Rifles',
      'Clangunners with Thrundrin Shotcannons',
      'Oathkeeper Cannon',
      'Gholems of Gazul',
      'Gholems of Valaya',
    ]),
    BLADES_OF_KHORNE_KHORNATE_LEGION,
  ],
];
const KH3_MATCHUPS: [ArmyList, ArmyList][] = [
  [KH, SYLVANETH_LORDS_OF_THE_CLAN],
  [SERAPHON_RAPTADON_HUNTERS, KH],
  [KH, DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD],
  [CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS, KH],
  [KH, OGOR_MAWTRIBES_LVO_2026],
  [BLADES_OF_KHORNE_KHORNATE_LEGION, KH],
  [KH, DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS],
];

describe('Khazalite Holds plays whole games (KH3, KH6)', () => {
  [...KH3_MATCHUPS, ...LODGE_MATCHUPS].forEach((lists, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(`${lists[0].title} against ${lists[1].title}`, () => {
      const state = playToEnd(lists, 41 + i);
      expect(state.status).toBe('ended');
      expect(state.round).toBeGreaterThanOrEqual(5);
    });
  });
});
