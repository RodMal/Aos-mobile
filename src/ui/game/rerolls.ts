/**
 * Glamourweave and similar re-rolls ask at every failed roll. The owner is asked once per kind of
 * roll (hit, wound, save) in a phase: after "Keep it", later questions of that kind in the same
 * phase are answered the same way (issue 225). Read from the history, so it survives a reload.
 */
import type { GameState, ReactionOption } from '../../engine/index.js';
import type { HistoryEntry } from './session.js';

function rerollOption(state: GameState): ReactionOption | null {
  const top = state.stack[state.stack.length - 1];
  if (top?.t !== 'reaction') return null;
  return top.options.find((o) => o.ability === 'glamourweave' && o.reroll) ?? null;
}

/** True when the player has already kept a failed roll of this kind for this unit this phase. */
export function rerollDeclined(
  history: readonly HistoryEntry[],
  state: GameState,
  option: ReactionOption,
): boolean {
  for (let i = history.length - 1; i >= 0; i--) {
    const { action, before } = history[i]!;
    if (
      before.round !== state.round ||
      before.turnIndex !== state.turnIndex ||
      before.phase !== state.phase
    ) {
      return false;
    }
    if (action.t !== 'pass') continue;
    const asked = rerollOption(before);
    if (
      asked &&
      asked.unit === option.unit &&
      asked.reroll!.kind === option.reroll!.kind &&
      asked.reroll!.source === option.reroll!.source
    ) {
      return true;
    }
  }
  return false;
}
