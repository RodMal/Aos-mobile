/** Creeping Dread. */
import { useState } from 'react';
import type { Decision } from '../../engine/index.js';
import { creepingDreadHeroRange } from '../../rules/factions/seasons.js';
import { dispatch } from '../game/actions.js';
import { scenario } from '../game/engine.js';
import { useGameState } from '../game/hooks.js';
import { useUnitNames } from '../board/layers.js';
import { SheetPrompt } from './Modal.js';
import { useBoardPrompt } from './useBoardPrompt.js';

/** Creeping Dread: tick up to `max` enemy units in the overgrowth, then use it or pass. */
export function CreepingDreadPrompt({ d }: { d: Extract<Decision, { kind: 'creepingDread' }> }) {
  const state = useGameState();
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (id: string) =>
    setPicked((p) =>
      p.includes(id) ? p.filter((x) => x !== id) : p.length < d.max ? [...p, id] : p,
    );
  const names = useUnitNames(state);
  useBoardPrompt(d.units, toggle);
  return (
    <SheetPrompt title="Creeping Dread" testId="creeping-dread" label="Choice">
      <p>
        Pick {d.max === 1 ? 'an enemy unit' : `up to ${d.max} enemy units`} in the creeping
        overgrowth. This turn, the first command your opponent uses for it costs 1 more CP unless it
        is wholly within {creepingDreadHeroRange(scenario, d.player)}&quot; of a Hero.
      </p>
      <div className="row-chips" role="group" aria-label="Targets">
        {d.units.map((id) => (
          <button
            key={id}
            className={`chip enemy ${picked.includes(id) ? 'chosen' : ''}`}
            aria-pressed={picked.includes(id)}
            data-dread={id}
            onClick={() => toggle(id)}
          >
            {names.get(id) ?? id}
          </button>
        ))}
      </div>
      <div className="prompt-foot">
        <button
          className="btn primary grow"
          data-testid="dread-use"
          disabled={picked.length === 0}
          onClick={() => dispatch({ t: 'choose', value: picked.join(',') })}
        >
          Use Creeping Dread
        </button>
        <button
          className="btn grow"
          data-testid="dread-pass"
          onClick={() => dispatch({ t: 'pass' })}
        >
          Pass
        </button>
      </div>
    </SheetPrompt>
  );
}
