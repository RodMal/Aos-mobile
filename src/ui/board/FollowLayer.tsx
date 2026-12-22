/** Where the opponent's units moved this phase, and whom they have just attacked. */
import { useMemo } from 'react';
import { scenario } from '../game/engine.js';
import { follow } from '../game/follow.js';
import { useHuman } from '../game/hooks.js';
import { useGame } from '../game/instance.js';
import { useUi } from '../game/uiStore.js';
import { arrowBetween } from './arrows.js';
import type { Rot } from './view.js';

export function FollowLayer({ rot }: { rot: Rot }) {
  const session = useGame((s) => s.session);
  const human = useHuman();
  // A prompt's own arrows (who is about to attack whom) take over while it asks.
  const asking = useUi((s) => s.arrows.length > 0);
  const { trails, strikes } = useMemo(
    () => follow(scenario, session, human === 0 ? 1 : 0),
    [session, human],
  );
  return (
    <g className="layer-follow" pointerEvents="none">
      {trails.map((t) => (
        <g
          key={t.key}
          className={`trail ${t.latest && !asking ? 'latest' : ''}`}
          data-trail={t.unit}
        >
          <circle cx={t.from.x} cy={t.from.y} className="trail-start" />
          <line
            x1={t.from.x}
            y1={t.from.y}
            x2={t.to.x}
            y2={t.to.y}
            className="trail-line"
            markerEnd="url(#arrow-enemy)"
          />
        </g>
      ))}
      {!asking &&
        strikes.map((s) => {
          const seg = arrowBetween(s.from, s.to);
          if (!seg) return null;
          // The number goes past the head: below it when the line runs down the screen.
          const a = (rot * Math.PI) / 180;
          const down = (seg.x2 - seg.x1) * Math.sin(a) + (seg.y2 - seg.y1) * Math.cos(a) >= 0;
          return (
            <g key={s.key} data-strike={`${s.attacker}>${s.target}`}>
              <line {...seg} className="arrow-edge" />
              <line {...seg} className="arrow strike" markerEnd="url(#arrow-strike)" />
              <g transform={`translate(${seg.x2} ${seg.y2}) rotate(${-rot})`}>
                <text
                  className="label dmg strike-label"
                  textAnchor="middle"
                  dy={down ? '1.4em' : '-0.8em'}
                >
                  {s.damage > 0 ? `${s.damage} damage` : 'No damage'}
                </text>
              </g>
            </g>
          );
        })}
    </g>
  );
}
