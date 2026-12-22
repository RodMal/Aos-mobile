/** Scorched Earth (December 2026): Set Ablaze and the card's three tactics. Readings I913. */
import { SCORCHED_EARTH_ID } from '../../../data/extraTactics.js';
import { polygonsOverlap } from '../../../geom/index.js';
import type { GameState, PlayerId, Scenario, UnitId, UnitState } from '../../../engine/types.js';
import { activeObjectives } from '../objectives.js';
import {
  type ActiveTacticTier,
  controlsTerrain,
  eligibleArmyUnits,
  friendlyTerritories,
  objectiveWhollyOutsideFriendlyTerritory,
  unitContestsObjective,
  unitContestsTerrain,
} from './shared.js';

export { SCORCHED_EARTH_ID };
/** Units picked by one Set Ablaze. */
export const ABLAZE_UNITS = 3;
/** Targets set ablaze for Smoulder, and how many of them must be outside friendly territory. */
export const SMOULDER_TARGETS = 3;
export const SMOULDER_OUTSIDE = 2;

/** Something `player` can set ablaze: a terrain feature that is not faction terrain, or an objective. */
export interface Burnable {
  id: string;
  x: number;
  y: number;
  /** Not within the player's territory: no part of a terrain feature, not an objective's centre. */
  outside: boolean;
  contests: (unit: UnitState) => boolean;
}

export function burnables(scenario: Scenario, state: GameState, player: PlayerId): Burnable[] {
  const home = friendlyTerritories(scenario, player);
  return [
    ...activeObjectives(scenario, state).map((o) => ({
      id: o.id,
      x: o.x,
      y: o.y,
      outside: objectiveWhollyOutsideFriendlyTerritory(scenario, player, o),
      contests: (u: UnitState) => unitContestsObjective(scenario, u, o),
    })),
    ...scenario.battlefield.terrain.map((t) => ({
      id: t.id,
      x: t.centre[0],
      y: t.centre[1],
      outside: !home.some((poly) => polygonsOverlap(t.polygon, poly)),
      contests: (u: UnitState) => unitContestsTerrain(scenario, u, t),
    })),
  ];
}

export const hasScorchedEarth = (scenario: Scenario, player: PlayerId): boolean =>
  scenario.armies[player].tacticCards.some((c) => c.id === SCORCHED_EARTH_ID);

export const ablazeOf = (state: GameState, player: PlayerId): readonly string[] =>
  state.players[player].ablaze ?? [];

export interface AblazeOption extends Burnable {
  units: UnitState[];
}

/** What `player` could set ablaze now that is not yet, with the units that could do it. */
export function ablazeOptions(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): AblazeOption[] {
  const units = eligibleArmyUnits(scenario, state, player).filter((u) => !u.shot && !u.fought);
  const done = ablazeOf(state, player);
  return burnables(scenario, state, player)
    .filter((b) => !done.includes(b.id))
    .map((b) => ({ ...b, units: units.filter((u) => b.contests(u)) }))
    .filter((b) => b.units.length > 0);
}

/**
 * A different unit for each of `targets`, at most 1 of them set up this turn, or null when there
 * are not enough units for all of them.
 */
export function ablazeUnits(targets: readonly AblazeOption[]): Record<string, UnitId> | null {
  if (targets.length > ABLAZE_UNITS) return null;
  const assign = (
    i: number,
    used: readonly UnitId[],
    arrived: number,
  ): Record<string, UnitId> | null => {
    const target = targets[i];
    if (!target) return {};
    for (const unit of target.units) {
      if (used.includes(unit.id)) continue;
      const n = arrived + (unit.setUpThisTurn ? 1 : 0);
      if (n > 1) continue;
      const rest = assign(i + 1, [...used, unit.id], n);
      if (rest) return { [target.id]: unit.id, ...rest };
    }
    return null;
  };
  return assign(0, [], 0);
}

/** The most targets that can be set ablaze together, those outside friendly territory first. */
export function bestAblaze(options: readonly AblazeOption[]): AblazeOption[] {
  const sorted = [...options].sort((a, b) => Number(b.outside) - Number(a.outside));
  let best: AblazeOption[] = [];
  const pick = (from: number, picked: AblazeOption[]): void => {
    if (picked.length > best.length) best = picked;
    if (best.length === ABLAZE_UNITS) return;
    for (let i = from; i < sorted.length; i++) {
      const next = [...picked, sorted[i]!];
      if (next.length <= ABLAZE_UNITS && ablazeUnits(next)) pick(i + 1, next);
      if (best.length === ABLAZE_UNITS) return;
    }
  };
  pick(0, []);
  return best;
}

export function evaluateScorchedEarth(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  tier: ActiveTacticTier,
): boolean {
  const all = burnables(scenario, state, player);
  const done = ablazeOf(state, player);
  if (tier === 'affray') {
    // Smoulder: 3 different ones set ablaze, at least 2 not within friendly territory. An
    // objective that has left the battlefield since is not there any more.
    const lit = all.filter((b) => done.includes(b.id));
    return (
      lit.length >= SMOULDER_TARGETS && lit.filter((b) => b.outside).length >= SMOULDER_OUTSIDE
    );
  }
  if (tier === 'strike') {
    // Ignite: control every Place of Power, and one was activated by the player this turn.
    const places = scenario.battlefield.terrain.filter((t) => t.traits.includes('placeOfPower'));
    return (
      places.length > 0 &&
      (state.placeOfPowerUsedBy ?? []).includes(player) &&
      places.every((t) => controlsTerrain(scenario, state, player, t))
    );
  }
  // Domination — Incinerate: everything that is not within friendly territory.
  const outside = all.filter((b) => b.outside);
  return outside.length > 0 && outside.every((b) => done.includes(b.id));
}
