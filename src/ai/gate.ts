/**
 * The champion-versus-challenger gate (M5f). Pure: it counts finished games and judges the
 * counts. The games are played by `tests/strength/gate.test.ts`, sharded across CI runners.
 */
import { BUILT_IN_LISTS } from '../data/lists.js';
import type { NpcConfig } from './params/schema.js';
import { heldOutSeed } from './seeds.js';
import { everyMatchup, type ListPair } from './train/engines.js';
import { summariseLost, type LostComparison } from './train/lost.js';

/**
 * Seeds per matchup (`heldOutSeed(1..GATE_SEEDS)`, never used by training or selfplay); each is
 * played twice with the sides swapped, so 400 games. See HANDOVER for the count and margin.
 */
export const GATE_SEEDS = 200;
/** Playouts of each lost position, and whole games, by each champion (`src/ai/train/lost.ts`). */
export const LOST_SAMPLES = 2;
/** Champion-versus-champion games under `InvariantChecker`. */
export const INVARIANT_SEEDS = 4;
/** A new champion version must win at least this share of its games against main's champion. */
export const MIN_WIN_RATE_VS_MAIN = 0.55;
/**
 * Per-version "no worse" win-rate bar (owner ruling): a version whose own `ladder.json` entry
 * carries `shipRule: 'noWorse'` passes against main at >= 50% with a positive mean VP margin in
 * both quick-start and deploy games. Every other version keeps `MIN_WIN_RATE_VS_MAIN`.
 */
export const NO_WORSE_MIN_WIN_RATE = 0.5;
/** The branch's win rate against the baseline may fall this far below `ladder.json`. */
export const LADDER_TOLERANCE = 0.05;
/**
 * The fixed reduced search budget both sides use in CI (search nodes per decision), so the job
 * stays under its time limit. Applied as a cap by `withCiBudget`; configs with fewer nodes keep
 * theirs.
 */
export const CI_SEARCH_NODES = 6;

export function withCiBudget(config: NpcConfig): NpcConfig {
  const nodes = Math.min(config.priors.nodes ?? CI_SEARCH_NODES, CI_SEARCH_NODES);
  return { ...config, priors: { ...config.priors, nodes } };
}

/** True when the branch's champion version differs from main's. No main champion: false. */
export function versionBumped(branch: { version: number }, main: { version: number } | null) {
  return main !== null && branch.version !== main.version;
}

/**
 * Reads main's champion with `read`. When it cannot be read: in CI this throws (a gate that
 * fails open would let an untested champion ship); locally it warns and returns null, which
 * skips the comparison with main.
 */
export function resolveMainChampion(
  read: () => NpcConfig,
  ci: boolean,
  warn: (message: string) => void = () => {},
): NpcConfig | null {
  try {
    return read();
  } catch (e) {
    const reason = (e as Error).message.split('\n')[0];
    if (ci) {
      throw new Error(
        `strength gate: main's champion.json cannot be read (${reason}). CI must fetch origin/main; refusing to skip the comparison.`,
        { cause: e },
      );
    }
    warn(`strength gate: main's champion is not available (${reason}); comparison skipped`);
    return null;
  }
}

export type Matchup =
  'vsMain' | 'branchVsBaseline' | 'mainVsBaseline' | 'branchVsBaselineDeploy' | 'vsMainDeploy';

/** Every matchup name in report order (quick-start and deploy). */
export const ALL_MATCHUPS: readonly Matchup[] = [
  'branchVsBaseline',
  'branchVsBaselineDeploy',
  'mainVsBaseline',
  'vsMain',
  'vsMainDeploy',
];

/** One finished game from the point of view of the first-named side (A). */
export interface GameResult {
  matchup: Matchup;
  seed: number;
  /** A played second. */
  swapped: boolean;
  winner: 'A' | 'B' | 'draw';
  /** A's VP minus B's VP. */
  margin: number;
}

export interface Tally {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  meanVpMargin: number;
}

export function tally(results: readonly GameResult[]): Tally {
  const games = results.length;
  const wins = results.filter((r) => r.winner === 'A').length;
  const losses = results.filter((r) => r.winner === 'B').length;
  const margin = results.reduce((s, r) => s + r.margin, 0);
  return {
    games,
    wins,
    draws: games - wins - losses,
    losses,
    winRate: games ? wins / games : 0,
    meanVpMargin: games ? margin / games : 0,
  };
}

/** One lost-position job of the gate (RG7): main's champion plays itself on these lists. */
export interface LostJob {
  lists: ListPair;
  seed: number;
  deploy: boolean;
}

/**
 * The lost-position jobs: every built-in army against every other from both seats, once in quick
 * start and once with the deployment phase. Their seeds follow the ordinary games' in the
 * held-out range, so neither training nor the gate's other matchups ever play them.
 */
export function lostJobs(): LostJob[] {
  const pairs = everyMatchup(BUILT_IN_LISTS);
  return [false, true].flatMap((deploy, k) =>
    pairs.map((lists, i) => ({
      lists,
      deploy,
      seed: heldOutSeed(GATE_SEEDS + k * pairs.length + i + 1),
    })),
  );
}

