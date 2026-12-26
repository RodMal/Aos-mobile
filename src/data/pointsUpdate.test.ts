import { describe, expect, it } from 'vitest';
import bladesOfKhorneJson from '../../data/factions/blades-of-khorne.json';
import citiesOfSigmarJson from '../../data/factions/cities-of-sigmar.json';
import daughtersOfKhaineJson from '../../data/factions/daughters-of-khaine.json';
import disciplesOfTzeentchJson from '../../data/factions/disciples-of-tzeentch.json';
import fleshEaterCourtsJson from '../../data/factions/flesh-eater-courts.json';
import idonethDeepkinJson from '../../data/factions/idoneth-deepkin.json';
import ironjawzJson from '../../data/factions/ironjawz.json';
import khazaliteHoldsJson from '../../data/factions/khazalite-holds.json';
import kruleboyzJson from '../../data/factions/kruleboyz.json';
import luminethRealmLordsJson from '../../data/factions/lumineth-realm-lords.json';
import nighthauntJson from '../../data/factions/nighthaunt.json';
import ogorMawtribesJson from '../../data/factions/ogor-mawtribes.json';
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
  'khazalite-holds': khazaliteHoldsJson as unknown as Faction,
  nighthaunt: nighthauntJson as unknown as Faction,
  'lumineth-realm-lords': luminethRealmLordsJson as unknown as Faction,
  'idoneth-deepkin': idonethDeepkinJson as unknown as Faction,
  'flesh-eater-courts': fleshEaterCourtsJson as unknown as Faction,
  ironjawz: ironjawzJson as unknown as Faction,
  'ogor-mawtribes': ogorMawtribesJson as unknown as Faction,
  'blades-of-khorne': bladesOfKhorneJson as unknown as Faction,
  'disciples-of-tzeentch': disciplesOfTzeentchJson as unknown as Faction,
  kruleboyz: kruleboyzJson as unknown as Faction,
};

type Priced = { id: string; points?: number | null };

const KINDS = ['warscrolls', 'enhancements', 'formations', 'lores'] as const;

function items(f: Faction): Record<(typeof KINDS)[number], Priced[]> {
  return {
    warscrolls: f.warscrolls,
    enhancements: f.enhancements.flatMap((t) => t.options),
    formations: f.battleFormations,
    lores: f.lores,
  };
}

describe('December 2026 battlescroll points (I299)', () => {
  for (const [slug, update] of Object.entries(POINTS_UPDATE)) {
    const raw = items(RAW[slug]!);
    const live = items(FACTIONS[slug]!);
    for (const kind of KINDS) {
      for (const c of update![kind] ?? []) {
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
      for (const kind of KINDS) {
        a[kind].forEach((x, i) => {
          if (!changed.has(x.id)) expect(b[kind][i]).toBe(x);
        });
      }
    }
  });
});
