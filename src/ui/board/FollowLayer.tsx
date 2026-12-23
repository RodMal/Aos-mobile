/** Where the opponent's units moved this phase, whom either side just attacked, and who fell. */
import { useMemo } from 'react';
import { scenario } from '../game/engine.js';
import { follow } from '../game/follow.js';
import { useGameState, useHuman } from '../game/hooks.js';
import { useGame } from '../game/instance.js';
import { useUi } from '../game/uiStore.js';
import { arrowBetween } from './arrows.js';
import { useUnitNames } from './layers.js';
import { rotate, type Rot } from './view.js';

function useFollow() {
  const session = useGame((s) => s.session);
  const human = useHuman();
  // A prompt's own arrows (who is about to attack whom) take over while it asks.
  const asking = useUi((s) => s.arrows.length > 0);
  // So does the player's next move or attack once it is being planned.
  const planning = useUi((s) => s.draft !== null || s.attack !== null);
  const done = useMemo(() => follow(scenario, session, human === 0 ? 1 : 0), [session, human]);
  return { ...done, asking: asking || planning, human };
}

export function FollowLayer() {
  const { trails, strikes, falls, asking, human } = useFollow();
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
      {falls.map((f) => (
        <g key={f.key} transform={`translate(${f.x} ${f.y})`} data-fall={f.unit}>
          <g className="px">
            <path d="M-9 -9L9 9M9 -9L-9 9" className="fall-edge" />
            <path
              d="M-9 -9L9 9M9 -9L-9 9"
              className={`fall-mark ${f.owner === human ? 'friendly' : 'enemy'}`}
            />
          </g>
        </g>
      ))}
      {!asking &&
        strikes.map((s) => {
          const seg = arrowBetween(s.from, s.to);
          const mark = s.owner === human ? 'friendly' : 'strike';
          return (
            seg && (
              <g key={s.key} data-strike={`${s.attacker}>${s.target}`}>
                <line {...seg} className="arrow-edge" />
                <line {...seg} className={`arrow ${mark}`} markerEnd={`url(#arrow-${mark})`} />
              </g>
            )
          );
        })}
    </g>
  );
}

/**
 * What each of those attacks did and which units fell, over the units' labels so that none covers
 * it. An attack that destroyed its target says so at the target instead of giving the damage.
 */
export function StrikeLabels({ rot }: { rot: Rot }) {
  const { strikes, falls, asking, human } = useFollow();
  const names = useUnitNames(useGameState());
  const table = rotate(rot, { x: scenario.battlefield.width, y: scenario.battlefield.height });
  const fell = new Set(falls.map((f) => f.unit));
  return (
    <g className="layer-strikes" pointerEvents="none">
      {falls.map((f) => {
        // Written towards the middle of the table, so a long name stays on the screen.
        const across = (rotate(rot, f).x - Math.min(0, table.x)) / Math.abs(table.x);
        const anchor = across < 0.25 ? 'start' : across > 0.75 ? 'end' : 'middle';
        const dx = anchor === 'start' ? '-0.7em' : anchor === 'end' ? '0.7em' : 0;
        return (
          <text
            key={f.key}
            transform={`translate(${f.x} ${f.y}) rotate(${-rot})`}
            className={`label strike-label fall-label ${f.owner === human ? 'friendly' : 'enemy'}`}
            textAnchor={anchor}
            data-testid="fall-label"
          >
            <tspan x={0} dx={dx} dy="1.75em">
              {names.get(f.unit) ?? f.unit}
            </tspan>
            <tspan x={0} dx={dx} dy="1.05em">
              destroyed
            </tspan>
          </text>
        );
      })}
      {!asking &&
        strikes.map((s) => {
          const seg = fell.has(s.target) ? null : arrowBetween(s.from, s.to);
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
                className={`label dmg strike-label ${s.owner === human ? 'own' : ''}`}
                textAnchor={flat ? 'middle' : 'start'}
                dx={flat ? 0 : '0.7em'}
                dy={flat ? '-0.8em' : '0.35em'}
                data-strike-damage={s.target}
              >
                {s.damage > 0 ? `${s.damage} damage` : 'No damage'}
                {s.slain > 0 && `, ${s.slain} slain`}
              </text>
            </g>
          );
        })}
    </g>
  );
}
