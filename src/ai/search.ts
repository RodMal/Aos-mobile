/**
 * The search core for the NPC (M5d). Building blocks only; no feature uses them yet.
 *
 * - `forkChance` gives a copy of the state whose future dice come from a seed mixed from the
 *   game seed, the round, the turn, a salt and a sample index. It never reads `state.rng`, so
 *   a search can never see the real dice: two states that differ only in `rng` fork to the
 *   same copies.
 * - `resolve` applies one candidate action and answers every sub-decision that follows (attack
 *   rolls, reactions, the opponent's answers) until `player` next has a `main` or `fightPick`
 *   decision, or the game ends.
 * - `pickBest` scores candidates in order and keeps the best, stopping once the budget's
 *   search steps are spent. A search step is one candidate scored; the budget object is shared,
 *   so nested searches draw on the same count. The budget never measures wall-clock time.
 *
 * Pure: no DOM, clock or `Math.random`. The input state is never changed (`engine.apply`
 * copies), and all randomness during a search comes from the forked seed.
 */
import {
  IllegalActionError,
  type Action,
  type Engine,
  type GameState,
  type PlayerId,
} from '../engine/index.js';

/** Answers a decision: the baseline's `chooseAction` has this shape. */
export type Policy = (engine: Engine, state: GameState) => Action;

/** Search steps allowed (`nodes`) and spent so far (`used`). Shared by nested searches. */
export interface SearchBudget {
  readonly nodes: number;
  used: number;
}

/** A fresh budget of `nodes` search steps. */
export function searchBudget(nodes: number): SearchBudget {
  return { nodes: Math.max(0, Math.floor(nodes)), used: 0 };
}

/** The 32-bit finaliser of MurmurHash3: spreads every input bit over the output. */
function fmix32(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Mixes the inputs, in order, into one uint32 seed. */
export function mixSeed(...parts: readonly number[]): number {
  let h = 0x9e3779b9;
  for (const p of parts) h = fmix32((h ^ (Math.trunc(p) >>> 0)) + 0x7f4a7c15);
  return h;
}

/**
 * A copy of `state` whose dice come from `mixSeed(seed, round, turnIndex, salt, sample)`,
 * never from `state.rng`. The same salt and sample give the same dice (common random numbers
 * across candidates); different samples give independent rolls.
 */
export function forkChance(state: GameState, salt: number, sample: number): GameState {
  return {
    ...state,
    rng: mixSeed(state.seed, state.round, state.turnIndex, salt, sample),
  };
}

/** Sub-decisions answered after one action before `resolve` gives up (a loop guard). */
export const RESOLVE_MAX_ACTIONS = 2000;

/** Decision kinds at which `resolve` hands control back to `player`. */
const CONTROL = new Set(['main', 'fightPick']);

/**
 * Applies `action` (as `player`) and then answers every following decision with
 * `opponentModel` (the opponent's, and `player`'s own sub-decisions such as targets,
 * placements and reactions, unless `ownModel` is given) until `player` next has a `main` or
 * `fightPick` decision, or the game ends. Throws `IllegalActionError` if `action` is illegal.
 *
 * The dice rolled are those of the state passed in: call it on a `forkChance` copy.
 */
export function resolve(
  engine: Engine,
  state: GameState,
  action: Action,
  player: PlayerId,
  opponentModel: Policy,
  ownModel: Policy = opponentModel,
): GameState {
  let s = engine.apply(state, action).state;
  for (let i = 0; i < RESOLVE_MAX_ACTIONS; i++) {
    const d = engine.decision(s);
    if (!d) return s;
    if (d.player === player && CONTROL.has(d.kind)) return s;
    const model = d.player === player ? ownModel : opponentModel;
    s = engine.apply(s, model(engine, s)).state;
  }
  return s;
}

export interface Picked<T> {
  /** The best candidate, or undefined when none was scored (or all were rejected). */
  best: T | undefined;
  /** Its score (-Infinity when there is none). */
  value: number;
  /** Search steps this call spent. */
  steps: number;
}

/**
 * Scores `candidates` in order, one search step each, and returns the highest. Ties keep the
 * earlier candidate, so the result depends only on the order and the scores. Stops before
 * scoring a candidate once `budget.used` has reached `budget.nodes`. A score of `null` or a
 * non-finite number rejects the candidate (for example an illegal action).
 */
export function pickBest<T>(
  candidates: readonly T[],
  score: (candidate: T, budget: SearchBudget) => number | null,
  budget: SearchBudget,
): Picked<T> {
  let best: T | undefined;
  let value = -Infinity;
  let steps = 0;
  for (const c of candidates) {
    if (budget.used >= budget.nodes) break;
    budget.used++;
    steps++;
    const v = score(c, budget);
    if (v === null || !Number.isFinite(v)) continue;
    if (best === undefined || v > value) {
      best = c;
      value = v;
    }
  }
  return { best, value, steps };
}

export interface SearchOptions {
  /** Answers the decisions after each candidate (see `resolve`). */
  opponentModel: Policy;
  /** Answers `player`'s own sub-decisions; defaults to `opponentModel`. */
  ownModel?: Policy;
  /** Forked dice samples averaged per candidate (default 1). */
  samples?: number;
  /** Salt for `forkChance`, so different decisions in one turn roll different dice (default 0). */
  salt?: number;
}

/**
 * One-ply search: for each candidate action, resolves it on `samples` forked copies of the
 * state and averages `value(state after, player)`. Returns the best legal candidate, or
 * `engine.defaultAction(state)` when none was chosen (no candidates, no budget, or all
 * illegal). Every candidate sees the same forked dice, never the real ones.
 */
export function searchAction(
  engine: Engine,
  state: GameState,
  player: PlayerId,
  candidates: readonly Action[],
  value: (after: GameState, player: PlayerId) => number,
  budget: SearchBudget,
  opts: SearchOptions,
): Action {
  const samples = Math.max(1, Math.floor(opts.samples ?? 1));
  const salt = opts.salt ?? 0;
  const picked = pickBest(
    candidates,
    (action) => {
      let total = 0;
      for (let k = 0; k < samples; k++) {
        const fork = forkChance(state, salt, k);
        let after: GameState;
        try {
          after = resolve(engine, fork, action, player, opts.opponentModel, opts.ownModel);
        } catch (e) {
          if (e instanceof IllegalActionError) return null;
          throw e;
        }
        total += value(after, player);
      }
      return total / samples;
    },
    budget,
  );
  return picked.best ?? engine.defaultAction(state);
}
