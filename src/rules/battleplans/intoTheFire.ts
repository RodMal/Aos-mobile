/**
 * GHB 2026-27 Into the Fire (card 1-1):
 * - Scoring: 3VP for at least 1 objective, 3VP for 2 or more, 4VP for more objectives than opponent.
 * - Secure the Gateway: While you control the Place of Power wholly within friendly territory,
 *   friendly units' melee weapons have Anti-charge (+1 Rend) while contesting an objective you control.
 * - Determined Defenders: While you are the underdog, add 3 to control scores of friendly units
 *   wholly outside enemy territory.
 */
import { terrainController } from '../../engine/terrain.js';
import { enemyTerritories, unitWhollyOutsidePolygons } from '../core/battleTactics.js';
import { contestedObjective, controlledCount } from '../core/objectives.js';
import { underdog } from '../core/round.js';
import type { BattleplanRules, ScoreLine } from './types.js';

export const INTO_THE_FIRE_RULES: BattleplanRules = {
  id: 'into-the-fire',
  name: 'Into the Fire',
  terrainId: 'into-the-fire',

  endOfTurnScore(state, player) {
    const mine = controlledCount(state, player);
    const theirs = controlledCount(state, player === 0 ? 1 : 0);
    const out: ScoreLine[] = [];
    const held = `${mine} held`;
    if (mine >= 1) out.push({ vp: 3, reason: `Controlled at least 1 objective (${held})` });
    if (mine >= 2) out.push({ vp: 3, reason: `Controlled 2 or more objectives (${held})` });
    if (mine > theirs) {
      out.push({
        vp: 4,
        reason: `Controlled more objectives than the opponent (${mine} to ${theirs})`,
      });
    }
    return out;
  },

  attackModifiers(scenario, state, a) {
    if (a.mode !== 'fight' || !a.target.charged) return [];
    const player = a.attacker.owner;

    // Place of power wholly in friendly territory:
    // Player 0 (Side B) -> 'spire-w'; Player 1 (Side A) -> 'spire-e'
    const popId = scenario.sides[player] === 'B' ? 'spire-w' : 'spire-e';
    const pop = scenario.battlefield.terrain.find((t) => t.id === popId);
    if (!pop || terrainController(scenario, state, pop) !== player) return [];

    // Friendly unit must be contesting an objective that player controls
    const contestsControlledObjective = a.attacker.models.some((m, idx) => {
      if (!m.alive) return false;
      const obj = contestedObjective(scenario, a.attacker, idx);
      if (!obj) return false;
      return state.objectives.find((o) => o.id === obj.id)?.controller === player;
    });

    if (!contestsControlledObjective) return [];

    return [
      {
        stat: 'rend',
        value: 1,
        source: 'Secure the Gateway (Anti-charge)',
        appliesToCompanion: true,
      },
    ];
  },

  controlBonus(scenario, state, unit, _objective) {
    if (underdog(state) !== unit.owner) return 0;
    const enemyPolys = enemyTerritories(scenario, unit.owner);
    // Wholly outside enemy territory
    if (unitWhollyOutsidePolygons(scenario, unit, enemyPolys)) {
      return 3;
    }
    return 0;
  },
};
