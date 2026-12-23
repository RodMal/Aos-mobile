/**
 * Why a finished game went the way it did, in a few lines: where the points came from, the battle
 * tactics left undone, the turn that decided it and each side's best unit. Read from the game's
 * history. Pure.
 */
import {
  isFactionTerrainUnit,
  opponent,
  type GameState,
  type PlayerId,
  type Scenario,
  type UnitId,
} from '../../engine/index.js';
import { unitNames } from '../board/declutter.js';
import { everyUnit, harms } from './harm.js';
import type { Session } from './session.js';
import { tacticCardsView } from './tactics.js';
import { sessionEvents, turnScores, type ScoreLineView, type TurnScore } from './turnScores.js';

export interface StoryLine {
  label: string;
  /** Points on this, the player's first. */
  score?: [number, number];
  text: string;
}

export interface GameStory {
  /** One sentence: by how much, and on what. */
  headline: string;
  lines: StoryLine[];
}

type Pair = [number, number];

/** A battle tactic's score line: "Flanking Firestorm — Affray: Search Every Inch". */
export function isTacticLine(l: ScoreLineView): boolean {
  return / — (Affray|Strike|Domination)\b/.test(l.reason);
}

/** True for the second of two turns in a row by the same player. */
export function isDoubleTurn(turns: readonly TurnScore[], i: number): boolean {
  return i > 0 && turns[i - 1]!.player === turns[i]!.player;
}

const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;

export function gameStory(scenario: Scenario, session: Session): GameStory {
  const { state, humanPlayer: you } = session;
  const them = opponent(you);
  const turns = turnScores(sessionEvents(session));
  const vp = (p: PlayerId, tactic: boolean) =>
    turns
      .flatMap((t) => t.lines)
      .filter((l) => l.player === p && isTacticLine(l) === tactic)
      .reduce((sum, l) => sum + l.vp, 0);
  const objectives: Pair = [vp(you, false), vp(them, false)];
  const tactics: Pair = [vp(you, true), vp(them, true)];
  return {
    headline: headline(state, you, objectives, tactics),
    lines: [
      {
        label: 'Objectives',
        score: objectives,
        text: objectiveText(session, turns),
      },
      {
        label: 'Battle tactics',
        score: tactics,
        text: tacticText(scenario, state, you),
      },
      ...decided(turns, state, you),
      ...bestUnits(scenario, session),
    ],
  };
}

function headline(state: GameState, you: PlayerId, objectives: Pair, tactics: Pair): string {
  if (state.winner === 'draw' || state.winner === null) return 'Level on points.';
  const won = state.winner === you;
  const by = Math.abs(state.players[0].vp - state.players[1].vp);
  if (by === 0) return won ? 'You won.' : 'You lost.';
  const sign = won ? 1 : -1;
  const [o, t] = [objectives, tactics].map((p) => sign * (p[0] - p[1])) as Pair;
  const on =
    o > 0 && t > 0
      ? o >= 2 * t
        ? 'most of them on objectives'
        : t >= 2 * o
          ? 'most of them on battle tactics'
          : 'on objectives and battle tactics alike'
      : o > 0
        ? 'all on objectives'
        : 'all on battle tactics';
  return `You ${won ? 'won' : 'lost'} by ${points(by)}, ${on}.`;
}

/** "1", "3 or 4", "1 to 4"; "at most 2" when there were turns with none. */
function range(ns: readonly number[]): string {
  const [a, b] = [Math.min(...ns), Math.max(...ns)];
  if (a === b) return a === 0 ? 'none' : `${a}`;
  if (a === 0) return `at most ${b}`;
  return b === a + 1 ? `${a} or ${b}` : `${a} to ${b}`;
}

/** How many objectives each side held as its own turns ended, from where the gap opened. */
function objectiveText(session: Session, turns: readonly TurnScore[]): string {
  const { history, state, humanPlayer: you } = session;
  const held: { round: number; mine: boolean; n: number }[] = [];
  for (const t of turns) {
    const last = history.findLastIndex(
      (h) => h.before.round === t.round && h.before.active === t.player,
    );
    if (last < 0) continue;
    const after = history[last + 1]?.before ?? state;
    held.push({
      round: t.round,
      mine: t.player === you,
      n: after.objectives.filter((o) => o.controller === t.player).length,
    });
  }
  const of = (mine: boolean, from: number) =>
    held.filter((h) => h.mine === mine && h.round >= from).map((h) => h.n);
  if (of(true, 1).length === 0 || of(false, 1).length === 0) return '';
  // The last rounds in which one side held fewer every time, when there are two or more.
  const rounds = [...new Set(held.map((h) => h.round))];
  const behind = (mine: boolean, from: number) => {
    const [a, b] = [of(mine, from), of(!mine, from)];
    return a.length > 1 && b.length > 1 && Math.max(...a) < Math.min(...b);
  };
  const from = rounds.find((r) => behind(true, r) || behind(false, r)) ?? 1;
  const when = from > 1 ? `From round ${from} on, you` : 'You';
  const mine = of(true, from);
  const noun = Math.max(...mine) === 1 ? 'objective' : 'objectives';
  const yours = Math.max(...mine) === 0 ? 'no objectives' : `${range(mine)} ${noun}`;
  return `${when} ended your turns holding ${yours}, and they held ${range(of(false, from))}.`;
}

