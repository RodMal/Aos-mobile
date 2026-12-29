import { describe, expect, it } from 'vitest';
import { INTO_THE_FIRE } from './battlefield.js';
import { DATA_VERSION, FACTIONS, LORES, TACTIC_CARDS, UNIVERSAL } from './catalog.js';
import {
  ARMY_LISTS,
  resolveArmy,
  SERAPHON_PLACEHOLDER,
  SERAPHON_SUNCLAW_STARHOST,
  SYLVANETH_LORDS_OF_THE_CLAN,
} from './lists.js';
import { buildProfile, parseDice, parseWeaponAbility } from './profile.js';
import { FactionSchema, LoresFileSchema } from './schema/index.js';
import loresJson from '../../data/lores.json';

describe('game data', () => {
  it('is pinned to one BSData commit', () => {
    expect(DATA_VERSION).toBe('7dc28bc256856d12f86ca8affc4a5eb19bc73027');
    expect(UNIVERSAL.dataVersion).toBe(DATA_VERSION);
    expect(FACTIONS.seraphon.dataVersion).toBe(DATA_VERSION);
    expect(FACTIONS['daughters-of-khaine'].dataVersion).toBe(DATA_VERSION);
    expect(FACTIONS['cities-of-sigmar'].dataVersion).toBe(DATA_VERSION);
    expect(FACTIONS['ogor-mawtribes'].dataVersion).toBe(DATA_VERSION);
    expect(FACTIONS['blades-of-khorne'].dataVersion).toBe(DATA_VERSION);
    expect(FACTIONS['disciples-of-tzeentch'].dataVersion).toBe(DATA_VERSION);
    expect(FACTIONS['khazalite-holds'].dataVersion).toBe(DATA_VERSION);
    expect(FACTIONS.nighthaunt.dataVersion).toBe(DATA_VERSION);
    expect(FACTIONS['lumineth-realm-lords'].dataVersion).toBe(DATA_VERSION);
    expect(FACTIONS['idoneth-deepkin'].dataVersion).toBe(DATA_VERSION);
    expect(FACTIONS['flesh-eater-courts'].dataVersion).toBe(DATA_VERSION);
    expect(FACTIONS.ironjawz.dataVersion).toBe(DATA_VERSION);
    expect(FACTIONS.kruleboyz.dataVersion).toBe(DATA_VERSION);
  });

  it('matches the schemas', () => {
    for (const faction of [
      FACTIONS.sylvaneth,
      FACTIONS.seraphon,
      FACTIONS['daughters-of-khaine'],
      FACTIONS['cities-of-sigmar'],
      FACTIONS['ogor-mawtribes'],
      FACTIONS['blades-of-khorne'],
      FACTIONS['disciples-of-tzeentch'],
      FACTIONS['khazalite-holds'],
      FACTIONS.nighthaunt,
      FACTIONS['lumineth-realm-lords'],
      FACTIONS['idoneth-deepkin'],
      FACTIONS['flesh-eater-courts'],
      FACTIONS.ironjawz,
      FACTIONS.kruleboyz,
      UNIVERSAL,
    ]) {
      expect(FactionSchema.safeParse(faction).success, faction.name).toBe(true);
    }
    expect(LoresFileSchema.safeParse(loresJson).success).toBe(true);
    expect(LORES.length).toBeGreaterThan(0);
    expect(TACTIC_CARDS.length).toBe(7);
  });

  it('builds a playable profile for every core faction warscroll', () => {
    for (const faction of [
      FACTIONS.sylvaneth,
      FACTIONS.seraphon,
      FACTIONS['daughters-of-khaine'],
      FACTIONS['cities-of-sigmar'],
      FACTIONS['ogor-mawtribes'],
      FACTIONS['blades-of-khorne'],
      FACTIONS['disciples-of-tzeentch'],
      FACTIONS['khazalite-holds'],
      FACTIONS.nighthaunt,
      FACTIONS['lumineth-realm-lords'],
      FACTIONS['idoneth-deepkin'],
      FACTIONS['flesh-eater-courts'],
      FACTIONS.ironjawz,
      FACTIONS.kruleboyz,
      UNIVERSAL,
    ]) {
      for (const w of faction.warscrolls) {
        const p = buildProfile(w);
        expect(p.models.length, w.name).toBeGreaterThan(0);
        expect(p.health, w.name).toBeGreaterThan(0);
        for (const weapon of p.weapons) {
          expect(weapon.hit, `${w.name} ${weapon.name}`).toBeGreaterThanOrEqual(2);
          expect(weapon.wound, `${w.name} ${weapon.name}`).toBeGreaterThanOrEqual(2);
        }
      }
    }
  });
});

