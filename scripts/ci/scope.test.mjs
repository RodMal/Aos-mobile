import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { jobsToSkip } from './scope.mjs';

const pr = (...files) => jobsToSkip(files, { event: 'pull_request', draft: false });
const ALL_BUT_STATIC = ['learning', 'sim', 'strength', 'strength-verdict', 'build', 'e2e'];
const GAMES = ['learning', 'sim', 'strength', 'strength-verdict'];

test('text only: just the static job', () => {
  assert.deepEqual(pr('docs/BACKLOG.md', 'CLAUDE.md', '.claude/agents/aos-dev.md'), ALL_BUT_STATIC);
});

test('screens only: no simulated games', () => {
  assert.deepEqual(pr('src/ui/board/Board.tsx', 'tests/e2e/app.spec.ts', 'docs/x.md'), GAMES);
});

test('rules and engine: everything but the learning tests', () => {
  assert.deepEqual(pr('src/rules/factions/kroak.ts', 'docs/ABILITIES.md'), ['learning']);
  assert.deepEqual(pr('src/ui/a.tsx', 'src/engine/turns.ts'), ['learning']);
  assert.deepEqual(pr('src/ui/game/rulesVersion.ts'), ['learning']);
  assert.deepEqual(pr('src/ai/search.test.ts'), ['learning']);
});

test('the computer opponent, and the learning tests themselves: everything', () => {
  assert.deepEqual(pr('src/ai/search.ts', 'docs/x.md'), []);
  assert.deepEqual(pr('tests/sim/npcMemory.ts'), []);
});

test('files it does not know are treated as code', () => {
  for (const f of ['package.json', 'pnpm-lock.yaml', '.github/workflows/ci.yml', 'new/thing.md'])
    assert.deepEqual(pr(f), ['learning'], f);
});

test('a draft waits for the slow jobs; main and manual runs skip only what the nightly run does', () => {
  assert.deepEqual(jobsToSkip(['src/ai/search.ts'], { event: 'pull_request', draft: true }), [
    ...GAMES,
    'e2e',
  ]);
  for (const event of ['push', 'workflow_dispatch'])
    assert.deepEqual(jobsToSkip([], { event, draft: false }), ['learning']);
  assert.deepEqual(pr(), [], 'an unreadable diff runs everything');
});

test('simulations and the gate still import nothing from src/ui but the rules version', () => {
  for (const dir of ['tests/sim', 'tests/strength'])
    for (const f of readdirSync(dir))
      for (const [, path] of readFileSync(`${dir}/${f}`, 'utf8').matchAll(
        /from '([^']*\/ui\/[^']*)'/g,
      ))
        assert.match(path, /\/src\/ui\/game\/rulesVersion\.js$/, `${dir}/${f}`);
});
