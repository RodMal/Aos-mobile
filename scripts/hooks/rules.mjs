// The rules the hooks enforce, as pure functions. Tests: rules.test.mjs (`pnpm test:hooks`).

/** Files that only `pnpm data:extract` may write (CLAUDE.md, data/SOURCE.md). */
const PROTECTED = [/^data\/factions\/[^/]+\.json$/, /^data\/lores\.json$/, /^data\/ruleset\.json$/];

export const DATA_REFRESH = 'AOS_DATA_REFRESH';

/** Repo-relative path with forward slashes, on any OS. */
const normal = (path) => path.replaceAll('\\', '/').replace(/^\.\//, '');

export const isProtectedData = (path) => PROTECTED.some((re) => re.test(normal(path)));

/** The same test for the absolute path an editing tool is given, in the checkout or a worktree. */
export const isProtectedDataPath = (path) => {
  const at = normal(path).lastIndexOf('/data/');
  return isProtectedData(at < 0 ? path : normal(path).slice(at + 1));
};

export const DATA_MESSAGE =
  'This is generated game data, never edited by hand (data/SOURCE.md). Rule behaviour goes in ' +
  'src/rules and src/engine; points the owner approved go in src/data/pointsUpdate.ts.';

/**
 * Why a push must not happen, or null. `updates` are the lines git gives a pre-push hook;
 * `isAncestor(a, b)` is true when commit a is in b's history, and false when unknown.
 */
export function pushProblem(updates, isAncestor) {
  for (const line of updates.split('\n')) {
    const [, localSha, remoteRef, remoteSha] = line.trim().split(/\s+/);
    if (!remoteSha) continue;
    const zero = (sha) => /^0+$/.test(sha);
    if (remoteRef === 'refs/heads/main')
      return 'never push to main: push a task/<id> branch and open a PR (CLAUDE.md).';
    if (!remoteRef.startsWith('refs/heads/') || zero(remoteSha) || zero(localSha)) continue;
    if (!isAncestor(remoteSha, localSha))
      return (
        `this push would drop commits that are on ${remoteRef.slice(11)}. Never force-push ` +
        '(CLAUDE.md): git fetch, merge the remote branch, then push again.'
      );
  }
  return null;
}