describe('parsing', () => {
  it('reads dice expressions', () => {
    expect(parseDice('3')).toEqual({ n: 0, sides: 0, plus: 3 });
    expect(parseDice('D6')).toEqual({ n: 1, sides: 6, plus: 0 });
    expect(parseDice('2D6')).toEqual({ n: 2, sides: 6, plus: 0 });
    expect(parseDice('D3+3')).toEqual({ n: 1, sides: 3, plus: 3 });
    expect(parseDice('-')).toEqual({ n: 0, sides: 0, plus: 0 });
  });

  it('reads weapon abilities, including the non-breaking hyphen BSData uses', () => {
    expect(parseWeaponAbility('Crit (2 Hits)')).toEqual({ t: 'crit2Hits' });
    expect(parseWeaponAbility('Anti‑Monster (+1 Rend)')).toEqual({
      t: 'anti',
      keyword: 'MONSTER',
      rend: 1,
    });
    expect(parseWeaponAbility('Anti-charge (+1 Rend)')).toEqual({
      t: 'anti',
      keyword: 'CHARGE',
      rend: 1,
    });
    expect(parseWeaponAbility('Charge (+1 Damage)')).toEqual({ t: 'chargeDamage', value: 1 });
    expect(parseWeaponAbility('Shoot In Combat')).toEqual({ t: 'shootInCombat' });
  });

  it('reads the Blades of Khorne weapon abilities (BK1, I400)', () => {
    expect(parseWeaponAbility('Blood-hungry')).toEqual({ t: 'bloodHungry' });
    // Skullmaster's Juggernaut's Brazen Hooves print the opening bracket out.
    expect(parseWeaponAbility('Anti-Cavalry +1 Rend)')).toEqual({
      t: 'anti',
      keyword: 'CAVALRY',
      rend: 1,
    });
    expect(parseWeaponAbility('Anti-Wizard (+1 Rend)')).toEqual({
      t: 'anti',
      keyword: 'WIZARD',
      rend: 1,
    });
  });

  it('reads the Disciples of Tzeentch weapon abilities and move (DT1)', () => {
    // Ephilim's Pandaemonium and the Jade Obelisk print a non-breaking space before the bracket.
    expect(parseWeaponAbility('Anti-Unique\u00a0(+1 Rend)')).toEqual({
      t: 'anti',
      keyword: 'UNIQUE',
      rend: 1,
    });
    expect(parseWeaponAbility('Anti-Faction Terrain\u00a0(+1 Rend)')).toEqual({
      t: 'anti',
      keyword: 'FACTION TERRAIN',
      rend: 1,
    });
    expect(parseWeaponAbility('Crit (Auto-wound)')).toEqual({ t: 'critAutoWound' });
    // The Chaos Spawn of Tzeentch moves 2D6".
    const spawn = FACTIONS['disciples-of-tzeentch'].warscrolls.find(
      (w) => w.name === 'Chaos Spawn of Tzeentch',
    )!;
    expect(buildProfile(spawn).moveDice).toEqual({ n: 2, sides: 6, plus: 0 });
  });

  it('reads the Khazalite Holds bases printed with spaces, and the Fyrewall as a wall (KH1)', () => {
    const base = (name: string) =>
      buildProfile(FACTIONS['khazalite-holds'].warscrolls.find((w) => w.name === name)!).models[0]!
        .base;
    const magmadroth = { kind: 'oval', lengthMm: 120, widthMm: 92 };
    for (const rider of ['Runefather', 'Runesmiter', 'Runeson'])
      expect(base(`Auric ${rider} on Magmadroth`), rider).toEqual(magmadroth);
    const throne = { kind: 'oval', lengthMm: 170, widthMm: 105 };
    expect(base('Thrynn on War Throne')).toEqual(throne);
    expect(base('High Kyng Valankrom')).toEqual(throne);
    expect(base('Runic Fyrewall')).toEqual({ kind: 'rect', lengthMm: 177.8, widthMm: 38.1 });
  });

  it('holds the whole Ironjawz range, its own lores included (IJ1)', () => {
    const f = FACTIONS.ironjawz;
    expect(f.warscrolls.length).toBe(24);
    // "Use model" in the data: guesses until the owner measures them (I1150).
    const base = (name: string) =>
      buildProfile(f.warscrolls.find((w) => w.name === name)!).models[0]!.base;
    expect(base('Foot of Gork')).toEqual({ kind: 'oval', lengthMm: 90, widthMm: 60 });
    expect(base('Morkspit Marsh')).toEqual({ kind: 'oval', lengthMm: 105, widthMm: 70 });
    expect(f.battleTraits.map((t) => t.name)).toEqual(['Ironjawz Waaagh!', 'Mighty Destroyers']);
    expect(f.battleFormations.map((x) => x.name)).toEqual([
      'Weirdfist',
      'Ironjawz Brawl',
      'Grunta Stampede',
      'Ironfist',
    ]);
    const lores = LORES.map((l) => l.name);
    for (const name of ['Lore of the Weird', 'Warbeats', 'Manifestations of Gorkamorka'])
      expect(lores).toContain(name);
  });

  it('holds the whole Kruleboyz range, its own lores included (KB1)', () => {
    const f = FACTIONS.kruleboyz;
    expect(f.warscrolls.length).toBe(25);
    expect(f.warscrolls.flatMap((w) => w.abilities).length).toBe(60);
    expect(f.battleTraits.map((t) => t.name)).toEqual([
      'Dirty Tricks',
      'Venom-encrusted Weapons',
      'Lethal Surprise',
      "Sneaky Sneakin'",
      'Noisy Racket',
    ]);
    expect(f.battleFormations.map((x) => x.name)).toEqual([
      'Light Finga',
      'Trophy Finga',
      'Kruleboyz Klaw',
      'Middul Finga',
    ]);
    expect(f.enhancements.map((t) => [t.name, t.options.length])).toEqual([
      ['Heroic Traits', 3],
      ['Artefacts of Power', 6],
      ['Monstrous Traits', 3],
    ]);
    for (const lore of ['Lore of the Swamp', 'Manifestations of Gorkamorka'])
      expect(LORES.find((l) => l.name === lore)?.abilities.length, lore).toBe(3);
  });

  it('holds the whole Flesh-eater Courts range, its own lores included (FE1)', () => {
    const f = FACTIONS['flesh-eater-courts'];
    expect(f.warscrolls.length).toBe(32);
    expect(f.warscrolls.flatMap((w) => w.abilities).length).toBe(72);
    // "Use model" in the data: the owner's approximate size (I1000).
    const barricade = f.warscrolls.find((w) => w.name === 'Cadaverous Barricade')!;
    expect(buildProfile(barricade).models).toEqual([
      { base: { kind: 'rect', lengthMm: 165, widthMm: 45 }, champion: false },
    ]);
    expect(f.battleTraits.map((t) => t.name)).toEqual([
      'Royal Blood',
      'Summon Loyal Subjects',
      'Muster Guard',
      'Feeding Frenzy',
      'A Kingdom Deluded',
      'A Glorious Banquet',
      'A Splendid Pageant',
    ]);
    expect(f.battleFormations.map((x) => x.name)).toEqual([
      'Royal Menagerie',
      'Knightly Echelon',
      'The Royal Hunt',
      'Lords of the Manor',
    ]);
    expect(f.enhancements.map((t) => [t.name, t.options.length])).toEqual([
      ['Heroic Traits', 3],
      ['Artefacts of Power', 6],
      ['Noble Pursuits', 3],
    ]);
    for (const lore of ['Lore of Madness', 'Rites of Delusion', 'Manifested Insanity'])
      expect(LORES.find((l) => l.name === lore)?.abilities.length, lore).toBe(3);
  });

  it('holds the whole Idoneth Deepkin range, its own lores included (ID1)', () => {
    const f = FACTIONS['idoneth-deepkin'];
    expect(f.warscrolls.length).toBe(25);
    expect(f.warscrolls.flatMap((w) => w.abilities).length).toBe(51);
    expect(f.battleTraits.map((t) => t.name)).toEqual([
      'Concealing Tide',
      'Swift Tide',
      "Sea's Embrace",
      'Unpredictable Tide',
      'Inexorable Tide',
      "Storm's Wrath",
      'Twin Tides',
    ]);
    expect(f.battleFormations.map((x) => x.name)).toEqual([
      'Soul-raid Ambushers',
      'Namarti Corps',
      'Isharann Council',
      'Akhelian Beastmasters',
    ]);
    expect(f.enhancements.map((t) => [t.name, t.options.length])).toEqual([
      ['Heroic Traits', 6],
      ['Artefacts of Power', 3],
      ['Ethersea Companions', 3],
    ]);
    expect(LORES.find((l) => l.name === 'Lore of the Deeps')?.abilities.length).toBe(3);
    expect(LORES.find((l) => l.name === 'Lore of the Abyss')?.abilities.length).toBe(1);
  });

  it('holds the whole Lumineth Realm-lords range, its own lores included (LR1)', () => {
    const f = FACTIONS['lumineth-realm-lords'];
    expect(f.warscrolls.length).toBe(33);
    expect(f.warscrolls.flatMap((w) => w.abilities).length).toBe(69);
    expect(f.battleTraits.map((t) => t.name)).toEqual(['Depict Rune']);
    expect(f.battleFormations.map((x) => x.name)).toEqual([
      'Scinari Council',
      'Pilgrims of Haixiah',
      'Warhost of Duality',
      'Aelementor Guardians',
    ]);
    expect(f.enhancements.map((t) => [t.name, t.options.length])).toEqual([
      ['Heroic Traits', 6],
      ['Artefacts of Power', 3],
      ['Flawless Manoeuvres', 3],
    ]);
    for (const name of ['Lore of Hysh', 'Lore of the Awakened Realms', 'Manifestations of Hysh'])
      expect(LORES.find((l) => l.name === name)?.abilities.length, name).toBe(3);
    // The data gives the Shrine Luminor no size: its 6" by 4" stand-in is a guess (I950).
    const shrine = f.warscrolls.find((w) => w.name === 'Shrine Luminor')!;
    expect(buildProfile(shrine).models.map((m) => m.base)).toEqual([
      { kind: 'rect', lengthMm: 152.4, widthMm: 101.6 },
    ]);
  });

  it('holds the whole Nighthaunt range, its own lores included (NH1)', () => {
    const f = FACTIONS.nighthaunt;
    expect(f.warscrolls.length).toBe(36);
    expect(f.warscrolls.flatMap((w) => w.abilities).length).toBe(60);
    expect(f.battleTraits.length).toBe(4);
    expect(f.battleFormations.map((x) => x.name)).toEqual([
      'Quicksilver Gheists',
      'Death Stalkers',
      'Royal Procession',
      'Shrieker Host',
    ]);
    expect(f.enhancements.map((t) => [t.name, t.options.length])).toEqual([
      ['Heroic Traits', 3],
      ['Artefacts of Power', 6],
      ['Crimes of the Condemned', 3],
    ]);
    for (const name of ['Lore of the Underworlds', 'Infernal Sorceries'])
      expect(LORES.find((l) => l.name === name)?.abilities.length, name).toBe(3);
    // The data gives the Nexus of Grief no size: it has the owner's, 5.5" by 3.5" (I900).
    const nexus = f.warscrolls.find((w) => w.name === 'Nexus of Grief')!;
    expect(buildProfile(nexus).models.map((m) => m.base)).toEqual([
      { kind: 'rect', lengthMm: 5.5 * 25.4, widthMm: 3.5 * 25.4 },
    ]);
  });

  it('holds the whole Khazalite Holds range, its own lores included (KH1)', () => {
    const f = FACTIONS['khazalite-holds'];
    expect(f.warscrolls.length).toBe(40);
    expect(f.warscrolls.flatMap((w) => w.abilities).length).toBe(92);
    expect(f.battleTraits.length).toBe(9);
    expect(f.battleFormations.map((x) => x.name)).toEqual([
      'War Callers',
      'Hearthsworn Defenders',
      'Unyielding Anvil',
      'Wayfarer Nomads',
    ]);
    expect(f.enhancements.map((t) => [t.name, t.options.length])).toEqual([
      ['Heroic Traits', 3],
      ['Artefacts of Power', 3],
      ['Marks of Vulcatrix', 3],
    ]);
    for (const name of [
      'Reverberations of the Runes',
      'Resonance of the Runes',
      'Ancestor God Recitations',
      'Vulkyn Gifts',
      'Magmic Invocations',
    ])
      expect(LORES.find((l) => l.name === name)?.abilities.length, name).toBe(3);
  });
});

