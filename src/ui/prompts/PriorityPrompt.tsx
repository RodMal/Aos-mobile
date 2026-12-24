/** Priority roll and first-turn choice. */
import type { Decision } from '../../engine/index.js';
import { dispatch } from '../game/actions.js';
import { playerName } from '../game/engine.js';
import { seizes } from '../../rules/core/round.js';
import { useGameState, useHuman } from '../game/hooks.js';
import { Die, SheetPrompt } from './Modal.js';
import { useBoardPrompt } from './useBoardPrompt.js';

export function PriorityPrompt({ d }: { d: Extract<Decision, { kind: 'priority' }> }) {
  const state = useGameState();
  const human = useHuman();
  useBoardPrompt([]);
  // Who goes first after going second last round has two turns in a row.
  const wentFirst = state.firstPlayer === human;
  const noTactics = seizes(state, human, state.firstPlayer, human);
  return (
    <SheetPrompt
      title={d.reason ? 'First turn' : 'Priority roll'}
      testId="priority"
      label="First turn"
    >
      {d.reason ? (
        <p data-testid="first-turn-reason">
          {state.deploymentFinishedFirst === human
            ? 'You finished deploying first.'
            : 'You are the attacker.'}
        </p>
      ) : (
        <div className="dice-pair">
          {([0, 1] as const).map((p) => (
            <div key={p}>
              <Die value={d.rolls[p]} />
              <span className="muted small">{playerName(p)}</span>
            </div>
          ))}
        </div>
      )}
      <p>You choose who takes the first turn of round {state.round}.</p>
      {!d.reason && (
        <p className="muted small" data-testid="double-turn-hint">
          {wentFirst
            ? 'You went first last round, so taking the second turn gives them two turns in a row.'
            : `They went first last round, so taking the first turn gives you two in a row.${noTactics ? ' Your battle tactics do not score in it.' : ''}`}
        </p>
      )}
      <div className="prompt-foot">
        <button className="btn grow" onClick={() => dispatch({ t: 'choose', value: 'second' })}>
          Take second turn
        </button>
        <button
          className="btn primary grow"
          onClick={() => dispatch({ t: 'choose', value: 'first' })}
        >
          Take first turn
        </button>
      </div>
    </SheetPrompt>
  );
}
