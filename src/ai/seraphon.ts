/**
 * The NPC's use of the Seraphon activated abilities (R12, I108): Scry the Stars and Coatl
 * Familiar are used only when they help its plan to win, judged by cheap distance and dice checks
 * (no simulation, so the 1200 ms per-game budget is untouched). Star-venom, Celestial Conduit and
 * the Asterism choice went with the old battletome (D1a). The rest of the Seraphon game plan is in
 * `seraphonPlan.ts` (movement and charges) and `seraphonMagic.ts` (spells and unbinds).
 */
import { getAbility } from '../engine/abilities/effects.js';
import { profileOf, unitDistance, unitsOf, isFactionTerrainUnit } from '../engine/query.js';
import type { GameState, PlayerId, Scenario, UnitId, UnitState } from '../engine/types.js';

/** An enemy this close (edge to edge) can reach the unit next turn: a move, or a charge. */
const THREAT_RANGE = 14;

const enemiesOf = (scenario: Scenario, state: GameState, player: PlayerId): UnitState[] =>
  unitsOf(state, player === 0 ? 1 : 0).filter(
    (e) => e.status === 'battlefield' && !isFactionTerrainUnit(scenario, e),
  );

/** A friendly unit with an enemy within reach of it next turn. */
function exposed(scenario: Scenario, unit: UnitState, enemies: readonly UnitState[]): boolean {
  return enemies.some((e) => unitDistance(scenario, unit, e) <= THREAT_RANGE);
}

/**
 * Scry the Stars (2026 text, I266): when a unit it can ward is exposed. It rolls no dice any more,
 * so the round does not matter; it is offered once an asterism counts (D1c, I280).
 */
export function npcScryWorthUsing(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  candidates: readonly UnitId[],
): boolean {
  const enemies = enemiesOf(scenario, state, player);
  return candidates.some((id) => exposed(scenario, state.units[id]!, enemies));
}

/** The units to ward, exposed ones first, the most valuable first (ties: unit id). */
export function npcScryPicks(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  units: readonly UnitId[],
  max: number,
): UnitId[] {
  const enemies = enemiesOf(scenario, state, player);
  const rank = (id: UnitId): number => {
    const u = state.units[id]!;
    return (exposed(scenario, u, enemies) ? 10000 : 0) + profileOf(scenario, u).points;
  };
  return [...units].sort((a, b) => rank(b) - rank(a) || (a < b ? -1 : 1)).slice(0, max);
}

/** P(sum of `n` dice >= x), exact by counting. */
function diceChance(n: number, x: number): number {
  let counts = new Map<number, number>([[0, 1]]);
  for (let i = 0; i < n; i++) {
    const next = new Map<number, number>();
    for (const [sum, c] of counts) {
      for (let d = 1; d <= 6; d++) next.set(sum + d, (next.get(sum + d) ?? 0) + c);
    }
    counts = next;
  }
  let hit = 0;
  for (const [sum, c] of counts) if (sum >= x) hit += c;
  return hit / 6 ** n;
}

/** The roll Coatl Familiar would replace: the declared spell's or prayer's value to reach. */
export interface DeclaredRoll {
  kind: 'spell' | 'prayer';
  /** The printed casting or chanting value. */
  value: number;
  /** The caster's ritual points (a prayer adds them to its chanting roll). */
  ritualPoints: number;
}

/**
 * Coatl Familiar (once per battle, 2026 text, I290) sets the casting or chanting roll to 7, not
 * modified: used only when it helps (R18), that is when 7 is enough and the roll would otherwise
 * be uncertain. A spell: 2D6 reaches its value less than 75% of the time (values 6 and 7, and
 * never a miscast). A prayer: the dice plus its ritual points reach its value less than half the
 * time (it needs a 5+), since the ritual points are lost.
 */
export function npcCoatlHelps(roll: DeclaredRoll): boolean {
  if (roll.value > 7) return false;
  if (roll.kind === 'spell') return diceChance(2, roll.value) < 0.75;
  return diceChance(1, roll.value - roll.ritualPoints) < 0.5;
}

/** The spell or prayer declared under the reaction being decided, if there is one. */
export function declaredRoll(state: GameState): DeclaredRoll | null {
  for (let i = state.stack.length - 1; i >= 0; i--) {
    const f = state.stack[i]!;
    if (f.t !== 'castReact') continue;
    const def = getAbility(f.action.abilityId);
    const ritualPoints = state.units[f.action.unit]?.ritualPoints ?? 0;
    if (def?.kind === 'prayer') {
      return { kind: 'prayer', value: def.chantingValue ?? 4, ritualPoints };
    }
    return { kind: 'spell', value: def?.castingValue ?? 6, ritualPoints };
  }
  return null;
}
