import { describe, expect, it } from 'vitest';
import citiesOfSigmarJson from '../../data/factions/cities-of-sigmar.json';
import daughtersOfKhaineJson from '../../data/factions/daughters-of-khaine.json';
import seraphonJson from '../../data/factions/seraphon.json';
import sylvanethJson from '../../data/factions/sylvaneth.json';
import { FACTIONS } from './catalog.js';
import { POINTS_UPDATE, withPointsUpdate, type PointsChange } from './pointsUpdate.js';
import type { Faction } from './schema/index.js';
import { FactionSchema } from './schema/index.js';

const RAW: Record<string, Faction> = {
  sylvaneth: sylvanethJson as unknown as Faction,
  seraphon: seraphonJson as unknown as Faction,
  'daughters-of-khaine': daughtersOfKhaineJson as unknown as Faction,
  'cities-of-sigmar': citiesOfSigmarJson as unknown as Faction,
};

type Priced = { id: string; points?: number | null };

function items(f: Faction): Record<'warscrolls' | 'enhancements' | 'formations', Priced[]> {
  return {
    warscrolls: f.warscrolls,
    enhancements: f.enhancements.flatMap((t) => t.options),
    formations: f.battleFormations,
  };
}

describe('December 2026 battlescroll points (I297)', () => {
  for (const [slug, update] of Object.entries(POINTS_UPDATE)) {
    const raw = items(RAW[slug]!);
    const live = items(FACTIONS[slug]!);
    for (const kind of ['warscrolls', 'enhancements', 'formations'] as const) {
      for (const c of update![kind] as PointsChange[]) {
        it(`${slug}: ${c.name} is ${c.points} (was ${c.was})`, () => {
          const before = raw[kind].find((x) => x.id === c.id);
          // A failure here means a data refresh moved the price: drop the entry.
          expect(before, `${c.id} not in the data`).toBeDefined();
          expect(before!.points ?? 0).toBe(c.was);
          const after = live[kind].find((x) => x.id === c.id);
          expect(after!.points ?? 0).toBe(c.points);
        });
      }
    }
  }

  it('changes nothing else and still matches the schema', () => {
    for (const [slug, raw] of Object.entries(RAW)) {
      const updated = withPointsUpdate(slug, raw);
      expect(FactionSchema.safeParse(updated).success).toBe(true);
      const changed = new Set(
        Object.values(POINTS_UPDATE[slug] ?? {}).flatMap((cs: PointsChange[]) =>
          cs.map((c) => c.id),
        ),
      );
      const a = items(raw);
      const b = items(updated);
      for (const kind of ['warscrolls', 'enhancements', 'formations'] as const) {
        a[kind].forEach((x, i) => {
          if (!changed.has(x.id)) expect(b[kind][i]).toBe(x);
        });
      }
    }
  });
});
