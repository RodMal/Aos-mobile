/**
 * Compares configs on lost positions (RG7, `src/ai/train/lost.ts`): the champion plays itself, and
 * from the turns where the loser's game fell apart each config plays on in the loser's seat, on
 * the same dice. Whole games on the same lists are the control: what a config gains from lost
 * positions must not cost it the rest of the game.
 *
 *   pnpm lost A=/tmp/challenger.json                       # one game per matchup
 *   pnpm lost A=/tmp/a.json,/tmp/b.json N=56 FROM=57       # several challengers, other games
 *   pnpm lost A=/tmp/a.json LISTS=ogor-mawtribes,seraphon  # these armies only
 *   pnpm lost A=/tmp/a.json GAMES=games.json               # games players won against the NPC
 *   pnpm lost A=/tmp/a.json DIGESTS=games/digests.json     # players' games of any rules version
 *
 * `A` is one or more NpcConfig files (or `champion`), `B` the config they are compared with
 * (default `champion`). `N` self-play games rotate over every ordered pair of `LISTS` (default all
 * built-in armies), every other round of matchups with the deployment phase. `SAMPLES` (2) is the
 * playouts from each position and the whole games on each matchup, `JOBS` (4) the processes. Both sides play at the gate's search
 * budget. `OUT=<file>` writes every game's comparison as JSON.
 *
 * With `GAMES` only the players' games that training may use are played (`isHeldOutGame`);
 * `HELD_OUT=1` plays the held-out third instead, for one last check before a challenger ships.
 * `DIGESTS` (RG5, `pnpm games:digest`) plays on, by the same split, from every NPC turn of the
 * first three rounds of each game, won or lost, that today's engine still accepts. `RIVAL=<config>`
 * takes the person's seat instead of `B`. Self-play seeds never fall in the gate's range.
 *
 * The result is deterministic. VP is the mean margin gained over `B`, give or take two standard
 * errors over games. Picking the best of many configs here flatters it: check the winner again on
 * other games (`FROM`).
 */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { withCiBudget } from '../src/ai/gate.js';
import { loadChampion, NpcConfigSchema, type NpcConfig } from '../src/ai/index.js';
import {
  carryForward,
  compareGame,
  compareWholeGames,
  everyMatchup,
  isHeldOutGame,
  lostGame,
  lostSelfPlayGame,
  matchupEngine,
  parseOwnerGames,
  replayGames,
  summariseLost,
  trainingGameSeed,
  type GameDigest,
  type LostComparison,
} from '../src/ai/train/index.js';
import { BUILT_IN_LISTS, SIM_LISTS } from '../src/data/lists.js';
import { opponent } from '../src/engine/index.js';
import { RULES_VERSION } from '../src/ui/game/rulesVersion.js';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const i = a.indexOf('=');
    return i < 0 ? [a, ''] : [a.slice(0, i), a.slice(i + 1)];
  }),
);
/** The self-play games' seeds: `trainingGameSeed(LOST_SEED, n)`, never the gate's. */
const LOST_SEED = 7001;
/** The same for the whole games. */
const WHOLE_SEED = 7002;

const config = (name: string): NpcConfig =>
  withCiBudget(
    name === 'champion'
      ? loadChampion()
      : NpcConfigSchema.parse(JSON.parse(readFileSync(name, 'utf8'))),
  );
if (!args.A) throw new Error('pnpm lost: A=<config file>[,<config file>...] is required');
const names = args.A.split(',');
const challengers = names.map(config);
const champion = config(args.B ?? 'champion');
const rival = args.RIVAL ? config(args.RIVAL) : champion;
const SAMPLES = Number(args.SAMPLES ?? 2);
const FROM = Number(args.FROM ?? 1);
const JOBS = Number(args.JOBS ?? 4);

/** One comparison per challenger for each game: from its lost positions, or whole games. */
interface Row {
  kind: 'lost' | 'whole';
  results: LostComparison[];
}

function selfPlayRows(shard: number): Row[] {
  const lists = args.LISTS
    ? args.LISTS.split(',').map((f) => {
        const list = BUILT_IN_LISTS.find((l) => l.faction === f);
        if (!list) throw new Error(`LISTS: unknown army ${f}`);
        return list;
      })
    : BUILT_IN_LISTS;
  const pairs = everyMatchup(lists);
  const N = Number(args.N ?? pairs.length);
  const rows: Row[] = [];
  for (let n = FROM; n < FROM + N; n++) {
    if (n % JOBS !== shard) continue;
    const i = n - 1;
    const lists = pairs[i % pairs.length]!;
    const engine = matchupEngine(lists);
    const deploy = Math.floor(i / pairs.length) % 2 === 1;
    // Other seeds than the lost games': no game is judged from the seed it was picked by.
    const seeds = [trainingGameSeed(LOST_SEED, n), trainingGameSeed(WHOLE_SEED, n)] as const;
    try {
      const game = lostSelfPlayGame(engine, seeds[0], champion, { deploy });
      if (game) {
        rows.push({ kind: 'lost', results: compareGame(game, challengers, champion, SAMPLES) });
      }
      rows.push({
        kind: 'whole',
        results: compareWholeGames(engine, seeds[1], challengers, champion, SAMPLES, { deploy }),
      });
      process.stderr.write('.'); // one dot a game: a run takes many minutes
    } catch (e) {
      // An NPC action the engine refuses: a bug to fix, but no reason to lose the other games.
      const armies = lists.map((l) => l.faction).join(' against ');
      console.error(`game ${n} (${armies}, seeds ${seeds.join(' and ')}) stopped: ${String(e)}`);
    }
  }
  return rows;
}

