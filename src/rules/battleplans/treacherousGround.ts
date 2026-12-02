/**
 * GHB 2026-27 Treacherous Ground (Table 2, section 10):
 * - Twist: At the start of the battle all objectives are stable (`ObjectiveState.stable = true`).
 *   - Tread Carefully (both players, mandatory, start of battle round 1): pick an objective
 *     within friendly territory; it becomes unstable.
 *   - Violent Tremor (underdog only, from battle round 2 at round start): optionally pick a pair
 *     of objectives where one is stable and the other is unstable; swap their stability.
 * - Scoring (end of own turn): standard 3 / 3 / 4, counting only stable objectives for 1+, 2+
 *   and more than the opponent.
 */
import type { ObjectiveSpec } from '../../data/battlefield.js';
import { pointInPolygon } from '../../geom/polygon.js';
import { illegal } from '../../engine/ctx.js';
import { opponent, profileOf, unitCentre, unitsOf } from '../../engine/query.js';
import type { GameState, PlayerId, Scenario } from '../../engine/types.js';
import { friendlyTerritories } from '../core/battleTactics.js';
import { activeObjectives, isObjectiveRemoved } from '../core/objectives.js';
import { underdog } from '../core/round.js';
import { pushBattleplanChoice } from './choice.js';
import type { BattleplanRules, ScoreLine } from './types.js';

export const TREAD_CAREFULLY_KEY = 'tread-carefully';
export const VIOLENT_TREMOR_KEY = 'violent-tremor';

function objectiveTitle(id: string): string {
  return id
    .split('-')
    .map((w) => (/^\d+$/.test(w) ? w : w[0]!.toUpperCase() + w.slice(1)))
    .join(' ');
}

/** True when `objectiveId` is stable (defaults to true if unset). */
export function isObjectiveStable(state: GameState, objectiveId: string): boolean {
  const entry = state.objectives.find((o) => o.id === objectiveId);
  return entry?.stable ?? true;
}

function nearestArmyDistance(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  obj: ObjectiveSpec,
): number {
  let best = 60;
  for (const u of unitsOf(state, player)) {
    if (u.status !== 'battlefield' || u.isManifestation) continue;
    if (profileOf(scenario, u).isFactionTerrain) continue;
    const c = unitCentre(u);
    const d = Math.hypot(obj.x - c.x, obj.y - c.y);
    if (d < best) best = d;
  }
  return best;
}

