// One-off (DP4): splits docs/RULES-DECISIONS.md into docs/rulings/, one file per block of 50
// ruling numbers, and leaves an index in its place. Every ruling keeps its number and its words.
//
//   node scripts/split-rulings.mjs          # writes the files
//   node scripts/split-rulings.mjs --check  # only reports what it would write
//
// Run it when no open pull request edits RULES-DECISIONS.md, then delete this script in the same PR.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const SOURCE = 'docs/RULES-DECISIONS.md';
const DIR = 'docs/rulings';
const SIZE = 50;
const text = readFileSync(SOURCE, 'utf8');

const blockOf = (id) => {
  if (id.startsWith('S')) return 'simplifications';
  const from = Math.floor(Number(id.slice(1)) / SIZE) * SIZE;
  const pad = (n) => `I${String(n).padStart(3, '0')}`;
  return `${pad(from)}-${pad(from + SIZE - 1)}`;
};
const blocks = new Map();
const block = (name) => {
  if (!blocks.has(name)) blocks.set(name, { rulings: [], awaiting: [] });
  return blocks.get(name);
};

const unread = [];
let rows = 0;
let awaiting = 0;
for (const line of text.split('\n')) {
  const row = /^\|\s*([IS]\d+)\s*\|(.*)\|\s*$/.exec(line);
  const wait = /^- \*\*([IS]\d+)/.exec(line);
  if (row) {
    // Cells are split at an unescaped pipe; the last cell keeps any further ones.
    const cells = row[2].split(/(?<!\\)\|/);
    const reading = cells.slice(1).join('|').trim();
    block(blockOf(row[1])).rulings.push({ id: row[1], rule: cells[0].trim(), reading });
    rows++;
  } else if (wait) {
    block(blockOf(wait[1])).awaiting.push(line);
    awaiting++;
  } else if (line.trim() && !/^(#|\| (#|-+) )/.test(line)) unread.push(line);
}

// The introduction is replaced by the index; anything else unread would be lost, so stop.
const lost = unread.filter((l) => !l.startsWith('Where the engine had to interpret'));
const ids = [...blocks.values()].flatMap((b) => b.rulings.map((r) => r.id));
const twice = ids.filter((id, i) => ids.indexOf(id) !== i);
if (lost.length > 0 || twice.length > 0) {
  for (const l of lost) console.error(`not understood: ${l.slice(0, 120)}`);
  if (twice.length > 0) console.error(`number used twice: ${twice.join(', ')}`);
  process.exit(1);
}

const number = (r) => Number(r.id.slice(1));
const files = [...blocks]
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([name, { rulings, awaiting: waiting }]) => {
    const body = rulings
      .sort((a, b) => number(a) - number(b))
      .map((r) => `- **${r.id} ${r.rule}:** ${r.reading}`.replaceAll('\\|', '|'));
    const tail = waiting.length > 0 ? ["\n## Awaiting the owner's ruling\n", ...waiting] : [];
    return [`${DIR}/${name}.md`, [`# Rulings ${name}\n`, ...body, ...tail].join('\n') + '\n'];
  });

const index = `# Rules decisions

Where the engine had to interpret or simplify a rule, it is written down so the owner can overrule it. The rulings are in \`docs/rulings/\`, one file per ${SIZE} numbers: I613 is in \`docs/rulings/I600-I649.md\`. The readings for Nighthaunt, Lumineth Realm-lords and Idoneth Deepkin (I900 onward) are in their plans in \`docs/factions/\`.

- **Find one:** \`grep -rhE '^- \\*\\*I613\\b' docs/rulings docs/factions\`; by unit or rule: \`grep -rih 'kroak' docs/rulings | cut -c1-600\`. Do not read the files whole.
- **Add one:** take the next free block of ${SIZE} for your faction or task, in a new file, so that no other branch edits it (check that \`docs/factions/\` does not use it). One line: \`- **I750 Rule (task):** the reading used.\` Tables are not used: one long row would re-pad all the others.
- **Not confirmed yet:** list it in the same file under "Awaiting the owner's ruling". All of them: \`grep -rA99 "^## Awaiting" docs/rulings\`.
- The owner's rulings are final. When one changes a reading, change its line and add "Confirmed by the owner, <date>" or "Corrected by the owner, <date>".
`;

for (const [file, content] of files)
  console.log(`${file}  ${Math.round(content.length / 1024)} KB`);
console.log(`${rows} rulings, ${awaiting} awaiting, ${Math.round(text.length / 1024)} KB before`);
if (!process.argv.includes('--check')) {
  mkdirSync(DIR, { recursive: true });
  for (const [file, content] of files) writeFileSync(file, content);
  writeFileSync(SOURCE, index);
}
