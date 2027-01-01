/**
 * The new-game choices (your list and the opponent's, which side you take, how to set up, an
 * optional seed), shared by the in-game menu and the home screen's New game screen (`screen`:
 * grouped into Battle, Armies and Options, the armies side by side on wide screens and the start
 * button kept in reach at the bottom). An illegal list can't be started.
 */
import { useMemo, useState, type CSSProperties } from 'react';
import { BATTLEPLANS, DEFAULT_BATTLEPLAN_ID, type BattleplanId } from '../../data/battlefield.js';
import { TOUGHEST_LIST_IDS, type ArmyList } from '../../data/lists.js';
import type { NpcStyle } from '../../ai/index.js';
import type { PlayerId } from '../../engine/index.js';
import { checkList } from '../../rules/army/legality.js';
import { BattleplanRules } from '../battleplans/BattleplanRules.js';
import { effectiveDeployMode, listHasDeployReserve } from '../game/deployMode.js';
import { useGame } from '../game/instance.js';
import { randomSeed } from '../game/store.js';
import { useUi } from '../game/uiStore.js';
import { ArmyLists } from '../lists/ArmyLists.js';
import { pickableLists, useSavedLists } from '../lists/savedLists.js';
import { factionColour } from '../factionColors.js';

const SIDES = ['Attacker', 'Defender'] as const;

const STYLES: { label: string; style: NpcStyle | undefined }[] = [
  { label: 'Standard', style: undefined },
  { label: 'Bold', style: 'bold' },
];

