/**
 * Models added to a unit beyond the ones it started with (Split Again: Brimstone Horrors). The
 * first added model gives the unit a profile of its own, its warscroll's with room for as many
 * added models again, and `UnitState.addedFrom`: the models from that index on are the added ones.
 * A place is made (or a slain added model's reused) for each model added, so a unit that never
 * gains one plays as it always did. Slain added models never come back (Immolation).
 */
import type { UnitProfile } from '../data/profile.js';
import { type GameState, type ModelState, type Scenario, type UnitState } from './types.js';

/** Abilities that add models to their own unit. */
export const SPLIT_AGAIN_ID = '4f6d-2336-aa0a-8434';

const ADDED = ':added';

/** The profiles of the units that can gain models, once they have: twice as many models. */
export function addedModelProfiles(profile: UnitProfile): UnitProfile[] {
  if (!profile.abilities.some((a) => a.id === SPLIT_AGAIN_ID)) return [];
  return [
    { ...profile, id: `${profile.id}${ADDED}`, models: [...profile.models, ...profile.models] },
  ];
}

/** How many of the unit's places are for the models it started with. */
export const startingPlaces = (unit: UnitState): number => unit.addedFrom ?? unit.models.length;

/** The number of models the unit started with (a replacement unit: was set up with). */
export const startingSize = (unit: UnitState): number => unit.maxModels ?? startingPlaces(unit);

/** The living models the unit started with, or those added to it. */
export function countModels(unit: UnitState, kind: 'started' | 'added'): number {
  const from = startingPlaces(unit);
  let n = 0;
  unit.models.forEach((m, i) => {
    if (m.alive && i >= from === (kind === 'added')) n++;
  });
  return n;
}

/** The slain models that can be returned to the unit (never an added one), in order. */
export function slainModels(unit: UnitState): number[] {
  const from = startingPlaces(unit);
  const slain = unit.models.flatMap((m, i) => (m.alive || i >= from ? [] : [i]));
  return slain.slice(0, Math.max(0, startingSize(unit) - countModels(unit, 'started')));
}

/**
 * Adds one model to `unit` at the place `spot` finds for it (`returnPosition`). False when there is
 * no room for it.
 */
export function addModel(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  spot: (
    scenario: Scenario,
    state: GameState,
    unit: UnitState,
    i: number,
  ) => Omit<ModelState, 'alive'> | null,
): boolean {
  if (unit.addedFrom === undefined) {
    const id = `${unit.profileId}${ADDED}`;
    if (!scenario.profiles[id]) throw new Error(`${unit.name} cannot gain models.`);
    // The place is looked for first with the unit's own profile: its bases are all alike.
    const first = spot(scenario, state, unit, 0);
    if (!first) return false;
    unit.addedFrom = unit.models.length;
    unit.profileId = id;
    unit.models.push({ ...first, alive: true });
    return true;
  }
  const from = unit.addedFrom;
  const free = unit.models.findIndex((m, i) => i >= from && !m.alive);
  const i = free >= 0 ? free : unit.models.length;
  if (i >= scenario.profiles[unit.profileId]!.models.length) return false;
  const at = spot(scenario, state, unit, i);
  if (!at) return false;
  unit.models[i] = { ...at, alive: true };
  return true;
}

/** Takes the added models away: a replacement unit has none (Immolation). */
export function dropAddedModels(unit: UnitState): void {
  if (unit.addedFrom === undefined) return;
  unit.models = unit.models.slice(0, unit.addedFrom);
  unit.profileId = unit.profileId.slice(0, -ADDED.length);
  delete unit.addedFrom;
}
