/**
 * The private faction pack contract (P1, `docs/PRIVATE-PACKS.md`). A pack is a folder
 * `private/packs/<id>/` (gitignored) whose `index.ts` default-exports a `FactionPack`. The app
 * finds packs with `discover.ts`; tests and scripts install one with `installPack`.
 */
import type { ArmyList } from '../data/lists.js';
import type { AbilityDefinition } from '../engine/abilities/types.js';
import type { EngineExtension, NpcHook } from '../engine/extensions.js';

export interface FactionPack {
  /** Kebab-case, unique, the folder name. Recorded in every game that plays the pack. */
  id: string;
  /**
   * The pack's own rules version, a positive integer. Bump it in the same change whenever a
   * recorded game of the pack would replay differently (the `RULES_VERSION` rule, for the
   * pack's content): a saved game made with another version is not continued.
   */
  version: number;
  /** The picker's name for the faction, e.g. "Seraphon (new battletome)". */
  label: string;
  /**
   * The faction, in the schema of `data/factions/*.json` (validated with `FactionSchema`).
   * Its `slug` must not be a core faction's; every warscroll id must be new.
   */
  faction: unknown;
  /** Lore content its lore options point at (the `lores.json` entry schema). */
  lores?: unknown[];
  /** Ability behaviour, keyed by the pack's own ability ids (`registerAbility`). */
  abilities?: AbilityDefinition[];
  /** Engine hook points and per-army state; `packId` and `factions` are filled in. */
  extension?: Omit<EngineExtension, 'packId' | 'factions'>;
  /** Built-in lists of the faction, offered by the picker; each must be legal. */
  lists?: ArmyList[];
  /** NPC answers for the pack's army; `packId` and `factions` are filled in. */
  npc?: Omit<NpcHook, 'packId' | 'factions'>;
}

/** What a game record keeps of a pack it played (`GameRecord.packs`). */
export interface PackRef {
  id: string;
  version: number;
}
