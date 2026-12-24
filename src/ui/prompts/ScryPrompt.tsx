/**
 * Scry the Stars (2026): pick up to X units, X the asterisms witnessed (Astral Meditations
 * counting, I280), for Ward (5+).
 */
import { useState } from 'react';
import type { Decision } from '../../engine/index.js';
import { dispatch } from '../game/actions.js';
import { useGameState } from '../game/hooks.js';
import { useUnitNames } from '../board/layers.js';
import { SheetPrompt } from './Modal.js';
import { useBoardPrompt } from './useBoardPrompt.js';

export function ScryPrompt({ d }: { d: Extract<Decision, { kind: 'scry' }> }) {
  const state = useGameState();
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (id: string) =>
    setPicked((p) =>
      p.includes(id) ? p.filter((x) => x !== id) : p.length < d.max ? [...p, id] : p,
    );
  const names = useUnitNames(state);
  useBoardPrompt(d.units, toggle);
  return (
    <SheetPrompt title="Scry the Stars" testId="scry-stars" label="Choice">
      <p>
        {state.units[d.unit]?.name ?? 'The unit'} scries the stars: visible friendly Seraphon units
        wholly within 12&quot; of it have Ward (5+) until the start of your next turn. Pick{' '}
        {d.max === 1 ? 'a unit' : `up to ${d.max} units`} (one for each asterism witnessed).
      </p>
      <div className="row-chips" role="group" aria-label="Units">
        {d.units.map((id) => (
          <button
            key={id}
            className={`chip ${picked.includes(id) ? 'chosen' : ''}`}
            aria-pressed={picked.includes(id)}
            data-scry={id}
            onClick={() => toggle(id)}
          >
            {names.get(id) ?? id}
          </button>
        ))}
      </div>
      <div className="prompt-foot">
        <button
          className="btn primary grow"
          data-testid="scry-confirm"
          disabled={picked.length === 0}
          onClick={() => dispatch({ t: 'choose', value: picked.join(',') })}
        >
          Give Ward (5+)
        </button>
      </div>
    </SheetPrompt>
  );
}
