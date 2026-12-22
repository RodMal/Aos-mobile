/**
 * Full-game simulations: the baseline NPC plays both sides from a seed, the invariants are
 * checked after every action, and the game is replayed from its seed and actions at the end.
 * `SIM_SEEDS` sets how many seeds run (default 5). `SIM_SHARD=i/n` (CI) runs only the seeds with
 * (seed - 1) % n === i - 1, so n runners together cover every seed once; the extra tests run in
 * shard 1 only.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { chooseAction } from '../../src/ai/baseline.js';
import { SIM_LISTS } from '../../src/data/lists.js';
import {
  createEngine,
  createScenario,
  type Action,
  type GameState,
} from '../../src/engine/index.js';
import { startGame } from '../../src/engine/test-helpers.js';
import { InvariantChecker } from './invariants.js';

const SEEDS = Number(process.env.SIM_SEEDS ?? 5);
const MAX_STEPS = 20_000;
const [SHARD, SHARDS] = (process.env.SIM_SHARD ?? '1/1').split('/').map(Number) as [number, number];
const inShard = (seed: number): boolean => (seed - 1) % SHARDS === SHARD - 1;

const results: { seed: number; winner: GameState['winner']; vp: [number, number]; ms: number }[] =
  [];

describe('full games, baseline NPC against itself', () => {
  const scenario = createScenario(SIM_LISTS);
  const engine = createEngine(scenario);
  startGame(engine, 0); // warm the set-up cache

  for (let seed = 1; seed <= SEEDS; seed++) {
    if (!inShard(seed)) continue;
    it(`seed ${seed} finishes five rounds with every invariant holding`, () => {
      const t0 = performance.now();
      const checker = new InvariantChecker(engine);
      let state = startGame(engine, seed);
      const actions: Action[] = [];
      checker.check(state, true);
      let turn = `${state.round}:${state.turnIndex}`;
      while (engine.decision(state)) {
        // A legal action always exists.
        const fallback = engine.defaultAction(state);
        engine.apply(state, fallback);
        const action = chooseAction(engine, state);
        actions.push(action);
        state = engine.apply(state, action).state;
        const now = `${state.round}:${state.turnIndex}`;
        checker.check(state, now !== turn);
        turn = now;
        if (actions.length > MAX_STEPS) throw new Error('game did not end');
      }
      checker.check(state, true);
      expect(state.status).toBe('ended');
      expect(state.round).toBe(scenario.rounds);
      expect(state.winner).not.toBeNull();

      // The same seed and actions reproduce the same game.
      let replay = startGame(engine, seed);
      for (const a of actions) replay = engine.apply(replay, a).state;
      expect(replay).toEqual(state);
      results.push({
        seed,
        winner: state.winner,
        vp: [state.players[0].vp, state.players[1].vp],
        ms: performance.now() - t0,
      });
    });
  }

  for (let seed = 1; seed <= Math.min(SEEDS, 3); seed++) {
    if (!inShard(seed)) continue;
    it(`alternating deployment, seed ${seed}: the state survives a JSON round trip in every phase`, () => {
      const checker = new InvariantChecker(engine);
      let state = engine.newGame(seed, { deploy: true });
      let where = '';
      for (let i = 0; engine.decision(state); i++) {
        const d = engine.decision(state);
        const deploying = d?.kind === 'place' && d.reason === 'deploy';
        const now = `${state.round}:${state.turnIndex}:${state.phase}`;
        // Every step of deployment, and the first step of every phase after it.
        checker.check(state, deploying || now !== where);
        where = now;
        state = engine.apply(state, chooseAction(engine, state)).state;
        if (i > MAX_STEPS) throw new Error('game did not end');
      }
      checker.check(state, true);
      expect(state.status).toBe('ended');
    });
  }

  it.runIf(SHARD === 1)('plays a game without invariant checks quickly', () => {
    // Warm-up: one untimed game without invariant checks, so the timed game is not the cold
    // first game (which is much slower on CI). Seed 0 is never one of the seeds above.
    let warm = startGame(engine, 0);
    while (engine.decision(warm)) warm = engine.apply(warm, chooseAction(engine, warm)).state;
    // The best of three plays of the same game: a busy CI machine slows one play, a slower engine
    // slows them all.
    let best = Infinity;
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      let state = startGame(engine, SEEDS + 1);
      while (engine.decision(state)) state = engine.apply(state, chooseAction(engine, state)).state;
      best = Math.min(best, performance.now() - t0);
      expect(state.status).toBe('ended');
    }
    // A game takes about 0.4 s on a development machine. This budget leaves room for slower
    // CI runners and still fails on a slowdown like the one that came with the first ability
    // framework (1.6 s per game), which is what a phone would feel most.
    expect(best).toBeLessThan(1200);
  });
});

afterAll(() => {
  if (results.length === 0) return;
  const wins = [0, 0, 0];
  for (const r of results) wins[r.winner === 'draw' ? 2 : (r.winner as number)]!++;
  const mean = (i: 0 | 1): string =>
    (results.reduce((n, r) => n + r.vp[i], 0) / results.length).toFixed(1);
  const ms = results.reduce((n, r) => n + r.ms, 0) / results.length;
  process.stdout.write(
    `\n${results.length} games: player 0 won ${wins[0]}, player 1 won ${wins[1]}, ${wins[2]} draws; ` +
      `mean VP ${mean(0)} / ${mean(1)}; ${ms.toFixed(0)} ms per game with invariants and replay\n`,
  );
});
