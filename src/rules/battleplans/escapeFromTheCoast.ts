/**
 * GHB 2026-27 Escape from the Coast (Table 2, section 11):
 * - Twist: If you are the underdog, at the start of the battle round you can use To the Ships!:
 *   pick the Heldenhain objective or a Sun Seekers objective and remove it from the battlefield
 *   for the rest of the game.
 * - Scoring (end of own turn): 3 VP for 1+ objective; 3 VP for 2+; 4 VP for more objectives than
 *   the opponent (ignoring removed objectives).
 */
import {
  distancePointToSegment,
  pointInPolygon,
  type Polygon,
  type ReadonlyPoint,
} from '../../geom/polygon.js';
import { opponent } from '../../engine/query.js';
import { enemyTerritories } from '../core/battleTactics.js';
import { activeObjectives, controlledCount } from '../core/objectives.js';
import { underdog } from '../core/round.js';
import { pushBattleplanChoice } from './choice.js';
import type { BattleplanRules, ScoreLine } from './types.js';

export const TO_THE_SHIPS_KEY = 'to-the-ships';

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

export const ESCAPE_FROM_THE_COAST_RULES: BattleplanRules = {
  id: 'escape-from-the-coast',
  name: 'Escape from the Coast',
  terrainId: 'escape-from-the-coast',

  startOfRound(ctx) {
    const ud = underdog(ctx.s);
    if (ud === null) return;
    const candidates = activeObjectives(ctx.scenario, ctx.s).filter(
      (o) => o.kind === 'heldenhain' || o.kind === 'sun-seekers',
    );
    if (candidates.length === 0) return;

    pushBattleplanChoice(ctx, {
      battleplanId: 'escape-from-the-coast',
      player: ud,
      key: TO_THE_SHIPS_KEY,
      title: 'To the Ships!',
      prompt:
        'As the underdog, you may pick the Heldenhain or a Sun Seekers objective to remove from the battlefield for the rest of the game.',
      options: candidates.map((o) => {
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
          detail: `(${o.x}", ${o.y}") · ${heldBy}`,
        };
      }),
      min: 0,
      max: 1,
    });
  },

  onChoice(ctx, frame, ids) {
    if (frame.key !== TO_THE_SHIPS_KEY) return;
    if (ids.length === 0) {
      ctx.events.push({
        t: 'note',
        text: 'To the Ships!: declined (no objective removed).',
      });
      return;
    }
    const objId = ids[0]!;
    if (!ctx.s.removedObjectives?.includes(objId)) {
      ctx.s.removedObjectives = [...(ctx.s.removedObjectives ?? []), objId];
    }
    const entry = ctx.s.objectives.find((o) => o.id === objId);
    if (entry) entry.controller = null;
    ctx.events.push({
      t: 'note',
      text: `To the Ships!: ${objectiveTitle(objId)} is removed from the battlefield for the rest of the game.`,
    });
  },

  endOfTurnScore(state, player) {
    const mine = controlledCount(state, player);
    const theirs = controlledCount(state, opponent(player));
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

  npcAction(engine, state, d) {
    if (d.kind !== 'battleplanChoice' || d.key !== TO_THE_SHIPS_KEY) return null;
    const opp = opponent(d.player);
    const enemyPolys = enemyTerritories(engine.scenario, d.player);
    const enemyHeld = d.options
      .map((opt) => engine.scenario.battlefield.objectives.find((o) => o.id === opt.id))
      .filter((o): o is NonNullable<typeof o> => {
        if (!o) return false;
        return state.objectives.find((x) => x.id === o.id)?.controller === opp;
      });
    if (enemyHeld.length === 0) return { t: 'pass' };

    const distToEnemyTerritory = (x: number, y: number): [number, number] => {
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

    enemyHeld.sort((a, b) => {
      const [ea, ca] = distToEnemyTerritory(a.x, a.y);
      const [eb, cb] = distToEnemyTerritory(b.x, b.y);
      if (Math.abs(ea - eb) > 1e-6) return ea - eb;
      return ca - cb;
    });
    return { t: 'choose', value: enemyHeld[0]!.id };
  },
};
