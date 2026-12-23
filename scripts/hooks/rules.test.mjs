import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isProtectedData, isProtectedDataPath, pushProblem } from './rules.mjs';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const NONE = '0'.repeat(40);
const yes = () => true;
const no = () => false;

test('protects the generated data and nothing else', () => {
  assert.ok(isProtectedData('data/factions/seraphon.json'));
  assert.ok(isProtectedData('data/lores.json'));
  assert.ok(isProtectedData('data/ruleset.json'));
  assert.ok(!isProtectedData('data/maps/into-the-fire.json'));
  assert.ok(!isProtectedData('data/SOURCE.md'));
  assert.ok(!isProtectedData('src/data/lists.ts'));
});

test('knows the protected files by absolute path, in a worktree and on Windows', () => {
  assert.ok(isProtectedDataPath('/home/user/aos-mobile/data/factions/seraphon.json'));
  assert.ok(isProtectedDataPath('/data/work/aos-mobile/.claude/worktrees/x/data/lores.json'));
  assert.ok(isProtectedDataPath('C:\\code\\Aos-mobile\\data\\factions\\sylvaneth.json'));
  assert.ok(!isProtectedDataPath('C:\\code\\Aos-mobile\\src\\data\\lists.ts'));
  assert.ok(!isProtectedDataPath(''));
});

test('refuses main and dropped commits, allows the rest', () => {
  const push = (ref, remote, ancestor, local = A) =>
    pushProblem(`refs/heads/x ${local} ${ref} ${remote}\n`, ancestor);
  assert.match(push('refs/heads/main', B, yes), /never push to main/);
  assert.match(push('refs/heads/task/X', B, no), /drop commits that are on task\/X/);
  assert.equal(push('refs/heads/task/X', B, yes), null);
  assert.equal(push('refs/heads/task/X', NONE, no), null, 'a new branch');
  assert.equal(push('refs/heads/task/main-menu', NONE, no), null);
  assert.equal(push('refs/heads/task/X', B, no, NONE), null, 'deleting a branch');
  assert.equal(push('refs/tags/v1', B, no), null);
  assert.equal(pushProblem('', no), null);
});
