/**
 * Faction terrain abilities (task M4m, owner ruling I74): Vengeful Forest Spirits (Awakened
 * Wyldwood). The terrain still never moves or fights; it acts through these abilities only.
 * Printed text is in data/factions/sylvaneth.json; readings in docs/RULES-DECISIONS.md I113. The
 * old Realmshaper Engine's Fierce Guardians and Power Unleashed are gone with the 2026 Seraphon
 * battletome (D1a).
 */
import { abilitiesOf } from './abilities/effects.js';
import { rollD3, type Ctx } from './ctx.js';
import { inflictMortalDamage } from './damage.js';
import { COMBAT_RANGE, enemiesWithin, isFactionTerrainUnit } from './query.js';
import type { GameState, Scenario, UnitId, UnitState } from './types.js';

export const VENGEFUL_FOREST_SPIRITS_ID = '5dd6-a023-8cdb-5cb1';

const has = (scenario: Scenario, unit: UnitState, id: string): boolean =>
  abilitiesOf(scenario, unit).some((a) => a.id === id);

const isTerrainOnBoard = (scenario: Scenario, unit: UnitState): boolean =>
  unit.status === 'battlefield' && isFactionTerrainUnit(scenario, unit);

/** Enemy units a faction terrain ability may name (never other faction terrain). */
const targetable = (scenario: Scenario, u: UnitState): boolean =>
  u.status === 'battlefield' && !isFactionTerrainUnit(scenario, u);

// ─── Vengeful Forest Spirits ────────────────────────────────────────────────────

/**
 * Vengeful Forest Spirits: "Once Per Turn (Army), Any Combat Phase" (a start-of-combat ability,
 * Core 13.1). Every enemy unit within 3" is a target; empty when it cannot be used.
 */
export function vengefulTargets(scenario: Scenario, state: GameState, unit: UnitState): UnitId[] {
  if (state.phase !== 'combat' || !isTerrainOnBoard(scenario, unit)) return [];
  if (!has(scenario, unit, VENGEFUL_FOREST_SPIRITS_ID)) return [];
  if ((state.players[unit.owner].usedOncePerTurn ?? []).includes(VENGEFUL_FOREST_SPIRITS_ID)) {
    return [];
  }
  return enemiesWithin(scenario, state, unit, COMBAT_RANGE)
    .filter((e) => targetable(scenario, e))
    .map((e) => e.id);
}

/** A D3 for each target; on 2+ that much mortal damage. */
export function vengefulForestSpirits(ctx: Ctx, unit: UnitState, targets: UnitState[]): void {
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), VENGEFUL_FOREST_SPIRITS_ID];
  for (const target of targets) {
    const die = rollD3(ctx, unit.owner, 'Vengeful Forest Spirits');
    if (die >= 2) inflictMortalDamage(ctx, target, die, 'Vengeful Forest Spirits');
  }
}
