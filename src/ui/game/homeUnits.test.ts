import { describe, expect, it } from 'vitest';
import { engine, scenario } from '../../game.js';
import { isFactionTerrainUnit, unitCentre } from '../../engine/index.js';
import { editable, passTo, placeUnit, startGame } from '../../engine/test-helpers.js';
import { homeUnits, readyUnits } from './homeUnits.js';

describe('the units a phase opens on', () => {
  it('shows the whole army as the turn starts, with the enemies closest to it', () => {
    const s = passTo(engine, startGame(engine, 1), 'hero');
    const { units, near } = homeUnits(engine, s, s.active);
    const mine = Object.values(s.units).filter(
      (u) =>
        u.owner === s.active && u.status === 'battlefield' && !isFactionTerrainUnit(scenario, u),
    );
    expect([...units].sort()).toEqual(mine.map((u) => u.id).sort());
    expect(near.length).toBeGreaterThan(0);
    expect(near.every((id) => s.units[id]!.owner !== s.active)).toBe(true);
  });

  it('shows only the units that can act later in the turn', () => {
    const s = editable(passTo(engine, startGame(engine, 1), 'hero'));
    const player = s.active;
    const [mine, theirs] = [player, player === 0 ? 1 : 0].map((p) =>
      Object.values(s.units).find(
        (u) => u.owner === p && u.status === 'battlefield' && !isFactionTerrainUnit(scenario, u),
      )!,
    );
    placeUnit(scenario, s, mine!.id, 28, 22, 90);
    placeUnit(scenario, s, theirs!.id, 37, 22, 270);
    const charge = passTo(engine, s, 'charge');
    const ready = readyUnits(engine, charge, player).map((u) => u.id);
    const home = homeUnits(engine, charge, player);
    expect(home.units).toContain(mine!.id);
    expect(home.units.every((id) => ready.includes(id))).toBe(true);
    // The enemy to charge is part of the picture.
    const c = unitCentre(charge.units[mine!.id]!);
    const away = (id: string) => {
      const e = unitCentre(charge.units[id]!);
      return Math.hypot(e.x - c.x, e.y - c.y);
    };
    expect(Math.min(...home.near.map(away))).toBeLessThanOrEqual(away(theirs!.id));
  });
});
