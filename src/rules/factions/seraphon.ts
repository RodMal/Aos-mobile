/**
 * Seraphon asterisms (data/factions/seraphon.json, the November 2026 battletome; D1):
 *
 * - Will of the Old Ones (6498-b246-9217-a3f8), Once Per Battle, Deployment Phase: pick 1 of the
 *   4 asterisms to witness. Kept as the deployment question The Great Plan used to be (the same
 *   frame, `asterisms[player].prophesied` now holds the witnessed asterisms).
 * - Interpret the Great Plan (cfd4-6dbc-d475-69c4) marks the core Seraphon army; its stages and
 *   Heed the Stars (b4c7-d7c7-1dd2-7a16), which witnesses more asterisms, are not in the app yet.
 * - Coils of Sotek, Rays of Chotec, Jaws of Itzl and Eye of Tepok are activated abilities that a
 *   witnessed asterism unlocks; they are not in the app yet. Witnessing one counts for the
 *   abilities that read how many asterisms you have witnessed (`witnessedCount`).
 * - Astral Meditations (Lord Kroak, f5aa-7210-8d78-21d1): +1 to that count while he is on the
 *   battlefield.
 *
 * The old book's Asterisms (Itzl the Tamer, Quetzl the Preserver, Sotek the Deliverer, Tepok the
 * Seer, The Great Plan and Further the Great Plan) are gone from the data. Readings:
 * docs/RULES-DECISIONS.md (D1).
 */
import { profileOf } from '../../engine/query.js';
import { unitGrants } from '../../engine/abilities/effects.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';

export const INTERPRET_GREAT_PLAN_ID = 'cfd4-6dbc-d475-69c4';
export const WILL_OF_THE_OLD_ONES_ID = '6498-b246-9217-a3f8';
export const HEED_THE_STARS_ID = 'b4c7-d7c7-1dd2-7a16';
export const COILS_OF_SOTEK_ID = 'ad6e-39a8-64f3-e455';
export const RAYS_OF_CHOTEC_ID = 'e23e-7430-3971-1d3d';
export const JAWS_OF_ITZL_ID = '0960-2e31-49c3-fe19';
export const EYE_OF_TEPOK_ID = 'a880-a12a-f46f-2823';
export const ASTRAL_MEDITATIONS_ID = 'f5aa-7210-8d78-21d1';

export interface AsterismInfo {
  id: string;
  name: string;
  /** What it does, for the prompt. */
  text: string;
  /** Kept for the prompt's shape: Heed the Stars' stages are not in the app, so it is empty. */
  condition: string;
}

/** In the NPC's order of preference. */
export const ASTERISMS: readonly AsterismInfo[] = [
  {
    id: JAWS_OF_ITZL_ID,
    name: 'Jaws of Itzl',
    text: 'Unlocks Jaws of Itzl (combat phase: +1 Attacks to Companion weapons near damaged enemies; not yet in the app)',
    condition: '',
  },
  {
    id: COILS_OF_SOTEK_ID,
    name: 'Coils of Sotek',
    text: 'Unlocks Coils of Sotek (hero phase: -1 Attacks to enemy melee weapons; not yet in the app)',
    condition: '',
  },
  {
    id: EYE_OF_TEPOK_ID,
    name: 'Eye of Tepok',
    text: 'Unlocks Eye of Tepok (hero phase: an extra casting or chanting dice; not yet in the app)',
    condition: '',
  },
  {
    id: RAYS_OF_CHOTEC_ID,
    name: 'Rays of Chotec',
    text: 'Unlocks Rays of Chotec (movement phase: run and still shoot or charge; not yet in the app)',
    condition: '',
  },
];

/** True when `player`'s battle traits include Will of the Old Ones. */
export function hasGreatPlan(scenario: Scenario, player: PlayerId): boolean {
  return scenario.armies[player].battleTraits.some((a) => a.id === WILL_OF_THE_OLD_ONES_ID);
}

/**
 * True for an army of the core Seraphon faction (its battle traits include Interpret the Great
 * Plan). The NPC's Seraphon plan, magic and Conduit choices gate on this, not on the SERAPHON
 * keyword, so a private pack's army with Seraphon keywords never gets the core plan (P1).
 */
