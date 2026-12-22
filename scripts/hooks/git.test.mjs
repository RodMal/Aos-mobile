// Runs the installed hooks through real git commands in throwaway repositories.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, beforeEach, test } from 'node:test';

const REPO = resolve(import.meta.dirname, '../..');
const root = mkdtempSync(join(tmpdir(), 'aos-hooks-'));
after(() => rmSync(root, { recursive: true, force: true }));

// Not the variables git sets when this test itself runs under a hook, nor CI's.
const env = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !/^(GIT_|CI$|AOS_)/.test(k)),
);
let n = 0;
let dir;
const run = (cmd, args, more = {}) => {
  const r = spawnSync(cmd, args, { cwd: dir, encoding: 'utf8', env: { ...env, ...more } });
  return { ok: r.status === 0, status: r.status, out: r.stdout + r.stderr };
};
const git = (...args) => run('git', args);
const must = (...args) => {
  const r = git(...args);
  assert.ok(r.ok, `git ${args.join(' ')}: ${r.out}`);
  return r.out.trim();
};
const write = (path, text) => {
  mkdirSync(join(dir, path, '..'), { recursive: true });
  writeFileSync(join(dir, path), text);
};
const commit = (path, text, more) => {
  write(path, text);
  must('add', path);
  return run('git', ['commit', '-m', path], more);
};

beforeEach(() => {
  const remote = join(root, `remote-${++n}.git`);
  dir = root;
  must('init', '-q', '--bare', '-b', 'main', remote);
  dir = join(root, `work-${n}`);
  mkdirSync(dir);
  must('init', '-q', '-b', 'main');
  for (const [k, v] of [
    ['user.name', 'Test'],
    ['user.email', 'test@example.com'],
    ['commit.gpgsign', 'false'],
    ['core.autocrlf', 'false'],
  ])
    must('config', k, v);
  must('remote', 'add', 'origin', remote);
  write('README.md', '# Test\n');
  must('add', '.');
  must('commit', '-qm', 'start');
  must('push', '-q', 'origin', 'main'); // before the hooks are in
  cpSync(join(REPO, '.githooks'), join(dir, '.githooks'), { recursive: true });
  cpSync(join(REPO, 'scripts/hooks'), join(dir, 'scripts/hooks'), { recursive: true });
  assert.ok(run(process.execPath, ['scripts/hooks/install.mjs']).ok);
  assert.equal(must('config', 'core.hooksPath'), '.githooks');
  must('checkout', '-qb', 'task/X');
});

test('a task branch pushes; main and a force-push do not', () => {
  assert.ok(commit('a.txt', 'a').ok);
  must('push', '-q', 'origin', 'task/X');
  assert.match(git('push', 'origin', 'HEAD:main').out, /Push refused: never push to main/);
  must('commit', '-q', '--amend', '-m', 'rewritten');
  const forced = git('push', '--force', 'origin', 'task/X');
  assert.ok(!forced.ok);
  assert.match(forced.out, /would drop commits that are on task\/X/);
  must('push', '-q', 'origin', '--delete', 'task/X');
});

test('generated data is refused by hand, allowed from the extract script and from a merge', () => {
  const file = 'data/factions/seraphon.json';
  const byHand = commit(file, '{ "points": 1 }');
  assert.ok(!byHand.ok);
  assert.match(byHand.out, /Commit refused: data\/factions\/seraphon\.json/);
  assert.ok(commit(file, '{ "points": 1 }', { AOS_DATA_REFRESH: '1' }).ok);

  must('checkout', '-q', '-b', 'task/Y', 'main');
  must('checkout', '-q', 'task/X', '--', 'data');
  must('reset', '-q');
  rmSync(join(dir, 'data'), { recursive: true });
  assert.ok(commit('b.txt', 'b').ok);
  must('merge', '--no-commit', '--no-ff', 'task/X');
  must('commit', '-qm', 'merge'); // a merge finished by hand runs the pre-commit hook
});

test('staged files are formatted, a file with other unstaged changes is left alone', () => {
  // A stand-in for Prettier: appends a line to every file it is given.
  write(
    'node_modules/prettier/bin/prettier.cjs',
    `const fs = require('node:fs'), a = process.argv;
     for (const f of a.slice(a.indexOf('--') + 1)) fs.appendFileSync(f, 'formatted\\n');`,
  );
  write('b c.txt', 'staged\n');
  must('add', 'b c.txt');
  write('b c.txt', 'staged\nnot staged\n');
  assert.ok(commit('a.txt', 'a\n').ok);
  assert.equal(must('show', 'HEAD:a.txt'), 'a\nformatted');
  assert.equal(must('show', 'HEAD:b c.txt'), 'staged');
  assert.equal(readFileSync(join(dir, 'b c.txt'), 'utf8'), 'staged\nnot staged\n');
});

test('a hook that breaks lets git carry on and says so', () => {
  write('scripts/hooks/rules.mjs', 'export const nothing = 1;');
  const commitBroken = git('commit', '--allow-empty', '-m', 'x');
  assert.ok(commitBroken.ok, commitBroken.out);
  assert.match(commitBroken.out, /pre-commit hook broke \(exit 1\): nothing was checked/);
  const pushBroken = git('push', 'origin', 'task/X');
  assert.ok(pushBroken.ok, pushBroken.out);
  assert.match(pushBroken.out, /pre-push hook broke/);
});

test('install keeps a hooksPath someone set themselves, and does nothing in CI', () => {
  must('config', 'core.hooksPath', 'mine');
  assert.match(run(process.execPath, ['scripts/hooks/install.mjs']).out, /hooksPath is mine/);
  assert.equal(must('config', 'core.hooksPath'), 'mine');
  must('config', '--unset', 'core.hooksPath');
  assert.ok(run(process.execPath, ['scripts/hooks/install.mjs'], { CI: 'true' }).ok);
  assert.ok(!git('config', '--local', 'core.hooksPath').ok);
});

test('the Claude Code hook blocks an edit of the data with exit code 2, and only that', () => {
  const edit = (file_path) =>
    spawnSync(process.execPath, [join(REPO, 'scripts/hooks/protect-data.mjs')], {
      input: JSON.stringify({ tool_name: 'Edit', tool_input: { file_path } }),
      encoding: 'utf8',
    });
  const blocked = edit('/x/aos-mobile/data/factions/seraphon.json');
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /generated game data/);
  assert.equal(edit('/x/aos-mobile/src/data/lists.ts').status, 0);
});
