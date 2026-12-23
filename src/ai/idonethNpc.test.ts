import { describe, expect, it } from 'vitest';
import { IDONETH_AKHELIAN_BEASTMASTERS, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { packOrFallback } from '../engine/extensions.js';
import { createEngine, createScenario } from '../engine/index.js';
import { tideOf } from '../rules/factions/idonethCore.js';
import { CONCEALING_TIDE_ID, SEAS_EMBRACE_ID, SWIFT_TIDE_ID } from '../rules/factions/idoneth.js';
import { chooseAction } from './baseline.js';
import { IDONETH_NPC } from './idonethNpc.js';

describe('the NPC plays Idoneth Deepkin (ID8)', () => {
  it("plays whole games with its units' abilities and a tide every battle round", () => {
    const own = createEngine(
      createScenario([IDONETH_AKHELIAN_BEASTMASTERS, SYLVANETH_LORDS_OF_THE_CLAN]),
    );
    const used = new Set<string>();
    for (const seed of [1, 2]) {
      let s = own.newGame(seed);
      for (let i = 0; i < 5000; i++) {
        const d = own.decision(s);
        if (!d) break;
        const hook = d.player === 0 ? IDONETH_NPC.chooseAction(own, s, 0) : null;
        if (hook?.t === 'ability') used.add(hook.abilityId);
        s = own.apply(s, packOrFallback(own, s, chooseAction)).state;
      }
      expect(s.winner ?? 'none').not.toBe('none');
      expect([1, 2].map((round) => tideOf(s, 0, round))).toEqual([
        CONCEALING_TIDE_ID,
        SWIFT_TIDE_ID,
      ]);
      // With the second turn it begins Concealing Tide at once: Sea's Embrace is for its own turn.
      expect([SEAS_EMBRACE_ID, CONCEALING_TIDE_ID]).toContain(tideOf(s, 0, 3));
    }
    expect(used.size).toBeGreaterThanOrEqual(5);
  }, 60_000);
});
