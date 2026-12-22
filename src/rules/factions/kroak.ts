/**
 * Lord Kroak (data/factions/seraphon.json):
 *
 * - Supreme Master of Order (244b-f6f2-322d-5345), passive: +2 to casting rolls, +1 to unbinding
 *   and banishment rolls; Kroak may unbind a Spell of an enemy Wizard anywhere and banish a
 *   manifestation anywhere. (The old battletome's text; the 2026 battletome changed it, D1a.)
 *
 * Arcane Vassal and the Sunclaw Starhost's Vengeance of Azyr are gone with the 2026 battletome
 * (D1a); its Dead for Innumerable Ages is in seraphonWarscrolls.ts (D1g, I614). Readings are in docs/RULES-DECISIONS.md (I82 to I88).
 */
import { profileOf } from '../../engine/query.js';
import type { Scenario, UnitState } from '../../engine/types.js';

export const SUPREME_MASTER_ID = '244b-f6f2-322d-5345';

export function hasWarscrollAbility(scenario: Scenario, unit: UnitState, id: string): boolean {
  return profileOf(scenario, unit).abilities.some((a) => a.id === id);
}

/** Supreme Master of Order on a unit that is on the battlefield. */
export function hasSupremeMaster(scenario: Scenario, unit: UnitState): boolean {
  return unit.status === 'battlefield' && hasWarscrollAbility(scenario, unit, SUPREME_MASTER_ID);
}

export const supremeCastBonus = (scenario: Scenario, unit: UnitState): number =>
  hasSupremeMaster(scenario, unit) ? 2 : 0;

/** Unbinding and banishment rolls. */
export const supremeUnbindBonus = (scenario: Scenario, unit: UnitState): number =>
  hasSupremeMaster(scenario, unit) ? 1 : 0;

/** Whether `caster` is an enemy Wizard Supreme Master of Order may unbind from anywhere. */
export function isWizard(scenario: Scenario, unit: UnitState): boolean {
  return (profileOf(scenario, unit).wizard ?? 0) > 0;
}
