/**
 * M5m offline test: the NPC that learned from the scripted owner does not fall more than 5
 * points (win rate) below the champion against the plain baseline over 80 test seeds (each
 * with both sides, 160 games; owner, 2026-12-22, I828). CI: shard 2 of the simulations.
 */
import { describe, expect, it } from 'vitest';
import {
  adapted,
  champion,
  inShard,
  learnFromOwner,
  line,
  MORE_TEST_SEEDS,
  seedsOf,
  tally,
  TEST_SEEDS,
} from './npcMemory.js';

describe.runIf(inShard(2))('the learned NPC against the plain baseline (M5m)', () => {
  it('stays within 5 points of the champion', () => {
    const memory = learnFromOwner();
    const seeds = seedsOf([TEST_SEEDS, MORE_TEST_SEEDS]);
    const withMemory = tally(adapted(memory), 'baseline', seeds);
    const without = tally(champion, 'baseline', seeds);
    console.log(line('adapted vs baseline', withMemory));
    console.log(line('champion vs baseline', without));
    expect(withMemory.wins / withMemory.games).toBeGreaterThanOrEqual(
      without.wins / without.games - 0.05,
    );
  }, 3_300_000);
});
