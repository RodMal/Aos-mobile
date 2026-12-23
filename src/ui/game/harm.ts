/**
 * Who hurt whom, read from the game's history: every point of damage and every lost model with the
 * unit whose attacks did it, or the ability it came from. The board's marks, the turn summary and
 * the end screen all count from this list, so their sums agree. Pure.
 */
import type { GameState, PlayerId, UnitId } from '../../engine/index.js';
import type { HistoryEntry } from './session.js';

export interface Harm {
  /** The history entry it happened in. */
  at: number;
  round: number;
  /** Whose turn it was. */
  turn: PlayerId;
  unit: UnitId;
  /** Damage points allocated, after saves, wards and rage dice. */
  amount: number;
  slain: number;
  destroyed: boolean;
  /** The unit whose attacks did it; null when an ability did. */
  by: UnitId | null;
  /** The ability's name, or the attacking unit's. */
  source: string;
}

/** The engine names the source of attack damage "Stegadon (shoot)", and of the rest the ability. */
const ATTACK = /^(.*) \((?:shoot|fight)\)$/;

export function harms(history: readonly HistoryEntry[]): Harm[] {
  const out: Harm[] = [];
  /** The last unit to attack each unit: damage can land an entry later (Fight Through the Pain). */
  const attackedBy = new Map<UnitId, UnitId>();
  history.forEach(({ before, events }, at) => {
    for (const e of events) {
      if (e.t === 'attacks') attackedBy.set(e.target, e.attacker);
      if (e.t !== 'damage' || (e.amount <= 0 && e.slain <= 0 && !e.destroyed)) continue;
      const attack = ATTACK.exec(e.source);
      out.push({
        at,
        round: before.round,
        turn: before.active,
        unit: e.unit,
        amount: e.amount,
        slain: e.slain,
        destroyed: e.destroyed,
        by: attack ? (attackedBy.get(e.unit) ?? null) : null,
        source: attack ? attack[1]! : e.source,
      });
    }
  });
  return out;
}

/** Every unit that was ever in these entries or is in `state`, as it last stood. */
export function everyUnit(
  history: readonly HistoryEntry[],
  state?: GameState,
): { units: GameState['units']; order: UnitId[] } {
  const units: GameState['units'] = {};
  const order = new Set<UnitId>();
  for (const s of [...history.map((h) => h.before), ...(state ? [state] : [])]) {
    Object.assign(units, s.units);
    for (const id of s.unitOrder) order.add(id);
  }
  return { units, order: [...order] };
}
