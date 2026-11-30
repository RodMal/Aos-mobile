/**
 * M5s: the baseline never summons a Malevolent Maelstrom (owner decision, 2026-11-29; it cannot move
 * one yet). M5w turns the summon back on and un-skips the own < enemy check.
 */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../src/ai/baseline.js';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../../src/data/lists.js';
import { createEngine, createScenario } from '../../src/engine/index.js';
import { startGame } from '../../src/engine/test-helpers.js';

describe('Malevolent Maelstrom', () => {
  it('is never summoned over 20 seeds', () => {
    const engine = createEngine(
      createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]),
    );
    for (let seed = 1; seed <= 20; seed++) {
      let state = startGame(engine, seed);
      for (let i = 0; engine.decision(state) && i < 20_000; i++) {
        state = engine.apply(state, chooseAction(engine, state)).state;
        expect(state.unitOrder.some((id) => id.endsWith('e699-49b7-d2b8-d5fc'))).toBe(false);
      }
    }
  }, 120_000);
});

// M5w/M5w2: summoning stays off (I130). Even with the M5w2 no-casting-near-own-Maelstrom rule,
// enabling summoning yields 0 own / 0 enemy detonation damage over these 20 seeds (and hits own
// side harder in champion games: 11 own / 0 enemy quick-start, 21 own / 2 enemy deploy) while
// lowering Seraphon's win rate (I127). Keep skipped until a future strategy makes summoning net-positive.
describe.skip('Malevolent Maelstrom (M5w)', () => {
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
    expect(enemy > 0 && own < enemy).toBe(true);
  }, 120_000);
});
