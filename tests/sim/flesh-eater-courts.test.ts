/**
 * FE3: the Flesh-eater Courts list (The Royal Hunt), and three armies of the units it leaves out,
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
  FLESH_EATER_COURTS_ROYAL_HUNT,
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

const FEC = FLESH_EATER_COURTS_ROYAL_HUNT;
/** The units the built-in list leaves out, so that the whole faction plays. */
const host = (formation: string, units: string[]): ArmyList => ({
  id: 'flesh-eater-courts-sim',
  title: `Flesh-eater Courts sim: ${units[0]}`,
  faction: 'flesh-eater-courts',
  formation,
  spellLore: 'Lore of Madness',
  prayerLore: 'Rites of Delusion',
  manifestationLore: 'Manifested Insanity',
  tacticCards: ['Siege of Ashes', 'Legend of the Parch'],
  units: units.map((name, i) => ({ name, regiment: 0, ...(i === 0 ? { general: true } : {}) })),
  factionTerrain: 'Charnel Throne',
});
const MATCHUPS: [ArmyList, ArmyList][] = [
  [FEC, SYLVANETH_LORDS_OF_THE_CLAN],
  [SERAPHON_RAPTADON_HUNTERS, FEC],
  [FEC, DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD],
  [CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS, FEC],
  [FEC, OGOR_MAWTRIBES_LVO_2026],
  [BLADES_OF_KHORNE_KHORNATE_LEGION, FEC],
  [FEC, DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS],
  [KHAZALITE_HOLDS_BOATS_AND_HOES, FEC],
  [FEC, NIGHTHAUNT_QUICKSILVER_GHEISTS],
  [LUMINETH_AELEMENTOR_GUARDIANS, FEC],
  [FEC, IDONETH_AKHELIAN_BEASTMASTERS],
  [
    host('Royal Menagerie', [
      'Abhorrant Ghoul King on Royal Terrorgheist',
      'High Falconer Felgryn',
      'Abhorrant Archregent',
      'Royal Terrorgheist',
      'Royal Zombie Dragon',
      'Varghulf Courtier (Scourge of Aqshy)',
      'Royal Beastflayers',
      'The Grymwatch',
    ]),
    SYLVANETH_LORDS_OF_THE_CLAN,
  ],
  [
    KHAZALITE_HOLDS_BOATS_AND_HOES,
    host('Knightly Echelon', [
      'Abhorrant Ghoul King on Royal Zombie Dragon',
      'Crypt Haunter Courtier',
      'Crypt Infernal Courtier',
      'Grand Justice Gormayne',
      'Crypt Horrors',
      'Crypt Flayers',
      'Crypt Flayers',
      'Cryptguard',
      'Varghulf Courtier',
    ]),
  ],
  [
    host('Lords of the Manor', [
      'Nagash, Supreme Lord of the Undead',
      'Abhorrant Ghoul King',
      'Marrowscroll Herald',
      'Royal Decapitator',
      'Crypt Ghast Courtier',
      'Crypt Ghouls',
      'Cryptguard',
      'The Skinnerkin',
    ]),
    DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  ],
];

describe('Flesh-eater Courts play whole games (FE3)', () => {
  MATCHUPS.forEach((lists, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(`${lists[0].title} against ${lists[1].title}`, () => {
      const state = playToEnd(lists, 71 + i);
      expect(state.status).toBe('ended');
      expect(state.round).toBeGreaterThanOrEqual(5);
    });
  });
});
