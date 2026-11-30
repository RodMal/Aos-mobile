/**
 * Helpers shared across the baseline, Seraphon magic and hero planner for Malevolent Maelstrom
 * play (M5w2, I130): a wizard does not cast spells when its effective casting origin is within
 * 12" of its own army's Malevolent Maelstrom, matching `vortexCast` in the engine.
 */
import {
  NECROTIC_VORTEX_ID,
  VORTEX_RANGE,
  hasManifestationAbility,
} from '../engine/abilities/manifestations.js';
import { unitsWithin, type GameState, type Scenario, type UnitState } from '../engine/index.js';
import { vassalOf } from '../rules/factions/kroak.js';

/**
 * True when a spell cast by `caster` would feed a friendly Malevolent Maelstrom via Necrotic
 * Vortex: measured from `vassalOf(state, caster) ?? caster` with the same `unitsWithin` check
 * used by `vortexCast` (`src/engine/abilities/manifestations.ts`).
 */
export function nearOwnMaelstrom(scenario: Scenario, state: GameState, caster: UnitState): boolean {
  const origin = vassalOf(state, caster) ?? caster;
  for (const id of state.unitOrder) {
    const u = state.units[id]!;
    if (
      u.id !== origin.id &&
      u.owner === caster.owner &&
      u.isManifestation &&
      u.status === 'battlefield' &&
      hasManifestationAbility(scenario, u, NECROTIC_VORTEX_ID) &&
      unitsWithin(scenario, u, origin, VORTEX_RANGE)
    ) {
      return true;
    }
  }
  return false;
}
