/**
 * Warscrolls whose models carry different weapons (Hunters with Sabrefangs: the Hunters'
 * crossbows and blades, the Sabrefangs' tusks and claws). Kept apart from `combat.ts`, with
 * type imports only, so a faction module can register at load time whatever the import order.
 */
import type { Weapon } from '../data/profile.js';
import type { Scenario, UnitState } from './types.js';

/** The model indices of `unit` that carry `weapon`, or null when every model does. */
export type ModelWeapons = (
  scenario: Scenario,
  unit: UnitState,
  weapon: Weapon,
) => Set<number> | null;

const MODEL_WEAPONS = new Map<string, ModelWeapons>();

/** Registers which models of a warscroll (by id) carry each of its weapons. */
export function registerModelWeapons(warscrollId: string, carriers: ModelWeapons): void {
  MODEL_WEAPONS.set(warscrollId, carriers);
}

/** The registered split of a warscroll's weapons between its models, if any. */
export function modelWeaponsOf(warscrollId: string): ModelWeapons | undefined {
  return MODEL_WEAPONS.get(warscrollId);
}
