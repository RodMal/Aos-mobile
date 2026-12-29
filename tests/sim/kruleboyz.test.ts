/**
 * KB3: the Kruleboyz list (Trophy Finga), and three armies of the units it leaves out,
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
  IRONJAWZ_BRAWL,
  KHAZALITE_HOLDS_BOATS_AND_HOES,
  KRULEBOYZ_TROPHY_FINGA,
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

const KRULE = KRULEBOYZ_TROPHY_FINGA;
/** The units the built-in list leaves out, so that the whole faction plays. */
const krew = (formation: string, units: string[]): ArmyList => ({
  id: 'kruleboyz-sim',
  title: `Kruleboyz sim: ${units[0]}`,
  faction: 'kruleboyz',
  formation,
  spellLore: 'Lore of the Swamp',
  manifestationLore: 'Manifestations of Gorkamorka',
  tacticCards: ['Siege of Ashes', 'Legend of the Parch'],
  units: units.map((name, i) => ({ name, regiment: 0, ...(i === 0 ? { general: true } : {}) })),
  factionTerrain: 'Skaregob Totem',
});
const MATCHUPS: [ArmyList, ArmyList][] = [
  [KRULE, SYLVANETH_LORDS_OF_THE_CLAN],
  [SERAPHON_RAPTADON_HUNTERS, KRULE],
  [KRULE, DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD],
  [CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS, KRULE],
  [KRULE, OGOR_MAWTRIBES_LVO_2026],
  [BLADES_OF_KHORNE_KHORNATE_LEGION, KRULE],
  [KRULE, DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS],
  [KHAZALITE_HOLDS_BOATS_AND_HOES, KRULE],
  [KRULE, NIGHTHAUNT_QUICKSILVER_GHEISTS],
  [LUMINETH_AELEMENTOR_GUARDIANS, KRULE],
  [KRULE, IDONETH_AKHELIAN_BEASTMASTERS],
  [FLESH_EATER_COURTS_ROYAL_HUNT, KRULE],
  [KRULE, IRONJAWZ_BRAWL],
  [
    krew('Light Finga', [
      'Swampboss Skumdrekk',
      'Killaboss with Stab-grot',
      'Murknob with Belcha-banna',
      'Snatchaboss on Sludgeraker Beast',
      'Gutrippaz',
      'Gutrippaz',
      'Hobgrot Slittaz',
      "Daggok's Stab-ladz",
      'Beast-skewer Killbow',
    ]),
    SYLVANETH_LORDS_OF_THE_CLAN,
  ],
  [
    KHAZALITE_HOLDS_BOATS_AND_HOES,
    krew('Kruleboyz Klaw', [
      'Killaboss on Great Gnashtoof',
      'Swampcalla Shaman with Pot-grot',
      'Killaboss with Stab-grot (Scourge of Aqshy)',
      'Kruleboyz Monsta-killaz',
      'Kruleboyz Monsta-killaz',
      'Marshcrawla Sloggoth',
      'Gutrippaz',
      "Da Kunnin' Krew",
      'Man-skewer Boltboyz',
    ]),
  ],
  [
    krew('Middul Finga', [
      'Swampcalla Shaman with Pot-grot',
      'Snatchaboss on Sludgeraker Beast',
      'Swampboss Skumdrekk',
      'Beast-skewer Killbow',
      'Man-skewer Boltboyz',
      'Man-skewer Boltboyz',
      'Marshcrawla Sloggoth',
      'Hobgrot Slittaz',
    ]),
    DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  ],
];

describe('Kruleboyz play whole games (KB3)', () => {
  MATCHUPS.forEach((lists, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(`${lists[0].title} against ${lists[1].title}`, () => {
      const state = playToEnd(lists, 71 + i);
      expect(state.status).toBe('ended');
      expect(state.round).toBeGreaterThanOrEqual(5);
    });
  });
});
