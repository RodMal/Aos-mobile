/**
 * Objective control (GHB 2026-27 Core Rules 32.0). A model contests an objective when its
 * base is within the objective's `radius` of the centre (I1 in docs/RULES-DECISIONS.md),
 * and contests only the nearest one. A player's control score is the sum of the Control
 * characteristic of their contesting models; a higher score takes control, which is kept
 * until the opponent takes it. Ported from aos-webapp `rules/objectives.ts`.
 */
import type { ObjectiveSpec } from '../../data/battlefield.js';
import { footprintGap, type Footprint } from '../../geom/index.js';
import {
  contestingBarred,
  controlOf,
  controlScoreBonusOf,
  controlScoreCap,
  getAbility,
} from '../../engine/abilities/effects.js';
import { DIST_EPS, modelFootprint, profileOf } from '../../engine/query.js';
import type { GameState, PlayerId, Scenario, UnitState } from '../../engine/types.js';
import { battleplanRules } from '../battleplans/index.js';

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
  if (state && contestingBarred(scenario, state, unit)) return null;
  return objectiveContestedAt(scenario, state, modelFootprint(scenario, unit, i));
}

/** The objective a model whose base is `fp` contests, or null. */
export function objectiveContestedAt(
  scenario: Scenario,
  state: GameState | undefined,
  fp: Footprint,
): ObjectiveSpec | null {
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

/** The objectives each unit counts as contesting because of an effect (Will of the Slann). */
function contestProxies(scenario: Scenario, state: GameState): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const eff of state.effects ?? []) {
    const def = getAbility(eff.id);
    if (!def?.effectContestProxies) continue;
    for (const { objective, unit } of def.effectContestProxies(eff, scenario, state)) {
      out.set(unit, [...(out.get(unit) ?? []), objective]);
    }
  }
  return out;
}

/** Control scores per active objective id: [player 0, player 1]. */
export function controlScores(scenario: Scenario, state: GameState): Map<string, [number, number]> {
  const scores = new Map<string, [number, number]>();
  const active = activeObjectives(scenario, state);
  for (const o of active) scores.set(o.id, [0, 0]);
  const bp = battleplanRules(scenario.battlefield.id);
  const proxies = contestProxies(scenario, state);
  for (const id of state.unitOrder) {
    const unit = state.units[id]!;
    if (unit.status !== 'battlefield') continue;
    const profile = profileOf(scenario, unit);
    const control = controlOf(scenario, state, unit);
    if (control <= 0 || profile.isFactionTerrain || profile.isManifestation) continue;
    const contestingObjectives = new Set<string>();
    // What the unit's models add to each objective, for a negative bonus (Feast Upon Their Bones).
    const ownScore = new Map<string, number>();
    // Agonising Spasms: what the unit adds to each objective, capped once it is all counted.
    const cap = controlScoreCap(state, unit, scenario);
    const before = cap < Infinity ? active.map((o) => scores.get(o.id)![unit.owner]) : [];
    unit.models.forEach((m, i) => {
      if (!m.alive) return;
      const o = contestedObjective(scenario, unit, i, state);
      if (o) {
        contestingObjectives.add(o.id);
        scores.get(o.id)![unit.owner] += control;
        ownScore.set(o.id, (ownScore.get(o.id) ?? 0) + control);
      }
    });
    // Will of the Slann: the unit also counts as contesting these objectives, with all its models.
    for (const objId of proxies.get(unit.id) ?? []) {
      if (contestingObjectives.has(objId) || !scores.has(objId)) continue;
      const add = control * unit.models.filter((m) => m.alive).length;
      contestingObjectives.add(objId);
      scores.get(objId)![unit.owner] += add;
      ownScore.set(objId, add);
    }
    // Ability bonuses (Twin-tailed Comet): added to the unit's control score, once for each
    // objective it contests.
    const extra = contestingObjectives.size > 0 ? controlScoreBonusOf(scenario, state, unit) : 0;
    if (extra > 0) {
      for (const objId of contestingObjectives) scores.get(objId)![unit.owner] += extra;
    } else if (extra < 0) {
      // A unit's control score on an objective is never below 0.
      for (const objId of contestingObjectives) {
        scores.get(objId)![unit.owner] -= Math.min(ownScore.get(objId) ?? 0, -extra);
      }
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
