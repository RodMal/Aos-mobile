/**
 * Picking a point for an ability (Crest of Chotec, `UnitOption.pointRange`): a ring showing how
 * far from the unit the point may be, then the point and its line to the unit's closest base.
 */
import { unitFootprints } from '../../engine/index.js';
import { boundingRadius, footprintClosestPoints, pointFootprint } from '../../geom/index.js';
import { scenario } from '../game/engine.js';
import { useGameState } from '../game/hooks.js';
import { useUi } from '../game/uiStore.js';

export function PointPickLayer() {
  const state = useGameState();
  const pick = useUi((s) => s.abilityPick);
  if (!pick || pick.option.t !== 'ability' || pick.option.pointRange === undefined) return null;
  const unit = state.units[pick.unit];
  if (!unit || unit.status !== 'battlefield') return null;
  const fps = unitFootprints(scenario, unit);
  const own = fps[0];
  if (!own) return null;
  const range = pick.option.pointRange;
  const point = pick.point;
  let line: { a: readonly [number, number]; b: readonly [number, number] } | null = null;
  if (point) {
    const p = pointFootprint(point.x, point.y);
    let best: { gap: number; b: readonly [number, number] } | null = null;
    for (const fp of fps) {
      const c = footprintClosestPoints(p, fp);
      if (!best || c.gap < best.gap) best = { gap: c.gap, b: c.b };
    }
    if (best) line = { a: [point.x, point.y], b: best.b };
  }
  return (
    <g className="layer-measure" data-testid="point-pick">
      <circle
        cx={own.cx}
        cy={own.cy}
        r={range + boundingRadius(own)}
        className="measure-line point-range"
        fill="none"
      />
      {line && (
        <>
          <line
            x1={line.a[0]}
            y1={line.a[1]}
            x2={line.b[0]}
            y2={line.b[1]}
            className="measure-line"
          />
          <circle
            cx={line.a[0]}
            cy={line.a[1]}
            className="measure-dot"
            data-testid="point-picked"
          />
        </>
      )}
    </g>
  );
}
