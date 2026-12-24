/** Burning for Vengeance fugitive pick. */
import { useState } from 'react';
import type { Decision } from '../../engine/index.js';
import { useUnitNames } from '../board/layers.js';
import { dispatch } from '../game/actions.js';
import { useGameState } from '../game/hooks.js';
import { useUi } from '../game/uiStore.js';
import { SheetPrompt } from './Modal.js';
import { useBoardPrompt } from './useBoardPrompt.js';

/**
 * Burning for Vengeance: the candidates are outlined on the board. A name in the list picks at
 * once; a tap on the board, which can miss, picks one out and asks.
 */
export function FugitivePrompt({ d }: { d: Extract<Decision, { kind: 'fugitive' }> }) {
  const state = useGameState();
  const names = useUnitNames(state);
  const [hot, setHot] = useState<string | null>(null);
  const [tapped, setTapped] = useState<string | null>(null);
  const onTable = d.units.filter((id) => state.units[id]?.status === 'battlefield');
  useBoardPrompt(onTable, setTapped);
  const name = (id: string) => names.get(id) ?? state.units[id]?.name ?? id;
  const pick = (id: string) => dispatch({ t: 'choose', value: id });
  const show = (id: string) => {
    if (onTable.includes(id)) {
      useUi.getState().moveCamera({ kind: 'unit', unit: id, zoom: false, onlyIfHidden: true });
    }
  };
  return (
    <SheetPrompt title="Burning for Vengeance" testId="fugitive" label="Fugitive pick">
      <p>
        Pick an enemy Hero to be the <strong>fugitive</strong> for the rest of the battle, here or
        on the board. Quick Pursuit and Bring Them In are scored against it (or completed once it is
        gone).
      </p>
      <div className="stack">
        {d.units.map((id) => (
          <button
            key={id}
            className={`btn wide ${hot === id || tapped === id ? 'chosen' : ''}`}
            data-fugitive={id}
            onPointerEnter={(e) => e.pointerType === 'mouse' && (setHot(id), show(id))}
            onPointerLeave={(e) => e.pointerType === 'mouse' && setHot(null)}
            onClick={() => pick(id)}
          >
            {name(id)}
            {state.units[id]?.status === 'reserve' && (
              <span className="muted small"> · in reserve</span>
            )}
          </button>
        ))}
      </div>
      {tapped && (
        <div className="prompt-foot">
          <button
            className="btn primary grow"
            data-testid="fugitive-confirm"
            onClick={() => pick(tapped)}
          >
            Pick {name(tapped)}
          </button>
        </div>
      )}
    </SheetPrompt>
  );
}
