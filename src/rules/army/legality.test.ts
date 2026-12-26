import { describe, expect, it } from 'vitest';
import {
  BLADES_OF_KHORNE_KHORNATE_LEGION,
  BUILT_IN_LISTS,
  TOURNAMENT_LISTS,
  CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS,
  OGOR_MAWTRIBES_LVO_2026,
  FLESH_EATER_COURTS_ROYAL_HUNT,
  IRONJAWZ_BRAWL,
  KRULEBOYZ_TROPHY_FINGA,
  IDONETH_AKHELIAN_BEASTMASTERS,
  KHAZALITE_HOLDS_BOATS_AND_HOES,
  DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS,
  LUMINETH_AELEMENTOR_GUARDIANS,
  NIGHTHAUNT_QUICKSILVER_GHEISTS,
  listPoints,
  LORE_POINTS_COUNTED,
  resolveArmy,
  SERAPHON_RAPTADON_HUNTERS,
  SERAPHON_SUNCLAW_KROAK,
  SERAPHON_SUNCLAW_STARHOST,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
  type ArmyListUnit,
} from '../../data/lists.js';
import {
  checkList,
  enhancementChoices,
  companionLeader,
  leaderChoices,
  MONSTROUS_TRAITS_PER_ARMY,
  regimentUnitChoices,
  warscrollNamed,
} from './legality.js';

const messages = (list: ArmyList): string[] => checkList(list).problems.map((p) => p.message);

const withUnits = (list: ArmyList, edit: (units: ArmyListUnit[]) => ArmyListUnit[]): ArmyList => ({
  ...list,
  units: edit(list.units.map((u) => ({ ...u }))),
});

