/**
 * GHB 2026-27 What's Yours Is Ours (Table 1, section 5):
 * - Twist: The coveted pair is Golden Lions on odd battle rounds and Sun Seekers on even rounds.
 *   If you are the underdog, at the start of the battle round you can use All the Rage: pick a
 *   pair (Golden Lions or Sun Seekers) to be the coveted pair for the rest of the round.
 * - Scoring (end of own turn): 3 VP for 1+ objective; 3 VP for controlling both objectives of
 *   the coveted pair; 4 VP for more objectives than the opponent.
 */
import { opponent, profileOf, unitCentre, unitsOf } from '../../engine/query.js';
import type { GameState, PlayerId, Scenario } from '../../engine/types.js';
import { activeObjectives, controlledCount, isObjectiveRemoved } from '../core/objectives.js';
import { underdog } from '../core/round.js';
import { pushBattleplanChoice } from './choice.js';
import type { BattleplanRules, ScoreLine } from './types.js';

export type CovetedPairKind = 'golden-lions' | 'sun-seekers';

export const ALL_THE_RAGE_KEY = 'all-the-rage';

const PAIR_LABEL: Record<CovetedPairKind, string> = {
  'golden-lions': 'Golden Lions',
  'sun-seekers': 'Sun Seekers',
};

/** Default coveted pair for a battle round before any All the Rage override. */
export function defaultCovetedPair(round: number): CovetedPairKind {
  return round % 2 === 1 ? 'golden-lions' : 'sun-seekers';
}

/** Active coveted pair for the current battle round (accounting for All the Rage). */
export function covetedPairForRound(state: GameState): CovetedPairKind {
  if (state.covetedPairOverride && state.covetedPairOverride.round === state.round) {
    return state.covetedPairOverride.kind;
  }
  return defaultCovetedPair(state.round);
}

function pairScoreForNpc(
  scenario: Scenario,
  state: GameState,
  player: PlayerId,
  kind: CovetedPairKind,
): number {
  const opp = opponent(player);
  const objs = activeObjectives(scenario, state).filter((o) => o.kind === kind);
  if (objs.length === 0) return -Infinity;
  let mineHeld = 0;
  let theirsHeld = 0;
  for (const o of objs) {
    const ctrl = state.objectives.find((x) => x.id === o.id)?.controller ?? null;
    if (ctrl === player) mineHeld++;
    else if (ctrl === opp) theirsHeld++;
  }
  // Controlling both scores +3 VP; opponent controlling both threatens +3 VP for them.
  let score = 0;
  if (mineHeld === objs.length) score += 6;
  else if (mineHeld > 0) score += 2;
  if (theirsHeld === objs.length) score -= 6;
  else if (theirsHeld > 0) score -= 2;

  // Tie-breaker: closer living army units to this pair's objectives (higher = better for player).
  const avgDist = (p: PlayerId): number => {
    const units = unitsOf(state, p).filter(
      (u) =>
        u.status === 'battlefield' &&
        !u.isManifestation &&
        !profileOf(scenario, u).isFactionTerrain,
    );
    if (units.length === 0) return 60;
    let sum = 0;
    for (const o of objs) {
      let best = 60;
      for (const u of units) {
        const c = unitCentre(u);
        const d = Math.hypot(o.x - c.x, o.y - c.y);
        if (d < best) best = d;
      }
      sum += best;
    }
    return sum / objs.length;
  };
  score += (avgDist(opp) - avgDist(player)) * 0.01;
  return score;
}

export const WHATS_YOURS_IS_OURS_RULES: BattleplanRules = {
  id: 'whats-yours-is-ours',
  name: "What's Yours Is Ours",
  terrainId: 'whats-yours-is-ours',

  startOfRound(ctx) {
    ctx.s.covetedPairOverride = null;
    const ud = underdog(ctx.s);
    if (ud === null) return;
    const def = defaultCovetedPair(ctx.s.round);
    pushBattleplanChoice(ctx, {
      battleplanId: 'whats-yours-is-ours',
      player: ud,
      key: ALL_THE_RAGE_KEY,
      title: 'All the Rage',
      prompt: `Round ${ctx.s.round} default coveted pair is ${PAIR_LABEL[def]}. As the underdog, you may pick which pair is coveted for this battle round.`,
      options: [
        {
          id: 'golden-lions',
          label: 'Golden Lions',
          detail: 'Controlling both Golden Lions objectives scores 3 VP this round.',
        },
        {
          id: 'sun-seekers',
          label: 'Sun Seekers',
          detail: 'Controlling both Sun Seekers objectives scores 3 VP this round.',
        },
      ],
      min: 0,
      max: 1,
    });
  },

  onChoice(ctx, frame, ids) {
    if (frame.key !== ALL_THE_RAGE_KEY) return;
    if (ids.length === 0) {
      const def = defaultCovetedPair(ctx.s.round);
      ctx.events.push({
        t: 'note',
        text: `All the Rage: declined (coveted pair remains ${PAIR_LABEL[def]}).`,
      });
      return;
    }
    const kind = ids[0] as CovetedPairKind;
    ctx.s.covetedPairOverride = { round: ctx.s.round, kind };
    ctx.events.push({
      t: 'note',
      text: `All the Rage: ${PAIR_LABEL[kind]} is the coveted pair for battle round ${ctx.s.round}.`,
    });
  },

  endOfTurnScore(state, player, scenario) {
    const opp = opponent(player);
    const mine = controlledCount(state, player);
    const theirs = controlledCount(state, opp);
    const out: ScoreLine[] = [];
    const held = `${mine} held`;
    if (mine >= 1) out.push({ vp: 3, reason: `Controlled at least 1 objective (${held})` });

    const coveted = covetedPairForRound(state);
    const covetedIds = scenario
      ? activeObjectives(scenario, state)
          .filter((o) => o.kind === coveted)
          .map((o) => o.id)
      : state.objectives
          .filter((o) => !isObjectiveRemoved(state, o.id) && o.id.startsWith(coveted))
          .map((o) => o.id);
    if (
      covetedIds.length >= 2 &&
      covetedIds.every((id) => state.objectives.find((o) => o.id === id)?.controller === player)
    ) {
      out.push({
        vp: 3,
        reason: `Controlled both ${PAIR_LABEL[coveted]} objectives (coveted pair)`,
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
    if (d.kind !== 'battleplanChoice' || d.key !== ALL_THE_RAGE_KEY) return null;
    const lions = pairScoreForNpc(engine.scenario, state, d.player, 'golden-lions');
    const suns = pairScoreForNpc(engine.scenario, state, d.player, 'sun-seekers');
    const best: CovetedPairKind = lions >= suns ? 'golden-lions' : 'sun-seekers';
    if (best === defaultCovetedPair(state.round)) return { t: 'pass' };
    return { t: 'choose', value: best };
  },
};
