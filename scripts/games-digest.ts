/**
 * Replays players' games with the rules they were played under, and writes their digests (RG5,
 * `src/ai/train/digest.ts`):
 *
 *   pnpm games:digest games/players.json                  # writes games/digests.json
 *   pnpm games:digest games/players.json OUT=/tmp/d.json
 *
 * `RULES_VERSION` is raised in the same PR as any change that alters a replay, so the last commit
 * of `main` with version N replays every game of version N. That commit is checked out in
 * `games/replay/v<N>` (a git worktree, kept for the next run; `games/` is never committed), the
 * digest code is copied in, and the games are replayed there. Today's version is replayed at the
 * newest commit of main. Needs main's full history: `git fetch --unshallow origin main`.
 *
 * Every game gets an entry: its digest and whether it is held out for the gate (`isHeldOutGame`),
 * or why it has none. `pnpm games:report games/digests.json` says where the NPC loses, and `pnpm lost DIGESTS=games/digests.json` plays on from them.
 */
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isHeldOutGame,
  parseOwnerGames,
  type DigestEntry,
  type GameDigest,
} from '../src/ai/train/index.js';
import { replayCommits } from '../src/ai/train/versions.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const file = args.find((a) => !a.includes('='));
const out = resolve(
  args.find((a) => a.startsWith('OUT='))?.slice(4) ?? join(root, 'games/digests.json'),
);
if (!file) throw new Error('pnpm games:digest <games file> [OUT=<file>]');

const git = (...a: string[]): string =>
  execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).trim();
const VERSION_FILE = 'src/ui/game/rulesVersion.ts';
const COPIED = ['src/ai/train/digest.ts', 'scripts/games-digest-worker.ts'];

/** Main's commits that touched the version file, newest first, with the version each set. */
function versionHistory(): { commit: string; parent: string; version: number }[] {
  return git('log', '--first-parent', '--format=%H %P', 'origin/main', '--', VERSION_FILE)
    .split('\n')
    .map((line) => {
      const [commit, parent] = line.split(' ') as [string, string];
      const text = git('show', `${commit}:${VERSION_FILE}`);
      return { commit, parent, version: Number(/RULES_VERSION = (\d+)/.exec(text)?.[1]) };
    });
}

/** The folder where version `version` is checked out at `commit`. */
function checkout(version: number, commit: string): string {
  const dir = join(root, 'games/replay', `v${version}`);
  if (existsSync(dir)) git('-C', dir, 'checkout', '-q', '--force', '--detach', commit);
  else {
    mkdirSync(join(root, 'games/replay'), { recursive: true });
    git('worktree', 'prune');
    git('worktree', 'add', '-q', '--detach', dir, commit);
    symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'));
  }
  for (const f of COPIED) {
    mkdirSync(join(dir, f, '..'), { recursive: true });
    copyFileSync(join(root, f), join(dir, f));
  }
  return dir;
}

const json = JSON.parse(readFileSync(file, 'utf8')) as unknown;
const records = parseOwnerGames(json);
/** What the store knows of each game beside its record; absent for a bare record. */
const envelopes = (Array.isArray(json) ? json : (json as { games: unknown[] }).games) as {
  npcVersion?: number;
  deviceId?: string;
  record?: { npc?: { style?: string } };
}[];
// Devices are numbered in the order they appear: the ids stay in the games file.
const devices = [...new Set(envelopes.flatMap((e) => (e.deviceId ? [e.deviceId] : [])))];
const commits = replayCommits(versionHistory(), git('rev-parse', 'origin/main'));
const digests: DigestEntry[] = [];
const replayAll = async (version: number): Promise<void> => {
  const mine = records.flatMap((r, i) => (r.rules === version ? [i] : []));
  const commit = commits.get(version);
  let results: (GameDigest | { error: string })[];
  if (commit) {
    const dir = checkout(version, commit);
    const [input, output] = [join(dir, 'records.json'), join(dir, 'digests.json')];
    writeFileSync(input, JSON.stringify(mine.map((i) => records[i])));
    const tsx = join(root, 'node_modules/.bin/tsx');
    await promisify(execFile)(tsx, [COPIED[1]!, input, output], { cwd: dir });
    results = JSON.parse(readFileSync(output, 'utf8')) as typeof results;
  } else results = mine.map(() => ({ error: `no commit of main has rules version ${version}` }));
  mine.forEach((i, k) => {
    const d = results[k]!;
    const { npcVersion, deviceId, record } = envelopes[i]!;
    digests[i] =
      'error' in d
        ? d
        : {
            ...d,
            heldOut: isHeldOutGame(records[i]!),
            ...(npcVersion !== undefined ? { champion: npcVersion } : {}),
            ...(record?.npc?.style ? { style: record.npc.style } : {}),
            ...(deviceId ? { device: devices.indexOf(deviceId) + 1 } : {}),
          };
  });
};
const queue = [...new Set(records.map((r) => r.rules))];
const jobs = Array.from({ length: 4 }, async () => {
  for (let v = queue.shift(); v !== undefined; v = queue.shift()) await replayAll(v);
});
await Promise.all(jobs);
writeFileSync(out, JSON.stringify(digests));
digests.forEach((d, i) => {
  const r = records[i]!;
  console.log(
    `game ${i + 1}, rules ${r.rules}: ` +
      ('error' in d
        ? `no digest (${d.error})`
        : `${d.factions.join(' against ')}, player ${r.humanPlayer} is the person, ${d.vp.join('-')}, ${d.winner === 'draw' ? 'a draw' : d.winner === r.humanPlayer ? 'the person won' : 'the NPC won'}`),
  );
});
