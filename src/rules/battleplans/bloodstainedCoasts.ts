/**
 * GHB 2026-27 Bloodstained Coasts (Table 1, section 2):
 * - Twist (from battle round 2, both players):
 *   - Emberstone Cache (once per turn per army, your hero phase): target friendly unit contesting
 *     an objective you control gains 1 emberstone sliver (cleared on unit death).
 *   - Emberstone-Augmented Weapons (any combat phase: shooting or fight): target friendly unit
 *     that charged this turn and has >= 1 sliver chooses +1 to hit or +1 to wound for its combat
 *     attacks for the rest of the turn. Clean-up: if underdog, remove all slivers from target
 *     only; otherwise remove all slivers from every friendly unit.
 * - Scoring (end of own turn): 3 VP for 1+ objective; 3 VP for 2+; in round 1 only, 4 VP for
 *   more objectives than opponent; from round 2, 4 VP if you control an objective the opponent
 *   controlled at the start of this turn.
 */
import { addEffect } from '../../engine/abilities/effects.js';
import { illegal, type Ctx } from '../../engine/ctx.js';
import { opponent, profileOf, unitsOf } from '../../engine/query.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { contestedObjective, controlledCount, isObjectiveRemoved } from '../core/objectives.js';
import { underdog } from '../core/round.js';
import { pushBattleplanChoice } from './choice.js';
import type { BattleplanRules, ScoreLine } from './types.js';

export const EMBERSTONE_CACHE_ID = 'bp:emberstone-cache';
export const EMBERSTONE_WEAPONS_ID = 'bp:emberstone-augmented-weapons';

type AugmentChoice = 'hit' | 'wound';

function unitContestsControlledObjective(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): boolean {
  if (unit.status !== 'battlefield' || unit.isManifestation) return false;
  const profile = profileOf(scenario, unit);
  if (profile.isFactionTerrain || profile.isManifestation) return false;
  return unit.models.some((m, idx) => {
    if (!m.alive) return false;
    const obj = contestedObjective(scenario, unit, idx, state);
    if (!obj) return false;
    return state.objectives.find((o) => o.id === obj.id)?.controller === unit.owner;
  });
}

function canUseEmberstoneCache(scenario: Scenario, state: GameState, unit: UnitState): boolean {
  if (state.round < 2) return false;
  if (state.phase !== 'hero' || state.stack.length > 0) return false;
  if (state.active !== unit.owner) return false;
  if (state.players[unit.owner].usedOncePerTurn?.includes(EMBERSTONE_CACHE_ID)) return false;
  return unitContestsControlledObjective(scenario, state, unit);
}

function canUseEmberstoneWeapons(state: GameState, unit: UnitState): boolean {
  if (state.round < 2) return false;
  if (state.phase !== 'shooting' && state.phase !== 'combat') return false;
  if (unit.status !== 'battlefield' || !unit.charged) return false;
  return (state.emberstoneSlivers?.[unit.id] ?? 0) > 0;
}

function applyEmberstoneWeapons(ctx: Ctx, unit: UnitState, stat: AugmentChoice): void {
  const { s } = ctx;
  const label = stat === 'hit' ? '+1 to hit' : '+1 to wound';
  addEffect(s, {
    id: EMBERSTONE_WEAPONS_ID,
    name: `Emberstone-Augmented Weapons (${label})`,
    sourceUnit: unit.id,
    targetUnit: unit.id,
    owner: unit.owner,
    expires: 'turn',
    data: { stat },
  });

  const isUnderdog = underdog(s) === unit.owner;
  if (s.emberstoneSlivers) {
    s.emberstoneSlivers = Object.fromEntries(
      Object.entries(s.emberstoneSlivers).filter(([id]) =>
        isUnderdog ? id !== unit.id : s.units[id]?.owner !== unit.owner,
      ),
    );
  }

  ctx.events.push({
    t: 'note',
    text: `Emberstone-Augmented Weapons: ${unit.name} gains ${label} for the rest of the turn (${
      isUnderdog
        ? 'underdog — slivers removed from target only'
        : 'slivers removed from all friendly units'
    }).`,
  });
}

