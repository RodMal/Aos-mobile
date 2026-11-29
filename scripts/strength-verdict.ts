/**
 * Judges the champion gate from the shard files the `strength` CI matrix wrote:
 *
 *   pnpm strength:verdict <dir>
 */
import { readdirSync, readFileSync } from 'node:fs';
import { GATE_SEEDS, judge, tally, type GameResult, type LadderEntry } from '../src/ai/gate.js';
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
    },
);
const { branchVersion, bumped } = shards[0]!;
if (shards.some((s) => s.branchVersion !== branchVersion || s.bumped !== bumped)) {
  throw new Error('shards disagree about the champion version');
}
const results = shards.flatMap((s) => s.results);
for (const m of ['branchVsBaseline', 'mainVsBaseline', 'vsMain'] as const) {
  const t = tally(results.filter((r) => r.matchup === m));
  if (t.games) console.log(`${m} (${GATE_SEEDS} seeds x 2 sides): ${JSON.stringify(t)}`);
}
const verdict = judge({ branchVersion, bumped, results, ladder: ladder.entries as LadderEntry[] });
if (!verdict.ok) {
  for (const p of verdict.problems) console.error(`FAIL: ${p}`);
  process.exit(1);
}
console.log(`gate passed (champion v${branchVersion}${bumped ? ', version bump' : ''})`);
