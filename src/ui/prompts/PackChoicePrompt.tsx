/**
 * A private faction pack's question (`packChoice`): pick `min` to `max` of the options. With
 * `max` 1 and `min` 1 each option is one tap; otherwise the options toggle and a button confirms.
 * The text comes from the pack, so this component names nothing of any faction.
 */
import { useEffect, useState } from 'react';
import type { Decision } from '../../engine/index.js';
import { dispatch } from '../game/actions.js';
import { SET_ABLAZE_KEY } from '../../rules/core/setAblaze.js';
import { useUi } from '../game/uiStore.js';
import { Modal, SheetPrompt } from './Modal.js';

export function PackChoicePrompt({
  d,
}: {
  d: Extract<Decision, { kind: 'packChoice' | 'battleplanChoice' }>;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const single = d.min === 1 && d.max === 1;
  const toggle = (id: string) =>
    setPicked((p) =>
      p.includes(id) ? p.filter((x) => x !== id) : p.length < d.max ? [...p, id] : p,
    );
  // Set Ablaze: the board shows which terrain features can be picked, and stays in view.
  const ablaze = d.kind === 'packChoice' && d.key === SET_ABLAZE_KEY;
  const setFlaggedTerrain = useUi((s) => s.setFlaggedTerrain);
  const flags = ablaze ? (picked.length > 0 ? picked : d.options.map((o) => o.id)).join(',') : '';
  useEffect(() => {
    if (!flags) return;
    setFlaggedTerrain(flags.split(','));
    return () => setFlaggedTerrain([]);
  }, [flags, setFlaggedTerrain]);
  const enough = picked.length >= d.min && picked.length <= d.max;
  const body = (
    <>
      <p>{d.prompt}</p>
      <div className="stack" role="group" aria-label={d.title}>
        {d.options.map((o) => (
          <button
            key={o.id}
            className={`btn wide ${picked.includes(o.id) ? 'chosen' : ''}`}
            aria-pressed={single ? undefined : picked.includes(o.id)}
            data-pack-option={o.id}
            onClick={() => (single ? dispatch({ t: 'choose', value: o.id }) : toggle(o.id))}
          >
            <strong>{o.label}</strong>
            {o.detail && <span className="muted small block">{o.detail}</span>}
          </button>
        ))}
      </div>
      <div className="stack">
        {!single && (
          <button
            className="btn primary wide"
            data-testid="pack-choice-confirm"
            disabled={!enough || picked.length === 0}
            onClick={() => dispatch({ t: 'choose', value: picked.join(',') })}
          >
            Confirm ({picked.length}/{d.max})
          </button>
        )}
        {d.min === 0 && (
          <button
            className="btn wide"
            data-testid="pack-choice-pass"
            onClick={() => dispatch({ t: 'pass' })}
          >
            Pass
          </button>
        )}
      </div>
    </>
  );
  return ablaze ? (
    <SheetPrompt title={d.title} testId="pack-choice">
      {body}
    </SheetPrompt>
  ) : (
    <Modal title={d.title} testId="pack-choice">
      {body}
    </Modal>
  );
}
