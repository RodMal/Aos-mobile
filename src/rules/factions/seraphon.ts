/**
 * Seraphon army helpers. The old battletome's battle traits (The Great Plan, Further the Great
 * Plan and the Asterisms Itzl, Quetzl, Sotek and Tepok) are gone with the 2026 battletome (D1a).
 * The 2026 battle traits (Interpret the Great Plan, the asterisms) and the Thunderquake formation
 * are in `seraphonTraits.ts` (D1c, D1d); the 2026 warscroll abilities that need the engine
 * extension are in `seraphonExtension.ts` (D1b).
 */
import { abilitiesOf, unitGrants } from '../../engine/abilities/effects.js';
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

/** The four asterisms of the 2026 battle traits, in printed order. */
export const ASTERISMS = [
  'Coils of Sotek',
  'Rays of Chotec',
  'Jaws of Itzl',
  'Eye of Tepok',
] as const;
export type Asterism = (typeof ASTERISMS)[number];

/** Lord Kroak's Astral Meditations: 1 more asterism counted while he is on the battlefield. */
export const ASTRAL_MEDITATIONS_ID = 'f5aa-7210-8d78-21d1';

/**
 * The asterisms `player` has witnessed (names from `ASTERISMS`), from
 * `PlayerState.ext.seraphon.asterisms`, in the order they were witnessed. Will of the Old Ones,
 * Heed the Stars and Tepok's Will record them (`seraphonTraits.ts`, D1c).
 */
export function witnessedAsterisms(state: GameState, player: PlayerId): string[] {
  const list = state.players[player].ext?.[SERAPHON_PACK_ID]?.asterisms;
  return Array.isArray(list) ? list.filter((a): a is string => typeof a === 'string') : [];
}

/**
 * The number of asterisms `player` counts as having witnessed "for the purposes of friendly
 * abilities" (Scry the Stars' X, an asterism's second target from 3): those witnessed, plus 1
 * while a unit with Astral Meditations (Lord Kroak) is on the battlefield (I280). It never lets
 * the player use an asterism they have not witnessed.
 */
export function asterismCount(scenario: Scenario, state: GameState, player: PlayerId): number {
  const kroak = state.unitOrder.some((id) => {
    const u = state.units[id]!;
    return (
      u.owner === player &&
      u.status === 'battlefield' &&
      abilitiesOf(scenario, u).some((a) => a.id === ASTRAL_MEDITATIONS_ID)
    );
  });
  return witnessedAsterisms(state, player).length + (kroak ? 1 : 0);
}
