/**
 * GHB 2026-27 Warped Ruins (Table 2, section 7):
 * - Setup rule (owner, 2026-12-02): each FACTION terrain feature must be set up within 12" of at
 *   least one non-Faction-Terrain feature, edge to edge (`placementViolations` below).
 * - Twist (mandatory for the underdog, once per battle round at round start): Spreading Warpfire.
 *   If no feature is flaming, pick any non-Faction-Terrain feature; otherwise pick a
 *   non-Faction-Terrain feature that is not flaming and is within 12" of a flaming one.
 *   The target becomes flaming for the rest of the battle; then every unit (friendly and enemy)
 *   within 6" of any flaming feature suffers D3 mortal damage (each unit once, not once per
 *   feature).
 * - Scoring (end of own turn): 3 VP for 1+ objective; 3 VP for controlling any pair of
 *   objectives of the same kind (owner, 2026-12-01); 4 VP for more objectives than the opponent.
 */
import { WARPED_RUINS_TERRAIN_GAP, type TerrainFeature } from '../../data/battlefield.js';
import { footprintDistanceToPolygon } from '../../geom/index.js';
import { polygonDistance } from '../../geom/polygon.js';
import { illegal, rollD3 } from '../../engine/ctx.js';
import { inflictMortalDamage } from '../../engine/damage.js';
import { aliveIndices, DIST_EPS, modelFootprint, opponent, profileOf } from '../../engine/query.js';
import { unitWithinTerrain } from '../../engine/terrain.js';
import type { GameState, Scenario, UnitState, Violation } from '../../engine/types.js';
import { controlledCount } from '../core/objectives.js';
import { underdog } from '../core/round.js';
import { controlsSameKindPair } from './cavernsOfSlaughter.js';
import { pushBattleplanChoice } from './choice.js';
import type { BattleplanRules, ScoreLine } from './types.js';

export const SPREADING_WARPFIRE_KEY = 'spreading-warpfire';
export const WARPFIRE_SPREAD_RANGE = WARPED_RUINS_TERRAIN_GAP;
export const WARPFIRE_DAMAGE_RANGE = 6;

/** Non-Faction-Terrain features that are currently flaming. */
export function flamingFeatures(scenario: Scenario, state: GameState): TerrainFeature[] {
  const ids = state.flamingTerrain ?? [];
  if (ids.length === 0) return [];
  return scenario.battlefield.terrain.filter((t) => ids.includes(t.id));
}

/**
 * Non-Faction-Terrain features eligible to be picked by Spreading Warpfire:
 * - If no feature is flaming: every non-Faction-Terrain feature.
 * - Otherwise: every non-flaming non-Faction-Terrain feature within 12" of a flaming feature.
 */
export function eligibleWarpfireFeatures(scenario: Scenario, state: GameState): TerrainFeature[] {
  const flaming = flamingFeatures(scenario, state);
  if (flaming.length === 0) return [...scenario.battlefield.terrain];
  const flamingIds = new Set(flaming.map((f) => f.id));
  return scenario.battlefield.terrain.filter(
    (t) =>
      !flamingIds.has(t.id) &&
      flaming.some(
        (f) => polygonDistance(t.polygon, f.polygon) <= WARPFIRE_SPREAD_RANGE + DIST_EPS,
      ),
  );
}

/** Living non-faction-terrain units on the battlefield within 6" of at least one feature in `features`. */
function unitsInWarpfire(
  scenario: Scenario,
  state: GameState,
  features: readonly TerrainFeature[],
): UnitState[] {
  if (features.length === 0) return [];
  const out: UnitState[] = [];
  for (const id of state.unitOrder) {
    const u = state.units[id]!;
    if (u.status !== 'battlefield') continue;
    if (profileOf(scenario, u).isFactionTerrain) continue;
    if (aliveIndices(u).length === 0) continue;
    if (features.some((f) => unitWithinTerrain(scenario, u, f, WARPFIRE_DAMAGE_RANGE, false))) {
      out.push(u);
    }
  }
  return out;
}

