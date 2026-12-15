/** Whose decision is pending, for the top bar (F2). */
import type { Decision, PlayerId } from '../../engine/index.js';

/**
 * The label for a decision made outside its player's own turn, such as picking a unit to fight
 * or a reaction in the enemy's turn: "Your choice" for the human, "<army> choosing" for the
 * other side. Null when the player whose turn it is decides, or when the game has ended, since
 * the turn chip already says who that is.
 */
export function deciderLabel(
  decision: Decision | null,
  active: PlayerId,
  human: PlayerId,
  name: (p: PlayerId) => string,
): string | null {
  if (!decision || decision.player === active) return null;
  return decision.player === human ? 'Your choice' : `${name(decision.player)} choosing`;
}
