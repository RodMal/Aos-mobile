/**
 * Lord Kroak and the Swiftfeather Warhost formation (data/factions/seraphon.json; D1, the
 * November 2026 battletome):
 *
 * - Supreme Master of Order (244b-f6f2-322d-5345), passive: +2 to casting rolls for this unit, and
 *   +1 to casting rolls for other visible friendly Seraphon Wizards wholly within 12" of it. (The
 *   old text's unbinding and banishment bonuses and its range are gone.)
 * - Agile Skirmishers (7c7e-3757-9881-5bd7, the id Vengeance of Azyr had), Swiftfeather Warhost,
 *   once per turn (army), end of your turn: up to 3 friendly Seraphon units not in combat each
 *   move D6", never into combat. The frames keep Vengeance of Azyr's names (`vengeance`).
 * - Arcane Vassal (6bfc-5f30-ec02-307) and the old Dead for Innumerable Ages (c5a7-920c-9ff8-652)
 *   are gone from the data: the code that reads them never fires (D1b deletes it). The new Dead
 *   for Innumerable Ages (ce8a-f543-15c0-eea4), Astral Meditations and Might of the Old Ones are
 *   in `seraphon.ts` or not in the app yet.
 *
 * Readings are in docs/RULES-DECISIONS.md (I82 to I88, D1).
 */
import { legalTargetsForSpec } from '../../engine/abilities/effects.js';
import { COMBAT_RANGE, hasKeyword, inCombat, profileOf } from '../../engine/query.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';

export const ARCANE_VASSAL_ID = '6bfc-5f30-ec02-307';
export const SUPREME_MASTER_ID = '244b-f6f2-322d-5345';
export const DEAD_FOR_AGES_ID = 'c5a7-920c-9ff8-652';
export const VENGEANCE_ID = '7c7e-3757-9881-5bd7';
/** How many units Agile Skirmishers may pick. */
export const VENGEANCE_MAX = 3;

export function hasWarscrollAbility(scenario: Scenario, unit: UnitState, id: string): boolean {
  return profileOf(scenario, unit).abilities.some((a) => a.id === id);
}

/** Supreme Master of Order on a unit that is on the battlefield. */
export function hasSupremeMaster(scenario: Scenario, unit: UnitState): boolean {
  return unit.status === 'battlefield' && hasWarscrollAbility(scenario, unit, SUPREME_MASTER_ID);
}

/**
 * Supreme Master of Order's bonus to `unit`'s casting rolls: 2 for the unit with it; otherwise 1
 * for a Seraphon Wizard wholly within 12" of, and visible to, another friendly unit with it.
 */
export function supremeCastBonus(scenario: Scenario, state: GameState, unit: UnitState): number {
  if (hasSupremeMaster(scenario, unit)) return 2;
  if (!hasKeyword(scenario, unit, 'SERAPHON') || !isWizard(scenario, unit)) return 0;
  const near = Object.values(state.units).some(
    (o) =>
      o.id !== unit.id &&
      o.owner === unit.owner &&
      hasSupremeMaster(scenario, o) &&
      legalTargetsForSpec(scenario, state, o, {
        side: 'friendly',
        range: 12,
        whollyWithin: true,
        keywords: ['SERAPHON'],
      }).some((t) => t.id === unit.id),
  );
  return near ? 1 : 0;
}

/** Whether `caster` is an enemy Wizard Supreme Master of Order may unbind from anywhere. */
export function isWizard(scenario: Scenario, unit: UnitState): boolean {
  return (profileOf(scenario, unit).wizard ?? 0) > 0;
}

/** The friendly Skink Wizards Arcane Vassal may pick for `unit`. */
export function arcaneVassalTargets(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] {
  if (unit.status !== 'battlefield' || !hasWarscrollAbility(scenario, unit, ARCANE_VASSAL_ID)) {
    return [];
  }
  return legalTargetsForSpec(scenario, state, unit, {
    side: 'friendly',
    range: 18,
    whollyWithin: true,
    keywords: ['SKINK'],
    filter: (sc, _st, _src, t) => t.id !== unit.id && isWizard(sc, t),
  });
}

/** The Skink Wizard `unit`'s next Spell is measured from (Arcane Vassal), if one is picked. */
export function vassalOf(state: GameState, unit: UnitState): UnitState | undefined {
  const eff = (state.effects ?? []).find(
    (e) => e.id === ARCANE_VASSAL_ID && e.sourceUnit === unit.id,
  );
  const vassal = eff ? state.units[eff.targetUnit] : undefined;
  return vassal && vassal.status === 'battlefield' ? vassal : undefined;
}

// ─── Agile Skirmishers (the frames are still called `vengeance`) ──────────────

export function hasVengeance(scenario: Scenario, player: PlayerId): boolean {
  return scenario.armies[player].formation.abilities.some((a) => a.id === VENGEANCE_ID);
}

/** Friendly Seraphon units on the battlefield that are not in combat (no faction terrain). */
export function vengeanceCandidates(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
): UnitState[] {
  if (!hasVengeance(scenario, player)) return [];
  return Object.values(state.units).filter(
    (u) =>
      u.owner === player &&
      u.status === 'battlefield' &&
      !u.isManifestation &&
      !profileOf(scenario, u).isFactionTerrain &&
      profileOf(scenario, u).move > 0 &&
      hasKeyword(scenario, u, 'SERAPHON') &&
      !inCombat(scenario, state, u),
  );
}

/** Kept for the old `strike` stage, which Agile Skirmishers never reaches. */
export function vengeanceFoes(scenario: Scenario, state: GameState, unit: UnitState): UnitState[] {
  if (unit.status !== 'battlefield') return [];
  return legalTargetsForSpec(scenario, state, unit, { side: 'enemy', range: COMBAT_RANGE });
}
