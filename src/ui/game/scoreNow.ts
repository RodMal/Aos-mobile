/**
 * What the turn being played is worth: the points it would score if it ended now, and the battle
 * tactics a finished turn left unscored. Pure.
 */
import type { GameState, PlayerId, Scenario } from '../../engine/index.js';
import { BATTLE_TACTIC_STEP_VP, liveTacticCheck } from '../../rules/core/battleTactics.js';
import { resolveControl } from '../../rules/core/objectives.js';
import { battleplanRules } from '../../rules/battleplans/index.js';
import type { HistoryEntry } from './session.js';
import { tacticCardsView } from './tactics.js';
import type { TurnScore } from './turnScores.js';

export interface ScoreNow {
  objectives: number;
  tactics: number;
  /** The next step of each card that would not score. */
  open: string[];
  /** The player seized the initiative: no battle tactics this turn. */
  barred: boolean;
}

/** True in the turn in which `player` cannot score battle tactics: they seized the initiative. */
function tacticsBarred(s: GameState, player: PlayerId): boolean {
  return s.seizedThisRound === player && s.turnIndex === 0;
}

/** The points `player`'s turn would score if it ended with the table as it is. */
export function scoreNow(scenario: Scenario, s: GameState, player: PlayerId): ScoreNow {
  const changes = new Map(resolveControl(scenario, s).map((c) => [c.id, c.controller]));
  const ended: GameState = {
    ...s,
    objectives: s.objectives.map((o) =>
      changes.has(o.id) ? { ...o, controller: changes.get(o.id)! } : o,
    ),
  };
  const lines = battleplanRules(scenario.battlefield.id).endOfTurnScore(ended, player, scenario);
  const barred = tacticsBarred(s, player);
  let tactics = 0;
  const open: string[] = [];
  for (const card of tacticCardsView(scenario.armies[player].tacticCards, s, player)) {
    const live = liveTacticCheck(scenario, ended, player, card.id);
    if (!live) continue;
    if (live.met && !barred) tactics += BATTLE_TACTIC_STEP_VP;
    else open.push(card.tiers.find((t) => t.status === 'next')!.name);
  }
  return { objectives: lines.reduce((sum, l) => sum + l.vp, 0), tactics, open, barred };
}

/**
 * The battle tactics the player's own finished turn did not score, in a sentence; null when every
 * card moved on or is complete. `state` may be later: a card moves only in its player's own turn.
 */
export function missedTactics(
  scenario: Scenario,
  state: GameState,
  history: readonly HistoryEntry[],
  turn: TurnScore,
): string | null {
  const missed = tacticCardsView(scenario.armies[turn.player].tacticCards, state, turn.player)
    .filter((c) => !turn.lines.some((l) => l.reason.startsWith(`${c.name} — `)))
    .flatMap((c) => {
      const next = c.tiers.find((t) => t.status === 'next');
      return next ? [`${next.name} (${c.name})`] : [];
    });
  if (missed.length === 0) return null;
  // The turn's last answer: its first can be the priority roll, asked before the turn is seized.
  const played = history.findLast(
    (h) => h.before.round === turn.round && h.before.active === turn.player,
  );
  if (played && tacticsBarred(played.before, turn.player))
    return 'No battle tactics: they do not score on the second of two turns in a row.';
  return `Not scored: ${missed.join(' and ')}.`;
}
