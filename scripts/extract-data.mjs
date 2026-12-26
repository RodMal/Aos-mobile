// Copies the game data this app needs from a BSData-parser checkout into data/.
//
// Usage: pnpm data:extract <path to BSData-parser/packages/aos-data/data/v1> [--refresh] [--out <dir>]
//
// The source is the generated, zod-validated JSON that BSData-parser builds from
// BSData/age-of-sigmar-4th. This script only selects and prunes; it never changes a value.
// Output is deterministic, so re-running against the same source gives identical files.
//
// The data is pinned to one BSData commit (data/SOURCE.md). Without --refresh the script
// refuses a source at another commit, and refuses to change any faction file that already
// exists, so adding a faction (for example Daughters of Khaine, docs/factions/) can never
// refresh the factions already in the app. A data refresh (backlog task D1) passes --refresh.
// Every check runs before anything is written: a refused run writes nothing.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FACTIONS = [
  'sylvaneth',
  'seraphon',
  'daughters-of-khaine',
  'cities-of-sigmar',
  'ogor-mawtribes',
  'blades-of-khorne',
  'disciples-of-tzeentch',
  'khazalite-holds',
  'nighthaunt',
  'lumineth-realm-lords',
  'idoneth-deepkin',
  'flesh-eater-courts',
  'ironjawz',
  'kruleboyz',
  'universal',
];
const RULESET = 'ghb-2026-27';

const args = process.argv.slice(2);
const refresh = args.includes('--refresh');
const outFlag = args.indexOf('--out');
const outArg = outFlag >= 0 ? args[outFlag + 1] : undefined;
const src = args.find((a, i) => !a.startsWith('--') && (outFlag < 0 || i !== outFlag + 1));
if (!src || (outFlag >= 0 && !outArg)) {
  console.error('usage: pnpm data:extract <path to aos-data/data/v1> [--refresh] [--out <dir>]');
  process.exit(1);
}
const srcDir = resolve(src);
const outDir = outArg
  ? resolve(outArg)
  : join(dirname(fileURLToPath(import.meta.url)), '..', 'data');

const read = (rel) => JSON.parse(readFileSync(join(srcDir, rel), 'utf8'));
const fail = (message) => {
  console.error(message);
  process.exit(1);
};

/** @type {{ rel: string, text: string }[]} */
const outputs = [];
const emit = (rel, value) => outputs.push({ rel, text: JSON.stringify(value) + '\n' });

/**
 * Drops a past season's warscroll variants (named "<base> (Scourge of Ghyran)") and every
 * reference to them, so lists can no longer take them (owner, 2026-12-14: Scourge of Ghyran
 * is replaced by Scourge of Aqshy). The base warscrolls and the current season stay.
 */
function pruneSeason(faction, season) {
  const gone = new Set(
    faction.warscrolls.filter((w) => w.name.endsWith(` (${season})`)).map((w) => w.id),
  );
  if (gone.size === 0) return;
  const keep = (id) => !gone.has(id);
  faction.warscrolls = faction.warscrolls.filter((w) => keep(w.id));
  faction.warscrollIds = faction.warscrollIds.filter(keep);
  for (const w of faction.warscrolls)
    for (const option of w.regimentOptions ?? [])
      if (option.warscrollIds) option.warscrollIds = option.warscrollIds.filter(keep);
  for (const table of faction.enhancements ?? [])
    for (const option of table.options ?? []) {
      const r = option.restrictions;
      if (r?.eligibleWarscrollIds) r.eligibleWarscrollIds = r.eligibleWarscrollIds.filter(keep);
    }
}

const loreRefs = new Set();
let dataVersion;
for (const slug of FACTIONS) {
  const faction = read(`factions/${slug}.json`);
  dataVersion ??= faction.dataVersion;
  if (faction.dataVersion !== dataVersion) fail(`mixed data versions in ${slug}`);
  // Regiments of Renown are out of scope for now and are large.
  faction.regimentsOfRenown = [];
  pruneSeason(faction, 'Scourge of Ghyran');
  for (const lore of faction.lores ?? []) if (lore.loreRef) loreRefs.add(lore.loreRef);
  emit(`factions/${slug}.json`, faction);
}

const lores = read('lores.json');
lores.lores = lores.lores.filter((lore) => loreRefs.has(lore.id));
emit('lores.json', lores);

const ruleset = read(`rulesets/${RULESET}.json`);
delete ruleset.regimentsOfRenown;
emit('ruleset.json', ruleset);

if (!refresh) {
  // The pin is the commit the faction files on disk were extracted at.
  const pinned = FACTIONS.map((slug) => join(outDir, 'factions', `${slug}.json`))
    .filter((file) => existsSync(file))
    .map((file) => JSON.parse(readFileSync(file, 'utf8')).dataVersion)[0];
  if (pinned && pinned !== dataVersion) {
    fail(
      `the source is at BSData ${dataVersion} but data/ is pinned at ${pinned}. ` +
        'Check out the source at the pinned commit, or pass --refresh for a data refresh (D1).',
    );
  }
  const changed = outputs
    .filter(({ rel }) => rel.startsWith('factions/'))
    .filter(({ rel, text }) => {
      const file = join(outDir, rel);
      return existsSync(file) && readFileSync(file, 'utf8') !== text;
    })
    .map(({ rel }) => `data/${rel}`);
  if (changed.length > 0) {
    fail(
      `would change ${changed.join(', ')} at the same BSData commit (a different parser?). ` +
        'Adding a faction must leave the others as they are; pass --refresh for a data refresh (D1).',
    );
  }
}

for (const { rel, text } of outputs) {
  const file = join(outDir, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  console.log(`wrote data/${rel}`);
}
console.log(`data version (BSData SHA): ${dataVersion}; ${lores.lores.length} lores kept`);
