/**
 * Plays NPC configs against the sparring partner (RG8, `src/ai/train/habits.ts`): the champion with
 * the habits of the players who won their games, in those players' seats, with the lists of their
 * games.
 *
 *   pnpm spar games/digests.json                      # the champion
 *   pnpm spar games/digests.json A=/tmp/a.json N=6    # a config against the champion, same seeds
 *
 * `N` (2) games on each digest's lists from seed number `FROM` (1), in `JOBS` (4) processes, at the
 * gate's search budget. The champion's own habits come from self-play on the same lists (one game
 * each). A list today's rules no longer accept is skipped and named. Judge a config on other seeds
 * than it was picked on: the first 26 games flattered RG10's by 9 VP.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { withCiBudget } from '../src/ai/gate.js';
import { chooseNpcAction, loadChampion, NpcConfigSchema, type NpcConfig } from '../src/ai/index.js';
import type { Policy } from '../src/ai/search.js';
import { trainingGameSeed } from '../src/ai/train/index.js';
import { digestGame, type GameDigest } from '../src/ai/train/digest.js';
import { habitPolicy, habitsOf, type HabitGame } from '../src/ai/train/habits.js';
import { battlefieldForPlan } from '../src/rules/battleplans/index.js';
import { createEngine, createScenario, opponent, type Action } from '../src/engine/index.js';

const [file = 'games/digests.json', ...rest] = process.argv.slice(2);
const args = Object.fromEntries(rest.map((a) => a.split('=') as [string, string]));
const [N, FROM, JOBS] = [Number(args.N ?? 2), Number(args.FROM ?? 1), Number(args.JOBS ?? 4)];
const SEED = 0x5a88;

type Game = Exclude<ReturnType<typeof digestGame>, { error: string }>;
interface Row {
  vp: number[];
  won: number[];
}

const real = (JSON.parse(readFileSync(file, 'utf8')) as (Game | { error: string })[]).filter(
  (g): g is Game => !('error' in g),
);
const champion = withCiBudget(loadChampion());
const configs = args.A
  ? [champion, withCiBudget(NpcConfigSchema.parse(JSON.parse(readFileSync(args.A, 'utf8'))))]
  : [champion];
const play =
  (config: NpcConfig): Policy =>
  (engine, state) =>
    chooseNpcAction(engine, state, config);
const side = (g: GameDigest): HabitGame => ({ actions: g.actions, seat: g.humanPlayer });

/** A whole game with `g`'s lists, `person` in the player's seat. */
function digestOf(g: Game, seed: number, person: Policy, npc: Policy): Game {
  const battlefield = battlefieldForPlan(g.battleplan);
  const lists = g.lists as Parameters<typeof createScenario>[0];
  const engine = createEngine(createScenario(lists, { battlefield }));
  const actions: Action[] = [];
  let state = engine.newGame(seed, { deploy: true });
  for (let d = engine.decision(state); d; d = engine.decision(state)) {
    const action = (d.player === g.humanPlayer ? person : npc)(engine, state);
    actions.push(action);
    state = engine.apply(state, action).state;
  }
  const { humanPlayer, battleplan } = g;
  const record = {
    rules: g.rules,
    seed,
    actions,
    lists,
    battleplan,
    deploy: true as const,
    humanPlayer,
  };
  const digest = digestGame(record, lists);
  if ('error' in digest) throw new Error(digest.error);
  return digest;
}

function shard(n: number): { own: HabitGame[] } | { rows: Row[] } {
  const mine = real.map((g, i) => ({ g, i })).filter(({ i }) => i % JOBS === n);
  const attempt = <T>(i: number, f: () => T): T[] => {
    try {
      return [f()];
    } catch (e) {
      console.error(`game ${i + 1} skipped: ${String(e)}`);
      return [];
    }
  };
  if (!args.HABITS) {
    return {
      own: mine.flatMap(({ g, i }) =>
        attempt(i, () =>
          side(digestOf(g, trainingGameSeed(SEED, i), play(champion), play(champion))),
        ),
      ),
    };
  }
  const habits = habitsOf(
    real.filter((g) => g.winner === g.humanPlayer).map(side),
    JSON.parse(readFileSync(args.HABITS, 'utf8')) as HabitGame[],
  );
  const rows: Row[] = [];
  for (let k = FROM; k < FROM + N; k++) {
    for (const { g, i } of mine) {
      rows.push(
        ...attempt(i, () => {
          const row: Row = { vp: [], won: [] };
          for (const config of configs) {
            const partner = habitPolicy(play(champion), habits, champion.weights);
            const seed = trainingGameSeed(SEED + 1, k * real.length + i);
            const { vp, winner } = digestOf(g, seed, partner, play(config));
            const npc = opponent(g.humanPlayer);
            row.vp.push(vp[npc] - vp[g.humanPlayer]);
            row.won.push(winner === npc ? 1 : winner === 'draw' ? 0.5 : 0);
          }
          return row;
        }),
      );
    }
  }
  return { rows };
}

/** Runs this script once per shard and gathers what each prints. */
async function each<T>(extra: readonly string[]): Promise<T[]> {
  return Promise.all(
    Array.from({ length: JOBS }, (_, n) => {
      const child = spawn(
        process.execPath,
        [...process.execArgv, process.argv[1]!, file, ...rest, ...extra, `SHARD=${n}`],
        { stdio: ['ignore', 'pipe', 'inherit'] },
      );
      let out = '';
      child.stdout.on('data', (d) => (out += String(d)));
      return new Promise<T>((ok, fail) => {
        child.on('close', (code) =>
          code === 0 ? ok(JSON.parse(out) as T) : fail(new Error(`shard ${n} stopped: ${code}`)),
        );
      });
    }),
  );
}

const show = (xs: readonly number[]) => {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const v = xs.reduce((a, x) => a + (x - mean) ** 2, 0) / Math.max(1, xs.length - 1);
  return `${mean.toFixed(2)} (${Math.sqrt(v / xs.length).toFixed(2)})`;
};

if (args.SHARD) console.log(JSON.stringify(shard(Number(args.SHARD))));
else {
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const own = (await each<{ own: HabitGame[] }>([])).flatMap((s) => s.own);
  const habits = join(mkdtempSync(join(tmpdir(), 'spar-')), 'habits.json');
  writeFileSync(habits, JSON.stringify(own));
  const rows = (await each<{ rows: Row[] }>([`HABITS=${habits}`])).flatMap((s) => s.rows);
  if (rows.length === 0) throw new Error('no game could be played');
  console.log(`${rows.length} games on the lists of ${real.length}, mean (standard error)`);
  console.log(
    `champion: ${show(rows.map((r) => r.vp[0]!))} VP, ${show(rows.map((r) => r.won[0]!))} of games won`,
  );
  if (args.A) {
    const gain = (k: keyof Row) => show(rows.map((r) => r[k][1]! - r[k][0]!));
    console.log(`${args.A} against that: ${gain('vp')} VP, ${gain('won')} of games won`);
  }
}
