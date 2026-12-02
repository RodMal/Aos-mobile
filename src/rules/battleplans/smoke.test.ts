/**
 * Smoke test: seeded baseline NPC-vs-NPC games play to completion without throwing on every
 * implemented GHB 2026-27 battleplan (all 12 plans, 2 seeds each).
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { BATTLEPLANS } from '../../data/battlefield.js';
import { SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { createEngine, createScenario } from '../../engine/index.js';
import { startGame } from '../../engine/test-helpers.js';
import { battlefieldForPlan } from './index.js';

const SEEDS = [1, 2] as const;
const MAX_STEPS = 10_000;

const IMPLEMENTED = BATTLEPLANS.filter((p) => p.implemented);

describe('implemented battleplans smoke test (NPC vs NPC)', () => {
  it('covers all 12 implemented plans', () => {
    expect(IMPLEMENTED.map((p) => p.id)).toEqual([
      'into-the-fire',
      'bloodstained-coasts',
      'avalanche-of-ash',
      'caverns-of-slaughter',
      'whats-yours-is-ours',
      'hidden-under-ash-clouds',
      'warped-ruins',
      'curse-of-the-gnaw',
      'seize-the-embers',
      'treacherous-ground',
      'escape-from-the-coast',
      'power-of-the-realms',
    ]);
  });

  for (const plan of IMPLEMENTED) {
    it(`${plan.name} (${plan.id}): plays to completion on seeds ${SEEDS.join(', ')}`, () => {
      const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_PLACEHOLDER], {
        battlefield: battlefieldForPlan(plan.id),
      });
      const engine = createEngine(scenario);
      for (const seed of SEEDS) {
        let state = startGame(engine, seed);
        let steps = 0;
        while (engine.decision(state)) {
          const action = chooseAction(engine, state);
          state = engine.apply(state, action).state;
          steps++;
          if (steps > MAX_STEPS) {
            throw new Error(`${plan.id} seed ${seed} did not finish within ${MAX_STEPS} steps`);
          }
        }
        expect(state.status).toBe('ended');
        expect(state.winner).not.toBeNull();
      }
    }, 180_000);
  }
});