export const WARPED_RUINS_RULES: BattleplanRules = {
  id: 'warped-ruins',
  name: 'Warped Ruins',
  terrainId: 'warped-ruins',

  initState(_scenario, state) {
    state.flamingTerrain = [];
  },

  placementViolations(scenario, _state, unit, placement, isSetUp): Violation[] {
    if (!isSetUp || !profileOf(scenario, unit).isFactionTerrain) return [];
    const { terrain } = scenario.battlefield;
    if (terrain.length === 0) return [];
    const bad = placement.models
      .filter((m) => {
        const fp = modelFootprint(scenario, unit, m.i, m);
        return !terrain.some(
          (t) => footprintDistanceToPolygon(fp, t.polygon) <= WARPED_RUINS_TERRAIN_GAP + DIST_EPS,
        );
      })
      .map((m) => m.i);
    if (bad.length === 0) return [];
    return [
      {
        code: 'BLOCKED',
        message: `Faction terrain must be set up within ${WARPED_RUINS_TERRAIN_GAP}" of a non-faction terrain feature.`,
        models: bad.sort((a, b) => a - b),
      },
    ];
  },

  startOfRound(ctx) {
    const ud = underdog(ctx.s);
    if (ud === null) return;
    const eligible = eligibleWarpfireFeatures(ctx.scenario, ctx.s);
    if (eligible.length === 0) return;
    const opp = opponent(ud);

    pushBattleplanChoice(ctx, {
      battleplanId: 'warped-ruins',
      player: ud,
      key: SPREADING_WARPFIRE_KEY,
      title: 'Spreading Warpfire',
      prompt:
        'As the underdog, you must pick a terrain feature to become flaming. Every unit within 6" of any flaming feature suffers D3 mortal damage (once per unit).',
      options: eligible.map((t) => {
        const hit = unitsInWarpfire(ctx.scenario, ctx.s, [t]);
        const own = hit.filter((u) => u.owner === ud).length;
        const foe = hit.filter((u) => u.owner === opp).length;
        return {
          id: t.id,
          label: `${t.name} (${t.id})`,
          detail: `(${t.centre[0]}", ${t.centre[1]}") · ${own} friendly, ${foe} enemy within 6"`,
        };
      }),
      min: 1,
      max: 1,
    });
  },

  onChoice(ctx, frame, ids) {
    if (frame.key !== SPREADING_WARPFIRE_KEY) return;
    const pickedId = ids[0] ?? '';
    const eligible = eligibleWarpfireFeatures(ctx.scenario, ctx.s);
    const chosen = eligible.find((t) => t.id === pickedId);
    if (!chosen) {
      illegal('Spreading Warpfire: pick an eligible non-flaming terrain feature.');
    }

    ctx.s.flamingTerrain = [...(ctx.s.flamingTerrain ?? []), chosen.id];
    const allFlaming = flamingFeatures(ctx.scenario, ctx.s);
    const victims = unitsInWarpfire(ctx.scenario, ctx.s, allFlaming);

    ctx.events.push({
      t: 'note',
      text: `Spreading Warpfire: ${chosen.name} (${chosen.id}) becomes flaming; ${victims.length} unit(s) within 6" of a flaming feature suffer D3 mortal damage.`,
    });

    for (const unit of victims) {
      if (unit.status !== 'battlefield') continue;
      const dmg = rollD3(ctx, frame.player, `Spreading Warpfire (${unit.name})`);
      inflictMortalDamage(ctx, unit, dmg, 'Spreading Warpfire');
    }
  },

  endOfTurnScore(state, player, scenario) {
    const opp = opponent(player);
    const mine = controlledCount(state, player);
    const theirs = controlledCount(state, opp);
    const out: ScoreLine[] = [];
    const held = `${mine} held`;
    if (mine >= 1) out.push({ vp: 3, reason: `Controlled at least 1 objective (${held})` });
    if (controlsSameKindPair(state, player, scenario)) {
      out.push({ vp: 3, reason: 'Controlled a pair of objectives of the same kind' });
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
    if (d.kind !== 'battleplanChoice' || d.key !== SPREADING_WARPFIRE_KEY) return null;
    const { scenario } = engine;
    const opp = opponent(d.player);
    const existing = flamingFeatures(scenario, state);
    const alreadyBurning = new Set(unitsInWarpfire(scenario, state, existing).map((u) => u.id));

    let bestId = d.options[0]?.id ?? null;
    let bestScore = -Infinity;

    for (const opt of d.options) {
      const feature = scenario.battlefield.terrain.find((t) => t.id === opt.id);
      if (!feature) continue;
      const near = unitsInWarpfire(scenario, state, [feature]);
      let newlyFoe = 0;
      let newlyOwn = 0;
      let newlyFoePts = 0;
      let newlyOwnPts = 0;
      let totalFoe = 0;
      let totalOwn = 0;
      for (const u of near) {
        const pts = profileOf(scenario, u).points;
        if (u.owner === opp) {
          totalFoe++;
          if (!alreadyBurning.has(u.id)) {
            newlyFoe++;
            newlyFoePts += pts;
          }
        } else if (u.owner === d.player) {
          totalOwn++;
          if (!alreadyBurning.has(u.id)) {
            newlyOwn++;
            newlyOwnPts += pts;
          }
        }
      }
      const score =
        (newlyFoe - newlyOwn) * 100_000 +
        (newlyFoePts - newlyOwnPts) * 10 +
        (totalFoe - totalOwn) * 100;
      if (score > bestScore || (score === bestScore && bestId !== null && opt.id < bestId)) {
        bestScore = score;
        bestId = opt.id;
      }
    }

    return bestId ? { t: 'choose', value: bestId } : null;
  },
};