export function isCoreSeraphonArmy(scenario: Scenario, player: PlayerId): boolean {
  return scenario.armies[player].battleTraits.some((a) => a.id === INTERPRET_GREAT_PLAN_ID);
}

/** The asterisms `player` has witnessed. */
export function prophesied(state: GameState, player: PlayerId): string[] {
  return state.asterisms?.[player]?.prophesied ?? [];
}

export function isProphesied(state: GameState, player: PlayerId, id: string): boolean {
  return prophesied(state, player).includes(id);
}

/** The asterisms not yet witnessed: what Will of the Old Ones may pick. */
export function unprophesied(state: GameState, player: PlayerId): AsterismInfo[] {
  const have = prophesied(state, player);
  return ASTERISMS.filter((a) => !have.includes(a.id));
}

/**
 * How many asterisms `player` counts as having witnessed, for the abilities that read it (Scry the
 * Stars, say): those witnessed, plus 1 while a unit with Astral Meditations is on the battlefield.
 */
export function witnessedCount(scenario: Scenario, state: GameState, player: PlayerId): number {
  const meditating = Object.values(state.units).some(
    (u) =>
      u.owner === player &&
      u.status === 'battlefield' &&
      profileOf(scenario, u).abilities.some((a) => a.id === ASTRAL_MEDITATIONS_ID),
  );
  return prophesied(state, player).length + (meditating ? 1 : 0);
}

/**
 * The decision's lists: `options` are the asterisms that may be witnessed. `keys` belonged to
 * the old Further the Great Plan and are always empty now (Heed the Stars is not in the app).
 */
export function asterismOptions(
  _scenario: Scenario,
  state: GameState,
  player: PlayerId,
  _stage: 'great' | 'further',
): { options: (AsterismInfo & { met: boolean })[]; keys: (AsterismInfo & { met: boolean })[] } {
  return { options: unprophesied(state, player).map((a) => ({ ...a, met: true })), keys: [] };
}

/**
 * The next asterism question: Will of the Old Ones, in round 1, for each Seraphon player who has
 * not answered it.
 */
export function nextAsterismFrame(
  scenario: Scenario,
  state: GameState,
): { player: PlayerId; stage: 'great' | 'further' } | null {
  if (state.round !== 1) return null;
  for (const player of [0, 1] as PlayerId[]) {
    if (hasGreatPlan(scenario, player) && !state.asterisms?.[player]) {
      return { player, stage: 'great' };
    }
  }
  return null;
}

/**
 * Records the answer: Will of the Old Ones witnesses `id`. A null `id` is a pass (an old saved
 * game). `key` is the old Further the Great Plan's and is only kept for the frame's shape.
 */
export function recordAsterism(
  state: GameState,
  player: PlayerId,
  key: string | null,
  id: string | null,
): string {
  const mine = state.asterisms?.[player] ?? { picked: [], prophesied: [], askedRound: 0 };
  state.asterisms = { ...state.asterisms, [player]: mine };
  mine.askedRound = state.round;
  if (id === null) return `Player ${player + 1} does not witness an asterism.`;
  const info = ASTERISMS.find((a) => a.id === id)!;
  mine.prophesied.push(id);
  if (key !== null) mine.picked.push(key);
  return `Player ${player + 1} witnesses ${info.name}.`;
}

/** The NPC's answer: the first asterism in its order. Null to pass. */
export function npcAsterism(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  stage: 'great' | 'further',
): { key: string | null; id: string } | null {
  const id = asterismOptions(scenario, state, player, stage).options[0]?.id;
  return id ? { key: null, id } : null;
}

/**
 * The Move characteristic as it stands: the unit's grants (Kurnothi War-horn adds 2, say), never
 * to a Move of 0.
 */
export function moveOf(scenario: Scenario, state: GameState, unit: UnitState): number {
  const move = profileOf(scenario, unit).move;
  if (move <= 0) return move;
  const bonus = unitGrants(scenario, state, unit).moveBonus ?? 0;
  return Math.max(0, move + bonus);
}
