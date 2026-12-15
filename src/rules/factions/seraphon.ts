/**
 * Seraphon army helpers. The old battletome's battle traits (The Great Plan, Further the Great
 * Plan and the Asterisms Itzl, Quetzl, Sotek and Tepok) are gone with the 2026 battletome (D1a);
 * the new battle traits are not implemented yet (D1c). The 2026 warscroll abilities that need
 * the engine extension are in `seraphonExtension.ts` (D1b).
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

/** The Seraphon engine extension's id: its army state lives in `PlayerState.ext.seraphon`. */
export const SERAPHON_PACK_ID = 'seraphon';

/**
 * The asterisms `player` has witnessed ('Coils of Sotek', 'Rays of Chotec', 'Jaws of Itzl',
 * 'Eye of Tepok'), from `PlayerState.ext.seraphon.asterisms`. Nothing records one yet: Will of
 * the Old Ones, Heed the Stars and Tepok's Will are task D1c, so this is empty in every game.
 */
export function witnessedAsterisms(state: GameState, player: PlayerId): string[] {
  const list = state.players[player].ext?.[SERAPHON_PACK_ID]?.asterisms;
  return Array.isArray(list) ? list.filter((a): a is string => typeof a === 'string') : [];
}
