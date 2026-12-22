/**
 * Self-play training of the evaluation weights (M5h, `src/ai/train/`):
 *
 *   pnpm train --seed 1 --games 120 --out /tmp/challenger.json
 *   pnpm train --seed 1 --games 120 --features targets,charges --version 2 --out ...
 *   pnpm train --seed 1 --games 120 GAMES=owner-games.json
 *   pnpm train --seed 1 --games 126 --lists all
 *   pnpm train --seed 1 --games 120 --lists ogor-mawtribes,seraphon,sylvaneth
 *
 * Plays `--games` exploring champion-vs-champion games (the shipped champion, or `--champion
 * <file>`), fits the weights and writes the challenger config to `--out` (default stdout).
 * The same seed, game count and options always write a byte-identical file. `GAMES=<file>` (or
 * the `GAMES` environment variable) adds the owner's games from a JSON file (see
 * `src/ai/train/games.ts`), whichever factions they were played with.
 *
 * `--lists` picks the armies of the self-play games: `all` (every built-in list) or factions by
 * name, two or more. The games rotate over every ordered pair of them, so play a multiple of
 * n x (n - 1) games (42 for the seven built-in lists). Default: Sylvaneth against Seraphon
 * (`SIM_LISTS`), as the gate plays.
 *
 * The challenger also gets search-order priors (`order.<group>.<kind>`, M5l): how often the
 * champion's search picked each kind of candidate in these games.
 *
 * Other options: `--explore 0.15` (chance of an exploration move), `--topk 3`, `--l2 0.01`.
 * Check a challenger with `pnpm selfplay A=<file> B=champion` and the gate (HANDOVER).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { loadChampion, NpcConfigSchema } from '../src/ai/index.js';
import {
  configText,
  everyMatchup,
  matchupEngine,
  ownerGamePositions,
  parseOwnerGames,
  train,
} from '../src/ai/train/index.js';
import { BUILT_IN_LISTS, SIM_LISTS } from '../src/data/lists.js';
import { refuseHeldOut } from '../src/ai/seeds.js';
import { createEngine, createScenario } from '../src/engine/index.js';
import { RULES_VERSION } from '../src/ui/game/rulesVersion.js';

const flags: Record<string, string> = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]!;
  if (a.startsWith('--')) flags[a.slice(2)] = argv[++i] ?? '';
  else if (a.includes('=')) flags[a.slice(0, a.indexOf('='))] = a.slice(a.indexOf('=') + 1);
}
const num = (name: string, fallback?: number): number => {
  const v = flags[name];
  if (v === undefined) {
    if (fallback === undefined) throw new Error(`pnpm train: --${name} is required`);
    return fallback;
  }
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`pnpm train: --${name} must be a number`);
  return n;
};

refuseHeldOut(num('seed'), 'pnpm train');

const champion = flags.champion
  ? NpcConfigSchema.parse(JSON.parse(readFileSync(flags.champion, 'utf8')))
  : loadChampion();
const features =
  flags.features === undefined
    ? undefined
    : Object.fromEntries(
        ['targets', 'fightOrder', 'charges', 'movement', 'heroPhase', 'deployment', 'reply'].map(
          (f) => [f, flags.features!.split(',').includes(f)],
        ),
      );
const engine = createEngine(createScenario(SIM_LISTS));

/** The self-play matchups `--lists` names; undefined without it (the default matchup). */
function selfPlayEngines(names: string | undefined) {
  if (names === undefined) return undefined;
  const lists =
    names === 'all'
      ? BUILT_IN_LISTS
      : names.split(',').map((name) => {
          const list = BUILT_IN_LISTS.find((l) => l.faction === name);
          if (list) return list;
          const known = BUILT_IN_LISTS.map((l) => l.faction).join(', ');
          throw new Error(`pnpm train: --lists: unknown faction ${name} (${known})`);
        });
  const pairs = everyMatchup([...new Set(lists)]);
  if (pairs.length === 0) throw new Error('pnpm train: --lists takes two factions or more');
  if (num('games') % pairs.length !== 0) {
    console.error(
      `--games ${num('games')} is not a multiple of the ${pairs.length} matchups: some play one game more`,
    );
  }
  return pairs.map((p) => matchupEngine(p));
}
const engines = selfPlayEngines(flags.lists);

const gamesSource = flags.GAMES ?? process.env.GAMES;
let extra = ownerGamePositions(engine, [], RULES_VERSION);
if (gamesSource) {
  const records = parseOwnerGames(JSON.parse(readFileSync(gamesSource, 'utf8')));
  extra = ownerGamePositions(engine, records, RULES_VERSION);
  const { rules, pack, setup, replay } = extra.reasons;
  console.error(
    `players' games: ${extra.used} used, ${extra.skipped} skipped (${rules} played under other rules than ${RULES_VERSION}, ${pack} with a private pack, ${setup} with lists or a battleplan the app does not allow, ${replay} that do not replay to the end)`,
  );
}

const t0 = performance.now();
const { config, report } = train(engine, {
  seed: num('seed'),
  games: num('games'),
  champion,
  explore: num('explore', 0.15),
  topK: num('topk', 3),
  l2: num('l2', 0.01),
  extra: extra.positions,
  ...(engines ? { engines } : {}),
  ...(flags.version !== undefined ? { version: num('version') } : {}),
  ...(features ? { features } : {}),
});
console.error(
  `positions ${report.positions}  log-loss ${report.logLoss.toFixed(4)}  VP per logit ${report.vpPerLogit}  ${((performance.now() - t0) / 1000).toFixed(0)} s`,
);
const text = configText(config);
if (flags.out) writeFileSync(flags.out, text);
else process.stdout.write(text);
