/**
 * DT5: Disciples of Tzeentch lists with each battle formation and every heroic trait, artefact
 * and Vision of Fate (the owner's list has Fate Slicer, Silver Summoner and Vision of Arcane
 * Sacrifice) play whole games against other factions' built-in lists, with the other factions'
 * NPC hooks answering first (as the app's NPC does) and every invariant checked, so no new ability
 * can leave the game stuck. The games are spread over the CI shards.
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../src/ai/baseline.js';
import {
  BLADES_OF_KHORNE_KHORNATE_LEGION,
  CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS,
  DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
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
  faction: 'disciples-of-tzeentch',
  spellLore: 'Lore of Fate',
  manifestationLore: 'Manifestations of Tzeentch',
  tacticCards: ['Burning for Vengeance', 'Flanking Firestorm'],
  factionTerrain: 'Argent Shard',
} as const;

/** Fated Blades: Grand Illusionist, The Searing Eye and Vision of Defiant Supremacy. */
const BLADES: ArmyList = {
  ...BASE,
  tacticCards: [...BASE.tacticCards],
  id: 'dt5-fated-blades',
  title: 'Disciples of Tzeentch: Fated Blades',
  formation: 'Fated Blades',
  units: [
    {
      name: 'Lord of Change',
      regiment: 0,
      general: true,
      enhancements: ['Grand Illusionist', 'The Searing Eye'],
    },
    { name: 'Pink Horrors', regiment: 0 },
    { name: 'Screamers of Tzeentch', regiment: 0 },
    { name: 'Burning Chariot of Tzeentch', regiment: 0 },
    { name: 'Curseling, Eye of Tzeentch', regiment: 1 },
    { name: 'Tzaangors', regiment: 1 },
    { name: 'Kairic Acolytes', regiment: 1, enhancements: ['Vision of Defiant Supremacy'] },
    { name: 'Kairic Acolytes', regiment: 1 },
    { name: 'Fatemaster', regiment: 2 },
    { name: 'Tzaangors', regiment: 2 },
  ],
};

/** Denizens of the Silver Tower: Devolving Aura, Tome of Scorched Insight, Destined Conquest. */
const DENIZENS: ArmyList = {
  ...BASE,
  tacticCards: [...BASE.tacticCards],
  id: 'dt5-denizens',
  title: 'Disciples of Tzeentch: Denizens of the Silver Tower',
  formation: 'Denizens of the Silver Tower',
  units: [
    {
      name: 'Gaunt Summoner',
      regiment: 0,
      general: true,
      enhancements: ['Devolving Aura', 'Tome of Scorched Insight'],
    },
    { name: 'Kairic Acolytes', regiment: 0, enhancements: ['Vision of Destined Conquest'] },
    { name: 'Kairic Acolytes', regiment: 0 },
    { name: 'Tzaangors', regiment: 0 },
    { name: 'Curseling, Eye of Tzeentch', regiment: 1 },
    { name: 'Tzaangors', regiment: 1 },
    { name: 'Kairic Acolytes', regiment: 1 },
    { name: 'Lord of Change', regiment: 2 },
    { name: 'Pink Horrors', regiment: 2 },
    { name: 'Blue Horrors and Brimstone Horrors', regiment: 2 },
    { name: 'Screamers of Tzeentch', regiment: 2 },
    { name: 'Magister', regiment: 3 },
  ],
};

/** Mutants and Mad Things: Silver Summoner, The Five Verses of Volarian, Arcane Sacrifice. */
const MUTANTS: ArmyList = {
  ...BASE,
  tacticCards: [...BASE.tacticCards],
  id: 'dt5-mutants',
  title: 'Disciples of Tzeentch: Mutants and Mad Things',
  formation: 'Mutants and Mad Things',
  units: [
    {
      name: 'Magister',
      regiment: 0,
      general: true,
      enhancements: ['Silver Summoner', 'The Five Verses of Volarian'],
    },
    { name: 'Kairic Acolytes', regiment: 0 },
    { name: 'Kairic Acolytes', regiment: 0 },
    { name: 'Tzaangors', regiment: 0 },
    { name: 'Lord of Change', regiment: 1 },
    {
      name: 'Burning Chariot of Tzeentch',
      regiment: 1,
      enhancements: ['Vision of Arcane Sacrifice'],
    },
    { name: 'Screamers of Tzeentch', regiment: 1 },
    { name: 'Screamers of Tzeentch', regiment: 1 },
    { name: 'Curseling, Eye of Tzeentch', regiment: 2 },
    { name: 'Tzaangors', regiment: 2 },
    { name: 'Kairic Acolytes', regiment: 2 },
  ],
};

