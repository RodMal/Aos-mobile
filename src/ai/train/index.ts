/**
 * Self-play training of the evaluation weights (M5h).
 *
 * 1. `selfPlayPositions` plays `games` exploring champion-vs-champion games and keeps every
 *    `main` decision's position from both sides; the owner's games (`ownerGamePositions`) add
 *    theirs.
 * 2. Each position is labelled with its game's outcome and final VP margin.
 * 3. `fitLogistic` fits the outcome on the features (`FEATURE_NAMES`, then the CP difference,
 *    then a side column that soaks up player 0's (the army's) advantage and is dropped). The logit
 *    weights are then scaled by one factor, fitted by least squares to the final VP margin, so
 *    the weights are in VP as the search's margins (`switchMargin`) and `cpValue` expect.
 *
 * The challenger is the champion with the fitted weights and `cpValue`, a new version and the
 * chosen feature switches. Pure and deterministic: the same inputs give the same config.
 */
import type { Engine } from '../../engine/index.js';
import { FEATURE_NAMES } from '../evaluate.js';
import type { NpcConfig } from '../params/schema.js';
import { fitLogistic, scaleTo } from './fit.js';
import { selfPlayPositions, type Position, type SelfPlayOptions } from './positions.js';

export { ownerGamePositions, parseOwnerGames, type OwnerRecord } from './games.js';
export { selfPlayPositions, trainingGameSeed, type Position } from './positions.js';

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

/** Fits weights and cpValue (in VP) from labelled positions. */
export function fitWeights(
  positions: readonly Position[],
  l2 = 0.01,
): { weights: Record<string, number>; cpValue: number; report: TrainReport } {
  if (positions.length === 0) throw new Error('train: no positions');
  const xs = positions.map((p) => [...p.x, p.side]);
  const ys = positions.map((p) => p.outcome);
  const w = fitLogistic(xs, ys, { l2 });
  const score = (x: readonly number[]) => x.reduce((s, v, j) => s + w[j]! * v, 0);
  let logLoss = 0;
  for (let i = 0; i < xs.length; i++) {
    const p = Math.min(1 - 1e-12, Math.max(1e-12, 1 / (1 + Math.exp(-score(xs[i]!)))));
    logLoss -= ys[i]! * Math.log(p) + (1 - ys[i]!) * Math.log(1 - p);
  }
  // The margin scale ignores the side column: the search compares one player's options.
  const scores = positions.map((p) => p.x.reduce((s, v, j) => s + w[j]! * v, 0));
  const c = scaleTo(
    scores,
    positions.map((p) => p.margin),
  );
  const weights: Record<string, number> = {};
  FEATURE_NAMES.forEach((name, j) => (weights[name] = round(c * w[j]!)));
  return {
    weights,
    cpValue: round(c * w[FEATURE_NAMES.length]!),
    report: { positions: positions.length, logLoss: logLoss / xs.length, vpPerLogit: round(c) },
  };
}

/** Plays the self-play games, fits, and returns the challenger config. */
export function train(
  engine: Engine,
  opts: TrainOptions,
): { config: NpcConfig; report: TrainReport } {
  const positions = [...selfPlayPositions(engine, opts), ...(opts.extra ?? [])];
  const fit = fitWeights(positions, opts.l2);
  const config: NpcConfig = {
    version: opts.version ?? opts.champion.version + 1,
    weights: fit.weights,
    priors: { ...opts.champion.priors, cpValue: fit.cpValue },
    features: { ...(opts.features ?? opts.champion.features) },
  };
  return { config, report: fit.report };
}

/** The config file text: stable key order, two-space indent, trailing newline. */
export function configText(config: NpcConfig): string {
  return JSON.stringify(config, null, 2) + '\n';
}
