import { describe, expect, it } from 'vitest';
import { DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD, SIM_LISTS } from '../../data/lists.js';
import type { GameState } from '../../engine/index.js';
import { GATE_SEEDS, lostJobs } from '../gate.js';
import { loadChampion, type NpcConfig } from '../index.js';
import { isHeldOutSeed } from '../seeds.js';
import { matchupEngine } from './engines.js';
import { labelPositions, selfPlay } from './positions.js';
import {
  compareGame,
  compareWholeGames,
  isHeldOutGame,
  lostSelfPlayGame,
  MIN_FALL,
  summariseLost,
  turningPoints,
  turnStarts,
  withNewDice,
  type LostComparison,
} from './lost.js';

const champion = loadChampion();
/** The baseline with the champion's weights: quick games, and the evaluation still reads them. */
const baseline: NpcConfig = { ...champion, version: 0, features: {} };
const engine = matchupEngine([SIM_LISTS[1], DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD]);
const game = lostSelfPlayGame(engine, 3, baseline)!;

const row = (margin: number): LostComparison => ({ matchup: 'a:b', margin, wins: 0 });

describe('lost positions', () => {
  it("keeps the loser's turns after which its evaluation fell most", () => {
    expect(game.matchup).toBe('seraphon:daughters-of-khaine');
    expect(game.positions.length).toBeGreaterThan(0);
    for (const p of game.positions) {
      expect(p.fall).toBeGreaterThanOrEqual(MIN_FALL);
      expect(p.state.active).toBe(p.loser);
      expect(engine.decision(p.state)).toMatchObject({ kind: 'main', player: p.loser });
    }
  });

  it('takes one start for each own turn and picks the largest falls, in game order', () => {
    // Only the VP difference counts here, so each turn's fall can be set by hand.
    const loser = game.positions[0]!.loser;
    const at = (round: number, vp: number): GameState => {
      const s = structuredClone(game.positions[0]!.state);
      s.round = round;
      s.players[loser].vp = vp;
      s.players[1 - loser]!.vp = 0;
      return s;
    };
    const states = [at(1, 0), at(1, 0), at(2, -6), at(3, -7), at(4, -17)];
    const starts = turnStarts(engine, states, loser);
    expect(starts.map((s) => s.round)).toEqual([1, 2, 3, 4]);
    expect(turnStarts(engine, states, loser === 0 ? 1 : 0)).toEqual([]);
    const falls = turningPoints(engine, { vpDiff: 1 }, starts, at(5, -17), loser);
    expect(falls.map((p) => [p.state.round, p.fall])).toEqual([
      [1, 6],
      [3, 10],
    ]);
  });

  it('gives the same dice for the same playout, new ones for another, and leaves the state', () => {
    const { state } = game.positions[0]!;
    const before = JSON.stringify(state);
    expect(withNewDice(state, 0)).toEqual(withNewDice(state, 0));
    expect(withNewDice(state, 0).rng).not.toEqual(withNewDice(state, 1).rng);
    expect(withNewDice(state, 0).rng).not.toEqual(state.rng);
    // The searches' look-ahead dice are new too: they come from the seed.
    expect(withNewDice(state, 0).seed).not.toEqual(withNewDice(state, 1).seed);
    expect(JSON.stringify(state)).toBe(before);
  });

  it('finds no difference between a config and itself', () => {
    const [same] = compareGame(game, [baseline], baseline, 1);
    expect(same).toEqual({ matchup: game.matchup, margin: 0, wins: 0 });
    expect(compareWholeGames(engine, 4, [baseline], baseline, 1)).toEqual([same]);
  }, 60_000);

  it('judges by the spread over games', () => {
    expect(summariseLost([5, 6, 7, 6].map(row))).toMatchObject({ games: 4, verdict: 'better' });
    expect(summariseLost([-5, -6, -7, -6].map(row)).verdict).toBe('worse');
    expect(summariseLost([20, -15, 10, -9].map(row)).verdict).toBe('same');
    expect(summariseLost([9].map(row)).verdict).toBe('same');
    expect(summariseLost([]).verdict).toBe('same');
  });

  it('adds exploring games from the lost positions to training', () => {
    const opts = { seed: 5, champion: baseline, games: 0, explore: 0.3 };
    expect(selfPlay(engine, opts).positions).toEqual([]);
    const { positions } = selfPlay(engine, { ...opts, lost: [game] });
    expect(positions.length).toBeGreaterThan(0);
    expect(new Set(positions.map((p) => p.matchup))).toEqual(new Set([game.matchup]));
    expect(selfPlay(engine, { ...opts, lost: [game] }).positions).toEqual(positions);
  }, 60_000);

  it('labels a draw as half a win for both sides', () => {
    const { state } = game.positions[0]!;
    const drawn = labelPositions(engine, [state], { ...state, winner: 'draw' });
    expect(drawn.map((p) => p.outcome)).toEqual([0.5, 0.5]);
  });
});

describe('what training may not see', () => {
  it("holds out about a third of the players' games, always the same ones", () => {
    const games = Array.from({ length: 600 }, (_, seed) => ({ seed, actions: [{ t: 'end' }] }));
    const held = games.filter(isHeldOutGame);
    expect(held.length).toBeGreaterThan(150);
    expect(held.length).toBeLessThan(250);
    expect(structuredClone(games).filter(isHeldOutGame)).toEqual(held);
  });

  it("the gate's lost games use held-out seeds its other games never play", () => {
    const seeds = lostJobs().map((j) => j.seed);
    expect(new Set(seeds).size).toBe(seeds.length);
    for (const s of seeds) {
      expect(isHeldOutSeed(s)).toBe(true);
      expect(isHeldOutSeed(s - GATE_SEEDS)).toBe(true);
    }
  });
});
