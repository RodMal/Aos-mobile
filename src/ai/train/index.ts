/**
 * Self-play training of the evaluation weights (M5h).
 *
 * 1. `selfPlayPositions` plays `games` exploring champion-vs-champion games and keeps every
 *    `main` decision's position from both sides; the owner's games (`ownerGamePositions`) add
 *    theirs.
 * 2. Each position is labelled with its game's outcome and final VP margin.
 * 3. `fitLogistic` fits the outcome on the features (`FEATURE_NAMES`, then the CP difference,
 *    then a side column for each matchup that soaks up player 0's (the army's) advantage in it and
 *    is dropped, so an army's win rate is never taken for the value of a feature). The logit
 *    weights are then scaled by one factor, fitted by least squares to the final VP margin, so
 *    the weights are in VP as the search's margins (`switchMargin`) and `cpValue` expect.
 *
 * 4. The search-order priors (M5l): for each kind of search candidate, by phase and option type
 *    (`order.<group>.<kind>`), the share of the searches offering it that picked it, smoothed
 *    (`(picked + 1) / (offered + 2)`). The search tries the likelier kinds first.
 *
 * The challenger is the champion with the fitted weights, `cpValue` and search-order priors, a
 * new version and the chosen feature switches. Pure and deterministic: the same inputs give the same config.
 */
import type { Engine } from '../../engine/index.js';
import { FEATURE_NAMES } from '../evaluate.js';
import type { NpcConfig } from '../params/schema.js';
import { fitLogistic, scaleTo } from './fit.js';
import { selfPlay, type OrderCounts, type Position, type SelfPlayOptions } from './positions.js';

export { carryForward } from './carry.js';
export type { GameDigest } from './digest.js';
export { reportGames, reportText, type DigestEntry, type GamesReport } from './report.js';
export { everyMatchup, matchupEngine, matchupOf, type ListPair } from './engines.js';
export {
  ownerGamePositions,
  parseOwnerGames,
  replayGames,
  type OwnerRecord,
  type ReplayedGame,
  type SkipReason,
} from './games.js';
export {
  compareGame,
  compareWholeGames,
  isHeldOutGame,
  lostGame,
  lostSelfPlayGame,
  playOn,
  summariseLost,
  turningPoints,
  turnStarts,
  withNewDice,
  type LostComparison,
  type LostGame,
  type LostPosition,
  type LostSummary,
} from './lost.js';
export {
  selfPlay,
  selfPlayPositions,
  trainingGameSeed,
  type OrderCounts,
  type Position,
} from './positions.js';

export interface TrainOptions extends Omit<SelfPlayOptions, 'champion'> {
  /** The config playing the self-play games, and the base of the challenger. */
  champion: NpcConfig;
  /** The challenger's version (default the champion's plus 1). */
  version?: number;
  /** The challenger's feature switches (default the champion's). */
  features?: Record<string, boolean>;
  /** Extra positions, from the owner's games. */
  extra?: readonly Position[];
  /** L2 penalty of the fit, per row (default 0.01). */
  l2?: number;
}

export interface TrainReport {
  positions: number;
  /** Mean log-loss of the fitted model on the training positions. */
  logLoss: number;
  /** VP per logit unit (the margin scale). */
  vpPerLogit: number;
}

/** Four significant digits: keeps the config readable and the file stable. */
const round = (v: number): number => (v === 0 ? 0 : Number(v.toPrecision(4)));

/** `values` less player 0's mean in each matchup (player 1's is its negation). */
function withoutArmies(positions: readonly Position[], values: readonly number[]): number[] {
  const sums = new Map<string | undefined, { sum: number; n: number }>();
  positions.forEach((p, i) => {
    const m = sums.get(p.matchup) ?? { sum: 0, n: 0 };
    sums.set(p.matchup, { sum: m.sum + p.side * values[i]!, n: m.n + 1 });
  });
  return positions.map((p, i) => {
    const { sum, n } = sums.get(p.matchup)!;
    return values[i]! - (p.side * sum) / n;
  });
}

/** Fits weights and cpValue (in VP) from labelled positions. */
export function fitWeights(
  positions: readonly Position[],
  l2 = 0.01,
): { weights: Record<string, number>; cpValue: number; report: TrainReport } {
  if (positions.length === 0) throw new Error('train: no positions');
  const matchups = [...new Set(positions.map((p) => p.matchup))];
  const xs = positions.map((p) => [...p.x, ...matchups.map((m) => (m === p.matchup ? p.side : 0))]);
  const ys = positions.map((p) => p.outcome);
  const w = fitLogistic(xs, ys, { l2 });
  const score = (x: readonly number[]) => x.reduce((s, v, j) => s + w[j]! * v, 0);
  let logLoss = 0;
  for (let i = 0; i < xs.length; i++) {
    const p = Math.min(1 - 1e-12, Math.max(1e-12, 1 / (1 + Math.exp(-score(xs[i]!)))));
    logLoss -= ys[i]! * Math.log(p) + (1 - ys[i]!) * Math.log(1 - p);
  }
  // The margin scale ignores the side columns: the search compares one player's options. With
  // several matchups each one's mean goes first, or an army's usual margin would set the scale.
  const scores = positions.map((p) => p.x.reduce((s, v, j) => s + w[j]! * v, 0));
  const margins = positions.map((p) => p.margin);
  const c =
    matchups.length > 1
      ? scaleTo(withoutArmies(positions, scores), withoutArmies(positions, margins))
      : scaleTo(scores, margins);
  const weights: Record<string, number> = {};
  FEATURE_NAMES.forEach((name, j) => (weights[name] = round(c * w[j]!)));
  return {
    weights,
    cpValue: round(c * w[FEATURE_NAMES.length]!),
    report: { positions: positions.length, logLoss: logLoss / xs.length, vpPerLogit: round(c) },
  };
}

/**
 * The search-order priors from the counts: each kind's smoothed pick rate,
 * `(picked + 1) / (offered + 2)`, in key order. The baseline's own choice (`base`) is always
 * searched first, so it gets none.
 */
export function fitOrderPriors(counts: OrderCounts): Record<string, number> {
  const out: Record<string, number> = {};
  for (const key of Object.keys(counts).sort()) {
    if (key.endsWith('.base')) continue;
    const c = counts[key]!;
    out[key] = round((c.picked + 1) / (c.offered + 2));
  }
  return out;
}

/** Plays the self-play games, fits, and returns the challenger config. */
export function train(
  engine: Engine,
  opts: TrainOptions,
): { config: NpcConfig; report: TrainReport } {
  const played = selfPlay(engine, opts);
  const positions = [...played.positions, ...(opts.extra ?? [])];
  const fit = fitWeights(positions, opts.l2);
  // The champion's old search-order priors are replaced by those fitted from these games.
  const priors = Object.fromEntries(
    Object.entries(opts.champion.priors).filter(([k]) => !k.startsWith('order.')),
  );
  const config: NpcConfig = {
    version: opts.version ?? opts.champion.version + 1,
    weights: fit.weights,
    priors: { ...priors, cpValue: fit.cpValue, ...fitOrderPriors(played.order) },
    features: { ...(opts.features ?? opts.champion.features) },
  };
  return { config, report: fit.report };
}

/** The config file text: stable key order, two-space indent, trailing newline. */
export function configText(config: NpcConfig): string {
  return JSON.stringify(config, null, 2) + '\n';
}
