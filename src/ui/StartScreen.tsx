/**
 * The home screen, what loading the page shows: continue the saved game, set up a new one, build
 * and manage army lists, how to play and about. The new-game setup is a screen of its own.
 */
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { factionLabel, factionSlugs } from '../data/catalog.js';
import { About } from './drawers/About.js';
import { HowToPlay } from './drawers/HowToPlay.js';
import { NewGameForm } from './drawers/NewGameForm.js';
import { factionColour } from './factionColors.js';
import { useGame } from './game/instance.js';
import { Icon } from './components/Icon.js';
import { ArmyLists } from './lists/ArmyLists.js';

/** "Sylvaneth against Seraphon, round 2": what Continue picks up. */
function useSavedGameLine(): string {
  const session = useGame((s) => s.session);
  const [a, b] = session.lists;
  const mine = session.humanPlayer === 0 ? a : b;
  const theirs = session.humanPlayer === 0 ? b : a;
  return `${factionLabel(mine.faction)} against ${factionLabel(theirs.faction)}, round ${session.state.round}`;
}

function SavedGameLine() {
  return <span className="tape-sub">{useSavedGameLine()}</span>;
}

function FactionRoster() {
  const slugs = useMemo(() => factionSlugs(), []);
  return (
    <section className="home-roster" aria-label="Factions">
      <p className="home-roster-head">{slugs.length} factions to play</p>
      <ul>
        {slugs.map((slug) => (
          <li key={slug}>
            <span
              className="base"
              style={{ '--faction': factionColour(slug) } as CSSProperties}
              aria-hidden="true"
            />
            {factionLabel(slug)}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A ruled row on the mat: a secondary place to go from the home screen. */
function HomeLink({
  title,
  sub,
  onClick,
  testId,
}: {
  title: string;
  sub?: ReactNode;
  onClick: () => void;
  testId: string;
}) {
  return (
    <li>
      <button className="home-link" onClick={onClick} data-testid={testId}>
        <span className="home-link-text">
          <span className="home-link-title">{title}</span>
          {sub && <span className="home-link-sub">{sub}</span>}
        </span>
        <Icon name="chevron" />
      </button>
    </li>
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

  const newGame = () => setView('new');
  return (
    <main className="start-screen home" data-testid="start-screen">
      <div className="home-grid">
        <header className="home-brand">
          <h1 className="home-title">
            <span>AoS</span> <span>Mobile</span>
          </h1>
          <p className="home-tagline">
            Play Age of Sigmar against a computer opponent, on your phone or at your desk.
          </p>
        </header>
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
          {canContinue ? (
            <button className="tape" onClick={resume} data-testid="continue-game">
              <span className="tape-title">Continue</span>
              <SavedGameLine />
            </button>
          ) : (
            <button className="tape" onClick={newGame} data-testid="home-new-game">
              <span className="tape-title">New game</span>
              <span className="tape-sub">Pick a battleplan and two armies</span>
            </button>
          )}
          <ul className="home-links">
            {canContinue && (
              <HomeLink
                title="New game"
                sub="Pick a battleplan and two armies"
                onClick={newGame}
                testId="home-new-game"
              />
            )}
            <HomeLink
              title="Army lists"
              sub="Build, import, copy and delete lists"
              onClick={() => setLists(true)}
              testId="open-lists"
            />
            <HomeLink title="How to play" onClick={() => setHelp(true)} testId="open-how-to-play" />
            <HomeLink title="About" onClick={() => setAbout(true)} testId="open-about" />
          </ul>
        </nav>
        <FactionRoster />
        <p className="muted small credits">
          Game data from the community BSData project. Warhammer Age of Sigmar is © Games Workshop.
          Unofficial fan project.
        </p>
      </div>
      {lists && <ArmyLists onClose={() => setLists(false)} />}
      {help && <HowToPlay onClose={() => setHelp(false)} />}
      {about && <About onClose={() => setAbout(false)} />}
    </main>
  );
}
