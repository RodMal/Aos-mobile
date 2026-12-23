/** Where the opponent's units moved this phase, and whom they have just attacked. */
import { useMemo } from 'react';
import { scenario } from '../game/engine.js';
import { follow } from '../game/follow.js';
import { useHuman } from '../game/hooks.js';
import { useGame } from '../game/instance.js';
import { useUi } from '../game/uiStore.js';
import { arrowBetween } from './arrows.js';
import type { Rot } from './view.js';

function useFollow() {
  const session = useGame((s) => s.session);
  const human = useHuman();
  // A prompt's own arrows (who is about to attack whom) take over while it asks.
  const asking = useUi((s) => s.arrows.length > 0);
  const done = useMemo(() => follow(scenario, session, human === 0 ? 1 : 0), [session, human]);
  return { ...done, asking };
}

export function FollowLayer() {
  const { trails, strikes, asking } = useFollow();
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
          return (
            seg && (
              <g key={s.key} data-strike={`${s.attacker}>${s.target}`}>
                <line {...seg} className="arrow-edge" />
                <line {...seg} className="arrow strike" markerEnd="url(#arrow-strike)" />
              </g>
            )
          );
        })}
    </g>
  );
}

/** What each of those attacks did, over the units' labels so that none covers it. */
export function StrikeLabels({ rot }: { rot: Rot }) {
  const { strikes, asking } = useFollow();
  if (asking) return null;
  return (
    <g className="layer-strikes" pointerEvents="none">
      {strikes.map((s) => {
        const seg = arrowBetween(s.from, s.to);
        if (!seg) return null;
        // Halfway along and beside the line, so it covers neither the arrow nor a unit's label.
        const turn = (rot * Math.PI) / 180;
        const [dx, dy] = [seg.x2 - seg.x1, seg.y2 - seg.y1];
        const across = Math.abs(dx * Math.cos(turn) - dy * Math.sin(turn));
        const flat = across > Math.abs(dx * Math.sin(turn) + dy * Math.cos(turn));
        const [x, y] = [(seg.x1 + seg.x2) / 2, (seg.y1 + seg.y2) / 2];
        return (
          <g key={s.key} transform={`translate(${x} ${y}) rotate(${-rot})`}>
            <text
              className="label dmg strike-label"
              textAnchor={flat ? 'middle' : 'start'}
              dx={flat ? 0 : '0.7em'}
              dy={flat ? '-0.8em' : '0.35em'}
              data-strike-damage={s.target}
            >
              {s.damage > 0 ? `${s.damage} damage` : 'No damage'}
            </text>
          </g>
        );
      })}
    </g>
  );
}
