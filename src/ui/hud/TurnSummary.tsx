/**
 * The end-of-turn scoring summary: what each side scored that turn and why, what Endless Growth
 * healed, the turn's total
 * and the running totals. It pops up (without a scrim, so the opponent keeps playing) when a
 * turn ends and is dismissed with one tap; past turns are listed in the battle log.
 */
import { useMemo, useState } from 'react';
import type { PlayerId } from '../../engine/index.js';
import { playerName, scenario } from '../game/engine.js';
import { recap } from '../game/follow.js';
import { useHuman } from '../game/hooks.js';
import { useGame } from '../game/instance.js';
import { missedTactics } from '../game/scoreNow.js';
import { leadChange, sessionEvents, turnScores, type TurnScore } from '../game/turnScores.js';

/** The finished turns of the current game, oldest first. */
export function useTurnScores(): TurnScore[] {
  const session = useGame((s) => s.session);
  return useMemo(() => turnScores(sessionEvents(session)), [session]);
}

/** One turn's breakdown, used by the pop-up and by the log's "Scores by turn". */
export function TurnScoreView({ turn, human }: { turn: TurnScore; human: PlayerId }) {
  const name = (p: PlayerId) => (p === human ? 'You' : playerName(p));
  const side = (p: PlayerId) => (p === human ? 'friendly' : 'enemy');
  return (
    <div className="turn-score">
      {turn.lines.length === 0 ? (
        <p className="muted small">No VP scored this turn.</p>
      ) : (
        <ul className="turn-score-lines">
          {turn.lines.map((l, i) => (
            <li key={i} className={side(l.player)}>
              <span className="turn-score-reason">
                {turn.lines.some((x) => x.player !== l.player) && <b>{name(l.player)}: </b>}
                {l.reason}
              </span>
              <span className="turn-score-vp">+{l.vp}</span>
            </li>
          ))}
        </ul>
      )}
      {turn.notes.length > 0 && (
        <div className="turn-score-notes" data-testid="turn-score-notes">
          {turn.notes.map((n, i) => (
            <p key={i} className={side(n.player)}>
              {n.text}
            </p>
          ))}
        </div>
      )}
      <p className="turn-score-total">
        This turn: {([0, 1] as const).map((p) => `${name(p)} +${turn.turnTotal[p]}`).join(' · ')}
      </p>
      <p className="turn-score-running">
        Total:{' '}
        {([0, 1] as const).map((p) => (
          <span key={p} className={side(p)}>
            {name(p)} {turn.running[p]}
            {p === 0 ? ' – ' : ''}
          </span>
        ))}
      </p>
    </div>
  );
}

export function turnTitle(turn: TurnScore, human: PlayerId): string {
  return `Round ${turn.round} · ${turn.player === human ? 'your' : `${playerName(turn.player)}`} turn${turn.double ? ', second in a row' : ''}`;
}

/**
 * The latest finished turn until it is dismissed, else null; `?fast=1` (tests) hides it unless
 * `summary=1`. Prompts wait for it, so a turn's scores never share the screen with the next
 * round's choices.
 */
export function useTurnSummary(): { latest: TurnScore | null; dismiss: () => void } {
  const turns = useTurnScores();
  const fast = useGame((s) => s.fast);
  const enabled = !fast || new URLSearchParams(window.location.search).get('summary') === '1';
  // Turns finished before this screen opened (a resumed game) are not shown again.
  const [seen, setSeen] = useState(turns.length);
  const latest = enabled && turns.length > seen ? (turns[turns.length - 1] ?? null) : null;
  return { latest, dismiss: () => setSeen(turns.length) };
}

export function TurnSummary({ latest, dismiss }: { latest: TurnScore; dismiss: () => void }) {
  const human = useHuman();
  const { history, state } = useGame((s) => s.session);
  const did = useMemo(
    () => recap(history, latest.round, latest.player, human),
    [history, latest, human],
  );
  const missed = latest.player === human ? missedTactics(scenario, state, history, latest) : null;
  const lead = leadChange(latest, human);
  return (
    <section
      className="turn-summary"
      role="dialog"
      aria-label="Turn summary"
      data-testid="turn-summary"
    >
      <header>
        <h2>{turnTitle(latest, human)}</h2>
      </header>
      {did.length > 0 && (
        <div className="turn-recap" data-testid="turn-recap">
          <h3>{latest.player === human ? 'Your attacks and losses' : 'What they did'}</h3>
          {did.map((line, i) => (
            <p
              key={i}
              className={
                line.owner === undefined ? '' : line.owner === human ? 'friendly' : 'enemy'
              }
            >
              {line.text}
            </p>
          ))}
        </div>
      )}
      {lead && (
        <p
          className={`lead-change ${latest.running[human] < latest.running[human === 0 ? 1 : 0] ? 'enemy' : 'friendly'}`}
          data-testid="lead-change"
        >
          {lead}
        </p>
      )}
      <TurnScoreView turn={latest} human={human} />
      {missed && (
        <p className="turn-missed" data-testid="turn-missed">
          {missed}
        </p>
      )}
      <button className="btn primary wide" data-testid="turn-summary-close" onClick={dismiss}>
        OK
      </button>
    </section>
  );
}
