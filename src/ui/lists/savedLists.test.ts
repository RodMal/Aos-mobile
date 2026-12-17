import { describe, expect, it } from 'vitest';
import { BUILT_IN_LISTS, RETIRED_LISTS } from '../../data/lists.js';
import { pickableLists, visibleBuiltIns } from './savedLists.js';

describe('built-in lists', () => {
  it('no longer offers the lists of the earlier Seraphon battletome (owner, 2026-12-16)', () => {
    const ids = pickableLists([]).map((l) => l.id);
    for (const retired of RETIRED_LISTS) expect(ids).not.toContain(retired.id);
    expect(ids).toContain('seraphon-raptadon-hunters');
  });

  it('leaves a deleted built-in list out of the picker', () => {
    const [first] = BUILT_IN_LISTS;
    expect(visibleBuiltIns([first!.id]).some((l) => l.id === first!.id)).toBe(false);
    expect(pickableLists([], [first!.id]).some((l) => l.id === first!.id)).toBe(false);
  });

  it('brings the built-in lists back rather than leave the picker empty', () => {
    const all = BUILT_IN_LISTS.map((l) => l.id);
    expect(visibleBuiltIns(all)).toEqual([]);
    expect(pickableLists([], all).map((l) => l.id)).toEqual(all);
  });
});
