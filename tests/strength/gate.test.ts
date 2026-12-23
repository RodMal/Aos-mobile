/**
 * The champion gate (M5f). Plays, with both sides on the reduced CI budget (`withCiBudget`):
 *
 * - the branch's champion against the baseline (always), 200 held-out seeds x 2 sides;
 * - when `version` in champion.json differs from origin/main's: main's champion against the
 *   baseline, and the branch's champion against main's (also 200 held-out seeds x 2 sides, with
 *   every built-in army against every other in turn, `mainMatchup`); and
 *   from positions where main's champion lost to itself, every built-in army against every other,
 *   the branch's champion against main's in the loser's seat, and both in whole games
 *   on the same lists (`lostJobs`, RG7);
 * - 4 seeds of champion against champion under `InvariantChecker`.
 *
 * Games depend only on seeds, never on the clock. `STRENGTH_SHARD=i/n` plays every n-th game and,
 * with `STRENGTH_OUT=<dir>`, writes `shard-i.json` for `pnpm strength:verdict` to judge once every
 * shard has finished. Without `STRENGTH_OUT` the test judges its own results (use it unsharded).
 * `STRENGTH_MAIN_CHAMPION=<file>` replaces `git show origin/main:src/ai/params/champion.json`.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  chooseNpcAction,
  loadChampion,
  NpcConfigSchema,
  type NpcConfig,
} from '../../src/ai/index.js';
import {
  ALL_MATCHUPS,
  GATE_SEEDS,
  INVARIANT_SEEDS,
  judge,
  LOST_SAMPLES,
  lostJobs,
  mainMatchup,
  resolveMainChampion,
  summariseJobs,
  tally,
  versionBumped,
  withCiBudget,
  type GameResult,
  type LadderEntry,
  type LostJob,
  type LostResult,
  type Matchup,
} from '../../src/ai/gate.js';
import { HELD_OUT_SEED_START, heldOutSeed } from '../../src/ai/seeds.js';
import { playMatch } from '../../src/ai/selfplay.js';
import { matchupEngine } from '../../src/ai/train/engines.js';
import { compareGame, compareWholeGames, lostSelfPlayGame } from '../../src/ai/train/lost.js';
import ladderJson from '../../src/ai/params/ladder.json';
import { SIM_LISTS } from '../../src/data/lists.js';
import { createEngine, createScenario } from '../../src/engine/index.js';
import { startGame } from '../../src/engine/test-helpers.js';
import { InvariantChecker } from '../sim/invariants.js';

const [SHARD, SHARDS] = (process.env.STRENGTH_SHARD ?? '1/1').split('/').map(Number) as [
  number,
  number,
];
const OUT = process.env.STRENGTH_OUT;

/** Main's champion; unreadable: fails in CI, null with a warning locally. */
function mainChampion(): NpcConfig | null {
  return resolveMainChampion(
    () => {
      const file = process.env.STRENGTH_MAIN_CHAMPION;
      const text = file
        ? readFileSync(file, 'utf8')
        : execFileSync('git', ['show', 'origin/main:src/ai/params/champion.json'], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
          });
      return NpcConfigSchema.parse(JSON.parse(text));
    },
    Boolean(process.env.CI),
    console.warn,
  );
}

