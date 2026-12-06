import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_LISTS,
  listPoints,
  LORE_POINTS_COUNTED,
  SERAPHON_SUNCLAW_KROAK,
  SERAPHON_SUNCLAW_STARHOST,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
  type ArmyListUnit,
} from '../../data/lists.js';
import {
  checkList,
  enhancementChoices,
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
  for (const list of BUILT_IN_LISTS) {
    it(`${list.title} is legal under the current data`, () => {
      expect(messages(list)).toEqual([]);
      expect(checkList(list).points).toBeLessThanOrEqual(2000);
    });
  }

  it('the Sylvaneth list is 2000 points from the data', () => {
    expect(listPoints(SYLVANETH_LORDS_OF_THE_CLAN)).toEqual({
      units: 1970,
      enhancements: 30,
      lores: 0,
      formation: 0,
      terrain: 0,
      total: 2000,
    });
  });

  it('the Swiftfeather Warhost list is 1950 points, Morbid Conjuration included (D1)', () => {
    const p = listPoints(SERAPHON_SUNCLAW_STARHOST);
    expect([p.units, p.enhancements, p.lores, p.terrain]).toEqual([1900, 10, 20, 20]);
    expect(LORE_POINTS_COUNTED).toBe(true);
    expect(p.total).toBe(1950);
  });

  it('the Kroak tournament list is named for its army and is 1910 points (D1)', () => {
    expect(SERAPHON_SUNCLAW_KROAK.title).toBe('Seraphon – Swiftfeather Warhost (Kroak)');
    const p = listPoints(SERAPHON_SUNCLAW_KROAK);
    expect([p.units, p.enhancements, p.lores, p.total]).toEqual([1860, 10, 20, 1910]);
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

  it('a capped option takes no more than its max (one Favoured Spawning hero for Lord Kroak)', () => {
    // Lord Kroak's regiment already has the Sunblood Pack (D1 data: Favoured Spawning, max 1).
    const list = withUnits(SERAPHON_SUNCLAW_STARHOST, (u) => [
      ...u,
      { name: 'Skink Starpriest', regiment: 0 },
    ]);
    expect(messages(list)).toContain("Lord Kroak can't take Skink Starpriest in its regiment.");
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
    const list = withUnits(SYLVANETH_LORDS_OF_THE_CLAN, (u) => [
      ...u,
      { name: 'Drycha Hamadreth (Scourge of Ghyran)', regiment: 4 },
    ]);
    expect(messages(list)).toContain(
      'Drycha Hamadreth (Scourge of Ghyran) is unique: the list may take it only once.',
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
    expect(units).toContain('Sunblood Pack');
    expect(units).not.toContain('Skink Starseer');
    expect(units).not.toContain('Slann Starmaster');
    expect(units).not.toContain('The Jaws of Itzl'); // legends
    expect(units).not.toContain('Realmshaper Engine');
  });
});
