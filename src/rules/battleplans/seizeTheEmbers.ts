/**
 * GHB 2026-27 Seize the Embers (Table 2, section 9):
 * - Twist (both players, end of your turn): units can carry an emberstone nugget (per-unit
 *   marker, lost on death).
 *   - Search the Ruin: at the end of your turn, target a friendly unit that has no nugget and
 *     is contesting a Sun Seekers objective. It gains a nugget. If you are the underdog, the
 *     target may immediately move up to 6", but cannot end that move in combat. The target
 *     cannot use Back to Base Camp or Power Through (core Power Through command; owner,
 *     2026-12-01) for the rest of the turn.
 *   - Back to Base Camp (once per turn per army, at the end of your turn): target a friendly
 *     unit with a nugget that was not set up this turn and is contesting a Golden Lions
 *     objective. Remove its nugget.
 * - Scoring (end of own turn): 3 VP for 1+ objective; in battle round 1 only, 3 VP for 2+;
 *   from battle round 2, 3 VP if you used Back to Base Camp this turn (instead of the 2+ rule);
 *   4 VP for more objectives than the opponent.
 */
import { illegal } from '../../engine/ctx.js';
import {
  currentPlacement,
  facingTowards,
  formPlacement,
  inCombat,
  opponent,
  profileOf,
  shiftPlacement,
  unitCentre,
  unitsOf,
} from '../../engine/query.js';
import type { Engine, GameState, Placement, Scenario, UnitState } from '../../engine/types.js';
import { activeObjectives, contestedObjective, controlledCount } from '../core/objectives.js';
import { underdog } from '../core/round.js';
import type { BattleplanRules, ScoreLine } from './types.js';

export const SEARCH_THE_RUIN_ID = 'bp:search-the-ruin';
export const BACK_TO_BASE_CAMP_ID = 'bp:back-to-base-camp';
export const SEARCH_THE_RUIN_MOVE = 6;

function unitContestsObjectiveKind(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
  kind: string,
): boolean {
  if (unit.status !== 'battlefield' || unit.isManifestation) return false;
  const profile = profileOf(scenario, unit);
  if (profile.isFactionTerrain || profile.isManifestation) return false;
  return unit.models.some(
    (m, i) => m.alive && contestedObjective(scenario, unit, i, state)?.kind === kind,
  );
}

/** True when `unit` currently carries an emberstone nugget. */
export function hasEmberstoneNugget(state: GameState, unitId: string): boolean {
  return state.emberstoneNuggets?.includes(unitId) ?? false;
}

/** True when `unit` may use Search the Ruin right now. */
export function canUseSearchTheRuin(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): boolean {
  if (state.phase !== 'end' || state.stack.length > 0) return false;
  if (state.active !== unit.owner) return false;
  if (hasEmberstoneNugget(state, unit.id)) return false;
  if (unit.abilitiesUsed?.includes(SEARCH_THE_RUIN_ID)) return false;
  return unitContestsObjectiveKind(scenario, state, unit, 'sun-seekers');
}

/** True when `unit` may use Back to Base Camp right now. */
export function canUseBackToBaseCamp(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): boolean {
  if (state.phase !== 'end' || state.stack.length > 0) return false;
  if (state.active !== unit.owner) return false;
  if (state.backToBaseCampUsed?.includes(unit.owner)) return false;
  if (state.players[unit.owner].usedOncePerTurn?.includes(BACK_TO_BASE_CAMP_ID)) return false;
  if (unit.setUpThisTurn) return false;
  if (state.searchTheRuinBlocked?.includes(unit.id)) return false;
  if (!hasEmberstoneNugget(state, unit.id)) return false;
  return unitContestsObjectiveKind(scenario, state, unit, 'golden-lions');
}

/** Finds a legal up-to-6" move for `unit` towards `target`, staying out of combat. */
function searchMoveTowards(
  engine: Engine,
  state: GameState,
  unit: UnitState,
  target: { x: number; y: number },
  allowance: number,
): Placement | null {
  const c = unitCentre(unit);
  const dx = target.x - c.x;
  const dy = target.y - c.y;
  const len = Math.hypot(dx, dy);
  const want = Math.min(allowance, len);
  if (want < 0.25 || len === 0) return null;
  const base = currentPlacement(unit);
  for (const frac of [1, 0.75, 0.5, 0.25]) {
    const step = want * frac;
    if (step < 0.25) break;
    for (const deg of [0, 25, -25, 50, -50]) {
      const a = (deg * Math.PI) / 180;
      const ux = (dx / len) * Math.cos(a) - (dy / len) * Math.sin(a);
      const uy = (dx / len) * Math.sin(a) + (dy / len) * Math.cos(a);
      const shifted = shiftPlacement(base, ux * step, uy * step);
      if (engine.checkPlacement(state, shifted).length === 0) return shifted;
      if (deg === 0) {
        const centre = { x: c.x + ux * step, y: c.y + uy * step };
        const formed = formPlacement(engine.scenario, unit, centre, facingTowards(centre, target));
        if (engine.checkPlacement(state, formed).length === 0) return formed;
      }
    }
  }
  return null;
}

