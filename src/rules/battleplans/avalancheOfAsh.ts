/**
 * GHB 2026-27 Avalanche of Ash (Table 1, section 3):
 * - Twist (mandatory for the underdog, once per battle round at round start): Collapsing Pass.
 *   Every objective on the battlefield is a target; pick one as the focus and choose +3 or -3.
 *   Roll 1D6 per target, +1 per friendly or enemy unit contesting it, +/-3 for the focus; any
 *   target with total 8+ is removed from the battlefield for the rest of the game.
 * - Scoring (end of own turn): 3 VP for 1+ objective; 3 VP for 2+; 4 VP for more than opponent;
 *   3 VP if at most 1 objective remains and you control a non-Faction-Terrain feature within
 *   enemy territory (any part within enemy territory counts; owner, 2026-12-01); 7 VP if no
 *   objectives remain and you control more non-Faction-Terrain features than the opponent.
 */
import type { TerrainFeature } from '../../data/battlefield.js';
import {
  distancePointToSegment,
  pointInPolygon,
  polygonsOverlap,
  type Polygon,
  type ReadonlyPoint,
} from '../../geom/polygon.js';
import { d6, illegal } from '../../engine/ctx.js';
import { opponent } from '../../engine/query.js';
import { terrainController } from '../../engine/terrain.js';
import type { PlayerId, Scenario } from '../../engine/types.js';
import { enemyTerritories } from '../core/battleTactics.js';
import {
  activeObjectives,
  controlledCount,
  isObjectiveRemoved,
  unitsContestingObjective,
} from '../core/objectives.js';
import { underdog } from '../core/round.js';
import { pushBattleplanChoice } from './choice.js';
import type { BattleplanRules, ScoreLine } from './types.js';

export const COLLAPSING_PASS_KEY = 'collapsing-pass';

function objectiveTitle(id: string): string {
  return id
    .split('-')
    .map((w) => (/^\d+$/.test(w) ? w : w[0]!.toUpperCase() + w.slice(1)))
    .join(' ');
}

function pointDistanceToPolygon(pt: ReadonlyPoint, poly: Polygon): number {
  if (pointInPolygon(pt, poly)) return 0;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    best = Math.min(best, distancePointToSegment(pt, a, b));
  }
  return best;
}

function polygonCentroid(poly: Polygon): ReadonlyPoint {
  const n = poly.length || 1;
  return [poly.reduce((s, p) => s + p[0], 0) / n, poly.reduce((s, p) => s + p[1], 0) / n];
}

/**
 * True when any part of `terrain` lies within `player`'s enemy territory
 * (owner ruling, 2026-12-01: any part within enemy territory counts, not just its centre).
 */
export function terrainInEnemyTerritory(
  scenario: Scenario,
  player: PlayerId,
  terrain: TerrainFeature,
): boolean {
  return enemyTerritories(scenario, player).some((poly) => polygonsOverlap(terrain.polygon, poly));
}

