/**
 * The home screen, what loading the page shows: continue the saved game, set up a new one, build
 * and manage army lists, how to play and about. The new-game setup is a screen of its own.
 */
import { useMemo, useState } from 'react';
import { factionLabel, factionSlugs } from '../data/catalog.js';
import { About } from './drawers/About.js';
import { HowToPlay } from './drawers/HowToPlay.js';
import { NewGameForm } from './drawers/NewGameForm.js';
import { factionColour } from './factionColors.js';
import { useGame } from './game/instance.js';
import { Icon } from './components/Icon.js';
import { ArmyLists } from './lists/ArmyLists.js';

/** The app's mark: an objective marker, as drawn on the battlefield, inside a ring. */
function Emblem() {
  return (
    <svg className="home-emblem" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle
        cx="32"
        cy="32"
        r="23"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeDasharray="3 4"
        opacity="0.6"
      />
      <path d="M32 14 L44 32 L32 50 L20 32 Z" fill="currentColor" />
    </svg>
  );
}

/** "Sylvaneth against Seraphon, round 2": what Continue picks up. */
function useSavedGameLine(): string {
  const session = useGame((s) => s.session);
  const [a, b] = session.lists;
  const mine = session.humanPlayer === 0 ? a : b;
  const theirs = session.humanPlayer === 0 ? b : a;
  return `${factionLabel(mine.faction)} against ${factionLabel(theirs.faction)}, round ${session.state.round}`;
}

function SavedGameLine() {
  return <span className="home-action-sub">{useSavedGameLine()}</span>;
}

function FactionRoster() {
  const slugs = useMemo(() => factionSlugs(), []);
  return (
    <section className="home-roster" aria-label="Factions">
      <p className="home-roster-head">{slugs.length} factions to play</p>
      <ul>
        {slugs.map((slug) => (
          <li key={slug}>
            <span className="faction-dot" style={{ background: factionColour(slug) }} />
            {factionLabel(slug)}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function StartScreen() {
  const canContinue = useGame((s) => s.canContinue);
  const resume = useGame((s) => s.resume);
  const outdated = useGame((s) => s.outdated);
  const packNotice = useGame((s) => s.packNotice);
  const humanPlayer = useGame((s) => s.session.humanPlayer);
  const [view, setView] = useState<'home' | 'new'>('home');
  const [help, setHelp] = useState(false);
  const [about, setAbout] = useState(false);
  const [lists, setLists] = useState(false);

  if (view === 'new') {
    return (
      <main className="start-screen setup-screen" data-testid="start-screen">
        <div className="setup">
          <header className="setup-head">
            <button
              className="icon-btn back-btn"
              onClick={() => setView('home')}
              aria-label="Back to the home screen"
              data-testid="setup-back"
            >
              <Icon name="back" />
            </button>
            <h1>New game</h1>
          </header>
          <NewGameForm initialSide={canContinue ? humanPlayer : 0} screen />
        </div>
      </main>
    );
  }

  return (
    <main className="start-screen home" data-testid="start-screen">
      <div className="home-grid">
        <section className="home-brand">
          <Emblem />
          <h1 className="home-title">AoS Mobile</h1>
          <p className="home-tagline">
            Play Age of Sigmar against a computer opponent, on your phone or at your desk.
          </p>
          <FactionRoster />
        </section>
        <nav className="home-menu" aria-label="Main menu">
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
            <button className="home-action primary" onClick={resume} data-testid="continue-game">
              <span className="home-action-title">Continue</span>
              <SavedGameLine />
            </button>
          )}
          <button
            className={`home-action ${canContinue ? '' : 'primary'}`}
            onClick={() => setView('new')}
            data-testid="home-new-game"
          >
            <span className="home-action-title">New game</span>
            <span className="home-action-sub">Pick a battleplan and two armies</span>
          </button>
          <button className="home-action" onClick={() => setLists(true)} data-testid="open-lists">
            <span className="home-action-title">Army lists</span>
            <span className="home-action-sub">Build, import, copy and delete lists</span>
          </button>
          <div className="home-row">
            <button className="btn" onClick={() => setHelp(true)} data-testid="open-how-to-play">
              How to play
            </button>
            <button className="btn" onClick={() => setAbout(true)} data-testid="open-about">
              About
            </button>
          </div>
          <p className="muted small credits">
            Game data from the community BSData project. Warhammer Age of Sigmar is © Games
            Workshop. Unofficial fan project.
          </p>
        </nav>
      </div>
      {lists && <ArmyLists onClose={() => setLists(false)} />}
      {help && <HowToPlay onClose={() => setHelp(false)} />}
      {about && <About onClose={() => setAbout(false)} />}
    </main>
  );
}
