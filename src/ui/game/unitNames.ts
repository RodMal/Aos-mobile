/** Names for a list of units to pick from. Pure. */
import type { GameState, UnitId } from '../../engine/index.js';

/**
 * Two units with the same name get a number, in the order they stand in `ids`; a unit whose name
 * is its own keeps it.
 */
export function unitLabels(state: GameState, ids: readonly UnitId[]): Map<UnitId, string> {
  const names = ids.map((id) => state.units[id]?.name ?? id);
  const seen = new Map<string, number>();
  return new Map(
    ids.map((id, k) => {
      const name = names[k]!;
      if (names.filter((n) => n === name).length < 2) return [id, name];
      const n = (seen.get(name) ?? 0) + 1;
      seen.set(name, n);
      return [id, `${name} ${n}`];
    }),
  );
}
