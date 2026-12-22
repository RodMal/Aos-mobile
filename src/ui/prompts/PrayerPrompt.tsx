/** A chanting roll that answers the prayer: use it now, or bank the ritual points. */
import { useEffect, useState } from 'react';
import type { Decision, UnitId } from '../../engine/index.js';
import { dispatch } from '../game/actions.js';
import { useGameState } from '../game/hooks.js';
import { unitLabels } from '../game/unitNames.js';
import { useUi } from '../game/uiStore.js';
import { Modal, PeekBar } from './Modal.js';

export function PrayerPrompt({ d }: { d: Extract<Decision, { kind: 'prayer' }> }) {
  const state = useGameState();
  const [peek, setPeek] = useState(false);
  // A high chant (Song Of War on 10+) takes a second target: the player picks it here.
  const others = d.secondTargets;
  const [second, setSecond] = useState<UnitId | 'none'>(d.secondTarget ?? 'none');
  const setFlagged = useUi((s) => s.setFlagged);
  const flagged = second === 'none' ? '' : second;
  useEffect(() => {
    if (!others) return;
    setFlagged(flagged ? [flagged] : []);
    return () => setFlagged([]);
  }, [others, flagged, setFlagged]);
  if (peek) return <PeekBar label="Prayer" onReopen={() => setPeek(false)} />;
  const unit = state.units[d.unit]?.name ?? 'The Priest';
  const labels = unitLabels(state, others ?? []);
  return (
    <Modal title="Prayer answered" testId="prayer">
      <p>
        {unit} chants {d.ability}: a roll of <strong>{d.die}</strong>
        {d.banked > 0 ? ` and ${d.banked} banked` : ''} makes <strong>{d.points}</strong> ritual
        points, enough for the chanting value of {d.targetValue}. Use the prayer now, or keep the
        points for a later chant.
      </p>
      {others && (
        <>
          <p>
            <strong>High chant:</strong> you can pick a second target.
          </p>
          <div
            className="row-chips"
            role="radiogroup"
            aria-label="Second target"
            data-testid="prayer-second"
          >
            {[...others, 'none' as const].map((id) => (
              <button
                key={id}
                role="radio"
                aria-checked={second === id}
                className={`chip ${second === id ? 'chosen' : ''}`}
                data-target={id}
                onClick={() => setSecond(id)}
              >
                {id === 'none' ? 'No second target' : labels.get(id)}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="stack">
        {others && (
          <button className="btn wide" data-testid="prayer-see-map" onClick={() => setPeek(true)}>
            See the map
          </button>
        )}
        <button
          className="btn primary wide"
          data-testid="prayer-use"
          onClick={() => dispatch({ t: 'choose', value: others ? `use:${second}` : 'use' })}
        >
          Use the prayer now
        </button>
        <button
          className="btn wide"
          data-testid="prayer-bank"
          onClick={() => dispatch({ t: 'choose', value: 'bank' })}
        >
          Bank {d.points} ritual points
        </button>
      </div>
    </Modal>
  );
}
