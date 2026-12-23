/**
 * Which commit replays a game of an older rules version (RG5). Pure: `scripts/games-digest.ts`
 * reads the history from git.
 */

/** A commit of main that changed the version file, and the version it set. */
export interface VersionCommit {
  commit: string;
  /** Its first parent: the last commit of main before the change. */
  parent: string;
  version: number;
}

/**
 * The last commit of main with each version: the parent of the commit that raised it, and `head`
 * for the newest. `history` is newest first. A version main never had (a branch build) is absent.
 */
export function replayCommits(
  history: readonly VersionCommit[],
  head: string,
): Map<number, string> {
  const out = new Map<number, string>();
  let last = head;
  for (const { version, parent } of history) {
    // A commit may touch the file without raising the version: the newest one wins.
    if (!out.has(version)) out.set(version, last);
    last = parent;
  }
  return out;
}
