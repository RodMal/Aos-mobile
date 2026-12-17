/**
 * M5m offline test: the NPC that learned from the scripted owner does not fall more than 5
 * points (win rate) below the champion against the plain baseline over the 40 test seeds (each
 * with both sides). CI: shard 2 of the simulations.
 */
import { describe, expect, it } from 'vitest';
import { adapted, champion, inShard, learnFromOwner, line, tally } from './npcMemory.js';

describe.runIf(inShard(2))('the learned NPC against the plain baseline (M5m)', () => {
  it('stays within 5 points of the champion', () => {
    const memory = learnFromOwner();
    const withMemory = tally(adapted(memory), 'baseline');
    const without = tally(champion, 'baseline');
    console.log(line('adapted vs baseline', withMemory));
    console.log(line('champion vs baseline', without));
    expect(withMemory.wins / withMemory.games).toBeGreaterThanOrEqual(
      without.wins / without.games - 0.05,
    );
  }, 1_800_000);
});