describe('built-in lists (I121)', () => {
  // Fails the build when a BSData update makes any built-in list illegal (points or rules).
  for (const list of [...BUILT_IN_LISTS, ...TOURNAMENT_LISTS]) {
    it(`${list.title} is legal under the current data`, () => {
      expect(messages(list)).toEqual([]);
      expect(checkList(list).points).toBeLessThanOrEqual(2000);
    });
  }

  it('the Sylvaneth list is 1990 points at the December 2026 points (I299)', () => {
    expect(listPoints(SYLVANETH_LORDS_OF_THE_CLAN)).toEqual({
      units: 1960,
      enhancements: 30,
      lores: 0,
      formation: 0,
      terrain: 0,
      total: 1990,
    });
  });

  it('the Thunderquake Warhost list (the owner’s earlier list) is 1950 points, Morbid Conjuration included', () => {
    const p = listPoints(SERAPHON_SUNCLAW_STARHOST);
    expect([p.units, p.enhancements, p.lores, p.terrain]).toEqual([1900, 10, 20, 20]);
    expect(LORE_POINTS_COUNTED).toBe(true);
    expect(p.total).toBe(1950);
  });

  it('the Raptadon Hunters list (the owner’s, 2026 battletome) is 2000 points, as Sigdex has it', () => {
    const p = listPoints(SERAPHON_RAPTADON_HUNTERS);
    expect([p.units, p.enhancements, p.lores, p.terrain, p.total]).toEqual([1990, 10, 0, 0, 2000]);
    expect(SERAPHON_RAPTADON_HUNTERS.units.filter((u) => u.name === 'Stegadon')).toHaveLength(8);
  });

  it('the Kroak tournament list is named for its army and is 1910 points', () => {
    expect(SERAPHON_SUNCLAW_KROAK.title).toBe('Seraphon – Thunderquake Warhost (Kroak)');
    const p = listPoints(SERAPHON_SUNCLAW_KROAK);
    expect([p.units, p.enhancements, p.lores, p.terrain, p.total]).toEqual([
      1860, 10, 20, 20, 1910,
    ]);
  });

  it('the Daughters of Khaine list (DK3) is 1920 points and 39 models at the December 2026 points (I299)', () => {
    const list = DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD;
    expect(list.title).toBe('Daughters of Khaine: Coven of Blood');
    const p = listPoints(list);
    expect([p.units, p.enhancements, p.lores, p.formation, p.terrain, p.total]).toEqual([
      1850, 20, 0, 30, 20, 1920,
    ]);
    const army = resolveArmy(list);
    expect(army.units.reduce((n, u) => n + u.profile.models.length, 0)).toBe(39);
  });
  it('the Cities of Sigmar list (CS3) is 1900 points and 40 models at the December 2026 points (I299)', () => {
    const list = CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS;
    expect(list.title).toBe('Cities of Sigmar: Collegiate Exemplars');
    expect(checkList(list).legal).toBe(true);
    const p = listPoints(list);
    expect([p.units, p.enhancements, p.lores, p.formation, p.terrain, p.total]).toEqual([
      1880, 0, 20, 0, 0, 1900,
    ]);
    const army = resolveArmy(list);
    expect(army.units.reduce((n, u) => n + u.profile.models.length, 0)).toBe(40);
  });
  it("the owner's Ogor Mawtribes list (OM3) is 2000 points and 47 models at the December 2026 points (I1251)", () => {
    const list = OGOR_MAWTRIBES_LVO_2026;
    expect(checkList(list).problems).toEqual([]);
    const p = listPoints(list);
    expect([p.units, p.enhancements, p.lores, p.formation, p.terrain, p.total]).toEqual([
      2000, 0, 0, 0, 0, 2000,
    ]);
    const army = resolveArmy(list);
    expect(army.units.reduce((n, u) => n + u.profile.models.length, 0)).toBe(47);
    const huskard = army.units.find((u) => u.profile.name.startsWith('Huskard'))!;
    expect(huskard.enhancements.map((e) => e.ability.name)).toEqual([
      'The Crusherguts',
      'A Choice Cut',
    ]);
  });
  it("the owner's Blades of Khorne list (BK3) is 2000 points and 77 models at the December 2026 points", () => {
    const list = BLADES_OF_KHORNE_KHORNATE_LEGION;
    expect(checkList(list)).toEqual({ points: 2000, limit: 2000, legal: true, problems: [] });
    const p = listPoints(list);
    expect([p.units, p.enhancements, p.lores, p.formation, p.terrain, p.total]).toEqual([
      1980, 20, 0, 0, 0, 2000,
    ]);
    const army = resolveArmy(list);
    expect(army.units.reduce((n, u) => n + u.profile.models.length, 0)).toBe(77);
    const secrator = army.units.find((u) => u.profile.name === 'Bloodsecrator')!;
    expect(secrator.enhancements.map((e) => e.ability.name)).toEqual([
      "Ar'gath, the King of Blades",
      'Frenzied Taskmaster',
    ]);
    const tails = army.units.filter((u) =>
      u.enhancements.some((e) => e.ability.name === 'Scorpion Tails'),
    );
    expect(tails.map((u) => u.profile.name)).toEqual(['Blood Warriors (Scourge of Aqshy)']);
  });
  it("the owner's Disciples of Tzeentch list (DT3) is 1980 points and 52 models at the December 2026 points (I1251)", () => {
    const list = DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS;
    expect(checkList(list)).toEqual({ points: 1980, limit: 2000, legal: true, problems: [] });
    const p = listPoints(list);
    expect([p.units, p.enhancements, p.lores, p.formation, p.terrain, p.total]).toEqual([
      1930, 50, 0, 0, 0, 1980,
    ]);
    const army = resolveArmy(list);
    expect(army.units.reduce((n, u) => n + u.profile.models.length, 0)).toBe(52);
    // The export less the Regiment 1 Chaos Spawn (I500) and the Kairic Acolytes (I1251).
    const spawn = list.units.filter((u) => u.name === 'Chaos Spawn of Tzeentch');
    expect(spawn.map((u) => u.regiment)).toEqual([0]);
    const enhanced = army.units
      .filter((u) => u.enhancements.length > 0)
      .map((u) => [u.profile.name, u.enhancements.map((e) => e.ability.name)]);
    expect(enhanced).toEqual([
      ['Lord of Change', ['Fate Slicer']],
      ['Fateskimmer, Herald of Tzeentch on Burning Chariot', ['Silver Summoner']],
      ['Burning Chariot of Tzeentch', ['Vision of Arcane Sacrifice']],
    ]);
  });

  it('the Idoneth list (ID2) is 2000 points and 37 models at the December 2026 points', () => {
    const list = IDONETH_AKHELIAN_BEASTMASTERS;
    expect(checkList(list)).toEqual({ points: 2000, limit: 2000, legal: true, problems: [] });
    const p = listPoints(list);
    expect([p.units, p.enhancements, p.lores, p.formation, p.terrain, p.total]).toEqual([
      1910, 40, 0, 50, 0, 2000,
    ]);
    expect(resolveArmy(list).units.reduce((n, u) => n + u.profile.models.length, 0)).toBe(37);
  });

  it('the Flesh-eater Courts list (FE2) is 1920 points and 130 models at the December 2026 points', () => {
    const list = FLESH_EATER_COURTS_ROYAL_HUNT;
    expect(checkList(list)).toEqual({ points: 1920, limit: 2000, legal: true, problems: [] });
    const p = listPoints(list);
    expect([p.units, p.enhancements, p.lores, p.formation, p.terrain, p.total]).toEqual([
      1900, 20, 0, 0, 0, 1920,
    ]);
    expect(resolveArmy(list).units.reduce((n, u) => n + u.profile.models.length, 0)).toBe(130);
  });

  it('the Ironjawz list (IJ2) is 2000 points and 36 models at the December 2026 points', () => {
    const list = IRONJAWZ_BRAWL;
    expect(checkList(list)).toEqual({ points: 2000, limit: 2000, legal: true, problems: [] });
    const p = listPoints(list);
    expect([p.units, p.enhancements, p.lores, p.formation, p.terrain, p.total]).toEqual([
      2000, 0, 0, 0, 0, 2000,
    ]);
    expect(resolveArmy(list).units.reduce((n, u) => n + u.profile.models.length, 0)).toBe(36);
  });

  it('the Kruleboyz list (KB2) is 2000 points and 21 models at the December 2026 points', () => {
    const list = KRULEBOYZ_TROPHY_FINGA;
    expect(checkList(list)).toEqual({ points: 2000, limit: 2000, legal: true, problems: [] });
    const p = listPoints(list);
    expect([p.units, p.enhancements, p.lores, p.formation, p.terrain, p.total]).toEqual([
      1980, 20, 0, 0, 0, 2000,
    ]);
    expect(resolveArmy(list).units.reduce((n, u) => n + u.profile.models.length, 0)).toBe(21);
  });

  it('the Lumineth list (LR2) is 2000 points and 40 models from the data', () => {
    const list = LUMINETH_AELEMENTOR_GUARDIANS;
    expect(checkList(list)).toEqual({ points: 2000, limit: 2000, legal: true, problems: [] });
    const p = listPoints(list);
    expect([p.units, p.enhancements, p.lores, p.formation, p.terrain, p.total]).toEqual([
      1980, 10, 0, 10, 0, 2000,
    ]);
    expect(resolveArmy(list).units.reduce((n, u) => n + u.profile.models.length, 0)).toBe(40);
  });

  it("the owner's Nighthaunt list (NH3) is 1960 points and 82 models from the data", () => {
    const list = NIGHTHAUNT_QUICKSILVER_GHEISTS;
    expect(checkList(list)).toEqual({ points: 1960, limit: 2000, legal: true, problems: [] });
    const p = listPoints(list);
    expect([p.units, p.enhancements, p.lores, p.formation, p.terrain, p.total]).toEqual([
      1930, 10, 0, 20, 0, 1960,
    ]);
    expect(resolveArmy(list).units.reduce((n, u) => n + u.profile.models.length, 0)).toBe(82);
  });

  it("the owner's Khazalite Holds list is legal, and resolves to 46 models from the data", () => {
    const list = KHAZALITE_HOLDS_BOATS_AND_HOES;
    expect(checkList(list)).toEqual({ points: 1990, limit: 2000, legal: true, problems: [] });
    const p = listPoints(list);
    expect([p.units, p.enhancements, p.lores, p.formation, p.terrain, p.total]).toEqual([
      1970, 10, 10, 0, 0, 1990,
    ]);
    const army = resolveArmy(list);
    expect(army.units.reduce((n, u) => n + u.profile.models.length, 0)).toBe(46);
    expect(
      army.units
        .filter((u) => u.enhancements.length > 0)
        .map((u) => [u.profile.name, u.enhancements.map((e) => e.ability.name)]),
    ).toEqual([['Thrynn on War Throne', ['Flamescale Rune Cloak', 'Innate Resonance']]]);
  });
});

