/**
 * LR3: the Lumineth list (Aelementor Guardians), and three armies of the units it leaves out,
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

const LR = LUMINETH_AELEMENTOR_GUARDIANS;
/** The units the built-in list leaves out, so that the whole faction plays. */
const host = (formation: string, spellLore: string, units: string[]): ArmyList => ({
  id: 'lumineth-sim',
  title: `Lumineth sim: ${units[0]}`,
  faction: 'lumineth-realm-lords',
  formation,
  spellLore,
  manifestationLore: 'Manifestations of Hysh',
  tacticCards: ['Siege of Ashes', 'Legend of the Parch'],
  units: units.map((name, i) => ({ name, regiment: 0, ...(i === 0 ? { general: true } : {}) })),
  factionTerrain: 'Shrine Luminor',
});
const MATCHUPS: [ArmyList, ArmyList][] = [
  [LR, SYLVANETH_LORDS_OF_THE_CLAN],
  [SERAPHON_RAPTADON_HUNTERS, LR],
  [LR, DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD],
  [CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS, LR],
  [LR, OGOR_MAWTRIBES_LVO_2026],
  [BLADES_OF_KHORNE_KHORNATE_LEGION, LR],
  [LR, DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS],
  [KHAZALITE_HOLDS_BOATS_AND_HOES, LR],
  [LR, NIGHTHAUNT_QUICKSILVER_GHEISTS],
  [
    host('Scinari Council', 'Lore of Hysh', [
      'Archmage Teclis and Celennar, Spirit of Hysh',
      'Scinari Enlightener',
      'Scinari Cathallar',
      'Scinari Loreseeker',
      'Hurakan Windmage',
      'Vanari Bladelords',
      'Vanari Auralan Sentinels',
      'Vanari Starshard Ballista',
    ]),
    SYLVANETH_LORDS_OF_THE_CLAN,
  ],
  [
    KHAZALITE_HOLDS_BOATS_AND_HOES,
    host('Warhost of Duality', 'Lore of the Awakened Realms', [
      'Avalenor, the Stoneheart King',
      'Alarith Spirit of the Mountain',
      'Alarith Stonemage',
      'Alarith Stonemage (Scourge of Aqshy)',
      'Alarith Stoneguard',
      "Myari's Purifiers",
      'Scinari Loreseeker (Scourge of Aqshy)',
    ]),
  ],
  [
    host('Pilgrims of Haixiah', 'Lore of Hysh', [
      'Lyrior Uthralle, Warden of Ymetrica',
      'Vanari Lord Regent on Lightcourser',
      'Vanari Lord Regent',
      'Vanari Bannerblade',
      'Vanari Dawnriders',
      'Hurakan Windchargers',
      "Thyrielle's Zephyrites",
    ]),
    DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  ],
];

describe('Lumineth Realm-lords play whole games (LR3)', () => {
  MATCHUPS.forEach((lists, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(`${lists[0].title} against ${lists[1].title}`, () => {
      const state = playToEnd(lists, 61 + i);
      expect(state.status).toBe('ended');
      expect(state.round).toBeGreaterThanOrEqual(5);
    });
  });
});
