/** Which units a phase is about: the ones that can act, for the "Can act" chips and the camera. Pure. */
import {
  isFactionTerrainUnit,
  opponent,
  unitCentre,
  unitsOf,
  type Engine,
  type GameState,
  type PlayerId,
  type UnitId,
  type UnitState,
} from '../../engine/index.js';
import { ambushUnits } from '../../engine/reserve.js';

/** The player's units that can do something under the current decision. */
export function readyUnits(
  engine: Engine,
  s: GameState,
  player: PlayerId,
  only?: 'fight',
): UnitState[] {
  return [...unitsOf(s, player), ...ambushUnits(s, player)].filter((u) => {
    const options = engine.unitOptions(s, u.id);
    // "Can fight" lists fighters only: a unit with just a combat ability (Rhythm of the
    // Chase) is not waiting to be picked.
    return only ? options.some((o) => o.t === only) : options.length > 0;
  });
}

/**
 * What the camera shows as a phase of `player`'s opens: the units that can act (the whole army in
 * the hero phase, as a turn starts, and when nothing can act), with the closest enemy to each.
 */
export function homeUnits(
  engine: Engine,
  s: GameState,
  player: PlayerId,
): { units: UnitId[]; near: UnitId[] } {
  const onTable = (u: UnitState) =>
    u.status === 'battlefield' && !isFactionTerrainUnit(engine.scenario, u);
  const only = engine.decision(s)?.kind === 'fightPick' ? 'fight' : undefined;
  const ready = s.phase === 'hero' ? [] : readyUnits(engine, s, player, only).filter(onTable);
  const units = ready.length > 0 ? ready : unitsOf(s, player).filter(onTable);
  const enemies = unitsOf(s, opponent(player)).filter(onTable);
  const near = new Set<UnitId>();
  for (const u of units) {
    const c = unitCentre(u);
    const away = (e: UnitState) => Math.hypot(unitCentre(e).x - c.x, unitCentre(e).y - c.y);
    if (enemies.length > 0) near.add(enemies.reduce((a, b) => (away(b) < away(a) ? b : a)).id);
  }
  return { units: units.map((u) => u.id), near: [...near] };
}