/**
 * A lost-position job's results: from the lost positions (null when its game was a draw or had no
 * turning point), and in whole games on the same lists.
 */
export interface LostResult {
  lost: LostComparison | null;
  whole: LostComparison;
}

/** Pools the jobs' results: from lost positions, and in whole games. */
export function summariseJobs(results: readonly LostResult[]) {
  return {
    lost: summariseLost(results.map((r) => r.lost).filter((r) => r !== null)),
    whole: summariseLost(results.map((r) => r.whole)),
  };
}

/** Optional per-version ship rule recorded on a `ladder.json` entry. */
export type ShipRule = 'noWorse';

/** Gate rule applied to a version bump against main. */
export type GateRule = 'default' | ShipRule;

export interface LadderEntry extends Tally {
  version: number;
  shipRule?: ShipRule;
}

export interface Verdict {
  ok: boolean;
  problems: string[];
  /** Which vs-main rule applies to `branchVersion`. */
  rule: GateRule;
}

const expectedGames = GATE_SEEDS * 2;
const pct = (x: number) => `${(100 * x).toFixed(1)}%`;

export function judge(input: {
  branchVersion: number;
  bumped: boolean;
  results: readonly GameResult[];
  /** The lost-position results, one per `lostJobs` job; needed only for a version bump. */
  lost?: readonly LostResult[];
  ladder: readonly LadderEntry[];
}): Verdict {
  const { branchVersion, bumped, results, lost = [], ladder } = input;
  const problems: string[] = [];
  const of = (m: Matchup) => tally(results.filter((r) => r.matchup === m));

  const base = of('branchVsBaseline');
  if (base.games !== expectedGames) {
    problems.push(`branch vs baseline: ${base.games} games played, expected ${expectedGames}`);
  }
  const deployBase = of('branchVsBaselineDeploy');
  if (deployBase.games !== expectedGames) {
    problems.push(
      `branch vs baseline (deploy): ${deployBase.games} games played, expected ${expectedGames}`,
    );
  }
  const recorded = ladder.find((e) => e.version === branchVersion);
  const rule: GateRule = recorded?.shipRule === 'noWorse' ? 'noWorse' : 'default';
  const minWinRate = rule === 'noWorse' ? NO_WORSE_MIN_WIN_RATE : MIN_WIN_RATE_VS_MAIN;

  if (!recorded) {
    problems.push(`ladder.json has no entry for champion version ${branchVersion}`);
  } else if (base.winRate < recorded.winRate - LADDER_TOLERANCE) {
    problems.push(
      `champion v${branchVersion} wins ${pct(base.winRate)} against the baseline; ` +
        `the ladder records ${pct(recorded.winRate)} (tolerance ${pct(LADDER_TOLERANCE)})`,
    );
  }

  if (bumped) {
    const main = of('vsMain');
    if (main.games !== expectedGames) {
      problems.push(`vs main: ${main.games} games played, expected ${expectedGames}`);
    }
    if (main.winRate < minWinRate) {
      problems.push(
        `new champion wins ${pct(main.winRate)} against main's; ${pct(minWinRate)} needed (${rule} rule)`,
      );
    }
    if (!(main.meanVpMargin > 0)) {
      problems.push(`mean VP margin against main's champion is ${main.meanVpMargin.toFixed(2)}`);
    }

    const mainDeploy = of('vsMainDeploy');
    if (mainDeploy.games !== expectedGames) {
      problems.push(
        `vs main (deploy): ${mainDeploy.games} games played, expected ${expectedGames}`,
      );
    }
    if (mainDeploy.winRate < minWinRate) {
      problems.push(
        `new champion wins ${pct(mainDeploy.winRate)} against main's (deploy); ${pct(minWinRate)} needed (${rule} rule)`,
      );
    }
    if (!(mainDeploy.meanVpMargin > 0)) {
      problems.push(
        `mean VP margin against main's champion (deploy) is ${mainDeploy.meanVpMargin.toFixed(2)}`,
      );
    }

    // Lost positions (RG7): better than main's champion, or under `noWorse` not clearly worse;
    // and in whole games with every army never clearly worse.
    const wanted = lostJobs().length;
    if (lost.length !== wanted) {
      problems.push(`lost positions: ${lost.length} games played, expected ${wanted}`);
    }
    const { lost: from, whole } = summariseJobs(lost);
    if (from.verdict === 'worse' || (rule === 'default' && !(from.margin > 0))) {
      problems.push(
        `from lost positions the new champion scores ${from.margin.toFixed(2)} VP against main's (standard error ${from.marginSe.toFixed(2)}, ${from.games} games)`,
      );
    }
    if (whole.verdict === 'worse') {
      problems.push(
        `over all armies the new champion is clearly worse: ${whole.margin.toFixed(2)} VP a game (standard error ${whole.marginSe.toFixed(2)}, ${whole.games} games)`,
      );
    }
  }
  return { ok: problems.length === 0, problems, rule };
}