describe('a no-points unit that comes with its leader (DK3)', () => {
  const dok = DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD;
  const isQueen = (u: ArmyListUnit): boolean => u.name === 'The Shadow Queen';

  it('The Shadow Queen comes with Morathi-Khaine, at no points', () => {
    const queen = warscrollNamed('daughters-of-khaine', 'The Shadow Queen')!;
    expect(queen.points).toBeNull();
    expect(companionLeader('daughters-of-khaine', queen)?.name).toBe('Morathi-Khaine');
    const morathi = warscrollNamed('daughters-of-khaine', 'Morathi-Khaine')!;
    expect(regimentUnitChoices('daughters-of-khaine', morathi).map((w) => w.name)).toContain(
      'The Shadow Queen',
    );
    expect(leaderChoices('daughters-of-khaine', false).map((w) => w.name)).not.toContain(
      'The Shadow Queen',
    );
  });

  it("Morathi-Khaine's regiment needs The Shadow Queen, named in the message", () => {
    const list = withUnits(dok, (u) => u.filter((x) => !isQueen(x)));
    expect(messages(list)).toEqual(["The general's regiment needs at least 1 The Shadow Queen."]);
  });

  it('The Shadow Queen must be in her leader’s regiment', () => {
    const list = withUnits(dok, (u) => u.map((x) => (isQueen(x) ? { ...x, regiment: 1 } : x)));
    expect(messages(list)).toContain(
      'The Shadow Queen comes with Morathi-Khaine and must be in its regiment.',
    );
  });
});

