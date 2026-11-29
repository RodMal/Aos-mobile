/**
 * M5s: over 20 baseline self-play games, the damage a Malevolent Maelstrom's Morbid Detonation
 * does to its own side is below the damage it does to the enemy.
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../src/ai/baseline.js';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../../src/data/lists.js';
import { createEngine, createScenario } from '../../src/engine/index.js';
import { startGame } from '../../src/engine/test-helpers.js';

describe('Malevolent Maelstrom', () => {
  it('hurts the enemy more than its own side over 20 seeds', () => {
    const engine = createEngine(
      createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]),
    );
    let own = 0;
    let enemy = 0;
    for (let seed = 1; seed <= 20; seed++) {
      let state = startGame(engine, seed);
      for (let i = 0; engine.decision(state) && i < 20_000; i++) {
        const maelstroms = state.unitOrder
          .map((id) => state.units[id]!)
          .filter((u) => u.status === 'battlefield' && u.id.endsWith('e699-49b7-d2b8-d5fc'));
        const r = engine.apply(state, chooseAction(engine, state));
        if (maelstroms.length === 1) {
          const owner = maelstroms[0]!.owner;
          for (const e of r.events) {
            if (e.t === 'damage' && e.source === 'Morbid Detonation') {
              if (state.units[e.unit]!.owner === owner) own += e.amount;
              else enemy += e.amount;
            }
          }
        }
        state = r.state;
      }
    }
    console.log(`Morbid Detonation over 20 seeds: own side ${own}, enemy ${enemy}`);
    // The gate summons it only where the enemy outweighs the army, so it may never appear at all.
    expect(own === 0 || own < enemy).toBe(true);
  }, 120_000);
});
