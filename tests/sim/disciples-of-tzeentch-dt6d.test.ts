/**
 * DT6d and DT6e: Disciples of Tzeentch lists with the Daemon heroes and units (Kairos
 * Fateweaver, the Gaunt Summoners, the Changecaster, the Changeling, Flamers, the Exalted Flamer
 * and Screamers; the Legends units, the Fluxmaster, the Blue Scribes and Ephilim's Pandaemonium,
 * are left to the unit tests) play whole games against other factions' built-in lists, with every
 * invariant checked, so no new ability can leave the game stuck. The games are spread over the CI
 * shards.
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../src/ai/baseline.js';
import {
  BLADES_OF_KHORNE_KHORNATE_LEGION,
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

/** Kairos Fateweaver, the Changecaster and the Changeling. */
const KAIROS: ArmyList = {
  ...BASE,
  tacticCards: [...BASE.tacticCards],
  id: 'dt6d-kairos',
  title: 'Disciples of Tzeentch: Kairos Fateweaver',
  formation: 'Fated Blades',
  units: [
    { name: 'Kairos Fateweaver', regiment: 0, general: true },
    { name: 'Pink Horrors', regiment: 0 },
    { name: 'Flamers of Tzeentch', regiment: 0 },
    { name: 'Exalted Flamer of Tzeentch', regiment: 0 },
    { name: 'Changecaster, Herald of Tzeentch', regiment: 1 },
    { name: 'Flamers of Tzeentch', regiment: 1 },
    { name: 'Screamers of Tzeentch', regiment: 1 },
    { name: 'The Changeling', regiment: 2 },
    { name: 'Screamers of Tzeentch', regiment: 2 },
  ],
};

/** The two Gaunt Summoners. */
const SUMMONERS: ArmyList = {
  ...BASE,
  tacticCards: [...BASE.tacticCards],
  id: 'dt6d-summoners',
  title: 'Disciples of Tzeentch: Gaunt Summoners',
  formation: 'Denizens of the Silver Tower',
  units: [
    { name: 'Gaunt Summoner on Disc of Tzeentch', regiment: 0, general: true },
    { name: 'Flamers of Tzeentch', regiment: 0 },
    { name: 'Exalted Flamer of Tzeentch', regiment: 0 },
    { name: 'Pink Horrors', regiment: 0 },
    { name: 'Gaunt Summoner', regiment: 1 },
    { name: 'Screamers of Tzeentch', regiment: 1 },
    { name: 'Flamers of Tzeentch', regiment: 1 },
    { name: 'Changecaster, Herald of Tzeentch', regiment: 2 },
    { name: 'Pink Horrors', regiment: 2 },
    { name: 'Screamers of Tzeentch', regiment: 2 },
  ],
};

const LISTS = [KAIROS, SUMMONERS];

const MATCHUPS: [ArmyList, ArmyList][] = [
  [KAIROS, SYLVANETH_LORDS_OF_THE_CLAN],
  [BLADES_OF_KHORNE_KHORNATE_LEGION, SUMMONERS],
];

describe('Disciples of Tzeentch Daemon warscrolls play whole games (DT6d, DT6e)', () => {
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
      let state = engine.newGame(890 + i, { deploy: true });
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
