/**
 * Seraphon army helpers. The old battletome's battle traits (The Great Plan, Further the Great
 * Plan and the Asterisms Itzl, Quetzl, Sotek and Tepok) are gone with the 2026 battletome (D1a);
 * the new battle traits are not implemented yet.
 */
import { unitGrants } from '../../engine/abilities/effects.js';
import { profileOf } from '../../engine/query.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';

/**
 * True for an army of the core Seraphon faction. The NPC's Seraphon plan, magic and deployment
 * choices gate on this, not on the SERAPHON keyword, so a private pack's army with Seraphon
 * keywords never gets the core faction's plan (P1).
 */
export function isCoreSeraphonArmy(scenario: Scenario, player: PlayerId): boolean {
  return scenario.armies[player].faction === 'seraphon';
}

/** The Move characteristic as it stands: Kurnothi War-horn adds 2 (not to a Move of 0). */
export function moveOf(scenario: Scenario, state: GameState, unit: UnitState): number {
  const move = profileOf(scenario, unit).move;
  if (move <= 0) return move;
  const bonus = unitGrants(scenario, state, unit).moveBonus ?? 0;
  return Math.max(0, move + bonus);
}
