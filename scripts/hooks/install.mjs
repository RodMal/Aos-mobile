// Runs after `pnpm install`: points git at .githooks, for this clone and its worktrees. Leaves a
// hooksPath someone set themselves, and never fails an install.
import { spawnSync } from 'node:child_process';

const git = (...args) => spawnSync('git', args, { encoding: 'utf8' });

if (!process.env.CI && git('rev-parse', '--git-dir').status === 0) {
  const current = git('config', '--get', 'core.hooksPath').stdout.trim();
  if (!current) git('config', '--local', 'core.hooksPath', '.githooks');
  else if (current !== '.githooks') console.log(`git hooks not installed: hooksPath is ${current}`);
}
