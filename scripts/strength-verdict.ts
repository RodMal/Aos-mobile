/**
 * Judges the champion gate from the shard files the `strength` CI matrix wrote:
 *
 *   pnpm strength:verdict <dir>
 */
import { readdirSync, readFileSync } from 'node:fs';
import {
  ALL_MATCHUPS,
  GATE_SEEDS,
  MIN_WIN_RATE_VS_MAIN,
  NO_WORSE_MIN_WIN_RATE,
  judge,
  tally,
  type GameResult,
  type LadderEntry,
  type LostResult,
} from '../src/ai/gate.js';
import { summariseLost } from '../src/ai/train/lost.js';
import ladder from '../src/ai/params/ladder.json';

const dir = process.argv[2];
if (!dir) throw new Error('usage: strength-verdict <dir>');
const files = readdirSync(dir)
  .filter((f) => /^shard-\d+\.json$/.test(f))
  .sort();
if (files.length === 0) throw new Error(`no shard files in ${dir}`);

const shards = files.map(
  (f) =>
    JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')) as {
      branchVersion: number;
      bumped: boolean;
      results: GameResult[];
      lost: LostResult[];
    },
);
const { branchVersion, bumped } = shards[0]!;
if (shards.some((s) => s.branchVersion !== branchVersion || s.bumped !== bumped)) {
  throw new Error('shards disagree about the champion version');
}
const results = shards.flatMap((s) => s.results);
const lost = shards.flatMap((s) => s.lost);
const fmtArmy = (sub: readonly GameResult[]) => {
  const t = tally(sub);
  const sign = t.meanVpMargin >= 0 ? '+' : '';
  return `${t.wins}-${t.draws}-${t.losses} (${(100 * t.winRate).toFixed(1)}%, ${sign}${t.meanVpMargin.toFixed(2)} VP)`;
};
for (const m of ALL_MATCHUPS) {
  const sub = results.filter((r) => r.matchup === m);
  const t = tally(sub);
  if (t.games) {
    console.log(`${m} (${GATE_SEEDS} seeds x 2 sides): ${JSON.stringify(t)}`);
    console.log(
      `  as Sylvaneth: ${fmtArmy(sub.filter((r) => !r.swapped))} | as Seraphon: ${fmtArmy(sub.filter((r) => r.swapped))}`,
    );
  }
}
if (lost.length) {
  console.log(`lost positions: ${JSON.stringify(summariseLost(lost.filter((r) => r !== null)))}`);
}
const verdict = judge({
  branchVersion,
  bumped,
  results,
  lost,
  ladder: ladder.entries as LadderEntry[],
});
const minRate = verdict.rule === 'noWorse' ? NO_WORSE_MIN_WIN_RATE : MIN_WIN_RATE_VS_MAIN;
const ruleInfo = `rule: ${verdict.rule} (>=${(100 * minRate).toFixed(0)}%, meanVpMargin > 0)`;
if (!verdict.ok) {
  console.error(
    `gate failed (champion v${branchVersion}${bumped ? ', version bump' : ''}, ${ruleInfo})`,
  );
  for (const p of verdict.problems) console.error(`FAIL: ${p}`);
  process.exit(1);
}
console.log(
  `gate passed (champion v${branchVersion}${bumped ? ', version bump' : ''}, ${ruleInfo})`,
);
