/**
 * ID3: the Idoneth list (Akhelian Beastmasters), and three armies of the units it leaves out,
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
  IDONETH_AKHELIAN_BEASTMASTERS,
  KHAZALITE_HOLDS_BOATS_AND_HOES,
  LUMINETH_AELEMENTOR_GUARDIANS,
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

const ID = IDONETH_AKHELIAN_BEASTMASTERS;
/** The units the built-in list leaves out, so that the whole faction plays. */
const host = (formation: string, units: string[]): ArmyList => ({
  id: 'idoneth-sim',
  title: `Idoneth sim: ${units[0]}`,
  faction: 'idoneth-deepkin',
  formation,
  spellLore: 'Lore of the Deeps',
  manifestationLore: 'Lore of the Abyss',
  tacticCards: ['Siege of Ashes', 'Legend of the Parch'],
  units: units.map((name, i) => ({ name, regiment: 0, ...(i === 0 ? { general: true } : {}) })),
  factionTerrain: 'Gloomtide Shipwreck',
});
const MATCHUPS: [ArmyList, ArmyList][] = [
  [ID, SYLVANETH_LORDS_OF_THE_CLAN],
  [SERAPHON_RAPTADON_HUNTERS, ID],
  [ID, DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD],
  [CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS, ID],
  [ID, OGOR_MAWTRIBES_LVO_2026],
  [BLADES_OF_KHORNE_KHORNATE_LEGION, ID],
  [ID, DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS],
  [KHAZALITE_HOLDS_BOATS_AND_HOES, ID],
  [ID, NIGHTHAUNT_QUICKSILVER_GHEISTS],
  [LUMINETH_AELEMENTOR_GUARDIANS, ID],
  [
    host('Isharann Council', [
      'Eidolon of Mathlann, Aspect of the Sea',
      'Isharann Soulscryer',
      'Isharann Soulrender',
      'Isharann Tidecaster (Scourge of Aqshy)',
      'Lotann, Warden of the Soul Ledgers',
      'Namarti Thralls',
      'Namarti Thralls',
      'Namarti Reavers',
      "Cyreni's Razors",
    ]),
    SYLVANETH_LORDS_OF_THE_CLAN,
  ],
  [
    KHAZALITE_HOLDS_BOATS_AND_HOES,
    host('Namarti Corps', [
      'Volturnos, High King of the Deep',
      'Eidolon of Mathlann, Aspect of the Storm',
      'Akhelian King',
      'Ikon of the Sea',
      'Akhelian Thrallmaster',
      'Namarti Thralls',
      'Namarti Reavers',
      "Elathain's Soulraid",
      'Akhelian Allopex',
    ]),
  ],
  [
    host('Soul-raid Ambushers', [
      'Mathaela, Oracle of the Abyss',
      'Isharann Soulscryer',
      'Isharann Tidecaster',
      'Akhelian Morrsarr Guard',
      'Akhelian Ishlaen Guard',
      'Akhelian Allopex',
      'Namarti Thralls',
      'Ikon of the Storm',
    ]),
    DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  ],
];

describe('Idoneth Deepkin play whole games (ID3)', () => {
  MATCHUPS.forEach((lists, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(`${lists[0].title} against ${lists[1].title}`, () => {
      const state = playToEnd(lists, 71 + i);
      expect(state.status).toBe('ended');
      expect(state.round).toBeGreaterThanOrEqual(5);
    });
  });
});
