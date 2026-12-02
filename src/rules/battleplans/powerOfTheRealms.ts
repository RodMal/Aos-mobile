/**
 * GHB 2026-27 Power of the Realms (Table 2, section 12):
 * - Twist: At the start of the battle the Sun Seekers objective is the primary objective
 *   (`ObjectiveState.primary = true`) and all others are secondary. If you are the underdog,
 *   once per battle round at round start you can use Arcane Charge: pick a Place of Power you
 *   control; draw a straight line from the centre of the primary objective to the Place of Power.
 *   If it crosses any secondary objective's control circle, the first one it crosses becomes
 *   primary and all others secondary. If it crosses none, nothing changes.
 * - Scoring (end of own turn): 3 VP if you control the primary objective; 3 VP if you control
 *   2 or more secondary objectives; 4 VP if you control more objectives than the opponent.
 */
import type { ObjectiveSpec, TerrainFeature } from '../../data/battlefield.js';
import type { ReadonlyPoint } from '../../geom/polygon.js';
import { illegal } from '../../engine/ctx.js';
import { DIST_EPS, opponent, profileOf, unitCentre, unitsOf } from '../../engine/query.js';
import { terrainController } from '../../engine/terrain.js';
import type { GameState, PlayerId, Scenario } from '../../engine/types.js';
import { activeObjectives, isObjectiveRemoved } from '../core/objectives.js';
import { underdog } from '../core/round.js';
import { pushBattleplanChoice } from './choice.js';
import type { BattleplanRules, ScoreLine } from './types.js';

export const ARCANE_CHARGE_KEY = 'arcane-charge';

function objectiveTitle(id: string): string {
  return id
    .split('-')
    .map((w) => (/^\d+$/.test(w) ? w : w[0]!.toUpperCase() + w.slice(1)))
    .join(' ');
}

/**
 * Parameter `t` in `[0, 1]` where the straight line segment `from -> to` first enters the
 * closed circle `(centre, radius)`, or `null` if the segment does not intersect the circle.
 */
function segmentCircleEntry(
  from: ReadonlyPoint,
  to: ReadonlyPoint,
  centre: ReadonlyPoint,
  radius: number,
): number | null {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const fx = from[0] - centre[0];
  const fy = from[1] - centre[1];
  const a = dx * dx + dy * dy;
  const c = fx * fx + fy * fy - radius * radius;
  if (a <= 1e-12) return c <= 0 ? 0 : null;
  const b = 2 * (fx * dx + fy * dy);
  const disc = b * b - 4 * a * c;
  if (disc < -1e-9) return null;
  const sqrtDisc = Math.sqrt(Math.max(0, disc));
  const t1 = (-b - sqrtDisc) / (2 * a);
  const t2 = (-b + sqrtDisc) / (2 * a);
  if (t2 < 0 || t1 > 1) return null;
  return Math.max(0, t1);
}

/** ID of the current primary objective, falling back to the Sun Seekers objective if flags are unset. */
export function primaryObjectiveId(state: GameState, scenario?: Scenario): string | null {
  const flagged = state.objectives.find((o) => !isObjectiveRemoved(state, o.id) && o.primary);
  if (flagged) return flagged.id;
  if (scenario) {
    const sun = activeObjectives(scenario, state).find((o) => o.kind === 'sun-seekers');
    if (sun) return sun.id;
  }
  const byId = state.objectives.find(
    (o) => !isObjectiveRemoved(state, o.id) && o.id.startsWith('sun-seekers'),
  );
  return byId?.id ?? null;
}

/**
 * The first active secondary objective whose control-area circle is crossed by the straight line
 * from the centre of `primary` to the centre of `terrain`, or `null` if none is crossed.
 */