export const TREACHEROUS_GROUND_RULES: BattleplanRules = {
  id: 'treacherous-ground',
  name: 'Treacherous Ground',
  terrainId: 'treacherous-ground',

  initState(_scenario, state) {
    for (const o of state.objectives) {
      o.stable = true;
    }
  },

  startOfRound(ctx) {
    for (const o of ctx.s.objectives) {
      if (o.stable === undefined) o.stable = true;
    }
    const active = activeObjectives(ctx.scenario, ctx.s);
    if (active.length === 0) return;

    if (ctx.s.round === 1) {
      // Stack is LIFO: push second player first so the first player answers first.
      for (const p of [opponent(ctx.s.firstPlayer), ctx.s.firstPlayer] as PlayerId[]) {
        const ownPolys = friendlyTerritories(ctx.scenario, p);
        const ownObjs = active.filter((o) =>
          ownPolys.some((poly) => pointInPolygon([o.x, o.y], poly)),
        );
        if (ownObjs.length === 0) continue;
        pushBattleplanChoice(ctx, {
          battleplanId: 'treacherous-ground',
          player: p,
          key: TREAD_CAREFULLY_KEY,
          title: 'Tread Carefully',
          prompt:
            'You must pick an objective within your territory. That objective becomes unstable and will not score VP while unstable.',
          options: ownObjs.map((o) => ({
            id: o.id,
            label: objectiveTitle(o.id),
            detail: `(${o.x}", ${o.y}") · currently stable`,
          })),
          min: 1,
          max: 1,
        });
      }
      return;
    }

    const ud = underdog(ctx.s);
    if (ud === null) return;
    const hasStable = active.some((o) => isObjectiveStable(ctx.s, o.id));
    const hasUnstable = active.some((o) => !isObjectiveStable(ctx.s, o.id));
    if (!hasStable || !hasUnstable) return;

    pushBattleplanChoice(ctx, {
      battleplanId: 'treacherous-ground',
      player: ud,
      key: VIOLENT_TREMOR_KEY,
      title: 'Violent Tremor',
      prompt:
        'As the underdog, you may pick one stable objective and one unstable objective to swap their stability.',
      options: active.map((o) => {
        const stable = isObjectiveStable(ctx.s, o.id);
        const ctrl = ctx.s.objectives.find((x) => x.id === o.id)?.controller ?? null;
        const heldBy =
          ctrl === null
            ? 'uncontrolled'
            : ctrl === ud
              ? 'controlled by you'
              : 'controlled by opponent';
        return {
          id: o.id,
          label: objectiveTitle(o.id),
          detail: `${stable ? 'Stable' : 'Unstable'} · (${o.x}", ${o.y}") · ${heldBy}`,
        };
      }),
      min: 0,
      max: 2,
    });
  },

  onChoice(ctx, frame, ids) {
    if (frame.key === TREAD_CAREFULLY_KEY) {
      const objId = ids[0];
      if (!objId) return;
      const entry = ctx.s.objectives.find((o) => o.id === objId);
      if (entry) entry.stable = false;
      ctx.events.push({
        t: 'note',
        text: `Tread Carefully: Player ${frame.player + 1} makes ${objectiveTitle(objId)} unstable.`,
      });
      return;
    }

    if (frame.key === VIOLENT_TREMOR_KEY) {
      if (ids.length === 0) {
        ctx.events.push({
          t: 'note',
          text: 'Violent Tremor: declined (no stability changed).',
        });
        return;
      }
      if (ids.length !== 2) {
        illegal(
          'Violent Tremor: pick exactly one stable objective and one unstable objective, or pass.',
        );
      }
      const a = ctx.s.objectives.find((o) => o.id === ids[0]);
      const b = ctx.s.objectives.find((o) => o.id === ids[1]);
      if (!a || !b) illegal('Violent Tremor: unknown objective.');
      const aStable = isObjectiveStable(ctx.s, a.id);
      const bStable = isObjectiveStable(ctx.s, b.id);
      if (aStable === bStable) {
        illegal('Violent Tremor: pick one stable objective and one unstable objective.');
      }
      a.stable = !aStable;
      b.stable = !bStable;
      const nowUnstable = aStable ? a.id : b.id;
      const nowStable = aStable ? b.id : a.id;
      ctx.events.push({
        t: 'note',
        text: `Violent Tremor: ${objectiveTitle(nowUnstable)} becomes unstable and ${objectiveTitle(nowStable)} becomes stable.`,
      });
    }
  },

  endOfTurnScore(state, player) {
    const opp = opponent(player);
    let mine = 0;
    let theirs = 0;
    for (const o of state.objectives) {
      if (isObjectiveRemoved(state, o.id) || !isObjectiveStable(state, o.id)) continue;
      if (o.controller === player) mine++;
      else if (o.controller === opp) theirs++;
    }
    const out: ScoreLine[] = [];
    const held = `${mine} held`;
    if (mine >= 1) out.push({ vp: 3, reason: `Controlled at least 1 stable objective (${held})` });
    if (mine >= 2) out.push({ vp: 3, reason: `Controlled 2 or more stable objectives (${held})` });
    if (mine > theirs) {
      out.push({
        vp: 4,
        reason: `Controlled more stable objectives than the opponent (${mine} to ${theirs})`,
      });
    }
    return out;
  },

  npcAction(engine, state, d) {
    if (d.kind !== 'battleplanChoice') return null;
    const opp = opponent(d.player);

    if (d.key === TREAD_CAREFULLY_KEY) {
      // Pick the friendly-territory objective the NPC is least likely to hold
      // (farthest from friendly army relative to enemy army).
      const candidates = d.options
        .map((opt) => engine.scenario.battlefield.objectives.find((o) => o.id === opt.id))
        .filter((o): o is ObjectiveSpec => o !== undefined);
      if (candidates.length === 0) return null;
      candidates.sort((a, b) => {
        const ownA = nearestArmyDistance(engine.scenario, state, d.player, a);
        const oppA = nearestArmyDistance(engine.scenario, state, opp, a);
        const ownB = nearestArmyDistance(engine.scenario, state, d.player, b);
        const oppB = nearestArmyDistance(engine.scenario, state, opp, b);
        const scoreA = ownA - oppA;
        const scoreB = ownB - oppB;
        if (Math.abs(scoreB - scoreA) > 1e-6) return scoreB - scoreA;
        if (Math.abs(ownB - ownA) > 1e-6) return ownB - ownA;
        return a.id < b.id ? -1 : 1;
      });
      return { t: 'choose', value: candidates[0]!.id };
    }

    if (d.key === VIOLENT_TREMOR_KEY) {
      const stableIds = d.options.map((o) => o.id).filter((id) => isObjectiveStable(state, id));
      const unstableIds = d.options.map((o) => o.id).filter((id) => !isObjectiveStable(state, id));
      if (stableIds.length === 0 || unstableIds.length === 0) return { t: 'pass' };

      const ctrlOf = (id: string): PlayerId | null =>
        state.objectives.find((o) => o.id === id)?.controller ?? null;

      let bestPair: [string, string] | null = null;
      let bestGain = 0;
      for (const sId of stableIds) {
        const sCtrl = ctrlOf(sId);
        // Making sId unstable: +2 if opponent holds it, -2 if we hold it, 0 if uncontrolled.
        const sGain = sCtrl === opp ? 2 : sCtrl === d.player ? -2 : 0;
        for (const uId of unstableIds) {
          const uCtrl = ctrlOf(uId);
          // Making uId stable: +2 if we hold it, -2 if opponent holds it, 0 if uncontrolled.
          const uGain = uCtrl === d.player ? 2 : uCtrl === opp ? -2 : 0;
          const total = sGain + uGain;
          if (total > bestGain) {
            bestGain = total;
            bestPair = [sId, uId];
          }
        }
      }
      return bestPair ? { t: 'choose', value: `${bestPair[0]},${bestPair[1]}` } : { t: 'pass' };
    }

    return null;
  },
};