function tacticText(scenario: Scenario, state: GameState, you: PlayerId): string {
  const cards = tacticCardsView(scenario.armies[you].tacticCards, state, you);
  const done = cards.reduce((n, c) => n + c.completed, 0);
  const steps = cards.reduce((n, c) => n + c.tiers.length, 0);
  const next = cards.flatMap((c) => {
    const tier = c.tiers.find((t) => t.status === 'next');
    return tier ? [`${tier.name} (${c.name})`] : [];
  });
  const count =
    done === steps
      ? `You finished all ${steps} steps.`
      : `You finished ${done === 0 ? 'none' : done} of ${steps} steps, worth 5 points each.`;
  if (next.length === 0) return count;
  return `${count} Still open: ${next.join(' and ')}.`;
}

/** The turn after which the winner stayed ahead, or its best round when it always was. */
function decided(turns: readonly TurnScore[], state: GameState, you: PlayerId): StoryLine[] {
  const { winner } = state;
  if (winner === 'draw' || winner === null || turns.length === 0) return [];
  const loser = opponent(winner);
  const lead = (t: TurnScore | undefined) => (t ? t.running[winner] - t.running[loser] : 0);
  let at = turns.length - 1;
  while (at > 0 && lead(turns[at - 1]) > 0) at--;
  const t = turns[at]!;
  const won = winner === you;
  const label = 'The turn that decided it';
  const score = (r: Pair) => `${r[you]} to ${r[opponent(you)]}`;
  const wasBehind = turns.slice(0, at).some((x) => lead(x) < 0);
  // Round 1's second turn takes the lead as a matter of course: that decides nothing.
  if (wasBehind && t.round > 1) {
    const whose = t.player === you ? 'your' : 'their';
    const double = isDoubleTurn(turns, at) ? ', the second of two in a row' : '';
    return [
      {
        label,
        text: `Round ${t.round}, ${whose} turn${double}: ${score(turns[at - 1]!.running)} became ${score(t.running)}, and ${won ? 'you' : 'they'} stayed ahead.`,
      },
    ];
  }
  // Ahead all along: the round that did most.
  const best = state.players[winner].vpByRound
    .map((n, i) => ({ round: i + 1, n, other: state.players[loser].vpByRound[i] ?? 0 }))
    .sort((a, b) => b.n - b.other - (a.n - a.other))[0];
  if (!best) return [];
  return [
    {
      label: 'The round that decided it',
      text: `${won ? 'You were' : 'They were'} ahead from round ${turns.find((x) => lead(x) > 0)?.round ?? 1} on. Round ${best.round} did the most: ${best.n} points to ${best.other}.`,
    },
  ];
}

/** The unit of each side whose attacks did the most damage to the other. */
function bestUnits(scenario: Scenario, { history, state, humanPlayer: you }: Session): StoryLine[] {
  const { units, order } = everyUnit(history, state);
  const names = unitNames(order.flatMap((id) => units[id] ?? []));
  const done = new Map<UnitId, { damage: number; destroyed: number }>();
  for (const h of harms(history)) {
    const [by, hit] = [h.by ? units[h.by] : undefined, units[h.unit]];
    if (!by || !hit || by.owner === hit.owner) continue;
    const d = done.get(by.id) ?? { damage: 0, destroyed: 0 };
    done.set(by.id, d);
    d.damage += h.amount;
    // Terrain and manifestations are not units an army fields.
    if (h.destroyed && !hit.isManifestation && !isFactionTerrainUnit(scenario, hit)) d.destroyed++;
  }
  return [you, opponent(you)].flatMap((p) => {
    const best = [...done]
      .filter(([id]) => units[id]!.owner === p)
      .sort((a, b) => b[1].damage - a[1].damage || b[1].destroyed - a[1].destroyed)[0];
    if (!best || best[1].damage === 0) return [];
    const [id, { damage, destroyed }] = best;
    const kills =
      destroyed > 0 ? `, ${destroyed} ${destroyed === 1 ? 'unit' : 'units'} destroyed` : '';
    return [
      {
        label: p === you ? 'Your best unit' : 'Their best unit',
        text: `${names.get(id) ?? id}: ${damage} damage${kills}.`,
      },
    ];
  });
}
