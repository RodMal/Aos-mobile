/**
 * `pnpm data:extract` (scripts/extract-data.mjs) and its pin guard (DK0, docs/factions/
 * daughters-of-khaine.md). Adding a faction re-extracts at the pinned BSData commit and must
 * leave every faction already in data/ byte for byte as it is; a refresh at another commit
 * (D1) needs --refresh. A refused run writes nothing.
 */
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '../..');
const script = join(root, 'scripts/extract-data.mjs');
const dataDir = join(root, 'data');
const FILES = [
  'factions/sylvaneth.json',
  'factions/seraphon.json',
  'factions/daughters-of-khaine.json',
  'factions/universal.json',
  'lores.json',
  'ruleset.json',
];

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function tempDir(): string {
  const d = mkdtempSync(join(tmpdir(), 'aos-extract-'));
  dirs.push(d);
  return d;
}

/** A BSData-parser-shaped source made from the data in this repo, optionally edited. */
function sourceFromRepo(edit?: (slug: string, faction: Record<string, unknown>) => void): string {
  const src = tempDir();
  mkdirSync(join(src, 'factions'));
  mkdirSync(join(src, 'rulesets'));
  for (const slug of ['sylvaneth', 'seraphon', 'daughters-of-khaine', 'cities-of-sigmar', 'ogor-mawtribes', 'blades-of-khorne', 'disciples-of-tzeentch', 'khazalite-holds', 'nighthaunt', 'lumineth-realm-lords', 'idoneth-deepkin', 'flesh-eater-courts', 'ironjawz', 'kruleboyz', 'universal']) {
    const faction = JSON.parse(readFileSync(join(dataDir, `factions/${slug}.json`), 'utf8'));
    edit?.(slug, faction);
    writeFileSync(join(src, `factions/${slug}.json`), JSON.stringify(faction));
  }
  cpSync(join(dataDir, 'lores.json'), join(src, 'lores.json'));
  cpSync(join(dataDir, 'ruleset.json'), join(src, 'rulesets/ghb-2026-27.json'));
  return src;
}

/** A copy of data/ to extract into. */
function outCopy(): string {
  const out = tempDir();
  cpSync(dataDir, out, { recursive: true });
  return out;
}

function extract(src: string, out: string, ...flags: string[]) {
  return spawnSync(process.execPath, [script, src, '--out', out, ...flags], { encoding: 'utf8' });
}

const snapshot = (dir: string) => FILES.map((f) => readFileSync(join(dir, f), 'utf8'));

describe('data:extract', () => {
  it('re-extracts the pinned data byte for byte', () => {
    const out = outCopy();
    const run = extract(sourceFromRepo(), out);
    expect(run.status, run.stderr).toBe(0);
    expect(snapshot(out)).toEqual(snapshot(dataDir));
  });

  it('adds a faction at the pin and leaves the others as they are (DK1)', () => {
    const out = outCopy();
    rmSync(join(out, 'factions/daughters-of-khaine.json'));
    const run = extract(sourceFromRepo(), out);
    expect(run.status, run.stderr).toBe(0);
    expect(existsSync(join(out, 'factions/daughters-of-khaine.json'))).toBe(true);
    expect(snapshot(out)).toEqual(snapshot(dataDir));
  });

  it('refuses a source at another BSData commit and writes nothing', () => {
    const out = outCopy();
    const src = sourceFromRepo((_, f) => {
      f.dataVersion = 'f'.repeat(40);
    });
    const run = extract(src, out);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('pinned at 7dc28bc2');
    expect(snapshot(out)).toEqual(snapshot(dataDir));
  });

  it('refuses to change a faction already in data/ at the same commit', () => {
    const out = outCopy();
    const src = sourceFromRepo((slug, f) => {
      if (slug === 'seraphon') f.name = 'Seraphon (changed)';
    });
    const run = extract(src, out);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('data/factions/seraphon.json');
    expect(snapshot(out)).toEqual(snapshot(dataDir));
  });

  it('writes a refresh at another commit only with --refresh', () => {
    const out = outCopy();
    const src = sourceFromRepo((_, f) => {
      f.dataVersion = 'f'.repeat(40);
    });
    const run = extract(src, out, '--refresh');
    expect(run.status, run.stderr).toBe(0);
    const seraphon = JSON.parse(readFileSync(join(out, 'factions/seraphon.json'), 'utf8'));
    expect(seraphon.dataVersion).toBe('f'.repeat(40));
  });
});
