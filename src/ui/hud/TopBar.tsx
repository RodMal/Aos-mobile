/** Round, turn, phase track and the score. */
import { PHASES, type Phase, type PlayerId } from '../../engine/index.js';
import { phaseName } from '../game/actions.js';
import { playerName, scenario } from '../game/engine.js';
import { useDecision, useDoubleTurn, useGameState, useHuman } from '../game/hooks.js';
import { deciderLabel } from '../game/decider.js';
import { useUi } from '../game/uiStore.js';
import { Icon } from '../components/Icon.js';
import { tacticCardsView } from '../game/tactics.js';

/** A phase in one short word, for a phone. */
const SHORT_PHASES: Record<Phase, string> = {
  hero: 'Hero',
  movement: 'Move',
  shooting: 'Shoot',
  charge: 'Charge',
  combat: 'Fight',
  end: 'End',
};

/**
 * One side at a glance: victory points, a dot for each tier of its battle tactics (a row per
 * card), command points, fury and rage dice. The side whose turn it is stands out.
 */
function SideCard({ player, side }: { player: PlayerId; side: 'you' | 'enemy' }) {
  const state = useGameState();
  const p = state.players[player];
  const mark = side === 'you' ? 'friendly' : 'enemy';
  return (
    <span
      className={`side-card ${mark} ${state.active === player ? 'active' : ''}`}
      title={playerName(player)}
    >
      <span className="side-points">
        <span className="side-name">
          <span className={`side-mark ${mark}`} aria-hidden="true" />
          {side === 'you' ? 'You' : 'Them'}
        </span>
        <span className="vp" data-testid={`vp-${side}`}>
          {p.vp}
        </span>
      </span>
      <span className="side-tactics">
        <span className="side-caption">Tactics</span>
        <span className={`tactics-pips ${mark}`}>
          {tacticCardsView(scenario.armies[player].tacticCards, state, player).map((c) => (
            <span key={c.id} className="pip-group" title={c.name}>
              {c.tiers.map((t) => (
                <span key={t.tier} className={`pip ${t.status}`} />
              ))}
            </span>
          ))}
        </span>
      </span>
      <span className="side-pools">
        <span title="Command points">{p.cp} CP</span>
        {p.furyLevel != null && (
          <span data-testid={`fury-${side}`}>
            <span title="Fury level">Fury {p.furyLevel}</span>{' '}
            <span title="Rage dice">Rage {p.rageDice ?? 0}</span>
          </span>
        )}
      </span>
    </span>
  );
}

export function TopBar() {
  const state = useGameState();
  const human = useHuman();
  const openDrawer = useUi((s) => s.openDrawer);
  const thinking = useUi((s) => s.npcThinking);
  const enemy = human === 0 ? 1 : 0;
  const yourTurn = state.active === human;
  const decision = useDecision();
  const decider = deciderLabel(decision, state.active, human, playerName);
  const double = useDoubleTurn() !== null;
  const phaseIndex = PHASES.indexOf(state.phase);
  return (
    <header className="topbar" data-testid="topbar">
      <div className="topbar-row">
        <button
          className="icon-btn"
          aria-label="Menu"
          onClick={() => openDrawer('menu')}
          data-testid="menu-button"
        >
          <Icon name="menu" />
        </button>
        <div className={`round ${decider ? 'deciding' : ''}`} data-testid="round">
          <span className="round-line">
            <span className="round-label">Round {state.round}</span>
            <span className="round-of">/{scenario.rounds}</span>
          </span>
          <span
            className={`turn-chip ${yourTurn ? 'friendly' : 'enemy'}`}
            data-testid="turn"
            data-double={double || undefined}
            title={`${playerName(state.active)}${double ? ', two turns in a row' : ''}`}
          >
            {yourTurn ? 'Your turn' : 'Their turn'}
          </span>
          {decider && (
            <span
              className={`turn-chip decider ${decision?.player === human ? 'friendly' : 'enemy'}`}
              data-testid="decider"
            >
              {decider}
            </span>
          )}
        </div>
        <button
          className="sides"
          aria-label="Score and battle tactics"
          title="Battle tactics"
          onClick={() => openDrawer('tactics')}
          data-testid="tactics-button"
        >
          <SideCard player={human} side="you" />
          <SideCard player={enemy} side="enemy" />
        </button>
      </div>
      <ol
        className={`phases ${yourTurn ? 'friendly' : 'enemy'}`}
        aria-label="Phase"
        data-testid="phase"
      >
        {PHASES.map((p, i) => (
          <li
            key={p}
            className={i === phaseIndex ? 'current' : i < phaseIndex ? 'done' : ''}
            aria-current={i === phaseIndex ? 'step' : undefined}
          >
            {i === phaseIndex ? (
              phaseName(p)
            ) : (
              <>
                <span className="phase-short">{SHORT_PHASES[p]}</span>
                <span className="phase-long">{phaseName(p)}</span>
              </>
            )}
          </li>
        ))}
      </ol>
      {thinking && (
        <span className="thinking" data-testid="thinking" role="status">
          Thinking…
        </span>
      )}
    </header>
  );
}
