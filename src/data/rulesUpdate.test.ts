import { describe, expect, it } from 'vitest';
import disciplesOfTzeentchJson from '../../data/factions/disciples-of-tzeentch.json';
import ogorMawtribesJson from '../../data/factions/ogor-mawtribes.json';
import { FACTIONS } from './catalog.js';
import { RULES_UPDATE } from './rulesUpdate.js';
import { FactionSchema, type Ability, type Faction } from './schema/index.js';

const RAW = [ogorMawtribesJson, disciplesOfTzeentchJson] as unknown as Faction[];
const abilities = (f: Faction): Ability[] => [
  ...f.warscrolls.flatMap((w) => w.abilities),
  ...f.battleFormations.flatMap((b) => b.abilities),
];

describe('December 2026 battlescroll rule text (I1250)', () => {
  const live = RAW.map((f) => FACTIONS[f.slug]!);

  it.each(RULES_UPDATE)('$name ($id) has its new text', (change) => {
    const find = (fs: Faction[]) => fs.flatMap(abilities).filter((a) => a.id === change.id);
    const before = find(RAW);
    // A failure here means a data refresh changed the text: drop the entry.
    expect(before.length).toBeGreaterThan(0);
    for (const a of before) expect(a[change.field]).toBe(change.was);
    for (const a of find(live)) expect(a[change.field]).toBe(change.text);
  });

  it('changes no other ability and still matches the schema', () => {
    const changed = new Set(RULES_UPDATE.map((c) => c.id));
    RAW.forEach((raw, i) => {
      expect(FactionSchema.safeParse(live[i]).success).toBe(true);
      expect(abilities(live[i]!).filter((a) => !changed.has(a.id))).toEqual(
        abilities(raw).filter((a) => !changed.has(a.id)),
      );
    });
  });
});
