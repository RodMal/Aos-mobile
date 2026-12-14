/**
 * Objective control (GHB 2026-27 Core Rules 32.0). A model contests an objective when its
 * base is within the objective's `radius` of the centre (I1 in docs/RULES-DECISIONS.md),
 * and contests only the nearest one. A player's control score is the sum of the Control
 * characteristic of their contesting models; a higher score takes control, which is kept
 * until the opponent takes it. Ported from aos-webapp `rules/objectives.ts`.
 */
import type { ObjectiveSpec } from '../../data/battlefield.js';
import { footprintGap, type Footprint } from '../../geom/index.js';
import { controlOf, controlScoreBonusOf, controlScoreCap } from '../../engine/abilities/effects.js';
import { DIST_EPS, modelFootprint, profileOf } from '../../engine/query.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { battleplanRules } from '../battleplans/index.js';
import { conduitControlBonus } from '../factions/conduit.js';
import { terrorPenalty } from '../factions/terror.js';

/** Edge-of-base distance from a footprint to a point. */
export function footprintToPoint(fp: Footprint, x: number, y: number): number {
  if (fp.kind === 'circle') return Math.max(0, Math.hypot(fp.cx - x, fp.cy - y) - fp.r);
  return footprintGap(fp, { kind: 'circle', cx: x, cy: y, r: 0 });
}

/** True when `objectiveId` has been removed from the battlefield by a battleplan twist. */
export function isObjectiveRemoved(state: GameState, objectiveId: string): boolean {
  return state.removedObjectives?.includes(objectiveId) ?? false;
}

/** Objectives currently on the battlefield (excluding any removed by a battleplan twist). */
export function activeObjectives(scenario: Scenario, state: GameState): ObjectiveSpec[] {
  const removed = state.removedObjectives;
  if (!removed || removed.length === 0) return scenario.battlefield.objectives;
  return scenario.battlefield.objectives.filter((o) => !removed.includes(o.id));
}

/** The objective model `i` of `unit` contests, or null. Ignores removed objectives when `state` is given. */
export function contestedObjective(
  scenario: Scenario,
  unit: UnitState,
  i: number,
  state?: GameState,
): ObjectiveSpec | null {
  const fp = modelFootprint(scenario, unit, i);
  const objs = state ? activeObjectives(scenario, state) : scenario.battlefield.objectives;
  let best: ObjectiveSpec | null = null;
  let bestDist = Infinity;
  for (const o of objs) {
    const d = footprintToPoint(fp, o.x, o.y);
    if (d <= o.radius + DIST_EPS && d < bestDist) {
      best = o;
      bestDist = d;
    }
  }
  return best;
}

/** Control scores per active objective id: [player 0, player 1]. */
export function controlScores(scenario: Scenario, state: GameState): Map<string, [number, number]> {
  const scores = new Map<string, [number, number]>();
  const active = activeObjectives(scenario, state);
  for (const o of active) scores.set(o.id, [0, 0]);
  const bp = battleplanRules(scenario.battlefield.id);
  for (const id of state.unitOrder) {
    const unit = state.units[id]!;
    if (unit.status !== 'battlefield') continue;
    const profile = profileOf(scenario, unit);
    const control = controlOf(scenario, state, unit);
    if (control <= 0 || profile.isFactionTerrain || profile.isManifestation) continue;
    const contestingObjectives = new Set<string>();
    const contributed = new Map<string, number>();
    // Agonising Spasms: what the unit adds to each objective, capped once it is all counted.
    const cap = controlScoreCap(state, unit, scenario);
    const before = cap < Infinity ? active.map((o) => scores.get(o.id)![unit.owner]) : [];
    unit.models.forEach((m, i) => {
      if (!m.alive) return;
      const o = contestedObjective(scenario, unit, i, state);
      if (o) {
        contestingObjectives.add(o.id);
        scores.get(o.id)![unit.owner] += control;
        contributed.set(o.id, (contributed.get(o.id) ?? 0) + control);
      }
    });
    // Terror: taken off the unit's control score for each objective it contests, never below 0.
    const terror = contestingObjectives.size > 0 ? terrorPenalty(scenario, state, unit) : 0;
    if (terror > 0) {
      for (const [objId, own] of contributed)
        scores.get(objId)![unit.owner] -= Math.min(terror, own);
    }
    // Celestial Conduit and ability bonuses (Twin-tailed Comet): added to the unit's control score, once for each objective it contests.
    const conduit =
      contestingObjectives.size > 0
        ? conduitControlBonus(scenario, state, unit) + controlScoreBonusOf(scenario, state, unit)
        : 0;
    if (conduit > 0) {
      for (const objId of contestingObjectives) scores.get(objId)![unit.owner] += conduit;
    }
    if (bp.controlBonus && contestingObjectives.size > 0) {
      for (const objId of contestingObjectives) {
        const obj = active.find((o) => o.id === objId)!;
        const bonus = bp.controlBonus(scenario, state, unit, obj);
        if (bonus > 0) {
          scores.get(objId)![unit.owner] += bonus;
        }
      }
    }
    if (cap < Infinity) {
      active.forEach((o, i) => {
        const score = scores.get(o.id)!;
        score[unit.owner] = Math.min(score[unit.owner], before[i]! + cap);
      });
    }
  }
  return scores;
}

/** Objectives whose controller changes now, with the new controller. Does not mutate. */
export function resolveControl(
  scenario: Scenario,
  state: GameState,
): { id: string; controller: PlayerId | null }[] {
  const scores = controlScores(scenario, state);
  const changes: { id: string; controller: PlayerId | null }[] = [];
  for (const o of state.objectives) {
    if (isObjectiveRemoved(state, o.id)) {
      if (o.controller !== null) changes.push({ id: o.id, controller: null });
      continue;
    }
    const [a, b] = scores.get(o.id) ?? [0, 0];
    const next: PlayerId | null = a > b ? 0 : b > a ? 1 : o.controller;
    if (next !== o.controller) changes.push({ id: o.id, controller: next });
  }
  return changes;
}

export function controlledCount(state: GameState, player: PlayerId): number {
  return state.objectives.filter((o) => !isObjectiveRemoved(state, o.id) && o.controller === player)
    .length;
}

/**
 * Living non-manifestation, non-faction-terrain units on the battlefield that have at least one
 * model contesting `objectiveId` (ignoring removed objectives).
 */
export function unitsContestingObjective(
  scenario: Scenario,
  state: GameState,
  objectiveId: string,
): UnitState[] {
  if (isObjectiveRemoved(state, objectiveId)) return [];
  const out: UnitState[] = [];
  for (const id of state.unitOrder) {
    const unit = state.units[id]!;
    if (unit.status !== 'battlefield' || unit.isManifestation) continue;
    const profile = profileOf(scenario, unit);
    if (profile.isFactionTerrain || profile.isManifestation) continue;
    const contests = unit.models.some(
      (m, i) => m.alive && contestedObjective(scenario, unit, i, state)?.id === objectiveId,
    );
    if (contests) out.push(unit);
  }
  return out;
}
