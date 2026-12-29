import { describe, expect, it } from 'vitest';
import { IRONJAWZ_BRAWL, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { packOrFallback } from '../engine/extensions.js';
import { createEngine, createScenario } from '../engine/index.js';
import { inCombat } from '../engine/query.js';
import { MIGHTY_DESTROYERS_ID, WAAAGH_ID } from '../rules/factions/ironjawz.js';
import { chooseAction } from './baseline.js';
import { IRONJAWZ_NPC } from './ironjawzNpc.js';

describe('the NPC plays Ironjawz (IJ8)', () => {
  const own = createEngine(createScenario([IRONJAWZ_BRAWL, SYLVANETH_LORDS_OF_THE_CLAN]));

  it('plays whole games with its abilities, spells and warbeats', () => {
    const used = new Map<string, number>();
    for (const seed of [1, 2]) {
      const cried = new Set<string>();
      let s = own.newGame(seed);
      for (let i = 0; i < 5000; i++) {
        const d = own.decision(s);
        if (!d) break;
        const hook = d.player === 0 ? IRONJAWZ_NPC.chooseAction(own, s, 0) : null;
        if (hook?.t === 'ability') {
          used.set(hook.abilityId, (used.get(hook.abilityId) ?? 0) + 1);
          // A Hero has one Waaagh! a battle, and no unit wastes the 3" move in a fight.
          if (hook.abilityId === WAAAGH_ID) {
            expect(cried.has(hook.unit)).toBe(false);
            cried.add(hook.unit);
          }
          if (hook.abilityId === MIGHTY_DESTROYERS_ID) {
            expect(inCombat(own.scenario, s, s.units[hook.unit]!)).toBe(false);
          }
        }
        s = own.apply(s, packOrFallback(own, s, chooseAction)).state;
      }
      expect(s.winner ?? 'none').not.toBe('none');
    }
    expect(used.get(WAAAGH_ID)).toBeGreaterThanOrEqual(2);
    expect(used.get(MIGHTY_DESTROYERS_ID)).toBeGreaterThanOrEqual(2);
    expect(used.size).toBeGreaterThanOrEqual(6);
  }, 60_000);
});
