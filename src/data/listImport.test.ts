/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkList } from '../rules/army/legality.js';
import { importList } from './listImport.js';
import { parseArmyList } from './listSchema.js';
import {
  BLADES_OF_KHORNE_KHORNATE_LEGION,
  DISCIPLES_OF_TZEENTCH_FIXTURE,
  KHAZALITE_HOLDS_BOATS_AND_HOES,
  NIGHTHAUNT_QUICKSILVER_GHEISTS,
  listPoints,
  OGOR_MAWTRIBES_FIXTURE,
  OGOR_MAWTRIBES_LVO_2026,
  SERAPHON_SUNCLAW_KROAK,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from './lists.js';

const FIXTURES_DIR = resolve(import.meta.dirname, '../../tests/fixtures/lists');
const readFixture = (name: string): string => readFileSync(resolve(FIXTURES_DIR, name), 'utf8');

const withoutId = ({ id: _id, ...rest }: ArmyList) => rest;

describe('listImport', () => {
  it('imports the Seraphon OTTD fixture to exactly SERAPHON_SUNCLAW_KROAK at 1910 pts', () => {
    const text = readFixture('seraphon-ottd.txt');
    const result = importList(text, SERAPHON_SUNCLAW_KROAK.id);

    expect(result.unmatched).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.list).not.toBeNull();
    expect(result.list).toEqual(SERAPHON_SUNCLAW_KROAK);
    expect(parseArmyList(result.list)).toEqual(SERAPHON_SUNCLAW_KROAK);

    const points = listPoints(result.list!);
    expect(points.total).toBe(1910);
    const check = checkList(result.list!);
    expect(check).toEqual({ points: 1910, limit: 2000, legal: true, problems: [] });

    // Every BSData id from the pinned faction/ruleset data resolves.
    expect(result.resolvedIds).toMatchObject({
      factionId: '4e3-e1a7-a8d4-8719',
      formationId: 'b97a-6930-afde-a025',
      spellLoreId: '952b-16dc-5986-cf19',
      manifestationLoreId: 'b4d2-4178-ff43-a44b',
      tacticCardIds: ['2cf4-fa15-532b-64af', 'f94b-bda7-237e-74be'],
      factionTerrainId: 'dbb9-da98-e92e-b31e',
    });
    expect(result.resolvedIds!.units[0]!.warscrollId).toBe('df01-5aa1-a502-7a0c');
    expect(result.resolvedIds!.units[3]!.weaponIds).toEqual({
      'Moonstone Hammer': '8876-93ba-275a-639',
    });
    expect(result.resolvedIds!.units[4]!.enhancementIds).toEqual([
      'ea2f-0674-d1c2-81f2',
      '249e-88d9-32cd-8e77',
    ]);
  });

  it('imports the Sylvaneth fixture to exactly SYLVANETH_LORDS_OF_THE_CLAN at 1990 pts', () => {
    const text = readFixture('sylvaneth-lords-of-the-clan.txt');
    const result = importList(text, SYLVANETH_LORDS_OF_THE_CLAN.id);

    expect(result.unmatched).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.list).not.toBeNull();
    expect(result.list).toEqual(SYLVANETH_LORDS_OF_THE_CLAN);
    expect(parseArmyList(result.list)).toEqual(SYLVANETH_LORDS_OF_THE_CLAN);

    const check = checkList(result.list!);
    expect(check).toEqual({ points: 1990, limit: 2000, legal: true, problems: [] });
  });

  it('reports both an unknown unit and an unknown enhancement in unmatched', () => {
    const text = [
      'Seraphon Test 1000/2000 pts',
      '',
      'Seraphon',
      'Thunderquake Warhost',
      'Battle Tactic Cards: Burning for Vengeance, Siege of Ashes',
      '',
      "General's Regiment",
      'Lord Kroak (330)',
      ' • General',
      ' • Imaginary Relic of Doom',
      'Mythical Sky-Lizard (300)',
      'Saurus Warriors (140)',
    ].join('\n');

    const result = importList(text);
    expect(result.list).not.toBeNull();
    expect(result.list!.units).toEqual([
      { name: 'Lord Kroak', regiment: 0, general: true },
      { name: 'Saurus Warriors', regiment: 0 },
    ]);
    expect(result.unmatched).toEqual([
      '• Imaginary Relic of Doom',
      'Mythical Sky-Lizard (300)',
    ]);
  });

  it("imports the owner's Ogor Mawtribes export, reading the app's Scourge of Aqshy prefix (OM3)", () => {
    const result = importList(readFixture('ogor-mawtribes-lvo-2026.txt'), OGOR_MAWTRIBES_LVO_2026.id);
    // Only the list's own name line is left over.
    expect(result.unmatched).toHaveLength(1);
    expect(result.unmatched[0]).toMatch(/ 2000\/2000 pts$/);
    expect(result.warnings).toEqual([]);
    expect(result.list).toEqual({
      ...OGOR_MAWTRIBES_FIXTURE,
      title: 'LVO 2026 - Age of Sigmar Championships - Las Vegas Open',
    });
    // Over the limit since the December 2026 points: the built-in list has a trim (I1251).
    expect(checkList(result.list!)).toEqual({
      points: 2050,
      limit: 2000,
      legal: false,
      problems: [{ message: '2050 points is over the 2000-point limit.' }],
    });
  });

  it("imports the owner's Blades of Khorne export, reading a lore's '(Scourge of Aqshy)' as the plain lore (BK3, I471)", () => {
    const result = importList(
      readFixture('blades-of-khorne-khornate-legion.txt'),
      BLADES_OF_KHORNE_KHORNATE_LEGION.id,
    );
    expect(result.unmatched).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.list).toEqual({
      ...BLADES_OF_KHORNE_KHORNATE_LEGION,
      title: 'Blades of Khorne – Khornate Legion',
    });
    expect(checkList(result.list!)).toEqual({ points: 2000, limit: 2000, legal: true, problems: [] });
  });

  it("imports the owner's Disciples of Tzeentch export with nothing unmatched; it is 2140 at the December 2026 points (DT3, I500)", () => {
    const result = importList(
      readFixture('disciples-of-tzeentch-malevolent-schemers.txt'),
      'disciples-of-tzeentch-malevolent-schemers',
    );
    expect(result.unmatched).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.list).toEqual({
      id: 'disciples-of-tzeentch-malevolent-schemers',
      title: 'Disciples of Tzeentch – Malevolent Schemers',
      faction: 'disciples-of-tzeentch',
      formation: 'Malevolent Schemers',
      spellLore: 'Lore of Fate',
      manifestationLore: 'Manifestations of Tzeentch',
      tacticCards: ['Burning for Vengeance', 'Flanking Firestorm'],
      units: [
        { name: 'Lord of Change', regiment: 0, general: true, enhancements: ['Fate Slicer'] },
        { name: 'Blue Horrors and Brimstone Horrors', regiment: 0, reinforced: true },
        { name: 'Chaos Spawn of Tzeentch', regiment: 0 },
        { name: 'Fatemaster', regiment: 0 },
        { name: 'Tzaangors', regiment: 0, reinforced: true },
        { name: 'Curseling, Eye of Tzeentch', regiment: 1 },
        { name: 'Chaos Spawn of Tzeentch', regiment: 1 },
        { name: 'Kairic Acolytes', regiment: 1 },
        {
          name: 'Fateskimmer, Herald of Tzeentch on Burning Chariot',
          regiment: 2,
          enhancements: ['Silver Summoner'],
        },
        {
          name: 'Burning Chariot of Tzeentch',
          regiment: 2,
          enhancements: ['Vision of Arcane Sacrifice'],
        },
        { name: 'Screamers of Tzeentch (Scourge of Aqshy)', regiment: 2 },
        { name: 'Screamers of Tzeentch (Scourge of Aqshy)', regiment: 2 },
      ],
      factionTerrain: 'Argent Shard',
    });
    // The export's points (2000, enhancements at no cost; Lord of Change 390, Fateskimmer 140,
    // Burning Chariot 140, Screamers 110) are an older battlescroll's: in December 2026 the units
    // are 2090 and the enhancements 50.
    expect(listPoints(result.list!)).toMatchObject({ units: 2090, enhancements: 50, total: 2140 });
    expect(checkList(result.list!)).toEqual({
      points: 2140,
      limit: 2000,
      legal: false,
      problems: [{ message: '2140 points is over the 2000-point limit.' }],
    });
    // The list as first built in is the export less the Regiment 1 Chaos Spawn (owner, I500); the
    // built-in list also drops the Kairic Acolytes (owner, I1251).
    const spawn = result.list!.units.findIndex(
      (u) => u.name === 'Chaos Spawn of Tzeentch' && u.regiment === 1,
    );
    expect(spawn).toBe(6);
    expect({
      ...result.list!,
      title: DISCIPLES_OF_TZEENTCH_FIXTURE.title,
      units: result.list!.units.filter((_, i) => i !== spawn),
    }).toEqual(DISCIPLES_OF_TZEENTCH_FIXTURE);
  });

  it("imports the owner's Khazalite Holds export, whose app names two units a little differently (KH3)", () => {
    const result = importList(
      readFixture('khazalite-holds-boats-and-hoes.txt'),
      KHAZALITE_HOLDS_BOATS_AND_HOES.id,
    );
    expect(result.unmatched).toEqual([]);
    expect(result.warnings).toEqual([]);
    // The export names no faction terrain; the built-in list adds the free piece (issue 226).
    const { factionTerrain: _free, ...asSent } = KHAZALITE_HOLDS_BOATS_AND_HOES;
    expect(result.list).toEqual({ ...asSent, title: 'Boats and Hoes' });
    expect(checkList(result.list!)).toEqual({ points: 1990, limit: 2000, legal: true, problems: [] });
  });

  it("imports the owner's Nighthaunt export, the Scorched Earth card included (NH3, SE1)", () => {
    const result = importList(
      readFixture('nighthaunt-quicksilver-gheists.txt'),
      NIGHTHAUNT_QUICKSILVER_GHEISTS.id,
    );
    expect(result.unmatched).toEqual([]);
    const { factionTerrain: _free, ...asSent } = NIGHTHAUNT_QUICKSILVER_GHEISTS;
    expect(result.list).toMatchObject({ ...asSent, title: result.list!.title });
    expect(result.list!.tacticCards).toEqual(['Siege of Ashes', 'Scorched Earth']);
  });

  it("reads a lore's trailing '(Scourge of X)' as the plain lore only when no such lore exists (BK3)", () => {
    const text = [
      'Blades of Khorne',
      'Prayer Lore - Blood Blessings of Khorne (Scourge of Aqshy)',
      'Manifestation Lore - Judgements of Khorne (Scourge of Nowhere)',
      "General's Regiment",
      'Bloodsecrator (110)',
    ].join('\n');
    const result = importList(text, 'bk3-lore');
    expect(result.unmatched).toEqual([]);
    expect(result.list?.prayerLore).toBe('Blood Blessings of Khorne');
    expect(result.list?.manifestationLore).toBe('Judgements of Khorne');
    // A season suffix does not make a lore of the wrong kind fit the line.
    const wrong = importList(
      "Blades of Khorne\nSpell Lore - Proclamations of Murder (Scourge of Aqshy)\nGeneral's Regiment\nBloodsecrator (110)",
      'bk3-wrong',
    );
    expect(wrong.unmatched).toEqual(['Spell Lore - Proclamations of Murder (Scourge of Aqshy)']);
  });

  it('resolves curly apostrophes, en/em dashes and bullet/indent/points variants', () => {
    const text = [
      'Sylvaneth Variants [1150 pts]',
      'SYLVANETH | LORDS OF THE CLAN',
      'Spell Lore – Lore of the Deepwood',
      'Prayer Lore — Lore of the Spirit—Song',
      'Battle Tactic Cards: Flanking Firestorm, Burning for Vengeance',
      '',
      'General’s Regiment [620 pts]',
      '\t- Alarielle the Everqueen [620 pts]',
      '\t\t+ General',
      '',
      'Regiment 1 [530 pts]',
      '\t- Warsong Revenant [190 pts]',
      '\t\t+ Heroic Trait: Realmroot Guide',
      '\t- Spite–Revenants [100 pts]',
      '\t- Ylthari’s Guardians [140 pts]',
      '\t- Dryads [100 pts]',
      '\t\t- Aspect of Heartwood [10 pts]',
      '',
      'Faction Terrain',
      '\t• Awakened Wyldwood',
    ].join('\n');

    const result = importList(text);
    expect(result.unmatched).toEqual([]);
    expect(result.list).not.toBeNull();
    expect(result.list!.faction).toBe('sylvaneth');
    expect(result.list!.formation).toBe('Lords of the Clan');
    expect(result.list!.prayerLore).toBe('Lore of the Spirit-Song');
    expect(result.list!.units).toEqual([
      { name: 'Alarielle the Everqueen', regiment: 0, general: true },
      { name: 'Warsong Revenant', regiment: 1, enhancements: ['Realmroot Guide'] },
      { name: 'Spite-Revenants', regiment: 1 },
      { name: "Ylthari's Guardians", regiment: 1 },
      { name: 'Dryads', regiment: 1, enhancements: ['Aspect of Heartwood'] },
    ]);
    expect(result.list!.factionTerrain).toBe('Awakened Wyldwood');
  });

  it('imports New Recruit plain-text exports', () => {
    const text = [
      'Seraphon - Thunderquake Warhost - [1910 pts]',
      '',
      '# ++ Army Roster ++ [1910 pts]',
      '## Configuration',
      'Battle Size: Strike Force (2000 point limit)',
      '',
      '## Army Composition',
      'Battle Formation: Thunderquake Warhost',
      'Spell Lore: Lore of Celestial Manipulation',
      'Manifestation Lore: Morbid Conjuration [20 pts]',
      '',
      '## Battle Tactic Cards',
      'Battle Tactic Card: Burning for Vengeance',
      'Battle Tactic Card: Siege of Ashes',
      '',
      "## General's Regiment [910 pts]",
      '1x Lord Kroak [330 pts]: General',
      '5x Hunters of Huanchi [90 pts]',
      '5x Hunters of Huanchi [90 pts]',
      '6x Kroxigor [400 pts]: 2x Moonstone Hammer',
      '',
      '## Regiment 1 [700 pts]',
      '1x Saurus Scar-Veteran on Carnosaur [270 pts]: Armour Cruncher [10 pts], Being of the Stars',
      '10x Saurus Warriors [140 pts]',
      '10x Saurus Warriors [140 pts]',
      '3x Sunblood Pack [150 pts]',
      '',
      '## Regiment 2 [260 pts]',
      '1x Saurus Astrolith Bearer [120 pts]',
      '10x Saurus Warriors [140 pts]',
      '',
      '## Faction Terrain',
      'Realmshaper Engine',
    ].join('\n');

    const result = importList(text);
    expect(result.unmatched).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.list).not.toBeNull();
    expect(withoutId(result.list!)).toEqual({
      ...withoutId(SERAPHON_SUNCLAW_KROAK),
      title: 'Seraphon - Thunderquake Warhost',
    });
    expect(checkList(result.list!).legal).toBe(true);
    expect(listPoints(result.list!).total).toBe(1910);
  });

  it('returns null with a clear warning on empty or unsupported faction text', () => {
    const empty = importList('   \n  ');
    expect(empty.list).toBeNull();
    expect(empty.warnings.length).toBeGreaterThan(0);

    const unsupported = importList(
      [
        'Stormcast Eternals',
        'Sentinels of the Bleak Citadels',
        "General's Regiment",
        'Yndrasta (340)',
      ].join('\n'),
    );
    expect(unsupported.list).toBeNull();
    expect(unsupported.warnings[0]).toMatch(/supported faction/i);
    expect(unsupported.unmatched).toContain('Stormcast Eternals');
  });

  it('never drops unmatched formation, lore, tactic, terrain or bullets under an unknown unit', () => {
    const text = [
      'Seraphon Edge Cases 1000/2000 pts',
      'Seraphon',
      'Battle Formation: Made Up Starhost',
      'Spell Lore - Lore of Imaginary Stars',
      'Battle Tactic Cards: Burning for Vengeance, Fake Card',
      '',
      "General's Regiment",
      'Lord Kroak (410)',
      ' • General',
      'Unknown Beast (250)',
      ' • Reinforced',
      ' • Mystery Weapon',
      '',
      'Faction Terrain',
      'Imaginary Pyramid',
    ].join('\n');

    const result = importList(text);
    expect(result.list).not.toBeNull();
    expect(parseArmyList(result.list)).not.toBeNull();
    // Lord Kroak was NOT accidentally marked reinforced by the bullet under Unknown Beast.
    expect(result.list!.units).toEqual([{ name: 'Lord Kroak', regiment: 0, general: true }]);
    expect(result.unmatched).toEqual([
      'Battle Formation: Made Up Starhost',
      'Spell Lore - Lore of Imaginary Stars',
      'Battle Tactic Cards: Burning for Vengeance, Fake Card',
      'Unknown Beast (250)',
      '• Reinforced',
      '• Mystery Weapon',
      'Imaginary Pyramid',
    ]);
    expect(result.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('handles inline modifiers and keeps warscroll commas and Scourge variants intact', () => {
    const text = [
      'Sylvaneth Scourge 1100/2000 pts',
      'Sylvaneth',
      'Lords of the Clan',
      'Battle Tactic Cards: Flanking Firestorm, Burning for Vengeance',
      '',
      "General's Regiment",
      'Belthanos, First Thorn of Kurnoth (General) (290)',
      'Treelord Ancient (Scourge of Aqshy) (290)',
      'Dryads, Reinforced (200)',
      ' • Aspect of Heartwood (Aspect of the Deepwoods)',
    ].join('\n');

    const result = importList(text);
    expect(result.unmatched).toEqual([]);
    expect(result.list).not.toBeNull();
    expect(result.list!.units).toEqual([
      { name: 'Belthanos, First Thorn of Kurnoth', regiment: 0, general: true },
      { name: 'Treelord Ancient (Scourge of Aqshy)', regiment: 0 },
      { name: 'Dryads', regiment: 0, reinforced: true, enhancements: ['Aspect of Heartwood'] },
    ]);
  });
});