describe('points', () => {
  it('reinforcing doubles a unit from the data', () => {
    const one = listPoints(
      withUnits(SERAPHON_SUNCLAW_STARHOST, (u) => [u[0]!, { name: 'Kroxigor', regiment: 0 }]),
    );
    const two = listPoints(
      withUnits(SERAPHON_SUNCLAW_STARHOST, (u) => [
        u[0]!,
        { name: 'Kroxigor', regiment: 0, reinforced: true },
      ]),
    );
    expect(two.units - one.units).toBe(200);
  });

  it('over 2000 points is illegal', () => {
    const list = withUnits(SERAPHON_SUNCLAW_STARHOST, (u) => [
      ...u,
      { name: 'Saurus Astrolith Bearer', regiment: 3 },
    ]);
    expect(checkList(list).points).toBe(2070);
    expect(messages(list)).toContain('2070 points is over the 2000-point limit.');
  });
});

describe('regiments', () => {
  it('a leader takes only the units its options allow', () => {
    // The Astrolith Bearer takes Saurus; Skinks are not Saurus.
    const list = withUnits(SERAPHON_SUNCLAW_STARHOST, (u) =>
      u.map((x) => (x.name === 'Saurus Warriors' ? { ...x, name: 'Skinks' } : x)),
    );
    expect(messages(list)).toContain("Saurus Astrolith Bearer can't take Skinks in its regiment.");
  });

  it('a capped option takes no more than its max (one Favoured Spawning hero for a Skink Starseer)', () => {
    const hunters = (u: ArmyListUnit[]) =>
      u.flatMap((x, i) => (x.name === 'Hunters of Huanchi' ? [i] : []));
    const one = withUnits(SERAPHON_SUNCLAW_STARHOST, (u) => {
      u[hunters(u)[0]!] = { name: 'Skink Starpriest', regiment: 2 };
      return u;
    });
    expect(messages(one)).toEqual([]);
    const two = withUnits(one, (u) => {
      u[hunters(u)[0]!] = { name: 'Saurus Scar-Veteran', regiment: 2 };
      return u;
    });
    expect(messages(two)).toContain(
      "Skink Starseer can't take Saurus Scar-Veteran in its regiment.",
    );
  });

  it('a hero group the data caps at 0 is any number (Kromdron Nobles, I701)', () => {
    const nobles = withUnits(KHAZALITE_HOLDS_BOATS_AND_HOES, (u) => [
      u[0]!,
      { name: 'Runewright', regiment: 0 },
      { name: 'Thrynn', regiment: 0 },
      { name: 'Hjulda Drakkblud', regiment: 0 },
      ...u.slice(5, -1),
    ]);
    expect(messages(nobles)).toEqual([]);
    // Thrynn on foot takes no Kromdron Nobles.
    const onFoot = withUnits(nobles, (u) => [
      { name: 'Thrynn', regiment: 0, general: true },
      u[1]!,
      ...u.slice(4),
    ]);
    expect(messages(onFoot)).toContain("Thrynn can't take Runewright in its regiment.");
  });

  it('a regiment has at most 4 units, the general’s 5', () => {
    const list = withUnits(SERAPHON_SUNCLAW_STARHOST, (u) => [
      ...u.slice(0, 4),
      { name: 'Skinks', regiment: 0 },
      ...u.slice(4),
    ]);
    expect(messages(list).filter((m) => m.includes('units; at most'))).toEqual([]);
    const over = withUnits(list, (u) => [
      ...u.slice(0, 5),
      { name: 'Skinks', regiment: 0 },
      ...u.slice(5),
    ]);
    expect(messages(over)).toContain("The general's regiment has 6 units; at most 5.");
    const r2 = withUnits(SERAPHON_SUNCLAW_STARHOST, (u) => [...u, { name: 'Skinks', regiment: 2 }]);
    expect(messages(r2)).toContain('Regiment 2 has 5 units; at most 4.');
  });

  it('a regiment must be led by a hero, and the general leads regiment 0', () => {
    const list = withUnits(SERAPHON_SUNCLAW_STARHOST, (u) => [u[1]!, u[0]!, ...u.slice(2)]);
    expect(messages(list)).toContain(
      "The general's regiment is led by Kroxigor, which is not a hero.",
    );
  });

  it('at most 5 regiments', () => {
    const extra = [3, 4, 5].map((r) => ({ name: 'Skink Starpriest', regiment: r }));
    const list = withUnits(SERAPHON_SUNCLAW_STARHOST, (u) => [...u, ...extra]);
    expect(messages(list)).toContain('The list has 6 regiments; at most 5.');
  });
});

