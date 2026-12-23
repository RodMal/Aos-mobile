/** The result screen: who won, why, and the points by round. */
import { useEffect, useMemo } from 'react';
import { ExportLogButton } from '../components/ExportLogButton.js';
import { playerName, scenario } from '../game/engine.js';
import { useGame } from '../game/instance.js';
import { useGameState, useHuman } from '../game/hooks.js';
import { randomSeed } from '../game/store.js';
import { gameStory } from '../game/story.js';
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
  const session = useGame((s) => s.session);
  const story = useMemo(() => (ended ? gameStory(scenario, session) : null), [ended, session]);
  if (!story) return null;
  const enemy = human === 0 ? 1 : 0;
  const title = state.winner === 'draw' ? 'A draw' : state.winner === human ? 'Victory' : 'Defeat';
  return (
    <Modal title={title} testId="game-end">
      <p className="end-headline" data-testid="end-headline">
        {story.headline}
      </p>
      <dl className="end-story" data-testid="end-story">
        {story.lines.map((l) => (
          <div key={l.label}>
            <dt>
              {l.label}
              {l.score && (
                <span className="end-score">
                  <span className="friendly">{l.score[0]}</span>
                  {' to '}
                  <span className="enemy">{l.score[1]}</span>
                </span>
              )}
            </dt>
            <dd>{l.text}</dd>
          </div>
        ))}
      </dl>
      <ShareQuestion />
      <table className="vp-table">
        <thead>
          <tr>
            <th scope="col">Round</th>
            {state.players[human].vpByRound.map((_, i) => (
              <th key={i} scope="col">
                {i + 1}
              </th>
            ))}
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {([human, enemy] as const).map((p) => (
            <tr key={p} className={p === human ? 'friendly' : 'enemy'}>
              <th scope="row">{p === human ? 'You' : playerName(p)}</th>
              {state.players[human].vpByRound.map((_, i) => (
                <td key={i}>{state.players[p].vpByRound[i] ?? 0}</td>
              ))}
              <td className="total">{state.players[p].vp}</td>
            </tr>
          ))}
        </tbody>
      </table>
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
