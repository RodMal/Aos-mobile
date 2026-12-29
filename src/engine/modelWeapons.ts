/**
 * Warscrolls whose models carry different weapons (Hunters with Sabrefangs: the Hunters'
 * crossbows and blades, the Sabrefangs' tusks and claws). Kept apart from `combat.ts`, with
 * type imports only, so a faction module can register at load time whatever the import order.
 */
import type { Weapon } from '../data/profile.js';
import type { Allocation, Scenario, UnitState, WeaponTargets } from './types.js';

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

/** Weapons of which a unit uses only one each time it attacks, by weapon id: the group's name. */
const EXCLUSIVE = new Map<string, string>();

/**
 * Registers weapon characteristics to pick between ("pick either the Hasty Shot or Aimed Shot
 * weapon characteristics for all the attacks it makes"): only one of `weaponIds` attacks at a time.
 */
export function registerExclusiveWeapons(group: string, weaponIds: readonly string[]): void {
  for (const id of weaponIds) EXCLUSIVE.set(id, group);
}

/** The group of weapons `weaponId` is one of, if only one of them can attack at a time. */
export const exclusiveGroupOf = (weaponId: string): string | undefined => EXCLUSIVE.get(weaponId);

/** Every weapon at the first target it can reach, one weapon of each group: any legal attack. */
export const firstTargets = (options: readonly WeaponTargets[]): Allocation[] =>
  oneOfEachGroup(
    options,
    options.map((w) => ({ weaponId: w.weaponId, target: w.targets[0]!.unit })),
  );

/**
 * `allocations` with one weapon left of each group that attacks one at a time: the one with the most
 * expected damage at its target.
 */
export function oneOfEachGroup(
  options: readonly WeaponTargets[],
  allocations: Allocation[],
): Allocation[] {
  const group = new Map(options.map((o) => [o.weaponId, o.exclusive]));
  if (![...group.values()].some(Boolean)) return allocations;
  const damage = (a: Allocation): number =>
    options.find((o) => o.weaponId === a.weaponId)?.targets.find((t) => t.unit === a.target)
      ?.expectedDamage ?? 0;
  const best = new Map<string, Allocation>();
  for (const a of allocations) {
    const g = group.get(a.weaponId);
    const now = g && best.get(g);
    if (g && (!now || damage(a) > damage(now))) best.set(g, a);
  }
  return allocations.filter((a) => {
    const g = group.get(a.weaponId);
    return !g || best.get(g) === a;
  });
}
