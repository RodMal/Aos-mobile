import { describe, expect, it } from 'vitest';
import {
  builtInLists,
  RETIRED_LISTS,
  TOUGHEST_LIST_IDS,
  TOURNAMENT_LISTS,
} from '../../data/lists.js';
import { pickableLists, visibleBuiltIns } from './savedLists.js';

describe('built-in lists', () => {
  it('no longer offers the lists of the earlier Seraphon battletome (owner, 2026-12-16)', () => {
    const ids = pickableLists([]).map((l) => l.id);
    for (const retired of RETIRED_LISTS) expect(ids).not.toContain(retired.id);
    expect(ids).toContain('seraphon-raptadon-hunters');
  });

  it('offers the tournament lists beside the owner’s own, and knows the toughest of them', () => {
    const lists = pickableLists([]);
    for (const { id, faction } of TOURNAMENT_LISTS) {
      expect(lists.filter((l) => l.faction === faction).length).toBeGreaterThan(1);
      expect(lists.map((l) => l.id)).toContain(id);
    }
    for (const id of TOUGHEST_LIST_IDS) expect(lists.map((l) => l.id)).toContain(id);
  });

  it('leaves a deleted built-in list out of the picker', () => {
    const [first] = builtInLists();
    expect(visibleBuiltIns([first!.id]).some((l) => l.id === first!.id)).toBe(false);
    expect(pickableLists([], [first!.id]).some((l) => l.id === first!.id)).toBe(false);
  });

  it('brings the built-in lists back rather than leave the picker empty', () => {
    const all = builtInLists().map((l) => l.id);
    expect(visibleBuiltIns(all)).toEqual([]);
    expect(pickableLists([], all).map((l) => l.id)).toEqual(all);
  });
});
