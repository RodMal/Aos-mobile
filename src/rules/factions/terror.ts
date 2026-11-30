/**
 * Terror (Saurus Oldblood on Carnosaur `dd13-612-4a3e-ee6`, Saurus Scar-Veteran on Carnosaur
 * `ccf7-b352-8efd-7502`): "Subtract 2 from the control scores of enemy units while they are in
 * combat with this unit." Kept apart so objective control can read it without a cycle.
 * Readings: docs/RULES-DECISIONS.md I128.
 */
import { COMBAT_RANGE, profileOf, unitsOf, unitsWithin } from '../../engine/query.js';
import type { GameState, Scenario, UnitState } from '../../engine/types.js';

export const TERROR_OLDBLOOD_ID = 'dd13-612-4a3e-ee6';
export const TERROR_SCAR_VETERAN_ID = 'ccf7-b352-8efd-7502';
export const TERROR_IDS: readonly string[] = [TERROR_OLDBLOOD_ID, TERROR_SCAR_VETERAN_ID];
export const TERROR_PENALTY = 2;

/**
 * What the Terror units in play take off `unit`'s control score: 2, once, however many Terror
 * units are in combat with it (Rule of One, I128: every Terror has the same name).
 */
export function terrorPenalty(scenario: Scenario, state: GameState, unit: UnitState): number {
  if (unit.status !== 'battlefield') return 0;
  for (const source of unitsOf(state, unit.owner === 0 ? 1 : 0)) {
    if (source.status !== 'battlefield') continue;
    if (!profileOf(scenario, source).abilities.some((a) => TERROR_IDS.includes(a.id))) continue;
    if (unitsWithin(scenario, source, unit, COMBAT_RANGE)) return TERROR_PENALTY;
  }
  return 0;
}