export const BLOODSTAINED_COASTS_RULES: BattleplanRules = {
  id: 'bloodstained-coasts',
  name: 'Bloodstained Coasts',
  terrainId: 'bloodstained-coasts',

  startOfTurn(ctx) {
    const snap: Record<string, PlayerId | null> = {};
    for (const o of ctx.s.objectives) {
      snap[o.id] = isObjectiveRemoved(ctx.s, o.id) ? null : o.controller;
    }
    ctx.s.turnStartObjectives = snap;
  },

  endOfTurnScore(state, player) {
    const opp = opponent(player);
    const mine = controlledCount(state, player);
    const theirs = controlledCount(state, opp);
    const out: ScoreLine[] = [];
    const held = `${mine} held`;
    if (mine >= 1) out.push({ vp: 3, reason: `Controlled at least 1 objective (${held})` });
    if (mine >= 2) out.push({ vp: 3, reason: `Controlled 2 or more objectives (${held})` });
    if (state.round === 1) {
      if (mine > theirs) {
        out.push({
          vp: 4,
          reason: `Controlled more objectives than the opponent (${mine} to ${theirs})`,
        });
      }
    } else {
      const flipped = state.objectives.some(
        (o) =>
          !isObjectiveRemoved(state, o.id) &&
          o.controller === player &&
          state.turnStartObjectives?.[o.id] === opp,
      );
      if (flipped) {
        out.push({
          vp: 4,
          reason: 'Controlled an objective the opponent controlled at the start of the turn',
        });
      }
    }
    return out;
  },

  attackModifiers(_scenario, state, a) {
    const eff = state.effects?.find(
      (e) => e.id === EMBERSTONE_WEAPONS_ID && e.targetUnit === a.attacker.id,
    );
    if (!eff) return [];
    const stat = eff.data?.stat;
    if (stat !== 'hit' && stat !== 'wound') return [];
    return [
      {
        stat,
        value: 1,
        source: 'Emberstone-Augmented Weapons',
      },
    ];
  },

  unitOptions(scenario, state, unit, d) {
    if (state.round < 2 || unit.status !== 'battlefield') return [];
    if (d.kind === 'main' && d.phase === 'hero' && canUseEmberstoneCache(scenario, state, unit)) {
      return [
        {
          t: 'ability',
          abilityId: EMBERSTONE_CACHE_ID,
          name: 'Emberstone Cache',
          kind: 'activated',
          targets: [],
        },
      ];
    }
    if (
      (d.kind === 'fightPick' ||
        (d.kind === 'main' && (d.phase === 'shooting' || d.phase === 'combat'))) &&
      canUseEmberstoneWeapons(state, unit)
    ) {
      return [
        {
          t: 'ability',
          abilityId: EMBERSTONE_WEAPONS_ID,
          name: 'Emberstone-Augmented Weapons (+1 to hit)',
          kind: 'activated',
          choice: 'hit',
          targets: [],
        },
        {
          t: 'ability',
          abilityId: EMBERSTONE_WEAPONS_ID,
          name: 'Emberstone-Augmented Weapons (+1 to wound)',
          kind: 'activated',
          choice: 'wound',
          targets: [],
        },
      ];
    }
    return [];
  },

  useAbility(ctx, action) {
    const { s, scenario } = ctx;
    if (action.abilityId === EMBERSTONE_CACHE_ID) {
      const unit = s.units[action.unit];
      if (!unit || !canUseEmberstoneCache(scenario, s, unit)) {
        illegal('Emberstone Cache cannot be used on that unit now.');
      }
      s.emberstoneSlivers = {
        ...(s.emberstoneSlivers ?? {}),
        [unit.id]: (s.emberstoneSlivers?.[unit.id] ?? 0) + 1,
      };
      s.players[unit.owner].usedOncePerTurn = [
        ...(s.players[unit.owner].usedOncePerTurn ?? []),
        EMBERSTONE_CACHE_ID,
      ];
      ctx.events.push({
        t: 'note',
        text: `Emberstone Cache: ${unit.name} gains an emberstone sliver (${s.emberstoneSlivers[unit.id]} total).`,
      });
      return true;
    }

    if (action.abilityId === EMBERSTONE_WEAPONS_ID) {
      const unit = s.units[action.unit];
      if (!unit || !canUseEmberstoneWeapons(s, unit)) {
        illegal('Emberstone-Augmented Weapons cannot be used on that unit now.');
      }
      if (action.choice === undefined) {
        pushBattleplanChoice(ctx, {
          battleplanId: 'bloodstained-coasts',
          player: unit.owner,
          key: 'emberstone-weapons',
          title: 'Emberstone-Augmented Weapons',
          prompt: `Choose the bonus for ${unit.name}'s combat attacks for the rest of the turn.`,
          options: [
            {
              id: 'hit',
              label: '+1 to hit rolls',
              detail: 'Applies to shooting and melee attacks.',
            },
            {
              id: 'wound',
              label: '+1 to wound rolls',
              detail: 'Applies to shooting and melee attacks.',
            },
          ],
          min: 1,
          max: 1,
          defaults: ['hit'],
          data: { unit: unit.id },
        });
        return true;
      }
      if (action.choice !== 'hit' && action.choice !== 'wound') {
        illegal('Emberstone-Augmented Weapons: choose "hit" or "wound".');
      }
      applyEmberstoneWeapons(ctx, unit, action.choice);
      return true;
    }

    return false;
  },

  onChoice(ctx, frame, ids) {
    if (frame.key !== 'emberstone-weapons') return;
    const unitId = typeof frame.data?.unit === 'string' ? frame.data.unit : '';
    const unit = ctx.s.units[unitId];
    const pick = ids[0];
    if (!unit || (pick !== 'hit' && pick !== 'wound')) return;
    applyEmberstoneWeapons(ctx, unit, pick);
  },

  onUnitDestroyed(ctx, unit) {
    if (ctx.s.emberstoneSlivers && unit.id in ctx.s.emberstoneSlivers) {
      ctx.s.emberstoneSlivers = Object.fromEntries(
        Object.entries(ctx.s.emberstoneSlivers).filter(([id]) => id !== unit.id),
      );
    }
  },

  npcAction(engine, state, d) {
    if (d.kind === 'battleplanChoice' && d.key === 'emberstone-weapons') {
      return { t: 'choose', value: 'hit' };
    }
    if (state.round < 2) return null;
    if (d.kind === 'main' && d.phase === 'hero' && state.stack.length === 0) {
      if (state.players[d.player].usedOncePerTurn?.includes(EMBERSTONE_CACHE_ID)) return null;
      const eligible = unitsOf(state, d.player).filter((u) =>
        canUseEmberstoneCache(engine.scenario, state, u),
      );
      if (eligible.length === 0) return null;
      // Prefer a unit with no sliver yet, then highest points value.
      eligible.sort((a, b) => {
        const sa = state.emberstoneSlivers?.[a.id] ?? 0;
        const sb = state.emberstoneSlivers?.[b.id] ?? 0;
        if ((sa === 0) !== (sb === 0)) return sa === 0 ? -1 : 1;
        return profileOf(engine.scenario, b).points - profileOf(engine.scenario, a).points;
      });
      return { t: 'ability', unit: eligible[0]!.id, abilityId: EMBERSTONE_CACHE_ID };
    }
    if (
      d.kind === 'fightPick' ||
      (d.kind === 'main' && (d.phase === 'shooting' || d.phase === 'combat'))
    ) {
      const unit = unitsOf(state, d.player).find((u) => canUseEmberstoneWeapons(state, u));
      if (unit) {
        return {
          t: 'ability',
          unit: unit.id,
          abilityId: EMBERSTONE_WEAPONS_ID,
          choice: 'hit',
        };
      }
    }
    return null;
  },
};
