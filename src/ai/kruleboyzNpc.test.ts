import { describe, expect, it } from 'vitest';
import { KRULEBOYZ_TROPHY_FINGA, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { packOrFallback } from '../engine/extensions.js';
import { createEngine, createScenario, unitDistance } from '../engine/index.js';
import { NOISY_RACKET_ID } from '../rules/factions/kruleboyz.js';
import { BREAKA_HARNESS_ID } from '../rules/factions/kruleboyzHeroes.js';
import { WANDERING_DESTRUCTION_ID } from '../rules/factions/warclans.js';
import { chooseAction } from './baseline.js';
import { KRULEBOYZ_NPC } from './kruleboyzNpc.js';

describe('the NPC plays Kruleboyz (KB8)', () => {
  const own = createEngine(createScenario([KRULEBOYZ_TROPHY_FINGA, SYLVANETH_LORDS_OF_THE_CLAN]));

  it('plays a whole game with its tricks, its abilities and the Foot of Gork', () => {
    const used = new Map<string, number>();
    let stamping = '';
    for (const seed of [1, 2]) {
      let s = own.newGame(seed);
      for (let i = 0; i < 5000; i++) {
        const d = own.decision(s);
        if (!d) break;
        const hook = d.player === 0 ? KRULEBOYZ_NPC.chooseAction(own, s, 0) : null;
        if (hook?.t === 'ability') {
          used.set(hook.abilityId, (used.get(hook.abilityId) ?? 0) + 1);
          // Strike-last is for a unit that has not fought, and the harness for one that will.
          if (hook.abilityId === NOISY_RACKET_ID) {
            expect(s.units[hook.target!]!.fought).toBe(false);
          }
          if (hook.abilityId === BREAKA_HARNESS_ID) expect(s.units[hook.unit]!.fought).toBe(false);
          if (hook.abilityId === WANDERING_DESTRUCTION_ID) stamping = hook.unit;
        }
        s = own.apply(s, packOrFallback(own, s, chooseAction)).state;
        // A part of the Foot comes down beside an enemy.
        if (stamping && hook?.t === 'place') {
          const foot = s.units[stamping]!;
          const near = Object.values(s.units).some(
            (u) =>
              u.owner === 1 &&
              u.status === 'battlefield' &&
              unitDistance(own.scenario, foot, u) <= 3,
          );
          expect(near || foot.status !== 'battlefield').toBe(true);
          stamping = '';
        }
      }
      expect(s.winner ?? 'none').not.toBe('none');
    }
    expect(used.get(NOISY_RACKET_ID)).toBeGreaterThan(0);
    expect(used.get(BREAKA_HARNESS_ID)).toBeGreaterThan(0);
    expect(used.size).toBeGreaterThanOrEqual(6);
  }, 60_000);
});