function playerRows(file: string, shard: number): Row[] {
  const records = parseOwnerGames(JSON.parse(readFileSync(file, 'utf8')));
  const { games, reasons } = replayGames(matchupEngine(SIM_LISTS), records, RULES_VERSION);
  const lost = games.filter((g) => g.end.winner === g.record.humanPlayer);
  const mine = lost.filter((g) => isHeldOutGame(g.record) === (args.HELD_OUT === '1'));
  if (shard === 0) {
    console.error(
      `players' games: ${games.length} replayed (left out: ${JSON.stringify(reasons)}), ${lost.length} lost by the NPC, ${mine.length} of them in this part (${args.HELD_OUT === '1' ? 'held out' : 'training'})`,
    );
  }
  return mine
    .filter((_, i) => i % JOBS === shard)
    .map((g) => {
      const npc = opponent(g.record.humanPlayer);
      const game = lostGame(g.engine, champion.weights, g.states, g.end, npc);
      return { kind: 'lost', results: compareGame(game, challengers, champion, SAMPLES) };
    });
}

function digestRows(file: string, shard: number): Row[] {
  const all = JSON.parse(readFileSync(file, 'utf8')) as (
    (GameDigest & { heldOut: boolean }) | { error: string }
  )[];
  const mine = all.flatMap((d) =>
    'error' in d || d.heldOut !== (args.HELD_OUT === '1') ? [] : [d],
  );
  const games = mine.flatMap((d) => carryForward(d) ?? []);
  if (shard === 0) {
    console.error(
      `players' games: ${all.length}, ${mine.length} of them in this part (${args.HELD_OUT === '1' ? 'held out' : 'training'}), ${games.length} playable today`,
    );
  }
  // One row a game; the positions are what take time, so each job plays its share of the games.
  return games
    .filter((_, i) => i % JOBS === shard)
    .map((g) => ({ kind: 'lost', results: compareGame(g, challengers, champion, SAMPLES, rival) }));
}

if (args.SHARD !== undefined) {
  const shard = Number(args.SHARD);
  const rows = args.DIGESTS
    ? digestRows(args.DIGESTS, shard)
    : args.GAMES
      ? playerRows(args.GAMES, shard)
      : selfPlayRows(shard);
  process.stdout.write(JSON.stringify(rows.filter((r) => r.results.length > 0)));
} else {
  const shards = await Promise.all(
    Array.from(
      { length: JOBS },
      (_, shard) =>
        new Promise<Row[]>((resolve, reject) => {
          const child = spawn(
            process.execPath,
            [...process.execArgv, process.argv[1]!, ...process.argv.slice(2), `SHARD=${shard}`],
            { stdio: ['ignore', 'pipe', 'inherit'] },
          );
          let out = '';
          child.stdout.on('data', (d: Buffer) => (out += d.toString()));
          child.on('error', reject);
          child.on('close', (code) =>
            code === 0
              ? resolve(JSON.parse(out) as Row[])
              : reject(new Error(`job ${shard} failed`)),
          );
        }),
    ),
  );
  const rows = shards.flat();
  if (args.OUT) writeFileSync(args.OUT, JSON.stringify({ names, rows }));
  const pct = (x: number) => `${x >= 0 ? '+' : ''}${(100 * x).toFixed(1)}`;
  for (const kind of ['lost', 'whole'] as const) {
    const of = rows.filter((r) => r.kind === kind);
    if (of.length === 0) continue;
    console.log(kind === 'lost' ? 'from lost positions' : 'whole games, every army in LISTS');
    names.forEach((name, i) => {
      const s = summariseLost(of.map((r) => r.results[i]!));
      console.log(
        `  ${name}: ${s.verdict}, ${s.margin >= 0 ? '+' : ''}${s.margin.toFixed(2)} VP (give or take ${(2 * s.marginSe).toFixed(2)}), ${pct(s.wins)} points of wins (${(200 * s.winsSe).toFixed(1)}), ${s.games} games`,
      );
    });
  }
}
