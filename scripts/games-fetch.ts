/**
 * Downloads players' games from the game store (RG3, services/games) for training:
 *
 *   GAMES_URL=https://.../api/games GAMES_READ_SECRET=... pnpm games:fetch
 *   pnpm games:fetch --after 120 --out games/new.json
 *
 * Writes `games/players.json` unless `--out` says otherwise; `games/` is never committed. Then
 * `pnpm train ... GAMES=games/players.json`. `--after` skips the games up to that id.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { fetchGames } from '../services/games/src/client.js';

const { values } = parseArgs({
  options: {
    after: { type: 'string', default: '0' },
    out: { type: 'string', default: 'games/players.json' },
  },
});
const url = process.env.GAMES_URL;
const secret = process.env.GAMES_READ_SECRET;
if (!url || !secret) throw new Error('pnpm games:fetch: set GAMES_URL and GAMES_READ_SECRET');
const after = Number(values.after);
if (!Number.isSafeInteger(after) || after < 0) throw new Error('--after must be a game id');

const { games, last } = await fetchGames(url, secret, after);
mkdirSync(dirname(values.out), { recursive: true });
writeFileSync(values.out, JSON.stringify({ games }));
console.error(`${games.length} games in ${values.out}; next time, --after ${last}`);
