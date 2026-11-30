/**
 * Thunderous Roar (Scourge Oldblood on Carnosaur `8afc-87de-1b15-81ca`): on a 3+ "the target
 * cannot use commands for the rest of the turn". Kept apart so the command rules can read it
 * without a cycle. Readings: docs/RULES-DECISIONS.md I129.
 */
import type { GameState, UnitState } from '../../engine/types.js';

export const THUNDEROUS_ROAR_ID = '8afc-87de-1b15-81ca';

/** The unit was hit by a Thunderous Roar this turn: it cannot use commands. */
export const silencedByRoar = (state: GameState, unit: UnitState): boolean =>
  (state.effects ?? []).some((e) => e.id === THUNDEROUS_ROAR_ID && e.targetUnit === unit.id);
