/**
 * GHB 2026-27 Curse of the Gnaw (Table 2, section 8):
 * - Twist: The instability level starts at 1 and rises by 1 (max 6) each time either player
 *   uses Activate Place of Power. After priority is decided (start of battle round), the
 *   underdog can use Echoes of Blight City: pick an objective; each unit (friendly and enemy)
 *   contesting it suffers mortal damage equal to the instability level; then reset the level to 1.
 * - Scoring (end of own turn): 3 VP for controlling the Golden Lions objective; 3 VP for
 *   controlling the Sun Seekers objective; 4 VP for controlling more objectives than the opponent
 *   (all four objectives count).
 */
import { inflictMortalDamage } from '../../engine/damage.js';
import { opponent } from '../../engine/query.js';
import type { GameState } from '../../engine/types.js';
import {
  activeObjectives,
  controlledCount,
  isObjectiveRemoved,
  unitsContestingObjective,
} from '../core/objectives.js';
import { underdog } from '../core/round.js';
import { pushBattleplanChoice } from './choice.js';
import type { BattleplanRules, ScoreLine } from './types.js';

export const ECHOES_OF_BLIGHT_CITY_KEY = 'echoes-of-blight-city';
export const MAX_INSTABILITY = 6;

function objectiveTitle(id: string): string {
  return id
    .split('-')
    .map((w) => (/^\d+$/.test(w) ? w : w[0]!.toUpperCase() + w.slice(1)))
    .join(' ');
}

/** Current instability level for Curse of the Gnaw (starts at 1, capped at 6). */
export function instabilityLevel(state: GameState): number {
  return state.instabilityLevel ?? 1;
}

export const CURSE_OF_THE_GNAW_RULES: BattleplanRules = {
  id: 'curse-of-the-gnaw',
  name: 'Curse of the Gnaw',
  terrainId: 'curse-of-the-gnaw',

  initState(_scenario, state) {
    state.instabilityLevel = 1;
  },

  onPlaceOfPower(ctx) {
    const prev = instabilityLevel(ctx.s);
    const next = Math.min(MAX_INSTABILITY, prev + 1);
    ctx.s.instabilityLevel = next;
    ctx.events.push({
      t: 'note',
      text:
        next > prev
          ? `Curse of the Gnaw: instability level rises to ${next}.`
          : `Curse of the Gnaw: instability level remains at ${MAX_INSTABILITY} (maximum).`,
    });
  },

  startOfRound(ctx) {
    if (ctx.s.instabilityLevel === undefined) ctx.s.instabilityLevel = 1;
    const ud = underdog(ctx.s);
    if (ud === null) return;
    const candidates = activeObjectives(ctx.scenario, ctx.s);
    if (candidates.length === 0) return;
    const level = instabilityLevel(ctx.s);
    const opp = opponent(ud);

    pushBattleplanChoice(ctx, {
      battleplanId: 'curse-of-the-gnaw',
      player: ud,
      key: ECHOES_OF_BLIGHT_CITY_KEY,
      title: 'Echoes of Blight City',
      prompt: `Instability level is ${level}. As the underdog, you may pick an objective: every unit contesting it suffers ${level} mortal damage, then the instability level resets to 1.`,
      options: candidates.map((o) => {
        const units = unitsContestingObjective(ctx.scenario, ctx.s, o.id);
        const own = units.filter((u) => u.owner === ud).length;
        const foe = units.filter((u) => u.owner === opp).length;
        return {
          id: o.id,
          label: objectiveTitle(o.id),
          detail: `(${o.x}", ${o.y}") · ${own} friendly, ${foe} enemy contesting`,
        };
      }),
      min: 0,
      max: 1,
    });
  },

  onChoice(ctx, frame, ids) {
    if (frame.key !== ECHOES_OF_BLIGHT_CITY_KEY) return;
    if (ids.length === 0) {
      ctx.events.push({
        t: 'note',
        text: `Echoes of Blight City: declined (instability level remains ${instabilityLevel(ctx.s)}).`,
      });
      return;
    }
    const objId = ids[0]!;
    const dmg = instabilityLevel(ctx.s);
    const contesting = unitsContestingObjective(ctx.scenario, ctx.s, objId);
    for (const unit of contesting) {
      inflictMortalDamage(ctx, unit, dmg, 'Echoes of Blight City');
    }
    ctx.s.instabilityLevel = 1;
    ctx.events.push({
      t: 'note',
      text: `Echoes of Blight City: ${objectiveTitle(objId)} erupts for ${dmg} mortal damage to ${contesting.length} contesting unit(s); instability level resets to 1.`,
    });
  },

  endOfTurnScore(state, player, scenario) {
    const opp = opponent(player);
    const mine = controlledCount(state, player);
    const theirs = controlledCount(state, opp);
    const out: ScoreLine[] = [];

    const controlsKind = (kind: string): boolean => {
      if (scenario) {
        return activeObjectives(scenario, state).some(
          (o) =>
            o.kind === kind && state.objectives.find((x) => x.id === o.id)?.controller === player,
        );
      }
      return state.objectives.some(
        (o) => !isObjectiveRemoved(state, o.id) && o.id.startsWith(kind) && o.controller === player,
      );
    };

    if (controlsKind('golden-lions')) {
      out.push({ vp: 3, reason: 'Controlled the Golden Lions objective' });
    }
    if (controlsKind('sun-seekers')) {
      out.push({ vp: 3, reason: 'Controlled the Sun Seekers objective' });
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
    if (d.kind !== 'battleplanChoice' || d.key !== ECHOES_OF_BLIGHT_CITY_KEY) return null;
    const opp = opponent(d.player);
    let bestId: string | null = null;
    let bestEnemy = 0;
    let bestNet = 0;
    for (const opt of d.options) {
      const contesting = unitsContestingObjective(engine.scenario, state, opt.id);
      const enemyCount = contesting.filter((u) => u.owner === opp).length;
      const ownCount = contesting.filter((u) => u.owner === d.player).length;
      const net = enemyCount - ownCount;
      if (net <= 0) continue;
      if (enemyCount > bestEnemy || (enemyCount === bestEnemy && net > bestNet)) {
        bestEnemy = enemyCount;
        bestNet = net;
        bestId = opt.id;
      }
    }
    return bestId ? { t: 'choose', value: bestId } : { t: 'pass' };
  },
};
