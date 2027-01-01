/** New game, resume, army rules, and the game record for bug reports. */
import { useState } from 'react';
import { version as appVersion } from '../../../package.json';
import { useGame } from '../game/instance.js';
import { toRecord } from '../game/session.js';
import { changeSettings, PACES, useSettings } from '../game/settings.js';
import { rememberedGames } from '../npc/memory.js';
import { useUi } from '../game/uiStore.js';
import { About } from './About.js';
import { Drawer } from './Drawer.js';
import { HowToPlay } from './HowToPlay.js';
import { SharedGames } from './SharedGames.js';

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
      <SettingsSection />
      <section className="menu-section">
        <h3>Game record</h3>
        <p className="muted small">
          Seed {session.seed} · {session.history.length} actions. The record replays this game
          exactly; attach it to bug reports.
          {session.npc?.style === 'bold' && ' You are playing the bold opponent.'}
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
      <SharedGames />
      <button className="btn wide" onClick={() => setAbout(true)} data-testid="open-about">
        About
      </button>
      <p className="muted small credits" data-testid="version-tag">
        AoS Mobile · {appVersion}
        <br />
        Game data from the community BSData project. Warhammer Age of Sigmar is © Games Workshop.
        Unofficial fan project.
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

function SettingsSection() {
  const settings = useSettings();
  return (
    <section className="menu-section" data-testid="settings">
      <h3>Settings</h3>
      <div className="choice-row" role="radiogroup" aria-label="Opponent's speed">
        <span>Opponent&apos;s speed</span>
        {PACES.map((p) => (
          <button
            key={p}
            role="radio"
            aria-checked={settings.pace === p}
            className={`btn small-btn ${settings.pace === p ? 'chosen' : ''}`}
            data-testid={`pace-${p}`}
            onClick={() => changeSettings({ pace: p })}
          >
            {p[0]!.toUpperCase() + p.slice(1)}
          </button>
        ))}
      </div>
      <label className="toggle">
        <input
          type="checkbox"
          checked={settings.askEvery}
          data-testid="ask-every"
          onChange={(e) => changeSettings({ askEvery: e.target.checked })}
        />
        Ask about every reaction
      </label>
      <p className="muted small">
        Off, the game asks only when a reaction could change something, and skips All-out Defence
        when it would save almost nothing.
      </p>
      <label className="toggle">
        <input
          type="checkbox"
          checked={settings.dice}
          data-testid="dice-switch"
          onChange={(e) => changeSettings({ dice: e.target.checked })}
        />
        Roll dice on screen for charges and big spells
      </label>
      {settings.dice && 'vibrate' in navigator && (
        <label className="toggle">
          <input
            type="checkbox"
            checked={settings.vibrate}
            data-testid="vibrate-switch"
            onChange={(e) => changeSettings({ vibrate: e.target.checked })}
          />
          Vibrate when they land
        </label>
      )}
    </section>
  );
}
