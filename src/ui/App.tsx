/** The app shell: top bar, battlefield, bottom sheet, drawers and prompts. */
import { useEffect, useRef } from 'react';
import { Board } from './board/Board.js';
import { ArmyRules } from './drawers/ArmyRules.js';
import { BattleplanDrawer } from './drawers/BattleplanDrawer.js';
import { LogDrawer } from './drawers/LogDrawer.js';
import { Menu } from './drawers/Menu.js';
import { Roster } from './drawers/Roster.js';
import { TacticsDrawer } from './drawers/TacticsDrawer.js';
import { startAttack } from './game/actions.js';
import { beginDraft, isChameleon } from './game/draftActions.js';
import { engine } from './game/engine.js';
import { homeUnits } from './game/homeUnits.js';
import { useDecision, useGameState, useHuman, useHumanDecision } from './game/hooks.js';
import { useGame } from './game/instance.js';
import { PACE_MS, useSettings } from './game/settings.js';
import { useUi } from './game/uiStore.js';
import { StartScreen } from './StartScreen.js';
import { DoubleTurnBanner } from './hud/DoubleTurnBanner.js';
import { DiceMoment } from './hud/DiceMoment.js';
import { LatestActions } from './hud/LatestActions.js';
import { TopBar } from './hud/TopBar.js';
import { TurnSummary, useTurnSummary } from './hud/TurnSummary.js';
import { useKeyboard } from './hud/useKeyboard.js';
import { currentGameMemory } from './npc/memory.js';
import { createNpcClient } from './npc/npcClient.js';
import { Chooser, ConfirmDialog, DecisionPrompts, GameEnd } from './prompts/Prompts.js';
import { Sheet } from './sheet/Sheet.js';

/** How long the computer waits for the dice being shown. */
const DICE_WAIT_MS = 1200;
const npc = createNpcClient(() => engine, undefined, {
  memory: currentGameMemory,
  style: () => useGame.getState().session.npc?.style,
});

/** Keeps drafts and attack panels in step with the engine's decision. */
function useDecisionSync(): void {
  const state = useGameState();
  const d = useDecision();
  const human = useHuman();
  useEffect(() => {
    const ui = useUi.getState();
    const mine = !!d && d.player === human;
    if (mine && d.kind === 'place') {
      if (!ui.draft || ui.draft.unit !== d.unit) {
        beginDraft(state, d.unit, true);
        ui.select(d.unit);
        // A unit set up from ambush starts off the board: show the whole battlefield.
        if (isChameleon(state)) ui.moveCamera({ kind: 'fit' });
      }
    } else if (ui.draft) {
      ui.setDraft(null);
    }
    if (mine && d.kind === 'targets') {
      if (!ui.attack || ui.attack.unit !== d.unit || ui.attack.mode !== d.mode)
        startAttack(d.unit, d.mode);
    } else if (ui.attack && (ui.attack.mode === 'fight' || !mine || d.kind !== 'main')) {
      ui.setAttack(null);
    }
  }, [state, d, human]);
}

/** Lets the computer answer its decisions, one at a time, slowly enough to follow. */
function useNpc(): void {
  const state = useGameState();
  const human = useHuman();
  const fast = useGame((s) => s.fast);
  const pace = useSettings((s) => s.pace);
  useEffect(() => {
    const d = engine.decision(state);
    if (!d || d.player === human) return;
    let cancelled = false;
    const timer = setTimeout(
      () => {
        useUi.getState().setNpcThinking(true);
        void npc
          .chooseAction(state)
          .catch((err: unknown) => {
            console.warn('The NPC failed to choose an action; using the default action.', err);
            return null;
          })
          .finally(() => {
            if (!cancelled) useUi.getState().setNpcThinking(false);
          })
          .then((action) => {
            if (cancelled || useGame.getState().session.state !== state) return;
            // An action the engine rejects would leave the game waiting forever: fall back to
            // the engine's default action, which is always legal.
            if (action && useGame.getState().dispatch(action)) return;
            if (action)
              console.warn('The engine rejected the NPC action; using the default.', action);
            useGame.getState().dispatch(engine.defaultAction(state));
          });
      },
      // The dice of a charge or a spell are seen to land before the computer goes on.
      fast ? 0 : Math.max(PACE_MS[pace], useUi.getState().dice ? DICE_WAIT_MS : 0),
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
      useUi.getState().setNpcThinking(false);
    };
  }, [state, human, fast, pace]);
}

/** Follows what the opponent does with the camera. */
function useNpcCamera(): void {
  const focus = useGame((s) => s.lastFocus);
  useEffect(() => {
    if (!focus) return;
    const { session } = useGame.getState();
    const last = session.history[session.history.length - 1];
    if (!last || last.actor === session.humanPlayer) return;
    useUi
      .getState()
      .moveCamera({ kind: 'unit', unit: focus.unit, zoom: false, onlyIfHidden: true });
  }, [focus]);
}

/** The sheet takes its new height first: the board keeps clear of it. */
const SETTLE_MS = 60;

/**
 * Each of the player's phases opens with the units it is about in view. Between the fights of one
 * phase the camera stays on the last one, unless no unit that can fight is in view any more.
 */
function useHomeCamera(): void {
  const state = useGameState();
  const human = useHuman();
  const kind = useHumanDecision()?.kind;
  const gameId = useGame((s) => s.gameId);
  const opened = useRef('');
  useEffect(() => {
    if (kind !== 'main' && kind !== 'fightPick') return;
    const phase = `${gameId}:${state.round}:${state.turnIndex}:${state.phase}`;
    if (kind === 'main' && opened.current === phase) return;
    const timer = setTimeout(() => {
      const enough = opened.current === phase ? 'one' : 'all';
      opened.current = phase;
      useUi.getState().moveCamera({ kind: 'home', ...homeUnits(engine, state, human), enough });
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [kind, state, human, gameId]);
}

/** The scores of the turn that just ended first, then whatever the player must answer next. */
function SummaryThenPrompts() {
  const { latest, dismiss } = useTurnSummary();
  if (latest) return <TurnSummary latest={latest} dismiss={dismiss} />;
  return (
    <>
      <DoubleTurnBanner />
      <DecisionPrompts />
      <GameEnd />
    </>
  );
}

function Game() {
  useDecisionSync();
  useNpc();
  useNpcCamera();
  useHomeCamera();
  useKeyboard();
  const drawer = useUi((s) => s.drawer);
  const gameId = useGame((s) => s.gameId);
  // "Don't ask again this phase" is about one game's phase.
  useEffect(() => useUi.setState({ muted: null, painPlan: null }), [gameId]);
  return (
    <main className="app" key={gameId}>
      <TopBar />
      <LatestActions />
      <div className="stage">
        <Board />
        <DiceMoment />
        <Sheet />
      </div>
      <Chooser />
      <SummaryThenPrompts />
      <ConfirmDialog />
      {drawer === 'roster' && <Roster />}
      {drawer === 'log' && <LogDrawer />}
      {drawer === 'army' && <ArmyRules />}
      {drawer === 'menu' && <Menu />}
      {drawer === 'tactics' && <TacticsDrawer />}
      {drawer === 'battleplan' && <BattleplanDrawer />}
    </main>
  );
}

export function App() {
  const started = useGame((s) => s.started);
  return started ? <Game /> : <StartScreen />;
}
