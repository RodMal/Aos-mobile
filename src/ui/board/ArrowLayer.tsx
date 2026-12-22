/** Arrows from one unit to another: who shoots, fights or casts at whom while a prompt asks. */
import { unitFootprints } from '../../engine/index.js';
import { scenario } from '../game/engine.js';
import { useGameState, useHuman } from '../game/hooks.js';
import { useUi } from '../game/uiStore.js';
import { arrowBetween } from './arrows.js';

export function ArrowLayer() {
  const arrows = useUi((s) => s.arrows);
  const state = useGameState();
  const human = useHuman();
  if (arrows.length === 0) return null;
  const bases = (id: string) => {
    const u = state.units[id];
    return u && u.status === 'battlefield' ? unitFootprints(scenario, u) : [];
  };
  return (
    <g className="layer-arrows" pointerEvents="none">
      {arrows.map(({ from, to }) => {
        const seg = arrowBetween(bases(from), bases(to));
        if (!seg) return null;
        const side = state.units[from]!.owner === human ? 'friendly' : 'enemy';
        return (
          <g key={`${from}>${to}`} data-arrow={`${from}>${to}`}>
            <line {...seg} className="arrow-edge" />
            <line {...seg} className={`arrow ${side}`} markerEnd={`url(#arrow-${side})`} />
          </g>
        );
      })}
    </g>
  );
}
