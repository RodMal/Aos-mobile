/**
 * OM6: the owner's Ogor Mawtribes list (every OM6 warscroll ability) plays whole games, with the
 * Ogor NPC hook answering first (as the app's NPC does) and every invariant checked, so no
 * warscroll ability can leave the game stuck. The Wizard and the Priest cast spells of the Lore of
 * Gut Magic and chant prayers of the Lore of the Everwinter (OM7). The games are spread over the CI
 * shards.
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../src/ai/baseline.js';
import {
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

/** The spells and prayers of the list's two lores (OM7). */
const LORE_SPELLS = ['Blood Feast', 'Shincruncher', 'Tallowflage'];
const LORE_PRAYERS = ['Freezing Tailwinds', 'Pulverising Hailstorm', 'Fortifying Hoarfrost'];

const MATCHUPS: [ArmyList, ArmyList][] = [
  [OGOR_MAWTRIBES_LVO_2026, SERAPHON_RAPTADON_HUNTERS],
  [SYLVANETH_LORDS_OF_THE_CLAN, OGOR_MAWTRIBES_LVO_2026],
];

describe('Ogor Mawtribes OM6 warscrolls play whole games', () => {
  MATCHUPS.forEach((lists, i) => {
    it.runIf(i % SHARDS === SHARD - 1)(`${lists[0].title} against ${lists[1].title}`, () => {
      const engine = createEngine(createScenario(lists));
      const checker = new InvariantChecker(engine);
      let state = engine.newGame(200 + i, { deploy: true });
      const ogor = lists.indexOf(OGOR_MAWTRIBES_LVO_2026);
      const spells = new Set<string>();
      const prayers = new Set<string>();
      let turn = '';
      for (let step = 0; engine.decision(state); step++) {
        const now = `${state.round}:${state.turnIndex}`;
        checker.check(state, now !== turn);
        turn = now;
        const r = engine.apply(state, packOrFallback(engine, state, chooseAction));
        for (const e of r.events) {
          if (r.state.units[e.t === 'cast' || e.t === 'chant' ? e.unit : '']?.owner !== ogor) {
            continue;
          }
          if (e.t === 'cast' && LORE_SPELLS.includes(e.ability)) spells.add(e.ability);
          if (e.t === 'chant' && LORE_PRAYERS.includes(e.ability)) prayers.add(e.ability);
        }
        state = r.state;
        if (step > MAX_STEPS) throw new Error('game did not end');
      }
      checker.check(state, true);
      expect(state.status).toBe('ended');
      expect(state.round).toBeGreaterThanOrEqual(5);
      // The lores are used: at least one spell cast and one prayer chanted.
      expect(spells.size).toBeGreaterThan(0);
      expect(prayers.size).toBeGreaterThan(0);
    });
  });
});
