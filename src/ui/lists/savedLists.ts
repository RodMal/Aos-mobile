/**
 * The player's saved army lists (L3): versioned JSON in localStorage under `aos.lists`, checked
 * with zod on load, and the copy/paste text used to export and import a list.
 */
import { z } from 'zod';
import { create } from 'zustand';
import { ArmyListSchema, parseArmyList } from '../../data/listSchema.js';
import { isKnownFaction } from '../../data/catalog.js';
import { builtInLists, type ArmyList } from '../../data/lists.js';

export const LISTS_KEY = 'aos.lists';

const ListsFileSchema = z.object({ v: z.literal(1), lists: z.array(ArmyListSchema) });

/** The saved lists; [] when there are none or the stored JSON is not valid. */
export function loadLists(): ArmyList[] {
  try {
    const raw = localStorage.getItem(LISTS_KEY);
    if (!raw) return [];
    const parsed = ListsFileSchema.safeParse(JSON.parse(raw));
    return parsed.success ? (parsed.data.lists as ArmyList[]) : [];
  } catch {
    return [];
  }
}

function store(lists: ArmyList[]): void {
  try {
    localStorage.setItem(LISTS_KEY, JSON.stringify({ v: 1, lists }));
  } catch {
    // Storage can be full or disabled; the list lives until the page is closed.
  }
}

/** The text a list is exported as: the same versioned JSON as storage, with one list. */
export function exportText(list: ArmyList): string {
  return JSON.stringify({ v: 1, lists: [list] }, null, 1);
}

/** Lists in pasted text (an export, or a bare list); an error message when it holds none. */
export function importText(text: string): ArmyList[] | string {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return 'That text is not an exported list.';
  }
  const file = ListsFileSchema.safeParse(json);
  if (file.success && file.data.lists.length > 0) return file.data.lists as ArmyList[];
  const one = parseArmyList(json);
  return one ? [one] : 'That text is not an exported list.';
}

/** A fresh id for a list the player saves or imports (never a built-in id). */
export function newListId(): string {
  return `list-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

interface SavedLists {
  lists: ArmyList[];
  /** Adds the list, or replaces the saved list with its id. */
  save(list: ArmyList): void;
  remove(id: string): void;
  /** Adds imported lists, each under a new id. */
  add(lists: ArmyList[]): void;
}

export const useSavedLists = create<SavedLists>((set, get) => ({
  lists: loadLists(),
  save(list) {
    const lists = get().lists.some((l) => l.id === list.id)
      ? get().lists.map((l) => (l.id === list.id ? list : l))
      : [...get().lists, list];
    store(lists);
    set({ lists });
  },
  remove(id) {
    const lists = get().lists.filter((l) => l.id !== id);
    store(lists);
    set({ lists });
  },
  add(more) {
    const lists = [...get().lists, ...more.map((l) => ({ ...l, id: newListId() }))];
    store(lists);
    set({ lists });
  },
}));

/**
 * Every list the picker offers: the built-in lists (the core's, then installed packs'), then the
 * saved ones. A saved list of a private pack that is not installed is kept but not offered (P1).
 */
export function pickableLists(saved: ArmyList[]): ArmyList[] {
  return [...builtInLists(), ...saved.filter((l) => isKnownFaction(l.faction))];
}

export const isBuiltIn = (list: ArmyList): boolean => builtInLists().some((b) => b.id === list.id);
