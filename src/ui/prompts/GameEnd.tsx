/** The result screen. */
import { useEffect } from 'react';
import { ExportLogButton } from '../components/ExportLogButton.js';
import { playerName } from '../game/engine.js';
import { useGame } from '../game/instance.js';
import { useGameState, useHuman } from '../game/hooks.js';
import { randomSeed } from '../game/store.js';
import { useUi } from '../game/uiStore.js';
import { checkForUpdate, useUpdate } from '../update.js';
import { Modal } from './Modal.js';
import { ShareQuestion } from './ShareQuestion.js';

export function GameEnd() {
  const state = useGameState();
  const human = useHuman();
  const newGame = useGame((s) => s.newGame);
  const ended = state.status === 'ended';
  const updateReady = useUpdate((s) => s.status === 'ready');
  useEffect(() => {
    if (ended) void checkForUpdate();
  }, [ended]);
  if (!ended) return null;
  const enemy = human === 0 ? 1 : 0;
  const title = state.winner === 'draw' ? 'A draw' : state.winner === human ? 'Victory' : 'Defeat';
  return (
    <Modal title={title} testId="game-end">
      <table className="vp-table">
        <thead>
          <tr>
            <th>Round</th>
            <th>{playerName(human)}</th>
            <th>{playerName(enemy)}</th>
          </tr>
        </thead>
        <tbody>
          {state.players[human].vpByRound.map((vp, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td>{vp}</td>
              <td>{state.players[enemy].vpByRound[i] ?? 0}</td>
            </tr>
          ))}
          <tr className="total">
            <td>Total</td>
            <td>{state.players[human].vp}</td>
            <td>{state.players[enemy].vp}</td>
          </tr>
        </tbody>
      </table>
      <ShareQuestion />
      {updateReady && (
        <p role="status" data-testid="end-update">
          A new version is ready. Go to the main menu to get it.
        </p>
      )}
      <div className="stack">
        <button
          className="btn primary wide"
          onClick={() => {
            useUi.getState().reset();
            newGame(randomSeed(), human);
            useUi.getState().moveCamera({ kind: 'fit' });
          }}
        >
          New game
        </button>
        <button className="btn wide" onClick={() => useUi.getState().openDrawer('log')}>
          Battle log
        </button>
        <ExportLogButton />
        <button
          className="btn wide"
          data-testid="end-main-menu"
          onClick={() => {
            useUi.getState().reset();
            useGame.getState().leaveToHome();
          }}
        >
          Main menu
        </button>
      </div>
    </Modal>
  );
}
