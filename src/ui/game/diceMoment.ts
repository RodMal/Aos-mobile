/** Which rolls get a dice moment (UX8): charges, and spells that are hard to cast. Pure. */
import type { GameEvent, GameState, PlayerId, UnitId } from '../../engine/index.js';

export interface DiceMoment {
  /** Changes with every roll, so the same result twice is two moments. */
  nonce: number;
  /** Who rolls for what, e.g. "Clanshields charge". */
  title: string;
  dice: number[];
  /** The number the roll comes to, when it is not just the dice added up. */
  total: number;
  verdict: string;
  good: boolean;
  player: PlayerId;
}

/** The casting value from which a spell is big enough for a moment. */
export const BIG_SPELL = 7;

/**
 * The last roll in `events` worth a moment, or null. `chargeNeeds`: how many dice a unit's charge
 * rolls and what they had to add up to, for a charge that failed.
 */
export function diceMoment(
  events: readonly GameEvent[],
  units: GameState['units'],
  chargeNeeds?: (unit: UnitId) => { dice: number; need: number } | null,
): Omit<DiceMoment, 'nonce'> | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!;
    if (e.t === 'chargeRoll') {
      const unit = units[e.unit];
      if (!unit) continue;
      const dice = e.oneDie ? [e.dice[0]] : [...e.dice];
      const total = dice.reduce((a, b) => a + b, 0);
      // Said only where the dice shown are the whole roll and the numbers bear it out.
      const needs = e.success ? null : (chargeNeeds?.(e.unit) ?? null);
      const short = needs?.dice === dice.length && total < needs.need;
      return {
        title: `${unit.name}: ${e.ambushReach === undefined ? 'charge' : 'Merciless Ambush'}`,
        dice,
        total,
        verdict:
          e.ambushReach !== undefined
            ? e.success
              ? `Set up within ${e.ambushReach}"`
              : 'No set-up'
            : e.success
              ? 'In range'
              : `Charge failed${short ? `, needed ${needs!.need}` : ''}`,
        good: e.success,
        player: unit.owner,
      };
    }
    if (e.t === 'cast' && !e.fixed && e.targetValue >= BIG_SPELL) {
      const unit = units[e.unit];
      if (!unit) continue;
      return {
        title: `${unit.name}: ${e.ability} (${e.targetValue}+)`,
        dice: [...e.dice],
        total: e.total,
        verdict: e.miscast ? 'Miscast' : e.success ? 'Cast' : 'Failed to cast',
        good: e.success && !e.miscast,
        player: unit.owner,
      };
    }
  }
  return null;
}
