/**
 * Lost positions (RG7): where a lost game turned, played on again to compare two configs.
 *
 * 1. From a finished game the loser's own turn starts are kept, each with its evaluation from the
 *    loser's side. The turns after which the evaluation fell most are the lost positions: the
 *    state before anything of that turn was decided (`turningPoints`).
 * 2. Each position is played on to the end many times with new dice. A challenger and the
 *    champion take the loser's seat in turn, on the same dice seeds and against the same
 *    opponent (`comparePosition`), so one lost game gives several paired comparisons.
 * 3. The games, not the playouts, are what vary independently: the mean difference and its
 *    standard error are taken over games (`compareLost`).
 *
 * Training and the gate never share a game. Self-play games are split by their seed: training
 * seeds never fall in the gate's reserved range (`src/ai/seeds.ts`), and the gate's lost games
 * use the part of that range its ordinary games leave free (`src/ai/gate.ts`). Players' games are
 * split once by a hash of what was played (`isHeldOutGame`): a third is held out.
 *
 * Pure: no clock, no I/O.
 */
import { opponent, type Engine, type GameState, type PlayerId } from '../../engine/index.js';
import { evaluate, features, type Weights } from '../evaluate.js';
import { chooseNpcAction, type NpcConfig } from '../index.js';
import { mixSeed, type Policy } from '../search.js';
import { matchupOf } from './engines.js';

/** One lost position: the loser is about to start this turn. */
export interface LostPosition {
  state: GameState;
  /** The player who went on to lose: the seat the compared configs take. */
  loser: PlayerId;
  /** How far the loser's evaluation (in VP) fell from here to its next turn start or the end. */
  fall: number;
}

/** The lost positions of one game: the unit the comparison counts. */
export interface LostGame {
  engine: Engine;
  /** The armies, player 0's faction first (`matchupOf`). */
  matchup: string;
  positions: LostPosition[];
}

/** Lost positions kept from each game. */
export const POSITIONS_PER_GAME = 2;
/** A turn after which the evaluation fell by less than this (in VP) did not lose the game. */
export const MIN_FALL = 1;
/** One players' game in this many is held out for the gate. */
const HOLD_OUT_ONE_IN = 3;
/** Salt for the dice of a playout, so they are neither the game's own nor a search's. */
const PLAY_ON_SALT = 0x6c05;

/** The `count` largest falls among the loser's turn starts, in game order. `end` is the final state. */
export function turningPoints(
  engine: Engine,
  weights: Weights,
  starts: readonly GameState[],
  end: GameState,
  loser: PlayerId,
  count = POSITIONS_PER_GAME,
): LostPosition[] {
  const value = (s: GameState) => evaluate(weights, features(engine, s, loser));
  const values = [...starts, end].map(value);
  return starts
    .map((state, i): LostPosition => ({ state, loser, fall: values[i]! - values[i + 1]! }))
    .filter((p) => p.fall >= MIN_FALL)
    .sort((a, b) => b.fall - a.fall || a.state.round - b.state.round)
    .slice(0, count)
    .sort((a, b) => a.state.round - b.state.round);
}

/** The first `main` decision of each of `player`'s own turns, from a game's states in order. */
export function turnStarts(
  engine: Engine,
  states: readonly GameState[],
  player: PlayerId,
): GameState[] {
  const out: GameState[] = [];
  let turn = '';
  for (const s of states) {
    const key = `${s.round}:${s.turnIndex}`;
    if (s.active !== player || key === turn) continue;
    const d = engine.decision(s);
    if (d?.kind !== 'main' || d.player !== player) continue;
    turn = key;
    out.push(s);
  }
  return out;
}

/** Plays from `state` to the end; null if it does not end within `maxSteps`. */
function playToEnd(
  engine: Engine,
  state: GameState,
  policies: readonly [Policy, Policy],
  see?: (state: GameState) => void,
  maxSteps = 20_000,
): GameState | null {
  let s = state;
  for (let i = 0; i < maxSteps; i++) {
    const d = engine.decision(s);
    if (!d) return s;
    see?.(s);
    s = engine.apply(s, policies[d.player](engine, s)).state;
  }
  return null;
}

const policyOf =
  (config: NpcConfig): Policy =>
  (engine, state) =>
    chooseNpcAction(engine, state, config);

/**
 * Plays `champion` against itself from `seed` and returns the loser's lost positions; null for a
 * draw. A game lost without a turning point has no positions.
 */
export function lostSelfPlayGame(
  engine: Engine,
  seed: number,
  champion: NpcConfig,
  opts: { deploy?: boolean } = {},
): LostGame | null {
  const npc = policyOf(champion);
  const start = opts.deploy ? engine.newGame(seed, { deploy: true }) : engine.newGame(seed);
  const states: GameState[] = [];
  const end = playToEnd(engine, start, [npc, npc], (s) => states.push(s));
  if (!end || end.winner === null || end.winner === 'draw') return null;
  return lostGame(engine, champion.weights, states, end, opponent(end.winner));
}

