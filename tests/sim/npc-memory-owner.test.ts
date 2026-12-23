/**
 * M5m offline test: against the scripted owner stand-in (the baseline that never uses commands
 * in reactions), the NPC that learned from games against it is not clearly worse than the
 * champion over 80 test seeds (each with both sides, 160 games; owner, 2026-12-22, I834): at most
 * 5 points (win rate) below it.
 * Owner, 2026-12-16 (I284): after D1h the learned NPC showed no edge (134 against 137 wins on 200
 * fresh games), so this test checks that learning does no harm; making it win more is backlog
 * task M5m2. CI: shard 1 of the simulations.
 */
import { describe, expect, it } from 'vitest';
import {
  adapted,
  champion,
  inShard,
  learnFromOwner,
  line,
  MORE_TEST_SEEDS,
  scriptedOwner,
  tally,
  TEST_SEEDS,
} from './npcMemory.js';

describe.runIf(inShard(1))('the NPC learns from the owner (M5m)', () => {
  it('the adapted NPC does not fall more than 5 points below the champion', () => {
    const memory = learnFromOwner();
    expect(memory.games).toHaveLength(20);
    const seeds = [TEST_SEEDS, MORE_TEST_SEEDS];
    const withMemory = tally(adapted(memory), scriptedOwner, seeds);
    const without = tally(champion, scriptedOwner, seeds);
    console.log(line('adapted vs scripted owner', withMemory));
    console.log(line('champion vs scripted owner', without));
    // In whole games (8 of 160), so float rounding cannot decide a tie at exactly 5 points.
    expect(withMemory.wins).toBeGreaterThanOrEqual(without.wins - Math.round(0.05 * without.games));
  }, 3_300_000);
});
