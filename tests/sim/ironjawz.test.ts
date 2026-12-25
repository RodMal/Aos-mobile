/**
 * IJ3: the Ironjawz list (Ironjawz Brawl), and three armies of the units it leaves out,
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

const IJ = IRONJAWZ_BRAWL;
/** The units the built-in list leaves out, so that the whole faction plays. */
const mob = (
  formation: string,
  units: (string | [name: string, ...enhancements: string[]])[],
): ArmyList => ({
  id: 'ironjawz-sim',
  title: `Ironjawz sim: ${typeof units[0] === 'string' ? units[0] : units[0]![0]}`,
  faction: 'ironjawz',
  formation,
  spellLore: 'Lore of the Weird',
  prayerLore: 'Warbeats',
  manifestationLore: 'Manifestations of Gorkamorka',
  tacticCards: ['Siege of Ashes', 'Legend of the Parch'],
  units: units.map((u, i) => {
    const [name, ...enhancements] = typeof u === 'string' ? [u] : u;
    return { name, regiment: 0, enhancements, ...(i === 0 ? { general: true } : {}) };
  }),
  factionTerrain: 'Bossrokk Tower',
});
const MATCHUPS: [ArmyList, ArmyList][] = [
  [IJ, SYLVANETH_LORDS_OF_THE_CLAN],
  [SERAPHON_RAPTADON_HUNTERS, IJ],
  [IJ, DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD],
  [CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS, IJ],
  [IJ, OGOR_MAWTRIBES_LVO_2026],
  [BLADES_OF_KHORNE_KHORNATE_LEGION, IJ],
  [IJ, DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS],
  [KHAZALITE_HOLDS_BOATS_AND_HOES, IJ],
  [IJ, NIGHTHAUNT_QUICKSILVER_GHEISTS],
  [LUMINETH_AELEMENTOR_GUARDIANS, IJ],
  [IJ, IDONETH_AKHELIAN_BEASTMASTERS],
  [FLESH_EATER_COURTS_ROYAL_HUNT, IJ],
  [IJ, IJ],
  [
    mob('Grunta Stampede', [
      ['Tuskboss on Maw-grunta', 'Hulking Brute', 'Horn of Shattatusk', "Big 'Un"],
      'Maw-grunta Gougers',
      "Maw-grunta with Hakkin' Krew",
      ["Maw-grunta with Hakkin' Krew", "Angry 'Un"],
      'Gore-gruntas',
      'Gore-gruntas',
      'Weirdnob Shaman',
      "Morgok's Krushas",
    ]),
    OGOR_MAWTRIBES_LVO_2026,
  ],
  [
    KHAZALITE_HOLDS_BOATS_AND_HOES,
    mob('Ironfist', [
      ['Gordrakk, the Fist of Gork'],
      ['Megaboss on Maw-krusha', 'Mega Bossy', 'Chimeric Mantle', "Fast 'Un"],
      'Megaboss',
      'Megaboss (Scourge of Aqshy)',
      'Brutes',
      'Brute Ragerz',
      'Weirdbrute Wrekkaz',
      "Ironskull's Boyz",
    ]),
  ],
  [
    mob('Weirdfist', [
      ['Ardboy Big Boss', 'Weird Skullz'],
      'Ardboyz',
      'Ardboyz',
      'Ardboyz',
      'Weirdnob Shaman',
      'Warchanter',
      'Zoggrok Anvilsmasha',
      'Brutes',
      'Gore-gruntas',
    ]),
    DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
  ],
];

describe('Ironjawz play whole games (IJ3)', () => {
  MATCHUPS.forEach((lists, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(`${lists[0].title} against ${lists[1].title}`, () => {
      const state = playToEnd(lists, 91 + i);
      expect(state.status).toBe('ended');
      expect(state.round).toBeGreaterThanOrEqual(5);
    });
  });
});