describe('general, uniques and reinforcement', () => {
  it('exactly one general', () => {
    const none = withUnits(SYLVANETH_LORDS_OF_THE_CLAN, (u) =>
      u.map((x) => ({ ...x, general: false })),
    );
    expect(messages(none)).toContain('The list needs exactly one general (it has 0).');
    const two = withUnits(SYLVANETH_LORDS_OF_THE_CLAN, (u) =>
      u.map((x, i) => (i === 1 ? { ...x, general: true } : x)),
    );
    expect(messages(two)).toContain('The list needs exactly one general (it has 2).');
  });

  it('a unique unit only once, its Scourge variant included', () => {
    const zenestra = 'Pontifex Zenestra, Matriarch of the Great Wheel';
    const list = withUnits(CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS, (u) => [
      ...u,
      { name: zenestra, regiment: 3 },
      { name: `${zenestra} (Scourge of Aqshy)`, regiment: 3 },
    ]);
    expect(messages(list)).toContain(
      `${zenestra} (Scourge of Aqshy) is unique: the list may take it only once.`,
    );
  });

  it('a unit that cannot be reinforced', () => {
    const list = withUnits(SYLVANETH_LORDS_OF_THE_CLAN, (u) =>
      u.map((x, i) => (i === 1 ? { ...x, reinforced: true } : x)),
    );
    expect(messages(list)).toContain("Belthanos, First Thorn of Kurnoth can't be reinforced.");
  });

  it('units of another faction or the universal file are not taken', () => {
    const list = withUnits(SYLVANETH_LORDS_OF_THE_CLAN, (u) => [
      ...u,
      { name: 'Skinks', regiment: 4 },
    ]);
    expect(messages(list)).toContain('Skinks is not a Sylvaneth unit.');
  });
});