describe('army lists', () => {
  it('resolves every list against the data', () => {
    for (const list of ARMY_LISTS) expect(() => resolveArmy(list), list.id).not.toThrow();
  });

  it("the owner's Sylvaneth list is 1990 points with 20 models (December 2026 points)", () => {
    const army = resolveArmy(SYLVANETH_LORDS_OF_THE_CLAN);
    expect(army.points).toBe(1990);
    expect(army.units.reduce((n, u) => n + u.profile.models.length, 0)).toBe(20);
    expect(army.formation.abilities.map((a) => a.name)).toEqual(["Nature's Titans"]);
    expect(army.tacticCards.map((c) => c.name)).toEqual([
      'Flanking Firestorm',
      'Burning for Vengeance',
    ]);
    const alarielle = army.units[0]!.profile;
    expect(alarielle.ward).toBe(5);
    expect(alarielle.wizard).toBe(3);
    expect(alarielle.keywords).toContain('FLY');
    expect(army.manifestationLore?.summons?.length).toBe(3);
  });

  it("the owner's Seraphon list is 1950 points with 43 models and 131 wounds", () => {
    // 2026 battletome (D1a): Thunderquake Warhost, Lord Kroak has 12 health (was 18), and the
    // Beastmaster enhancement is gone from the list.
    const army = resolveArmy(SERAPHON_SUNCLAW_STARHOST);
    expect(army.points).toBe(1950);
    expect(army.units.reduce((n, u) => n + u.profile.models.length, 0)).toBe(43);
    expect(
      army.units.reduce((n, u) => n + u.profile.models.length * u.profile.health, 0),
    ).toBe(131);
    expect(army.formation.abilities.map((a) => a.name)).toEqual(['Living Bastions']);
    expect(army.manifestationLore?.summons?.length).toBe(4);
    expect(army.units.flatMap((u) => u.enhancements.map((e) => e.ability.name))).toEqual([
      'Coatl Familiar',
      'Armour Cruncher',
    ]);
  });

  it('the placeholder Seraphon list is 1970 points', () => {
    expect(resolveArmy(SERAPHON_PLACEHOLDER).points).toBe(1970);
  });
});

describe('battlefield', () => {
  it('has five objectives, both territories and a Place of Power in each territory', () => {
    const b = INTO_THE_FIRE;
    expect([b.width, b.height]).toEqual([60, 44]);
    expect(b.objectives).toHaveLength(5);
    expect(b.territories.A).toHaveLength(1);
    expect(b.territories.B).toHaveLength(1);
    expect(b.terrain.filter((t) => t.traits.includes('placeOfPower'))).toHaveLength(2);
  });
});
