/**
 * Training positions for the evaluation weights (M5h). A position is the evaluation features
 * of a state seen from one player, labelled with how that player's game ended: the outcome
 * (1 win, 0.5 draw, 0 loss) and the final VP margin.
 *
 * Positions come from champion-vs-champion games. Variety comes from the game seeds and from a
 * training-only seeded choice: at a decision where the champion's search would compare
 * candidates (`searchPlan` with every switch on), with probability `explore` the player takes
 * one of the first `topK` candidates at random instead. That choice draws from its own
 * generator, seeded from the training seed and the game; it never reads `state.rng` and never
 * uses `Math.random`, so a training run repeats exactly.
 *
 * Pure: no clock, no I/O.
 */
import type { Action, Engine, GameState, PlayerId } from '../../engine/index.js';
import { RngCursor } from '../../engine/rng.js';
import { chooseAction } from '../baseline.js';
import { observeSearch, orderKey, searchPlan } from '../champion.js';
import { features } from '../evaluate.js';
import { chooseNpcAction, type NpcConfig } from '../index.js';
import { mixSeed } from '../search.js';
import { isHeldOutSeed } from '../seeds.js';
import { matchupOf } from './engines.js';
import { withNewDice, type LostGame } from './lost.js';

/** One labelled position from one player's side. */
export interface Position {
  /** `features(...)` for the player, then the CP difference (own minus opponent's). */
  x: number[];
  /** +1 when the player is player 0, -1 for player 1: lets the fit absorb a side advantage. */
  side: 1 | -1;
  /** 1 win, 0.5 draw, 0 loss. */
  outcome: number;
  /** The player's final VP minus the opponent's. */
  margin: number;
  /** The armies, player 0's faction first (`matchupOf`): each matchup gets its own `side` column. */
  matchup?: string;
}

export interface SelfPlayOptions {
  /** The training seed: every game seed and exploration choice derive from it. */
  seed: number;
  games: number;
  /** Both sides play this config (the champion). */
  champion: NpcConfig;
  /** Chance of an exploration move at a decision with search candidates (default 0.15). */
  explore?: number;
  /** Exploration picks among the first `topK` candidates (default 3). */
  topK?: number;
  /** Stop a game after this many actions (default 20 000); a truncated game yields nothing. */
  maxSteps?: number;
  /** The matchups the games rotate over, game by game (default: only the engine passed in). */
  engines?: readonly Engine[];
  /**
   * Extra exploring games that start where a game was lost (`src/ai/train/lost.ts`), so the
   * positions the champion loses from weigh more. Each is played once from each position.
   */
  lost?: readonly LostGame[];
}

/** Salt for re-mixing a training seed that landed in the held-out range. */
const HELD_OUT_SALT = 0x4e1d;

/** Salt for the exploration generator, so it never shares a stream with the game dice. */
const EXPLORE_SALT = 0x7a41;

/** Salt for the exploration generator of the games that start from a lost position. */
const LOST_SALT = 0x10c7;

/** Candidates come from every M5e switch, whatever the champion has switched on. */
const ALL_SWITCHES = { targets: true, fightOrder: true, charges: true };

/** The game seed of training game `g`; never in the gate's held-out range (M5q). */
export function trainingGameSeed(seed: number, g: number): number {
  const s = mixSeed(seed, g) & 0x7fffffff;
  return isHeldOutSeed(s) ? mixSeed(seed, g, HELD_OUT_SALT) & 0x3fffffff : s;
}

/** The two positions (one per side) of `state`, labelled by the final state `end`. */
export function labelPositions(engine: Engine, states: readonly GameState[], end: GameState) {
  const out: Position[] = [];
  const vp = [end.players[0].vp, end.players[1].vp] as const;
  const matchup = matchupOf(engine);
  for (const s of states) {
    for (const p of [0, 1] as const) {
      const them = (1 - p) as PlayerId;
      const outcome = end.winner === null || end.winner === 'draw' ? 0.5 : end.winner === p ? 1 : 0;
      out.push({
        x: [...features(engine, s, p), s.players[p].cp - s.players[them].cp],
        side: p === 0 ? 1 : -1,
        outcome,
        margin: vp[p] - vp[them],
        matchup,
      });
    }
  }
  return out;
}

