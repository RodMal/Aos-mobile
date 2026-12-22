// Git pre-push: refuses a push to main and a push that drops commits from a branch.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pushProblem } from './rules.mjs';

const isAncestor = (a, b) =>
  spawnSync('git', ['merge-base', '--is-ancestor', a, b], { stdio: 'ignore' }).status === 0;

const problem = pushProblem(readFileSync(0, 'utf8'), isAncestor);
if (problem) {
  console.error(`Push refused: ${problem}`);
  process.exit(10); // refused, see .githooks/
}
