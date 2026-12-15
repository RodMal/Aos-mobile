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
 * so the round does not matter; it is offered only once an asterism has been witnessed (D1c).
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

/**
 * Coatl Familiar (once per battle) adds a D6 to the casting roll: used only when it helps (R18),
 * that is when the spell would likely fail on 2D6 (under 50%) and likely succeed with the extra
 * die (50% or more). `castingValue` is the spell's printed value.
 */
export function npcCoatlHelps(castingValue: number): boolean {
  return diceChance(2, castingValue) < 0.5 && diceChance(3, castingValue) >= 0.5;
}

/** The casting value of the spell declared under the reaction being decided, if there is one. */
export function declaredCastingValue(state: GameState): number | null {
  for (let i = state.stack.length - 1; i >= 0; i--) {
    const f = state.stack[i]!;
    if (f.t === 'castReact') return getAbility(f.action.abilityId)?.castingValue ?? 6;
  }
  return null;
}
