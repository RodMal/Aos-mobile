/** What loading the page shows: continue the saved game, or start a new one. */
import { useState } from 'react';
import { HowToPlay } from './drawers/HowToPlay.js';
import { NewGameForm } from './drawers/NewGameForm.js';
import { useGame } from './game/instance.js';

export function StartScreen() {
  const canContinue = useGame((s) => s.canContinue);
  const resume = useGame((s) => s.resume);
  const outdated = useGame((s) => s.outdated);
  const packNotice = useGame((s) => s.packNotice);
  const [help, setHelp] = useState(false);

  return (
    <main className="start-screen" data-testid="start-screen">
      <div className="start-card">
        <h1>AoS Mobile</h1>
        {outdated && (
          <p className="start-notice" role="status" data-testid="outdated-notice">
            This saved game is from an older version — start a new game?
          </p>
        )}
        {packNotice && (
          <p className="start-notice" role="status" data-testid="pack-notice">
            {packNotice} Start a new game?
          </p>
        )}
        {canContinue && (
          <button className="btn primary wide" onClick={resume} data-testid="continue-game">
            Continue
          </button>
        )}
        <NewGameForm initialSide={0} />
        <button className="btn wide" onClick={() => setHelp(true)} data-testid="open-how-to-play">
          How to play
        </button>
        <p className="muted small credits">
          Game data from the community BSData project. Warhammer Age of Sigmar is © Games Workshop.
          Unofficial fan project.
        </p>
      </div>
      {help && <HowToPlay onClose={() => setHelp(false)} />}
    </main>
  );
}
