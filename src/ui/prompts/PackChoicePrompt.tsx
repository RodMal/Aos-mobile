/**
 * A private faction pack's question (`packChoice`): pick `min` to `max` of the options. With
 * `max` 1 and `min` 1 each option is one tap; otherwise the options toggle and a button confirms.
 * The text comes from the pack, so this component names nothing of any faction. The Scorched Earth
 * card's question comes this way too, over the board instead of on top of it.
 */
import { useEffect, useState } from 'react';
import type { Decision } from '../../engine/index.js';
import { dispatch } from '../game/actions.js';
import { SET_ABLAZE_KEY } from '../../rules/core/setAblaze.js';
import { ablazeOptions, ablazeUnits } from '../../rules/core/tactics/scorchedEarth.js';
import { scenario } from '../game/engine.js';
import { useGameState } from '../game/hooks.js';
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
  // Set Ablaze: many terrain features share a name, so the options are numbered on the board too,
  // and one that no unit is left for cannot be added.
  const ablaze = d.kind === 'packChoice' && d.key === SET_ABLAZE_KEY;
  const state = useGameState();
  const setOptionMarks = useUi((s) => s.setOptionMarks);
  useEffect(() => {
    if (!ablaze) return;
    setOptionMarks(
      d.options.map((o, i) => ({ id: o.id, n: i + 1, picked: picked.includes(o.id) })),
    );
    return () => setOptionMarks([]);
  }, [ablaze, d, picked, setOptionMarks]);
  const targets = ablaze ? ablazeOptions(scenario, state, d.player) : [];
  const blocked = (id: string) =>
    ablaze &&
    !picked.includes(id) &&
    !ablazeUnits(targets.filter((t) => t.id === id || picked.includes(t.id)));
  const enough = picked.length >= d.min && picked.length <= d.max;
  const body = (
    <>
      <p>{d.prompt}</p>
      <div className="stack" role="group" aria-label={d.title}>
        {d.options.map((o, i) => (
          <button
            key={o.id}
            className={`btn wide ${picked.includes(o.id) ? 'chosen' : ''}`}
            disabled={blocked(o.id)}
            aria-pressed={single ? undefined : picked.includes(o.id)}
            data-pack-option={o.id}
            onClick={() => (single ? dispatch({ t: 'choose', value: o.id }) : toggle(o.id))}
          >
            <strong>{ablaze ? `${i + 1}. ${o.label}` : o.label}</strong>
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
