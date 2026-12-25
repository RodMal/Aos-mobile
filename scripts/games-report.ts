/**
 * Where the NPC loses to players, and what they do that it does not (RG6,
 * `src/ai/train/report.ts`):
 *
 *   pnpm games:fetch && pnpm games:digest games/players.json   # writes games/digests.json
 *   pnpm games:report games/digests.json
 *
 * It counts every game, the ones held out for the gate too: it describes, it fits nothing. Do not
 * tune a config on what it says of single games.
 */
import { readFileSync } from 'node:fs';
import { loadChampion } from '../src/ai/index.js';
import { reportGames, reportText, type DigestEntry } from '../src/ai/train/index.js';

const file = process.argv[2];
if (!file) throw new Error('pnpm games:report <digests file> (from pnpm games:digest)');
const entries = JSON.parse(readFileSync(file, 'utf8')) as DigestEntry[];
console.log(reportText(reportGames(entries, loadChampion().weights)));