/** True for the states that become positions: each `main` decision. */
export function isSampled(engine: Engine, state: GameState): boolean {
  return engine.decision(state)?.kind === 'main';
}

/**
 * Plays one exploring champion-vs-champion game from `start` (a new game's first state, or a lost
 * position); returns its sampled states and final state.
 */
export function playExploringGame(
  engine: Engine,
  start: GameState,
  rng: RngCursor,
  opts: SelfPlayOptions,
): { states: GameState[]; end: GameState; truncated: boolean } {
  const explore = opts.explore ?? 0.15;
  const topK = Math.max(1, Math.floor(opts.topK ?? 3));
  const maxSteps = opts.maxSteps ?? 20_000;
  const probe: NpcConfig = { ...opts.champion, features: ALL_SWITCHES };
  const states: GameState[] = [];
  let state = start;
  let steps = 0;
  for (; steps < maxSteps; steps++) {
    if (!engine.decision(state)) break;
    if (isSampled(engine, state)) states.push(state);
    let action: Action | null = null;
    if (explore > 0) {
      const plan = searchPlan(engine, state, probe, chooseAction(engine, state));
      if (plan && plan.candidates.length > 1 && rng.next() < explore) {
        const k = Math.min(topK, plan.candidates.length);
        action = plan.candidates[rng.int(0, k - 1)]!;
      }
    }
    action ??= chooseNpcAction(engine, state, opts.champion);
    state = engine.apply(state, action).state;
  }
  return { states, end: state, truncated: state.winner === null && steps >= maxSteps };
}

/**
 * How often each kind of search candidate was offered and picked, by `order.<group>.<kind>`
 * (group: the phase and option type, such as `charge` or `pileIn`; M5l).
 */
export type OrderCounts = Record<string, { offered: number; picked: number }>;

/** Labelled positions from `opts.games` exploring self-play games. */
export function selfPlayPositions(engine: Engine, opts: SelfPlayOptions): Position[] {
  return selfPlay(engine, opts).positions;
}

/**
 * Plays the exploring self-play games: their labelled positions, and the search-order counts
 * of every search the champion made in them (exploration moves are not searches, so they do
 * not count).
 */
export function selfPlay(
  engine: Engine,
  opts: SelfPlayOptions,
): { positions: Position[]; order: OrderCounts } {
  const out: Position[] = [];
  const order: OrderCounts = {};
  const engines = opts.engines?.length ? opts.engines : [engine];
  observeSearch((group, kinds, picked) => {
    kinds.forEach((kind, i) => {
      const c = (order[orderKey(group, kind)] ??= { offered: 0, picked: 0 });
      c.offered++;
      if (i === picked) c.picked++;
    });
  });
  try {
    for (let g = 0; g < opts.games; g++) {
      const rng = new RngCursor(mixSeed(opts.seed, g, EXPLORE_SALT));
      const on = engines[g % engines.length]!;
      // The NPC answers the pre-battle choices too (I119).
      const start = on.newGame(trainingGameSeed(opts.seed, g));
      const game = playExploringGame(on, start, rng, opts);
      if (game.truncated) continue;
      out.push(...labelPositions(on, game.states, game.end));
    }
    opts.lost?.forEach((lost, g) => {
      lost.positions.forEach((p, i) => {
        const rng = new RngCursor(mixSeed(opts.seed, g, i, EXPLORE_SALT, LOST_SALT));
        const start = withNewDice(p.state, mixSeed(opts.seed, i));
        const game = playExploringGame(lost.engine, start, rng, opts);
        if (!game.truncated) out.push(...labelPositions(lost.engine, game.states, game.end));
      });
    });
  } finally {
    observeSearch(null);
  }
  return { positions: out, order };
}
