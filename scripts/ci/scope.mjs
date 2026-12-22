// Decides which CI jobs a pull request can do without, so a change does not wait for checks whose
// answer it cannot alter. Prints `skip=<JSON list of job ids>` for .github/workflows/ci.yml.
//
//   git diff --name-only HEAD^1 HEAD | EVENT=pull_request DRAFT=false node scripts/ci/scope.mjs
//
// Anything not recognised here counts as code that every job checks.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const TEXT = [/^docs\//, /^[^/]+\.md$/, /^\.claude\//, /^data\/SOURCE\.md$/];
/** Screens and their tests. The simulations and the gate import nothing else from src/ui. */
const SCREENS = [/^src\/ui\//, /^src\/main\.tsx$/, /^tests\/e2e\//, /^public\//, /^index\.html$/];
const USED_BY_GAMES = /^src\/ui\/game\/rulesVersion\.ts$/;
/** What the two learning tests are about; every other change is covered by nightly.yml. */
const LEARNING = [/^src\/ai\/(?!.*\.test\.ts$)/, /^tests\/sim\/(npcMemory|npc-memory)/];

const GAMES = ['sim', 'strength', 'strength-verdict'];

export function jobsToSkip(files, { event, draft }) {
  if (event !== 'pull_request' || files.length === 0)
    return event === 'pull_request' ? [] : ['learning'];
  // A draft gets lint, types, unit tests and a build; marking it ready runs the rest.
  if (draft) return ['learning', ...GAMES, 'e2e'];
  const is = (list) => (f) => list.some((re) => re.test(f));
  const code = files.filter((f) => !is(TEXT)(f));
  if (code.length === 0) return ['learning', ...GAMES, 'build', 'e2e'];
  if (code.every((f) => is(SCREENS)(f) && !USED_BY_GAMES.test(f))) return ['learning', ...GAMES];
  return code.some(is(LEARNING)) ? [] : ['learning'];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const files = readFileSync(0, 'utf8').split('\n').filter(Boolean);
  const { EVENT: event, DRAFT } = process.env;
  console.log(`skip=${JSON.stringify(jobsToSkip(files, { event, draft: DRAFT === 'true' }))}`);
}
