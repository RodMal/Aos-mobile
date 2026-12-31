/**
 * Lets the champion play the turns players played, from the same positions (RG11,
 * `src/ai/train/turns.ts`), and prints what each did:
 *
 *   pnpm games:turns games/digests.json [SAMPLES=2] [PLAYOUTS=1] [OUT=<file>]
 *   pnpm games:turns games/digests.json A=/tmp/a.json   # this config plays the turns
 *
 * `SAMPLES` champion turns from each position. Then champion against champion plays on from the
 * end of the person's turn and of the champion's, `PLAYOUTS` times each, to say how many VP the
 * person's turn was worth over the champion's (0 leaves that out). Turns today's engine can no
 * longer set up are left out. `JOBS` (4) processes, at the gate's search budget.
 */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { withCiBudget } from '../src/ai/gate.js';
import { chooseNpcAction, loadChampion, NpcConfigSchema } from '../src/ai/index.js';
import type { Policy } from '../src/ai/search.js';
import { playOn, type DigestEntry } from '../src/ai/train/index.js';
import {
  championTurn,
  measureTurn,
  meanOf,
  ownTurns,
  summariseTurns,
  type TurnRow,
} from '../src/ai/train/turns.js';
import {
  createEngine,
  createScenario,
  opponent,
  type GameState,
  type PlayerId,
} from '../src/engine/index.js';
import { battlefieldForPlan } from '../src/rules/battleplans/index.js';

const [file = 'games/digests.json', ...rest] = process.argv.slice(2);
const args = Object.fromEntries(rest.map((a) => a.split('=') as [string, string]));
const [SAMPLES, PLAYOUTS, JOBS] = [
  Number(args.SAMPLES ?? 2),
  Number(args.PLAYOUTS ?? 1),
  Number(args.JOBS ?? 4),
];
const WORTH = 'final VP margin when the champion plays on';

interface Row extends TurnRow {
  game: number;
}

function shard(n: number): Row[] {
  const champion = withCiBudget(loadChampion());
  const player = args.A
    ? withCiBudget(NpcConfigSchema.parse(JSON.parse(readFileSync(args.A, 'utf8'))))
    : champion;
  const entries = JSON.parse(readFileSync(file, 'utf8')) as DigestEntry[];
  const jobs = entries.flatMap((g, game) => {
    if ('error' in g) return [];
    try {
      const lists = g.lists as Parameters<typeof createScenario>[0];
      const battlefield = battlefieldForPlan(g.battleplan);
      const engine = createEngine(createScenario(lists, { battlefield }));
      return ownTurns(engine, g).map((turn) => ({ engine, game, turn }));
    } catch (e) {
      if (n === 0) console.error(`game ${game + 1} left out: ${String(e)}`);
      return [];
    }
  });
  return jobs
    .filter((_, i) => i % JOBS === n)
    .flatMap(({ engine, game, turn }) => {
      const me = turn.start.active;
      // `A` plays the turn; its opponent, and both sides afterwards, are the champion.
      const policyFor =
        (seat: PlayerId): Policy =>
        (e, s) =>
          chooseNpcAction(e, s, e.decision(s)?.player === seat ? player : champion);
      const worth = (end: GameState) =>
        end.winner !== null
          ? end.players[me].vp - end.players[opponent(me)].vp
          : playOn(engine, end, me, champion, champion, PLAYOUTS).margin;
      const measure = (t: typeof turn) => ({
        ...measureTurn(engine, t),
        ...(PLAYOUTS > 0 ? { [WORTH]: worth(t.end) } : {}),
      });
      try {
        const theirs = Array.from({ length: SAMPLES }, (_, i) =>
          measure(championTurn(engine, turn.start, policyFor(me), i)),
        );
        process.stderr.write('.');
        const row = { person: measure(turn), champion: meanOf(theirs) };
        return [{ game, round: turn.start.round, ...row }];
      } catch (e) {
        console.error(`game ${game + 1}, round ${turn.start.round} left out: ${String(e)}`);
        return [];
      }
    });
}

if (args.SHARD) console.log(JSON.stringify(shard(Number(args.SHARD))));
else {
  const shards = Array.from({ length: JOBS }, (_, n) => {
    const argv = [...process.execArgv, process.argv[1]!, file, ...rest, `SHARD=${n}`];
    const child = spawn(process.execPath, argv, { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    child.stdout.on('data', (d) => (out += String(d)));
    return new Promise<Row[]>((ok, fail) => {
      child.on('close', (code) =>
        code === 0 ? ok(JSON.parse(out) as Row[]) : fail(new Error(`shard ${n} stopped: ${code}`)),
      );
    });
  });
  const rows = (await Promise.all(shards)).flat();
  if (args.OUT) writeFileSync(args.OUT, JSON.stringify(rows));
  const print = (title: string, of: readonly Row[]) => {
    console.log(`\n${title}: ${of.length} turns of ${new Set(of.map((r) => r.game)).size} games`);
    for (const m of summariseTurns(of)) {
      const [p, c, gap, se] = [m.person, m.champion, m.gap, m.se].map((x) => x.toFixed(2));
      const clear = Math.abs(m.gap) > 2 * m.se ? ' *' : '';
      console.log(`  ${m.name.padEnd(42)} person ${p}, champion ${c}, gap ${gap} (${se})${clear}`);
    }
  };
  print('all turns', rows);
  for (const r of [1, 2, 3, 4, 5])
    print(
      `round ${r}`,
      rows.filter((x) => x.round === r),
    );
}
