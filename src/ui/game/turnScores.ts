/**
 * What each turn scored and why, from the engine's `score` events: one summary per finished
 * turn with its lines, the turn's total per player and the running totals after it. Pure.
 */
import type { GameEvent, PlayerId } from '../../engine/index.js';

export interface ScoreLineView {
  player: PlayerId;
  vp: number;
  reason: string;
}

export interface TurnScore {
  round: number;
  /** Whose turn it was. */
  player: PlayerId;
  /** The second of two turns in a row. */
  double?: true;
  lines: ScoreLineView[];
  /** What else the end of the turn did to each army (healing), in order. */
  notes: { player: PlayerId; text: string }[];
  /** VP scored in this turn, per player. */
  turnTotal: [number, number];
  /** VP after this turn, per player. */
  running: [number, number];
}

/** A battle tactic's score line: "Flanking Firestorm — Affray: Search Every Inch". */
export function isTacticLine(l: ScoreLineView): boolean {
  return / — (Affray|Strike|Domination)\b/.test(l.reason);
}

/** Finished turns in order, from a stream of events (setup events first, then each action's). */
export function turnScores(events: Iterable<GameEvent>): TurnScore[] {
  const out: TurnScore[] = [];
  const running: [number, number] = [0, 0];
  let current: TurnScore | null = null;
  /** Phases of the current turn announced so far. */
  let phases = 0;
  const close = () => {
    if (!current) return;
    current.running = [running[0], running[1]];
    out.push(current);
    current = null;
  };
  for (const e of events) {
    if (e.t === 'turnStart') {
      // The session's set-up events announce the first turn before the pre-battle choices,
      // and the engine announces it again once they are made.
      const c = current as TurnScore | null;
      if (c && c.round === e.round && c.player === e.player && c.lines.length === 0) continue;
      // Announced by the set-up, but the other player was given the first turn: it was never played.
      if (c && out.length === 0 && phases === 1 && c.lines.length === 0) current = null;
      close();
      phases = 0;
      current = {
        round: e.round,
        player: e.player,
        lines: [],
        notes: [],
        turnTotal: [0, 0],
        running: [0, 0],
        ...(out.at(-1)?.player === e.player ? { double: true as const } : {}),
      };
    } else if (e.t === 'phaseStart') {
      phases++;
    } else if (e.t === 'score') {
      running[e.player] += e.vp;
      if (current) {
        current.lines.push({ player: e.player, vp: e.vp, reason: e.reason });
        current.turnTotal[e.player] += e.vp;
      }
    } else if (e.t === 'note' && e.turnEnd !== undefined) {
      current?.notes.push({ player: e.turnEnd, text: e.text });
    } else if (e.t === 'gameEnd') {
      close();
    } else if (e.t === 'roundStart') {
      // A new round ends the last turn of the round before it: its scores are shown before the
      // start-of-round choices (Seasons Of War, priority), not after them.
      const c = current as TurnScore | null;
      if (c && c.round < e.round) close();
    }
  }
  return out;
}

/** All events of a session, oldest first. */
export function* sessionEvents(session: {
  startEvents: readonly GameEvent[];
  history: readonly { events: readonly GameEvent[] }[];
}): Generator<GameEvent> {
  yield* session.startEvents;
  for (const h of session.history) yield* h.events;
}

/**
 * The player whose turn being played is their second in a row, or null. Null too once the next
 * round has begun and its first turn is not given yet.
 */
export function doubleTurn(session: {
  history: readonly { events: readonly GameEvent[] }[];
}): PlayerId | null {
  let now: Extract<GameEvent, { t: 'turnStart' }> | null = null;
  for (let i = session.history.length - 1; i >= 0; i--) {
    const { events } = session.history[i]!;
    for (let k = events.length - 1; k >= 0; k--) {
      const e = events[k]!;
      if (e.t === 'roundStart' && !now) return null;
      if (e.t !== 'turnStart') continue;
      if (now) return e.player === now.player && e.round < now.round ? now.player : null;
      now = e;
    }
  }
  return null;
}

/** "They take the lead, 28 to 23.", when the turn changed who is ahead; the player's points first. */
export function leadChange(turn: TurnScore, human: PlayerId): string | null {
  const them = human === 0 ? 1 : 0;
  const lead = (r: [number, number]) => Math.sign(r[human] - r[them]);
  const before: [number, number] = [
    turn.running[0] - turn.turnTotal[0],
    turn.running[1] - turn.turnTotal[1],
  ];
  const [was, now] = [lead(before), lead(turn.running)];
  // Whoever scores first is ahead: no news.
  if (now === was || (before[0] === 0 && before[1] === 0)) return null;
  const [a, b] = [turn.running[human], turn.running[them]];
  if (now === 0) return `${was > 0 ? 'They' : 'You'} draw level at ${a}.`;
  return now > 0 ? `You take the lead, ${a} to ${b}.` : `They take the lead, ${b} to ${a}.`;
}