describe('enhancements', () => {
  it('one heroic trait and one artefact per list', () => {
    const list = withUnits(SYLVANETH_LORDS_OF_THE_CLAN, (u) =>
      u
        .map((x) =>
          x.name === 'Warsong Revenant' ? { ...x, enhancements: ['Realmroot Guide'] } : x,
        )
        .map((x) =>
          x.name === 'Spirit of Durthu'
            ? { ...x, enhancements: ['Glamourweave', 'Spellsinger'] }
            : x,
        ),
    );
    expect(messages(list)).toContain('The list has 2 Heroic Traits; at most 1.');
  });

  it('only eligible units', () => {
    const list = withUnits(SYLVANETH_LORDS_OF_THE_CLAN, (u) =>
      u.map((x, i) => (i === 0 ? { ...x, enhancements: ['Spellsinger'] } : x)),
    );
    expect(messages(list)).toContain("Alarielle the Everqueen can't have Spellsinger.");
  });

  it('at most one monstrous trait (I122)', () => {
    expect(MONSTROUS_TRAITS_PER_ARMY).toBe(1);
    const list = withUnits(SERAPHON_SUNCLAW_STARHOST, (u) =>
      u.concat([
        { name: 'Saurus Scar-Veteran on Carnosaur', regiment: 3, enhancements: ['Titanic Slam'] },
      ]),
    );
    expect(messages(list)).toContain('The list has 2 Monstrous Traits; at most 1.');
  });

  it('no monstrous traits for a faction whose data has none (I122)', () => {
    const list = withUnits(SYLVANETH_LORDS_OF_THE_CLAN, (u) =>
      u.map((x, i) => (i === 0 ? { ...x, enhancements: ['Armour Cruncher'] } : x)),
    );
    expect(messages(list)).toContain('Armour Cruncher is not a Sylvaneth enhancement.');
    const alarielle = warscrollNamed('sylvaneth', 'Alarielle the Everqueen')!;
    expect(enhancementChoices('sylvaneth', alarielle)).toEqual([]);
    const durthu = warscrollNamed('sylvaneth', 'Spirit of Durthu')!;
    expect(enhancementChoices('sylvaneth', durthu).map((c) => c.table.name)).toEqual([
      'Heroic Traits',
      'Artefacts of Power',
    ]);
  });

  it('a hero may carry a heroic trait, an artefact and a monstrous trait (the Kroak list)', () => {
    const carnosaur = warscrollNamed('seraphon', 'Saurus Scar-Veteran on Carnosaur')!;
    expect(enhancementChoices('seraphon', carnosaur).map((c) => c.table.name)).toEqual([
      'Heroic Traits',
      'Artefacts of Power',
      'Monstrous Traits',
    ]);
  });
});

describe('formation, lores and tactics', () => {
  it('needs two different battle tactic cards from the pool', () => {
    const same: ArmyList = {
      ...SYLVANETH_LORDS_OF_THE_CLAN,
      tacticCards: ['Smokescreen', 'Smokescreen'],
    };
    expect(messages(same)).toContain('The two battle tactic cards must differ.');
  });

  it('lores and formation must be the faction’s', () => {
    const list: ArmyList = {
      ...SERAPHON_SUNCLAW_STARHOST,
      formation: 'Lords of the Clan',
      spellLore: 'Lore of the Deepwood',
    };
    expect(messages(list)).toEqual([
      'Lords of the Clan is not a Seraphon battle formation.',
      'Lore of the Deepwood is not a Seraphon spell lore.',
    ]);
  });
});

describe('builder helpers', () => {
  it('lists the general candidates and the units a leader may take', () => {
    const generals = leaderChoices('seraphon', true).map((w) => w.name);
    expect(generals).toContain('Lord Kroak');
    expect(generals).not.toContain('Kroxigor');
    const kroak = warscrollNamed('seraphon', 'Lord Kroak')!;
    const units = regimentUnitChoices('seraphon', kroak).map((w) => w.name);
    expect(units).toContain('Kroxigor');
    expect(units).toContain('Skink Starpriest');
    // The 2026 Skink Starseer leads a regiment of its own: no leader takes it.
    expect(units).not.toContain('Skink Starseer');
    expect(units).not.toContain('Slann Starmaster');
    expect(units).not.toContain('The Jaws of Itzl'); // legends
    expect(units).not.toContain('Realmshaper Engine');
  });
});
