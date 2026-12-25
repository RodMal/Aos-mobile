/**
 * P1: pack discovery. The glob finds exactly the `private/packs/<id>/index.ts` folders on disk;
 * with the folder absent (CI, the public build) it finds nothing and installs nothing.
 */
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { factionSlugs } from '../data/catalog.js';
import { DISCOVERED, installModules, PACK_ERRORS } from './discover.js';

const root = resolve(import.meta.dirname, '../..');
const dir = resolve(root, process.env.AOS_PACKS_DIR ?? 'private/packs');

describe('pack discovery', () => {
  it('globs exactly the pack folders on disk', () => {
    const onDisk = existsSync(dir)
      ? readdirSync(dir).filter((d) => existsSync(resolve(dir, d, 'index.ts')))
      : [];
    const found = Object.keys(DISCOVERED).map((p) => p.split('/').at(-2));
    expect(found.sort()).toEqual(onDisk.sort());
    expect(PACK_ERRORS).toEqual([]);
    if (onDisk.length === 0)
      expect(factionSlugs()).toEqual([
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
      ]);
  });

  it('no modules install no packs', () => {
    expect(installModules({})).toEqual([]);
  });

  it('reports a broken pack instead of failing the app', () => {
    const errors = installModules({ '/x/bad/index.ts': { id: 'Bad Id' } as never });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('kebab-case');
  });
});
