import { afterEach, describe, expect, it, vi } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import { SERAPHON_SUNCLAW_STARHOST } from '../../data/lists.js';
import { checkList } from '../../rules/army/legality.js';
import {
  addRegiment,
  addUnit,
  blankList,
  regimentNumbers,
  regimentUnits,
  removeUnit,
  setEnhancement,
  setLeader,
  setReinforced,
} from './draft.js';
import { exportText, importText, LISTS_KEY, loadLists } from './savedLists.js';

const findTable = (name: string): string =>
  FACTIONS.seraphon.enhancements.find((t) => t.name === name)!.id;

describe('the builder edits a list', () => {
  it('builds a legal Seraphon list from a blank one', () => {
    let list = blankList('seraphon', 'x');
    expect(regimentNumbers(list)).toEqual([0]);
    list = setLeader(list, 0, 'Lord Kroak');
    list = addUnit(list, 0, 'Kroxigor');
    list = setReinforced(list, 1, true);
    list = addRegiment(list, 'Skink Starseer');
    list = addUnit(list, 1, 'Bastiladon with Ark of Sotek');
    list = setEnhancement(list, 2, findTable('Artefacts of Power'), 'Coatl Familiar');
    list = setEnhancement(list, 3, findTable('Monstrous Traits'), 'Armour Cruncher');
    list = addRegiment(list, 'Saurus Astrolith Bearer');
    list = addUnit(list, 1, 'Skinks');
    expect(list.units.map((u) => [u.name, u.regiment])).toEqual([
      ['Lord Kroak', 0],
      ['Kroxigor', 0],
      ['Skink Starseer', 1],
      ['Bastiladon with Ark of Sotek', 1],
      ['Skinks', 1],
      ['Saurus Astrolith Bearer', 2],
    ]);
    expect(list.units[0]!.general).toBe(true);
    expect(checkList(list).problems).toEqual([]);
    // The units and enhancements, plus the Realmshaper Engine (20 in the 2026 data).
    expect(checkList(list).points).toBe(330 + 400 + 120 + 0 + 220 + 10 + 80 + 120 + 20);
  });

  it('replaces an enhancement from the same table', () => {
    let list = setEnhancement(
      SERAPHON_SUNCLAW_STARHOST,
      2,
      findTable('Heroic Traits'),
      'Calm and Collected',
    );
    expect(list.units[2]!.enhancements).toEqual(['Calm and Collected']);
    list = setEnhancement(list, 2, findTable('Heroic Traits'), null);
    expect(list.units[2]!.enhancements).toBeUndefined();
  });

  it('removing a leader removes its regiment and renumbers the later ones', () => {
    const list = removeUnit(SERAPHON_SUNCLAW_STARHOST, 4); // the Astrolith Bearer leads regiment 1
    expect(regimentNumbers(list)).toEqual([0, 1]);
    expect(regimentUnits(list, 1).map((i) => list.units[i]!.name)).toEqual([
      'Skink Starseer',
      'Bastiladon with Ark of Sotek',
      'Hunters of Huanchi',
      'Hunters of Huanchi',
    ]);
    expect(removeUnit(list, 1).units).toHaveLength(list.units.length - 1);
  });

  it('a new general replaces the old one', () => {
    const list = setLeader(SERAPHON_SUNCLAW_STARHOST, 0, 'Slann Starmaster');
    expect(list.units[0]).toEqual({ name: 'Slann Starmaster', regiment: 0, general: true });
    expect(list.units.filter((u) => u.general)).toHaveLength(1);
  });
});

describe('saved lists and copy/paste', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('round-trips a list through export and import text', () => {
    expect(importText(exportText(SERAPHON_SUNCLAW_STARHOST))).toEqual([SERAPHON_SUNCLAW_STARHOST]);
    expect(importText(JSON.stringify(SERAPHON_SUNCLAW_STARHOST))).toEqual([
      SERAPHON_SUNCLAW_STARHOST,
    ]);
    expect(importText('nope')).toBe('That text is not an exported list.');
    expect(importText('{"v":1,"lists":[{"id":"x"}]}')).toBe('That text is not an exported list.');
  });

  it(`loads versioned lists from ${LISTS_KEY}, and nothing from invalid JSON`, () => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null });
    data.set(LISTS_KEY, JSON.stringify({ v: 1, lists: [SERAPHON_SUNCLAW_STARHOST] }));
    expect(loadLists()).toEqual([SERAPHON_SUNCLAW_STARHOST]);
    data.set(LISTS_KEY, JSON.stringify({ v: 2, lists: [] }));
    expect(loadLists()).toEqual([]);
    data.set(LISTS_KEY, '{broken');
    expect(loadLists()).toEqual([]);
  });
});