/** The lost positions of a game `loser` lost, from its states in order and its final state. */
export function lostGame(
  engine: Engine,
  weights: Weights,
  states: readonly GameState[],
  end: GameState,
  loser: PlayerId,
): LostGame {
  const starts = turnStarts(engine, states, loser);
  return {
    engine,
    matchup: matchupOf(engine),
    positions: turningPoints(engine, weights, starts, end, loser),
  };
}

/** The same position with the dice of playout number `sample`. */
export function withNewDice(state: GameState, sample: number): GameState {
  return { ...state, rng: mixSeed(state.seed, state.round, state.turnIndex, PLAY_ON_SALT, sample) };
}

/** How one config did from a position: its mean final VP margin and its share of wins. */
export interface PlayOn {
  margin: number;
  /** Wins, with a draw as half. */
  wins: number;
}

/** Plays `position` on `samples` times with `config` in the loser's seat. */
export function playOn(
  engine: Engine,
  position: LostPosition,
  config: NpcConfig,
  rival: NpcConfig,
  samples: number,
): PlayOn {
  const { state, loser } = position;
  const [me, them] = [policyOf(config), policyOf(rival)];
  const policies: [Policy, Policy] = loser === 0 ? [me, them] : [them, me];
  let margin = 0;
  let wins = 0;
  for (let i = 0; i < samples; i++) {
    const end = playToEnd(engine, withNewDice(state, i), policies);
    if (!end) throw new Error('lost position: a playout did not end');
    margin += end.players[loser].vp - end.players[opponent(loser)].vp;
    wins += end.winner === loser ? 1 : end.winner === 'draw' ? 0.5 : 0;
  }
  return { margin: margin / samples, wins: wins / samples };
}

/** One lost game's comparison: a challenger's results less the champion's, over its positions. */
export interface LostComparison {
  matchup: string;
  /** Mean VP margin, challenger less champion. */
  margin: number;
  /** Win share, challenger less champion. */
  wins: number;
}

/**
 * Plays every position of `game` on with each challenger and with `champion` in the loser's seat,
 * always against `champion` and on the same dice seeds. One comparison for each challenger; none
 * when the game has no positions.
 */
export function compareGame(
  game: LostGame,
  challengers: readonly NpcConfig[],
  champion: NpcConfig,
  samples: number,
): LostComparison[] {
  const { engine } = game;
  const n = game.positions.length;
  if (n === 0) return [];
  const own = game.positions.map((p) => playOn(engine, p, champion, champion, samples));
  return challengers.map((c) => {
    const theirs = game.positions.map((p) => playOn(engine, p, c, champion, samples));
    const gain = (k: keyof PlayOn) => theirs.reduce((s, r, i) => s + r[k] - own[i]![k], 0) / n;
    return { matchup: game.matchup, margin: gain('margin'), wins: gain('wins') };
  });
}

export interface LostSummary {
  games: number;
  /** Mean VP margin gained over the champion, and its standard error over games. */
  margin: number;
  marginSe: number;
  /** Win share gained over the champion, and its standard error. */
  wins: number;
  winsSe: number;
  /** `better` or `worse` when the VP difference is more than two standard errors from 0. */
  verdict: 'better' | 'worse' | 'same';
}

function meanAndSe(xs: readonly number[]): [number, number] {
  const n = xs.length;
  if (n === 0) return [0, 0];
  const mean = xs.reduce((s, x) => s + x, 0) / n;
  if (n === 1) return [mean, Infinity];
  const variance = xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1);
  return [mean, Math.sqrt(variance / n)];
}

/** Pools the comparisons, one per lost game. */
export function summariseLost(results: readonly LostComparison[]): LostSummary {
  const [margin, marginSe] = meanAndSe(results.map((r) => r.margin));
  const [wins, winsSe] = meanAndSe(results.map((r) => r.wins));
  const verdict = margin > 2 * marginSe ? 'better' : margin < -2 * marginSe ? 'worse' : 'same';
  return { games: results.length, margin, marginSe, wins, winsSe, verdict };
}

/** FNV-1a over the text: the same on every machine. */
function hashText(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return mixSeed(h);
}

/**
 * True when a player's game is held out for the gate, false when training may use it. It depends
 * only on what was played (seed and actions), so a game sent twice or fetched again never
 * changes side.
 */
export function isHeldOutGame(record: { seed: number; actions: readonly unknown[] }): boolean {
  return hashText(JSON.stringify([record.seed, record.actions])) % HOLD_OUT_ONE_IN === 0;
}
