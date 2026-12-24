/** Alarielle Season of War, and the Burgeoning terrain step. */
import { useEffect, useState } from 'react';
import type { Decision } from '../../engine/index.js';
import { dispatch } from '../game/actions.js';
import { scenario } from '../game/engine.js';
import { useGameState } from '../game/hooks.js';
import { useUi } from '../game/uiStore.js';
import { SheetPrompt } from './Modal.js';

/**
 * The Burgeoning: each of the player's Awakened Wyldwoods names a terrain feature for Ever
 * Growing (any the opponent does not control, enemy faction terrain included). The player taps
 * the feature on the board, one Wyldwood after the other, with the candidates outlined; the
 * choices are answered as `burgeoning:<wyldwood id>=<feature id>,...`.
 */
export function SeasonPrompt({ d }: { d: Extract<Decision, { kind: 'alarielleSeason' }> }) {
  const state = useGameState();
  const [stage, setStage] = useState<'season' | 'terrain'>('season');
  const [picks, setPicks] = useState<[string, string][]>([]);
  const setFlagged = useUi((s) => s.setFlagged);
  const setFlaggedTerrain = useUi((s) => s.setFlaggedTerrain);
  const setTerrainPick = useUi((s) => s.setTerrainPick);
  const last = state.alarielleSeason?.[state.round - 1];
  const current = d.wyldwoods[picks.length];
  const taken = new Set(picks.map((p) => p[1]));
  const candidates = d.features.map((f) => f.id).filter((id) => !taken.has(id));

  const answer = (chosen: [string, string][]) =>
    dispatch({
      t: 'choose',
      value:
        chosen.length === 0
          ? 'burgeoning'
          : `burgeoning:${chosen.map(([w, f]) => `${w}=${f}`).join(',')}`,
    });

  useEffect(() => {
    if (stage !== 'terrain' || !current) return;
    const onTable = new Set(scenario.battlefield.terrain.map((t) => t.id));
    setFlaggedTerrain(candidates.filter((id) => onTable.has(id)));
    setFlagged(candidates.filter((id) => state.units[id]));
    setTerrainPick({
      candidates,
      onPick: (id) => {
        const next: [string, string][] = [...picks, [current.id, id]];
        if (next.length >= d.wyldwoods.length) {
          setTerrainPick(null); // a quick second tap must not send a second answer
          answer(next);
        } else setPicks(next);
      },
    });
    return () => {
      setFlaggedTerrain([]);
      setFlagged([]);
      setTerrainPick(null);
    };
    // `answer` and `candidates` follow from `picks` and `d`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, d, picks, state, current?.id]);
  // A tap on a unit while the seasons are listed shows that unit, as with any other question.
  useEffect(() => {
    if (stage !== 'season') return;
    const { setPromptPick } = useUi.getState();
    setPromptPick({ candidates: [], onPick: () => {} });
    return () => setPromptPick(null);
  }, [stage]);
  // Any feature of the table may be the one, so the whole table is shown.
  useEffect(() => {
    if (stage === 'terrain') useUi.getState().moveCamera({ kind: 'fit' });
  }, [stage]);

  if (stage === 'terrain' && current) {
    return (
      <SheetPrompt key="terrain" title="The Burgeoning" testId="burgeoning" label="Choice">
        <p>
          On the board, tap the outlined feature for <strong>{current.name}</strong> (
          {picks.length + 1} of {d.wyldwoods.length}).
        </p>
        <div className="prompt-foot">
          <button
            className="btn grow"
            data-testid="burgeoning-auto"
            onClick={() => answer(picks)}
            title="Every Wyldwood still to pick takes the feature closest to the centre"
          >
            Closest to the centre
          </button>
          <button
            className="btn"
            onClick={() => {
              setPicks([]);
              setStage('season');
            }}
          >
            Back
          </button>
        </div>
      </SheetPrompt>
    );
  }
  return (
    <SheetPrompt
      key="season"
      title="Alarielle: Season of War"
      testId="alarielle-season"
      label="Choice"
    >
      <p>Pick a Season of War for the rest of this battle round (not last round&apos;s):</p>
      <div className="stack">
        {SEASONS.map((x) => (
          <button
            key={x.id}
            className="btn wide"
            data-season={x.id}
            disabled={!d.seasons.includes(x.id)}
            onClick={() =>
              x.id === 'burgeoning' && d.features.length > 0 && d.wyldwoods.length > 0
                ? setStage('terrain')
                : dispatch({ t: 'choose', value: x.id })
            }
          >
            <strong>{x.name}</strong>
            <span className="muted small block">
              {x.id === last ? 'Picked last battle round' : x.text}
            </span>
          </button>
        ))}
      </div>
    </SheetPrompt>
  );
}

const SEASONS = [
  {
    id: 'burgeoning',
    name: 'The Burgeoning',
    text: 'Each of your Awakened Wyldwoods may target any terrain feature the opponent does not control',
  },
  {
    id: 'reaping',
    name: 'The Reaping',
    text: '+1 to cast and chant wholly within 12" of Alarielle',
  },
  {
    id: 'dwindling',
    name: 'The Dwindling',
    text: 'Charge after retreating; no retreat mortal damage',
  },
  { id: 'everdusk', name: 'Everdusk', text: 'Creeping Dread can pick up to 3 enemy units' },
] as const;
