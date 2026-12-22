/**
 * Runs inside an old checkout of the game (`scripts/games-digest.ts` copies it there, with
 * `src/ai/train/digest.ts`): reads records, writes one digest or error for each. Import only what
 * the first stored games' versions had.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { digestGame, type DigestInput } from '../src/ai/train/digest.js';
import * as lists from '../src/data/lists.js';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('games-digest-worker <records.json> <digests.json>');
const records = JSON.parse(readFileSync(input, 'utf8')) as DigestInput[];
// A record without lists was saved before they could be picked: it played the default matchup.
const all = lists as { SIM_LISTS?: unknown; BUILT_IN_LISTS: unknown[] };
const defaults = all.SIM_LISTS ?? all.BUILT_IN_LISTS.slice(0, 2);
writeFileSync(output, JSON.stringify(records.map((r) => digestGame(r, defaults))));
