/**
 * M5m offline test: against the scripted owner stand-in (the baseline that never uses commands
 * in reactions), the NPC that learned from games against it wins more over the 20 test seeds
 * (each with both sides) than the champion. CI: shard 1 of the simulations.
 */
import { describe, expect, it } from 'vitest';
import {
  adapted,
  champion,
  inShard,
  learnFromOwner,
  line,
  scriptedOwner,
  tally,
} from './npcMemory.js';

describe.runIf(inShard(1))('the NPC learns from the owner (M5m)', () => {
  it('the adapted NPC beats the scripted owner more often than the champion', () => {
    const memory = learnFromOwner();
    expect(memory.games).toHaveLength(20);
    const withMemory = tally(adapted(memory), scriptedOwner);
    const without = tally(champion, scriptedOwner);
    console.log(line('adapted vs scripted owner', withMemory));
    console.log(line('champion vs scripted owner', without));
    expect(withMemory.wins).toBeGreaterThan(without.wins);
  }, 900_000);
});