export function firstCrossedSecondary(
  scenario: Scenario,
  state: GameState,
  primary: ObjectiveSpec,
  terrain: TerrainFeature,
): ObjectiveSpec | null {
  const from: ReadonlyPoint = [primary.x, primary.y];
  const to: ReadonlyPoint = [terrain.centre[0], terrain.centre[1]];
  let best: ObjectiveSpec | null = null;
  let bestT = Infinity;
  let bestDist = Infinity;

  for (const o of activeObjectives(scenario, state)) {
    if (o.id === primary.id) continue;
    const t = segmentCircleEntry(from, to, [o.x, o.y], o.radius + DIST_EPS);
    if (t === null) continue;
    const d = Math.hypot(o.x - primary.x, o.y - primary.y);
    if (
      t < bestT - 1e-9 ||
      (Math.abs(t - bestT) <= 1e-9 &&
        (d < bestDist - 1e-9 || (Math.abs(d - bestDist) <= 1e-9 && (!best || o.id < best.id))))
    ) {
      best = o;
      bestT = t;
      bestDist = d;
    }
  }
  return best;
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

export const POWER_OF_THE_REALMS_RULES: BattleplanRules = {
  id: 'power-of-the-realms',
  name: 'Power of the Realms',
  terrainId: 'power-of-the-realms',

  initState(scenario, state) {
    for (const o of state.objectives) {
      const spec = scenario.battlefield.objectives.find((x) => x.id === o.id);
      o.primary = spec?.kind === 'sun-seekers';
    }
  },

  startOfRound(ctx) {
    if (!ctx.s.objectives.some((o) => o.primary !== undefined)) {
      for (const o of ctx.s.objectives) {
        const spec = ctx.scenario.battlefield.objectives.find((x) => x.id === o.id);
        o.primary = spec?.kind === 'sun-seekers';
      }
    }
    const ud = underdog(ctx.s);
    if (ud === null) return;
    const pId = primaryObjectiveId(ctx.s, ctx.scenario);
    const primarySpec = pId
      ? activeObjectives(ctx.scenario, ctx.s).find((o) => o.id === pId)
      : undefined;
    if (!primarySpec) return;

    const places = ctx.scenario.battlefield.terrain.filter(
      (t) => t.traits.includes('placeOfPower') && terrainController(ctx.scenario, ctx.s, t) === ud,
    );
    if (places.length === 0) return;

    pushBattleplanChoice(ctx, {
      battleplanId: 'power-of-the-realms',
      player: ud,
      key: ARCANE_CHARGE_KEY,
      title: 'Arcane Charge',
      prompt: `Primary objective is ${objectiveTitle(primarySpec.id)}. As the underdog, you may pick a Place of Power you control to shift the primary objective to the first secondary objective along the line.`,
      options: places.map((t) => {
        const hit = firstCrossedSecondary(ctx.scenario, ctx.s, primarySpec, t);
        const outcome = hit
          ? `crosses ${objectiveTitle(hit.id)} first`
          : 'crosses no secondary objective';
        return {
          id: t.id,
          label: `${t.name} (${t.id})`,
          detail: `(${t.centre[0]}", ${t.centre[1]}") · ${outcome}`,
        };
      }),
      min: 0,
      max: 1,
    });
  },

  onChoice(ctx, frame, ids) {
    if (frame.key !== ARCANE_CHARGE_KEY) return;
    if (ids.length === 0) {
      ctx.events.push({
        t: 'note',
        text: 'Arcane Charge: declined (primary objective unchanged).',
      });
      return;
    }
    const terrainId = ids[0]!;
    const terrain = ctx.scenario.battlefield.terrain.find((t) => t.id === terrainId);
    if (!terrain || !terrain.traits.includes('placeOfPower')) {
      illegal('Arcane Charge: pick a Place of Power you control.');
    }
    const pId = primaryObjectiveId(ctx.s, ctx.scenario);
    const primarySpec = pId
      ? activeObjectives(ctx.scenario, ctx.s).find((o) => o.id === pId)
      : undefined;
    if (!primarySpec) return;

    const crossed = firstCrossedSecondary(ctx.scenario, ctx.s, primarySpec, terrain);
    if (!crossed) {
      ctx.events.push({
        t: 'note',
        text: `Arcane Charge (${terrain.id}): line from ${objectiveTitle(primarySpec.id)} crosses no secondary objective; primary objective is unchanged.`,
      });
      return;
    }

    for (const o of ctx.s.objectives) {
      o.primary = o.id === crossed.id;
    }
    ctx.events.push({
      t: 'note',
      text: `Arcane Charge (${terrain.id}): ${objectiveTitle(crossed.id)} becomes the primary objective.`,
    });
  },

  endOfTurnScore(state, player, scenario) {
    const opp = opponent(player);
    const pId = primaryObjectiveId(state, scenario);
    const active = state.objectives.filter((o) => !isObjectiveRemoved(state, o.id));
    const primaryHeld = pId !== null && active.some((o) => o.id === pId && o.controller === player);
    const secondaryHeld = active.filter((o) => o.id !== pId && o.controller === player).length;
    const mine = active.filter((o) => o.controller === player).length;
    const theirs = active.filter((o) => o.controller === opp).length;
    const out: ScoreLine[] = [];

    if (primaryHeld) {
      out.push({ vp: 3, reason: 'Controlled the primary objective' });
    }
    if (secondaryHeld >= 2) {
      out.push({
        vp: 3,
        reason: `Controlled 2 or more secondary objectives (${secondaryHeld} held)`,
      });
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
    if (d.kind !== 'battleplanChoice' || d.key !== ARCANE_CHARGE_KEY) return null;
    const opp = opponent(d.player);
    const pId = primaryObjectiveId(state, engine.scenario);
    const primarySpec = pId
      ? activeObjectives(engine.scenario, state).find((o) => o.id === pId)
      : undefined;
    if (!primarySpec) return { t: 'pass' };

    const curCtrl = state.objectives.find((o) => o.id === primarySpec.id)?.controller ?? null;
    // Already control the primary objective — keep it!
    if (curCtrl === d.player) return { t: 'pass' };

    const myDistCur = nearestArmyDistance(engine.scenario, state, d.player, primarySpec);
    let bestId: string | null = null;
    let bestScore = 0;

    for (const opt of d.options) {
      const terrain = engine.scenario.battlefield.terrain.find((t) => t.id === opt.id);
      if (!terrain) continue;
      const next = firstCrossedSecondary(engine.scenario, state, primarySpec, terrain);
      if (!next) continue;

      const nextCtrl = state.objectives.find((o) => o.id === next.id)?.controller ?? null;
      if (nextCtrl === opp) continue;

      let score = 0;
      if (nextCtrl === d.player) {
        score = 3;
      } else {
        const myDistNext = nearestArmyDistance(engine.scenario, state, d.player, next);
        const oppDistNext = nearestArmyDistance(engine.scenario, state, opp, next);
        if (myDistNext < oppDistNext || myDistNext < myDistCur) {
          score = 2 - myDistNext * 0.001;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestId = opt.id;
      }
    }

    return bestId ? { t: 'choose', value: bestId } : { t: 'pass' };
  },
};
