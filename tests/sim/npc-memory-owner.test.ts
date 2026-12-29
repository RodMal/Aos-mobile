/**
 * M5m offline test: against the scripted owner stand-in (the baseline that never uses commands
 * in reactions), the NPC that learned from games against it is not clearly worse than the
 * champion over 200 test seeds (each with both sides, 400 games; owner, 2026-12-25, I836): at most
 * 5 points (win rate) below it.
 * Owner, 2026-12-16 (I284): after D1h the learned NPC showed no edge (134 against 137 wins on 200
 * fresh games), so this test checks that learning does no harm; making it win more is backlog
 * task M5m2.
 *
 * The games take over an hour, so CI (learning.yml) shares them out: `MEMORY_PART=i/n` plays every
 * n-th seed and, with `MEMORY_OUT=<dir>`, only writes `part-i.json`; `MEMORY_IN=<dir>` judges the
 * parts together without playing. With none of them set the test plays and judges all 400 games.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  adapted,
  champion,
  inShard,
  learnFromOwner,
  line,
  MORE_TEST_SEEDS,
  OWNER_TEST_SEEDS,
  scriptedOwner,
  seedsOf,
  tally,
  TEST_SEEDS,
  together,
  type Tally,
} from './npcMemory.js';

const SEEDS = [TEST_SEEDS, MORE_TEST_SEEDS, OWNER_TEST_SEEDS];
const { MEMORY_PART, MEMORY_OUT, MEMORY_IN } = process.env;

interface Results {
  withMemory: Tally;
  without: Tally;
}

/** Plays part `part` of `of` of the games. */
function play(part: number, of: number): Results {
  const memory = learnFromOwner();
  expect(memory.games).toHaveLength(20);
  const seeds = seedsOf(SEEDS, part, of);
  return {
    withMemory: tally(adapted(memory), scriptedOwner, seeds),
    without: tally(champion, scriptedOwner, seeds),
  };
}

const readParts = (dir: string): Results => {
  const parts = readdirSync(dir).map(
    (file) => JSON.parse(readFileSync(join(dir, file), 'utf8')) as Results,
  );
  return {
    withMemory: together(parts.map((p) => p.withMemory)),
    without: together(parts.map((p) => p.without)),
  };
};

describe.runIf(inShard(1))('the NPC learns from the owner (M5m)', () => {
  it('the adapted NPC does not fall more than 5 points below the champion', () => {
    const [part, of] = (MEMORY_PART ?? '1/1').split('/').map(Number) as [number, number];
    const { withMemory, without } = MEMORY_IN ? readParts(MEMORY_IN) : play(part, of);
    console.log(line('adapted vs scripted owner', withMemory));
    console.log(line('champion vs scripted owner', without));
    if (MEMORY_OUT) {
      mkdirSync(MEMORY_OUT, { recursive: true });
      writeFileSync(join(MEMORY_OUT, `part-${part}.json`), JSON.stringify({ withMemory, without }));
      return;
    }
    // Every game counts: a part that is missing must not pass unseen.
    const games = 2 * seedsOf(SEEDS, part, of).length;
    expect([withMemory.games, without.games]).toEqual([games, games]);
    // In whole games (20 of 400), so float rounding cannot decide a tie at exactly 5 points.
    expect(withMemory.wins).toBeGreaterThanOrEqual(without.wins - Math.round(0.05 * without.games));
  }, 7_200_000);
});
