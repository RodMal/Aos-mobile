// Git pre-commit: refuses hand edits to the generated game data and formats the staged files, so
// nobody spends a CI run (or an agent's turn) on formatting.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_MESSAGE, DATA_REFRESH, isProtectedData } from './rules.mjs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
const files = (...args) =>
  git('diff', '--name-only', '-z', ...args)
    .split('\0')
    .filter(Boolean);

process.chdir(git('rev-parse', '--show-toplevel').trim());
const staged = files('--cached', '--diff-filter=ACMR');

// A merge brings in data that main already accepted.
const merging = existsSync(git('rev-parse', '--git-path', 'MERGE_HEAD').trim());
const data = files('--cached').filter(isProtectedData);
if (data.length > 0 && !merging && !process.env[DATA_REFRESH]) {
  console.error(`Commit refused: ${data.join(', ')}\n${DATA_MESSAGE}`);
  console.error(`Written by \`pnpm data:extract\`? Commit with ${DATA_REFRESH}=1 set.`);
  process.exit(10); // refused, see .githooks/
}

// Files with unstaged changes too are left alone: formatting them would stage those changes.
const partial = new Set(files());
const format = staged.filter((f) => !partial.has(f));
const prettier = join('node_modules', 'prettier', 'bin', 'prettier.cjs');
if (format.length > 0 && !merging && existsSync(prettier)) {
  // In batches: Windows limits the length of a command line.
  for (let i = 0; i < format.length; i += 50) {
    const batch = format.slice(i, i + 50);
    const args = [prettier, '--write', '--ignore-unknown', '--log-level=warn', '--', ...batch];
    const run = spawnSync(process.execPath, args, { stdio: 'inherit' });
    // A file Prettier cannot parse is reported and left for lint and typecheck to judge.
    if (run.status === 0) execFileSync('git', ['add', '--', ...batch]);
  }
}
