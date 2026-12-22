/** Glamourweave: re-roll a failed hit, wound or save roll, or keep the re-roll for a later one. */
import { useEffect, useState } from 'react';
import type { ReactionOption } from '../../engine/index.js';
import { dispatch } from '../game/actions.js';
import { useGameState } from '../game/hooks.js';
import { useGame } from '../game/instance.js';
import { rerollDeclined } from '../game/rerolls.js';
import { useUi } from '../game/uiStore.js';
import { Modal, PeekBar } from './Modal.js';

const ROLL_NAMES = { hit: 'hit roll', wound: 'wound roll', save: 'save roll' } as const;

export function RerollPrompt({ option }: { option: ReactionOption }) {
  const state = useGameState();
  const [peek, setPeek] = useState(false);
  const setFlagged = useUi((s) => s.setFlagged);
  const roll = option.reroll!;
  // Asked once per kind of roll in a phase: a later one is kept too, without asking.
  const declined = useGame((s) => rerollDeclined(s.session.history, s.session.state, option));
  useEffect(() => {
    // `state` guards against answering whatever comes next if the effect runs twice.
    if (declined && useGame.getState().session.state === state) dispatch({ t: 'pass' });
  }, [declined, state]);
  useEffect(() => {
    if (declined) return;
    setFlagged([option.unit]);
    return () => setFlagged([]);
  }, [declined, option.unit, setFlagged]);
  if (declined) return null;
  if (peek) return <PeekBar onReopen={() => setPeek(false)} />;
  const name = state.units[option.unit]?.name ?? option.unit;
  const target = state.units[roll.target]?.name ?? roll.target;
  const source = roll.source ?? 'Glamourweave';
  // Glamourweave is once per turn since the December 2026 battlescroll (I96); other sources
  // (Calculate Firing Solution) stay once per phase.
  const period = source === 'Glamourweave' ? 'turn' : 'phase';
  return (
    <Modal title={source} testId="reaction">
      <p data-testid="reroll-text">
        {roll.kind === 'save' ? (
          <>
            <strong>{name}</strong> failed a save roll against {roll.weapon}:{' '}
            <strong>{roll.die}</strong>.
          </>
        ) : (
          <>
            <strong>{name}</strong> failed a {ROLL_NAMES[roll.kind]} with {roll.weapon} against{' '}
            {target}: <strong>{roll.die}</strong>.
          </>
        )}
      </p>
      <p className="muted small">
        {source} lets this unit re-roll one {roll.kind} roll each {period}. If you keep this one,
        you are not asked about its {ROLL_NAMES[roll.kind]}s again this phase
        {period === 'turn' ? '; the re-roll is still there in a later phase' : ''}.
      </p>
      <div className="stack">
        <button className="btn wide" data-testid="reaction-see-map" onClick={() => setPeek(true)}>
          See the map
        </button>
        <button
          className="btn wide"
          data-testid="reroll-use"
          onClick={() => dispatch({ t: 'ability', unit: option.unit, abilityId: 'glamourweave' })}
        >
          Re-roll the {roll.die}
        </button>
        <button
          className="btn primary wide"
          data-testid="reroll-keep"
          onClick={() => dispatch({ t: 'pass' })}
        >
          Keep it
        </button>
      </div>
    </Modal>
  );
}