function ListSelect({
  label,
  testId,
  lists,
  value,
  toughest,
  onChange,
}: {
  label: string;
  testId: string;
  lists: ArmyList[];
  value: string;
  /** The lists the computer plays best, offered first (the opponent's picker). */
  toughest?: ReadonlySet<string>;
  onChange(id: string): void;
}) {
  const chosen = lists.find((l) => l.id === value);
  const option = (l: ArmyList) => (
    <option key={l.id} value={l.id}>
      {l.title}
      {checkList(l).legal ? '' : ' (not legal)'}
    </option>
  );
  const first = lists.filter((l) => toughest?.has(l.id));
  return (
    <label
      className="field army-field"
      style={{ '--faction': chosen ? factionColour(chosen.faction) : undefined } as CSSProperties}
    >
      <span className="muted small">{label}</span>
      <select
        className="select"
        aria-label={label}
        data-testid={testId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {first.length === 0 ? (
          lists.map(option)
        ) : (
          <>
            <optgroup label="Tougher: tournament lists">{first.map(option)}</optgroup>
            <optgroup label="Other lists">
              {lists.filter((l) => !first.includes(l)).map(option)}
            </optgroup>
          </>
        )}
      </select>
    </label>
  );
}

export function NewGameForm({
  initialSide,
  screen = false,
}: {
  initialSide: PlayerId;
  screen?: boolean;
}) {
  const newGame = useGame((s) => s.newGame);
  const played = useGame((s) => s.session.lists);
  const playedPlan = useGame((s) => s.session.battleplan);
  const saved = useSavedLists((s) => s.lists);
  const hidden = useSavedLists((s) => s.hidden);
  const lists = useMemo(() => pickableLists(saved, hidden), [saved, hidden]);
  const implementedPlans = useMemo(() => BATTLEPLANS.filter((p) => p.implemented), []);
  const [battleplan, setBattleplan] = useState<BattleplanId>(() =>
    implementedPlans.some((p) => p.id === playedPlan) ? playedPlan : DEFAULT_BATTLEPLAN_ID,
  );
  const [side, setSide] = useState<PlayerId>(initialSide);
  const [deploy, setDeploy] = useState<boolean>(true);
  const [style, setStyle] = useState<NpcStyle | undefined>(undefined);
  const [seed, setSeed] = useState('');
  const [mineId, setMine] = useState(played[initialSide].id);
  const [theirsId, setTheirs] = useState(played[initialSide === 0 ? 1 : 0].id);
  const [managing, setManaging] = useState(false);
  // A list that is gone (deleted since) falls back to the first list of its faction, else the first.
  const find = (id: string, fallback: ArmyList): ArmyList =>
    lists.find((l) => l.id === id) ??
    lists.find((l) => l.faction === fallback.faction) ??
    lists[0]!;
  const mine = find(mineId, played[initialSide]);
  const theirs = find(theirsId, played[initialSide === 0 ? 1 : 0]);
  const problems = [mine, theirs].flatMap((l, k) =>
    checkList(l).problems.map((p) => `${k === 0 ? 'Your' : "The opponent's"} list: ${p.message}`),
  );
  const reserveDeployRequired = useMemo(
    () => listHasDeployReserve(mine) || listHasDeployReserve(theirs),
    [mine, theirs],
  );
  const effectiveDeploy = effectiveDeployMode(deploy, [mine, theirs]);

  const start = () => {
    if (problems.length > 0) return;
    const ui = useUi.getState();
    const n = /^\d+$/.test(seed.trim()) ? Number(seed.trim()) : randomSeed();
    ui.reset();
    newGame(n, side, {
      deploy: effectiveDeploy,
      lists: side === 0 ? [mine, theirs] : [theirs, mine],
      battleplan,
      ...(style ? { style } : {}),
    });
    ui.moveCamera({ kind: 'fit' });
  };

  return (
    <section className={screen ? 'setup-form' : 'menu-section'}>
      {!screen && <h3>New game</h3>}
      <div className="setup-group">
        {screen && <h2 className="setup-group-title">Battle</h2>}
        <label className="field">
          <span className="muted small">Battleplan</span>
          <select
            className="select"
            aria-label="Battleplan"
            data-testid="pick-battleplan"
            value={battleplan}
            onChange={(e) => setBattleplan(e.target.value as BattleplanId)}
          >
            {implementedPlans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <details className="battleplan-details" data-testid="battleplan-details">
          <summary>How this battleplan works</summary>
          <BattleplanRules id={battleplan} />
        </details>
      </div>
      <div className="setup-group">
        {screen && <h2 className="setup-group-title">Armies</h2>}
        <div className="armies">
          <ListSelect
            label="Your army"
            testId="pick-mine"
            lists={lists}
            value={mine.id}
            onChange={setMine}
          />
          {screen && (
            <span className="armies-vs" aria-hidden="true">
              vs
            </span>
          )}
          <ListSelect
            label="Opponent's army"
            testId="pick-theirs"
            lists={lists}
            value={theirs.id}
            toughest={TOUGHEST_LIST_IDS}
            onChange={setTheirs}
          />
        </div>
        <div className="setup-options">
          <div>
            <p className="muted small">Computer opponent</p>
            <div className="seg" role="radiogroup" aria-label="Computer opponent">
              {STYLES.map((o) => (
                <button
                  key={o.label}
                  role="radio"
                  aria-checked={style === o.style}
                  className={`seg-btn ${style === o.style ? 'on' : ''}`}
                  onClick={() => setStyle(o.style)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        {style === 'bold' && (
          <p className="muted small" data-testid="bold-note">
            The bold opponent charges from farther away and attacks more in the first three rounds.
          </p>
        )}
        <button className="btn" onClick={() => setManaging(true)} data-testid="open-lists">
          Build and manage lists
        </button>
        {managing && <ArmyLists onClose={() => setManaging(false)} />}
      </div>
      <div className="setup-group">
        {screen && <h2 className="setup-group-title">Options</h2>}
        <div className="setup-options">
          <div>
            <p className="muted small">Play as</p>
            <div className="seg" role="radiogroup" aria-label="Play as">
              {([0, 1] as PlayerId[]).map((p) => (
                <button
                  key={p}
                  role="radio"
                  aria-checked={side === p}
                  className={`seg-btn ${side === p ? 'on' : ''}`}
                  onClick={() => setSide(p)}
                >
                  {SIDES[p]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="muted small">Setup</p>
            <div className="seg" role="radiogroup" aria-label="Setup mode">
              <button
                role="radio"
                aria-checked={deploy}
                className={`seg-btn ${deploy ? 'on' : ''}`}
                onClick={() => setDeploy(true)}
              >
                Alternating deploy
              </button>
              <button
                role="radio"
                aria-checked={!deploy}
                className={`seg-btn ${!deploy ? 'on' : ''}`}
                onClick={() => setDeploy(false)}
              >
                Quick start
              </button>
            </div>
          </div>
        </div>
        {!deploy && reserveDeployRequired && (
          <p className="muted small" data-testid="quick-start-deploy-note">
            Deployment will run because an army has reserve / deep-strike abilities.
          </p>
        )}
        <label className="field">
          <span className="muted small">Seed (optional)</span>
          <input
            inputMode="numeric"
            className="input"
            placeholder="random"
            value={seed}
            onChange={(e) => setSeed(e.target.value)}
          />
        </label>
      </div>
      {problems.length > 0 && (
        <ul className="problems" data-testid="pick-problems">
          {problems.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
      )}
      <div className={screen ? 'setup-start' : undefined}>
        <button
          className={screen ? 'tape' : 'btn wide'}
          onClick={start}
          disabled={problems.length > 0}
          data-testid="start-new-game"
        >
          {screen ? <span className="tape-title">Start new game</span> : 'Start new game'}
        </button>
      </div>
    </section>
  );
}
