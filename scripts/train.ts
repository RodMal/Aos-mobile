/**
 * Self-play training of the evaluation weights (M5h, `src/ai/train/`):
 *
 *   pnpm train --seed 1 --games 120 --out /tmp/challenger.json
 *   pnpm train --seed 1 --games 120 --features targets,charges --version 2 --out ...
 *   pnpm train --seed 1 --games 120 GAMES=owner-games.json
 *
 * Plays `--games` exploring champion-vs-champion games (the shipped champion, or `--champion
 * <file>`), fits the weights and writes the challenger config to `--out` (default stdout).
 * The same seed, game count and options always write a byte-identical file. `GAMES=<file>` (or
 * the `GAMES` environment variable) adds the owner's games from a JSON file (see
 * `src/ai/train/games.ts`); `GAMES=remote` (the game store) arrives with M5o.
 *
 * The challenger also gets search-order priors (`order.<group>.<kind>`, M5l): how often the
 * champion's search picked each kind of candidate in these games.
 *
 * Other options: `--explore 0.15` (chance of an exploration move), `--topk 3`, `--l2 0.01`.
 * Check a challenger with `pnpm selfplay A=<file> B=champion` and the gate (HANDOVER).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { loadChampion, NpcConfigSchema } from '../src/ai/index.js';
import { configText, ownerGamePositions, parseOwnerGames, train } from '../src/ai/train/index.js';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../src/data/lists.js';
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
        ['targets', 'fightOrder', 'charges', 'movement', 'heroPhase', 'deployment', 'reply'].map((f) => [
          f,
          flags.features!.split(',').includes(f),
        ]),
      );
const engine = createEngine(
  createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]),
);

const gamesSource = flags.GAMES ?? process.env.GAMES;
let extra = ownerGamePositions(engine, [], RULES_VERSION);
if (gamesSource === 'remote') {
  throw new Error('pnpm train: GAMES=remote needs the game store service (M5o)');
} else if (gamesSource) {
  const records = parseOwnerGames(JSON.parse(readFileSync(gamesSource, 'utf8')));
  extra = ownerGamePositions(engine, records, RULES_VERSION);
  console.error(
    `owner games: ${extra.used} used, ${extra.skipped} skipped (rules ${RULES_VERSION})`,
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
  ...(flags.version !== undefined ? { version: num('version') } : {}),
  ...(features ? { features } : {}),
});
console.error(
  `positions ${report.positions}  log-loss ${report.logLoss.toFixed(4)}  VP per logit ${report.vpPerLogit}  ${((performance.now() - t0) / 1000).toFixed(0)} s`,
);
const text = configText(config);
if (flags.out) writeFileSync(flags.out, text);
else process.stdout.write(text);