describe('champion gate', () => {
  const branch = loadChampion();
  const main = mainChampion();
  const bumped = versionBumped(branch, main);
  const engine = createEngine(createScenario(SIM_LISTS));
  startGame(engine, 0); // warm-up: set-up is computed once per engine

  type Job = { kind: Matchup | 'invariants'; seed: number; swapped: boolean };
  const jobs: Job[] = [];
  const add = (kind: Job['kind'], seeds: number, sides: boolean[]) => {
    for (let i = 1; i <= seeds; i++) {
      const seed = kind === 'invariants' ? i : heldOutSeed(i);
      for (const swapped of sides) jobs.push({ kind, seed, swapped });
    }
  };
  add('branchVsBaseline', GATE_SEEDS, [false, true]);
  add('branchVsBaselineDeploy', GATE_SEEDS, [false, true]);
  if (bumped) {
    add('mainVsBaseline', GATE_SEEDS, [false, true]);
    add('vsMain', GATE_SEEDS, [false, true]);
    add('vsMainDeploy', GATE_SEEDS, [false, true]);
  }
  add('invariants', INVARIANT_SEEDS, [false]);
  const mine = jobs.filter((_, i) => i % SHARDS === SHARD - 1);

  function play(job: Job): GameResult | null {
    const b = withCiBudget(branch);
    if (job.kind === 'invariants') {
      const checker = new InvariantChecker(engine);
      let state = engine.newGame(job.seed);
      checker.check(state, true);
      let turn = `${state.round}:${state.turnIndex}`;
      for (let i = 0; engine.decision(state); i++) {
        state = engine.apply(state, chooseNpcAction(engine, state, b)).state;
        const now = `${state.round}:${state.turnIndex}`;
        checker.check(state, now !== turn);
        turn = now;
        if (i > 20_000) throw new Error('game did not end');
      }
      checker.check(state, true);
      expect(state.status).toBe('ended');
      return null;
    }
    const deploy = job.kind === 'branchVsBaselineDeploy' || job.kind === 'vsMainDeploy';
    const a = job.kind === 'mainVsBaseline' ? withCiBudget(main!) : b;
    const other =
      job.kind === 'vsMain' || job.kind === 'vsMainDeploy'
        ? withCiBudget(main!)
        : ('baseline' as const);
    const against = job.kind === 'vsMain' || job.kind === 'vsMainDeploy';
    const lists = against ? mainMatchup(job.seed - HELD_OUT_SEED_START + 1, deploy) : null;
    const r = playMatch(
      lists ? matchupEngine(lists) : engine,
      job.seed,
      job.swapped ? [other, a] : [a, other],
      deploy ? { deploy: true } : undefined,
    );
    expect(r.truncated).toBe(false);
    const side = job.swapped ? 1 : 0;
    return {
      matchup: job.kind,
      seed: job.seed,
      swapped: job.swapped,
      winner: r.winner === 'draw' ? 'draw' : r.winner === side ? 'A' : 'B',
      margin: r.sides[side]!.vp - r.sides[1 - side]!.vp,
      ...(lists ? { armies: [lists[0].faction, lists[1].faction] } : {}),
    };
  }

  const lostMine = bumped ? lostJobs().filter((_, i) => i % SHARDS === SHARD - 1) : [];

  function playLost(job: LostJob): LostResult {
    const [b, m] = [withCiBudget(branch), withCiBudget(main!)];
    const on = matchupEngine(job.lists);
    const game = lostSelfPlayGame(on, job.seed, m, { deploy: job.deploy });
    return {
      lost: (game && compareGame(game, [b], m, LOST_SAMPLES)[0]) ?? null,
      whole: compareWholeGames(on, job.seed, [b], m, LOST_SAMPLES, { deploy: job.deploy })[0]!,
    };
  }

  it(`plays shard ${SHARD}/${SHARDS} (${mine.length} of ${jobs.length} games)`, () => {
    const results = mine.map(play).filter((r): r is GameResult => r !== null);
    for (const m of ALL_MATCHUPS) {
      const t = tally(results.filter((r) => r.matchup === m));
      if (t.games) console.log(`${m}: ${JSON.stringify(t)}`);
    }
    const lost = lostMine.map(playLost);
    if (lost.length) {
      console.log(`every army: ${JSON.stringify(summariseJobs(lost))}`);
    }
    if (OUT) {
      mkdirSync(OUT, { recursive: true });
      writeFileSync(
        `${OUT}/shard-${SHARD}.json`,
        JSON.stringify({ branchVersion: branch.version, bumped, results, lost }),
      );
      return;
    }
    expect(SHARDS, 'judging needs every game: run unsharded or set STRENGTH_OUT').toBe(1);
    const verdict = judge({
      branchVersion: branch.version,
      bumped,
      results,
      lost,
      ladder: ladderJson.entries as LadderEntry[],
    });
    expect(verdict.problems).toEqual([]);
  });
});