export const SEIZE_THE_EMBERS_RULES: BattleplanRules = {
  id: 'seize-the-embers',
  name: 'Seize the Embers',
  terrainId: 'seize-the-embers',

  initState(_scenario, state) {
    state.emberstoneNuggets = [];
    state.backToBaseCampUsed = [];
    state.searchTheRuinBlocked = [];
  },

  startOfTurn(ctx) {
    ctx.s.backToBaseCampUsed = [];
    ctx.s.searchTheRuinBlocked = [];
  },

  unitOptions(scenario, state, unit, d) {
    if (d.kind !== 'main' || d.phase !== 'end' || unit.status !== 'battlefield') return [];
    const opts = [];
    if (canUseSearchTheRuin(scenario, state, unit)) {
      opts.push({
        t: 'ability' as const,
        abilityId: SEARCH_THE_RUIN_ID,
        name: 'Search the Ruin',
        kind: 'activated' as const,
        targets: [],
      });
    }
    if (canUseBackToBaseCamp(scenario, state, unit)) {
      opts.push({
        t: 'ability' as const,
        abilityId: BACK_TO_BASE_CAMP_ID,
        name: 'Back to Base Camp',
        kind: 'activated' as const,
        targets: [],
      });
    }
    return opts;
  },

  useAbility(ctx, action) {
    const { s, scenario } = ctx;
    if (action.abilityId === SEARCH_THE_RUIN_ID) {
      const unit = s.units[action.unit];
      if (!unit || !canUseSearchTheRuin(scenario, s, unit)) {
        illegal('Search the Ruin cannot be used on that unit now.');
      }
      s.emberstoneNuggets = [...(s.emberstoneNuggets ?? []), unit.id];
      s.searchTheRuinBlocked = [...(s.searchTheRuinBlocked ?? []), unit.id];
      unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), SEARCH_THE_RUIN_ID];
      // Owner ruling 2026-12-02: the underdog's 6" move cannot leave combat, so a unit in
      // combat stays put; a unit not in combat moves but cannot end within 3" of an enemy.
      const isUnderdog = underdog(s) === unit.owner;
      const moves = isUnderdog && !inCombat(scenario, s, unit);
      ctx.events.push({
        t: 'note',
        text: `Search the Ruin: ${unit.name} gains an emberstone nugget${
          moves ? ' and may move up to 6" (cannot end in combat)' : ''
        }. It cannot use Back to Base Camp or Power Through for the rest of the turn.`,
      });
      if (moves) {
        s.stack.push({
          t: 'place',
          unit: unit.id,
          reason: 'normal',
          allowance: SEARCH_THE_RUIN_MOVE,
          dice: [],
          battleplanMove: 'search-the-ruin',
        });
      }
      return true;
    }

    if (action.abilityId === BACK_TO_BASE_CAMP_ID) {
      const unit = s.units[action.unit];
      if (!unit || !canUseBackToBaseCamp(scenario, s, unit)) {
        illegal('Back to Base Camp cannot be used on that unit now.');
      }
      s.emberstoneNuggets = (s.emberstoneNuggets ?? []).filter((id) => id !== unit.id);
      s.backToBaseCampUsed = [...(s.backToBaseCampUsed ?? []), unit.owner];
      s.players[unit.owner].usedOncePerTurn = [
        ...(s.players[unit.owner].usedOncePerTurn ?? []),
        BACK_TO_BASE_CAMP_ID,
      ];
      ctx.events.push({
        t: 'note',
        text: `Back to Base Camp: ${unit.name} delivers its emberstone nugget to base camp.`,
      });
      return true;
    }

    return false;
  },

  onUnitDestroyed(ctx, unit) {
    if (ctx.s.emberstoneNuggets?.includes(unit.id)) {
      ctx.s.emberstoneNuggets = ctx.s.emberstoneNuggets.filter((id) => id !== unit.id);
    }
  },

  endOfTurnScore(state, player) {
    const opp = opponent(player);
    const mine = controlledCount(state, player);
    const theirs = controlledCount(state, opp);
    const out: ScoreLine[] = [];
    const held = `${mine} held`;
    if (mine >= 1) out.push({ vp: 3, reason: `Controlled at least 1 objective (${held})` });
    if (state.round === 1) {
      if (mine >= 2) out.push({ vp: 3, reason: `Controlled 2 or more objectives (${held})` });
    } else if (state.backToBaseCampUsed?.includes(player)) {
      out.push({ vp: 3, reason: 'Used Back to Base Camp this turn' });
    }
    if (mine > theirs) {
      out.push({
        vp: 4,
        reason: `Controlled more objectives than the opponent (${mine} to ${theirs})`,
      });
    }
    return out;
  },

  npcAction(engine, state, d) {
    const { scenario } = engine;

    if (d.kind === 'place') {
      const top = state.stack[state.stack.length - 1];
      if (top?.t === 'place' && top.battleplanMove === 'search-the-ruin') {
        const unit = state.units[d.unit]!;
        const c = unitCentre(unit);
        const lions = activeObjectives(scenario, state)
          .filter((o) => o.kind === 'golden-lions')
          .sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y));
        const goal = lions[0];
        if (!goal) return { t: 'pass' };
        const placement = searchMoveTowards(engine, state, unit, goal, d.allowance);
        return placement ? { t: 'place', placement } : { t: 'pass' };
      }
      return null;
    }

    if (d.kind === 'main' && d.phase === 'end' && state.stack.length === 0) {
      const units = unitsOf(state, d.player);
      // In round 2+, Back to Base Camp scores 3 VP immediately — use it whenever legal.
      // In round 1, hold the nugget so it can score in round 2+.
      if (state.round >= 2) {
        const deliver = units.find((u) => canUseBackToBaseCamp(scenario, state, u));
        if (deliver) {
          return { t: 'ability', unit: deliver.id, abilityId: BACK_TO_BASE_CAMP_ID };
        }
      }
      // Always pick up a nugget when legal (free, and gives an underdog 6" move).
      const searcher = units.find((u) => canUseSearchTheRuin(scenario, state, u));
      if (searcher) {
        return { t: 'ability', unit: searcher.id, abilityId: SEARCH_THE_RUIN_ID };
      }
    }

    return null;
  },
};