/** Malevolent Schemers: Kairic Tome. */
const SCHEMERS: ArmyList = {
  ...BASE,
  tacticCards: [...BASE.tacticCards],
  id: 'dt5-schemers',
  title: 'Disciples of Tzeentch: Malevolent Schemers (Kairic Tome)',
  formation: 'Malevolent Schemers',
  units: [
    { name: 'Lord of Change', regiment: 0, general: true, enhancements: ['Kairic Tome'] },
    { name: 'Pink Horrors', regiment: 0 },
    { name: 'Blue Horrors and Brimstone Horrors', regiment: 0 },
    { name: 'Chaos Spawn of Tzeentch', regiment: 0 },
    { name: 'Curseling, Eye of Tzeentch', regiment: 1 },
    { name: 'Kairic Acolytes', regiment: 1 },
    { name: 'Tzaangors', regiment: 1 },
    { name: 'Gaunt Summoner', regiment: 2 },
    { name: 'Flamers of Tzeentch', regiment: 2 },
    { name: 'Screamers of Tzeentch', regiment: 2 },
    { name: 'Magister', regiment: 3 },
    { name: 'Kairic Acolytes', regiment: 3 },
  ],
};

/** Fated Blades: Cloaked in Wyrdflame. */
const CLOAKED: ArmyList = {
  ...BASE,
  tacticCards: [...BASE.tacticCards],
  id: 'dt5-cloaked',
  title: 'Disciples of Tzeentch: Fated Blades (Cloaked in Wyrdflame)',
  formation: 'Fated Blades',
  units: [
    { name: 'Lord of Change', regiment: 0, general: true, enhancements: ['Cloaked in Wyrdflame'] },
    { name: 'Pink Horrors', regiment: 0 },
    { name: 'Screamers of Tzeentch', regiment: 0 },
    { name: 'Burning Chariot of Tzeentch', regiment: 0 },
    { name: 'Fatemaster', regiment: 1 },
    { name: 'Tzaangors', regiment: 1 },
    { name: 'Kairic Acolytes', regiment: 1 },
    { name: 'Curseling, Eye of Tzeentch', regiment: 2 },
    { name: 'Tzaangors', regiment: 2 },
    { name: 'Kairic Acolytes', regiment: 2 },
  ],
};

const LISTS = [BLADES, DENIZENS, MUTANTS, SCHEMERS, CLOAKED];

const MATCHUPS: [ArmyList, ArmyList][] = [
  [BLADES, SYLVANETH_LORDS_OF_THE_CLAN],
  [OGOR_MAWTRIBES_LVO_2026, DENIZENS],
  [MUTANTS, BLADES_OF_KHORNE_KHORNATE_LEGION],
  [DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD, SCHEMERS],
  [CLOAKED, CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS],
];

describe('Disciples of Tzeentch formations and enhancements play whole games (DT5)', () => {
  it.each(LISTS)('$title is legal at 2000 points with no Regiment of Renown', (list) => {
    const check = checkList(list);
    expect(check.problems).toEqual([]);
    expect(check.legal).toBe(true);
    expect(check.points).toBeLessThanOrEqual(2000);
  });

  MATCHUPS.forEach((lists, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(`${lists[0].title} against ${lists[1].title}`, () => {
      const engine = createEngine(createScenario(lists));
      const checker = new InvariantChecker(engine);
      let state = engine.newGame(850 + i, { deploy: true });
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
