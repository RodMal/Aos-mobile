/** New game, resume, army rules, and the game record for bug reports. */
import { useState } from 'react';
import { version as appVersion } from '../../../package.json';
import { useGame } from '../game/instance.js';
import { toRecord } from '../game/session.js';
import { rememberedGames } from '../npc/memory.js';
import { useUi } from '../game/uiStore.js';
import { About } from './About.js';
import { Drawer } from './Drawer.js';
import { HowToPlay } from './HowToPlay.js';

export function Menu() {
  const session = useGame((s) => s.session);
  const showToast = useGame((s) => s.showToast);
  const [record, setRecord] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [about, setAbout] = useState(false);
  const ui = useUi.getState();
  // Read when the menu opens; the memory is never reset, so there is no control for it (M5m).
  const [remembered] = useState(() => rememberedGames());

  const copy = async () => {
    const json = JSON.stringify(toRecord(session));
    setRecord(json);
    try {
      await navigator.clipboard.writeText(json);
      showToast('Game record copied');
    } catch {
      showToast('Copy the record from the box below');
    }
  };

  return (
    <Drawer title="Menu" testId="menu">
      <button className="btn primary wide" onClick={() => ui.openDrawer(null)} data-testid="resume">
        Resume game
      </button>
      <button
        className="btn wide"
        onClick={() => ui.openDrawer('army')}
        data-testid="open-army-rules"
      >
        Army rules
      </button>
      <button
        className="btn wide"
        onClick={() => ui.openDrawer('battleplan')}
        data-testid="open-battleplan"
      >
        Battleplan rules
      </button>
      <button className="btn wide" onClick={() => setHelp(true)} data-testid="open-how-to-play">
        How to play
      </button>
      <button
        className="btn wide"
        onClick={() => {
          ui.openDrawer(null);
          useGame.getState().leaveToHome();
        }}
        data-testid="go-home"
      >
        Main menu
      </button>
      <p className="muted small">
        Start a new game or manage lists from the main menu. This game is saved and can be continued
        from there.
      </p>
      <section className="menu-section">
        <h3>Game record</h3>
        <p className="muted small">
          Seed {session.seed} · {session.history.length} actions. The record replays this game
          exactly; attach it to bug reports.
        </p>
        <button className="btn wide" onClick={copy}>
          Copy game record
        </button>
        {record && (
          <textarea
            className="record"
            readOnly
            value={record}
            onFocus={(e) => e.currentTarget.select()}
          />
        )}
      </section>
      <button className="btn wide" onClick={() => setAbout(true)} data-testid="open-about">
        About
      </button>
      <p className="muted small credits" data-testid="version-tag">
        AoS Mobile · {appVersion}
        <br />
        Game data from the community BSData project. Warhammer Age of Sigmar is © Games Workshop.
        Unofficial fan project.
        <br />
        <span data-testid="upload-note">
          Finished games are sent anonymously to improve the computer opponent.
        </span>
        <br />
        <span data-testid="npc-memory-note">
          The computer opponent learns from your games on this device
          {remembered > 0 ? ` (${remembered} remembered)` : ''}.
        </span>
      </p>
      {help && <HowToPlay onClose={() => setHelp(false)} />}
      {about && <About onClose={() => setAbout(false)} />}
    </Drawer>
  );
}