export const AVALANCHE_OF_ASH_RULES: BattleplanRules = {
  id: 'avalanche-of-ash',
  name: 'Avalanche of Ash',
  terrainId: 'avalanche-of-ash',

  startOfRound(ctx) {
    const ud = underdog(ctx.s);
    if (ud === null) return;
    const candidates = activeObjectives(ctx.scenario, ctx.s);
    if (candidates.length === 0) return;

    const options = candidates.flatMap((o) => {
      const ctrl = ctx.s.objectives.find((x) => x.id === o.id)?.controller ?? null;
      const heldBy =
        ctrl === null
          ? 'uncontrolled'
          : ctrl === ud
            ? 'controlled by you'
            : 'controlled by opponent';
      const count = unitsContestingObjective(ctx.scenario, ctx.s, o.id).length;
      const info = `(${o.x}", ${o.y}") · ${count} contesting · ${heldBy}`;
      return [
        {
          id: `${o.id}:+3`,
          label: `${objectiveTitle(o.id)} (+3)`,
          detail: `${info} — add 3 to its collapse roll`,
        },
        {
          id: `${o.id}:-3`,
          label: `${objectiveTitle(o.id)} (-3)`,
          detail: `${info} — subtract 3 from its collapse roll`,
        },
      ];
    });

    pushBattleplanChoice(ctx, {
      battleplanId: 'avalanche-of-ash',
      player: ud,
      key: COLLAPSING_PASS_KEY,
      title: 'Collapsing Pass',
      prompt:
        'As the underdog, you must use Collapsing Pass. Pick one focus objective and whether to add 3 or subtract 3 from its roll (each objective rolls 1D6 + 1 per contesting unit; 8+ removes it).',
      options,
      min: 1,
      max: 1,
    });
  },

  onChoice(ctx, frame, ids) {
    if (frame.key !== COLLAPSING_PASS_KEY) return;
    const raw = ids[0] ?? '';
    const sep = raw.lastIndexOf(':');
    const focusId = sep >= 0 ? raw.slice(0, sep) : '';
    const modStr = sep >= 0 ? raw.slice(sep + 1) : '';
    if (modStr !== '+3' && modStr !== '-3') {
      illegal('Collapsing Pass: pick a focus objective with +3 or -3.');
    }
    const focusMod = modStr === '+3' ? 3 : -3;
    const targets = [...activeObjectives(ctx.scenario, ctx.s)];

    for (const o of targets) {
      const roll = d6(ctx);
      const contesting = unitsContestingObjective(ctx.scenario, ctx.s, o.id).length;
      const mod = o.id === focusId ? focusMod : 0;
      const total = roll + contesting + mod;
      ctx.events.push({
        t: 'roll',
        player: frame.player,
        label: `Collapsing Pass (${objectiveTitle(o.id)})`,
        dice: [roll],
      });
      const modText = mod === 3 ? ' + 3 (focus)' : mod === -3 ? ' - 3 (focus)' : '';
      if (total >= 8) {
        if (!ctx.s.removedObjectives?.includes(o.id)) {
          ctx.s.removedObjectives = [...(ctx.s.removedObjectives ?? []), o.id];
        }
        const entry = ctx.s.objectives.find((x) => x.id === o.id);
        if (entry) entry.controller = null;
        ctx.events.push({
          t: 'note',
          text: `Collapsing Pass: ${objectiveTitle(o.id)} rolls ${roll} + ${contesting} contesting${modText} = ${total} (8+): removed from the battlefield.`,
        });
      } else {
        ctx.events.push({
          t: 'note',
          text: `Collapsing Pass: ${objectiveTitle(o.id)} rolls ${roll} + ${contesting} contesting${modText} = ${total} (remains).`,
        });
      }
    }
  },

  endOfTurnScore(state, player, scenario) {
    const opp = opponent(player);
    const mine = controlledCount(state, player);
    const theirs = controlledCount(state, opp);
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

    const remaining = state.objectives.filter((o) => !isObjectiveRemoved(state, o.id)).length;
    if (scenario && remaining <= 1) {
      const hasEnemyTerrain = scenario.battlefield.terrain.some(
        (t) =>
          terrainController(scenario, state, t) === player &&
          terrainInEnemyTerritory(scenario, player, t),
      );
      if (hasEnemyTerrain) {
        out.push({
          vp: 3,
          reason: 'Controlled a terrain feature within enemy territory',
        });
      }
    }
    if (scenario && remaining === 0) {
      let myTerrain = 0;
      let theirTerrain = 0;
      for (const t of scenario.battlefield.terrain) {
        const ctrl = terrainController(scenario, state, t);
        if (ctrl === player) myTerrain++;
        else if (ctrl === opp) theirTerrain++;
      }
      if (myTerrain > theirTerrain) {
        out.push({
          vp: 7,
          reason: `Controlled more terrain features than the opponent (${myTerrain} to ${theirTerrain})`,
        });
      }
    }
    return out;
  },

  npcAction(engine, state, d) {
    if (d.kind !== 'battleplanChoice' || d.key !== COLLAPSING_PASS_KEY) return null;
    const opp = opponent(d.player);
    const active = activeObjectives(engine.scenario, state);
    if (active.length === 0) return null;

    const enemyPolys = enemyTerritories(engine.scenario, d.player);
    const distToEnemy = (x: number, y: number): [number, number] => {
      const pt: ReadonlyPoint = [x, y];
      let edgeDist = Infinity;
      let centroidDist = Infinity;
      for (const poly of enemyPolys) {
        edgeDist = Math.min(edgeDist, pointDistanceToPolygon(pt, poly));
        const c = polygonCentroid(poly);
        centroidDist = Math.min(centroidDist, Math.hypot(x - c[0], y - c[1]));
      }
      return [edgeDist, centroidDist];
    };

    const stats = active.map((o) => {
      const ctrl = state.objectives.find((x) => x.id === o.id)?.controller ?? null;
      const contesting = unitsContestingObjective(engine.scenario, state, o.id);
      const ownUnits = contesting.filter((u) => u.owner === d.player).length;
      const oppUnits = contesting.filter((u) => u.owner === opp).length;
      const [edgeDist, centroidDist] = distToEnemy(o.x, o.y);
      return { o, ctrl, total: contesting.length, ownUnits, oppUnits, edgeDist, centroidDist };
    });

    // 1. Prefer removing an opponent-controlled objective (most contesting units, then closest to enemy territory).
    const oppHeld = stats.filter((s) => s.ctrl === opp);
    if (oppHeld.length > 0) {
      oppHeld.sort(
        (a, b) =>
          b.total - a.total ||
          a.edgeDist - b.edgeDist ||
          a.centroidDist - b.centroidDist ||
          (a.o.id < b.o.id ? -1 : 1),
      );
      return { t: 'choose', value: `${oppHeld[0]!.o.id}:+3` };
    }

    // 2. Protect an NPC-controlled objective that is at risk of collapsing (2+ contesting units -> 6 + 2 = 8).
    const ownAtRisk = stats.filter((s) => s.ctrl === d.player && s.total >= 2);
    if (ownAtRisk.length > 0) {
      ownAtRisk.sort((a, b) => b.total - a.total || (a.o.id < b.o.id ? -1 : 1));
      return { t: 'choose', value: `${ownAtRisk[0]!.o.id}:-3` };
    }

    // 3. Target an uncontrolled objective where the opponent has more contesting units than the NPC.
    const oppContested = stats.filter((s) => s.ctrl === null && s.oppUnits > s.ownUnits);
    if (oppContested.length > 0) {
      oppContested.sort(
        (a, b) =>
          b.oppUnits - b.ownUnits - (a.oppUnits - a.ownUnits) ||
          b.total - a.total ||
          (a.o.id < b.o.id ? -1 : 1),
      );
      return { t: 'choose', value: `${oppContested[0]!.o.id}:+3` };
    }

    // 4. Protect an NPC-controlled objective if any exists.
    const ownHeld = stats.filter((s) => s.ctrl === d.player);
    if (ownHeld.length > 0) {
      ownHeld.sort((a, b) => b.total - a.total || (a.o.id < b.o.id ? -1 : 1));
      return { t: 'choose', value: `${ownHeld[0]!.o.id}:-3` };
    }

    // 5. Otherwise try to collapse the objective nearest enemy territory.
    stats.sort(
      (a, b) =>
        a.edgeDist - b.edgeDist || a.centroidDist - b.centroidDist || (a.o.id < b.o.id ? -1 : 1),
    );
    return { t: 'choose', value: `${stats[0]!.o.id}:+3` };
  },
};
