/** Suggested charges and pile-ins use each model's whole move (I826). */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import {
  createEngine,
  createScenario,
  modelFootprint,
  unitFootprints,
  type GameState,
  type Placement,
  type PlaceReason,
} from '../engine/index.js';
import { editable, keepOnly, placeUnit, startGame } from '../engine/test-helpers.js';
import { footprintGap } from '../geom/index.js';
import { chargePlacement, pileInPlacement } from './placement.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);
const fresh = startGame(engine, 1);
const DRYADS = '0:6';
const KROXIGOR = '1:1';
const ASTROLITH = '1:4';

function pending(s: GameState, unit: string, reason: PlaceReason, allowance: number): GameState {
  s.active = s.units[unit]!.owner;
  s.stack = [{ t: 'place', unit, reason, allowance, dice: [] }];
  return s;
}

/** Each model's gap to the nearest enemy model, where it stands or in `p`. */
function gaps(s: GameState, unit: string, enemy: string, p?: Placement): number[] {
  const u = s.units[unit]!;
  const efps = unitFootprints(scenario, s.units[enemy]!);
  return u.models.flatMap((m, i) => {
    if (!m.alive) return [];
    const fp = modelFootprint(
      scenario,
      u,
      i,
      p?.models.find((x) => x.i === i),
    );
    return [Math.min(...efps.map((e) => footprintGap(fp, e)))];
  });
}
const inCombat = (g: number[]): number => g.filter((x) => x <= 3).length;
const sum = (g: number[]): number => g.reduce((a, b) => a + b, 0);

describe('pile-ins', () => {
  it('the models behind a front rank in contact pile in round it', () => {
    const s = editable(fresh);
    keepOnly(s, [DRYADS, KROXIGOR]);
    placeUnit(scenario, s, KROXIGOR, 30, 22, 0);
    placeUnit(scenario, s, DRYADS, 30, 40, 0);
    // Up to the Kroxigor until the front Dryad touches.
    const touch = Math.min(...gaps(s, DRYADS, KROXIGOR));
    for (let k = 0; k < 40; k++) {
      const g = Math.min(...gaps(s, DRYADS, KROXIGOR));
      if (g < 0.05) break;
      for (const m of s.units[DRYADS]!.models) m.y -= Math.max(0.01, g * 0.9);
    }
    expect(touch).toBeGreaterThan(1);
    pending(s, DRYADS, 'pileIn', 3);
    const before = gaps(s, DRYADS, KROXIGOR);
    expect(Math.min(...before)).toBeLessThan(0.1);

    const p = pileInPlacement(engine, s, DRYADS);
    expect(p).not.toBeNull();
    expect(engine.checkPlacement(s, p!)).toEqual([]);
    const after = gaps(s, DRYADS, KROXIGOR, p!);
    expect(inCombat(after)).toBeGreaterThanOrEqual(inCombat(before));
    expect(sum(after)).toBeLessThan(sum(before) - 2);
    after.forEach((g, i) => expect(g).toBeLessThanOrEqual(before[i]! + 1e-6));
  });
});

describe('charges', () => {
  it('each model closes up with what is left of the roll', () => {
    const s = editable(fresh);
    keepOnly(s, [DRYADS, KROXIGOR]);
    placeUnit(scenario, s, KROXIGOR, 30, 22, 0);
    placeUnit(scenario, s, DRYADS, 30, 32, 0);
    pending(s, DRYADS, 'charge', 10);
    const p = chargePlacement(engine, s, DRYADS)!;
    expect(engine.checkPlacement(s, p)).toEqual([]);
    const after = gaps(s, DRYADS, KROXIGOR, p);
    expect(after.filter((g) => g <= 0.5).length).toBeGreaterThan(3);
  });

  it('goes round a friend standing in the way', () => {
    const s = editable(fresh);
    keepOnly(s, [KROXIGOR, ASTROLITH, DRYADS]);
    placeUnit(scenario, s, KROXIGOR, 16, 22);
    placeUnit(scenario, s, ASTROLITH, 20.5, 22);
    placeUnit(scenario, s, DRYADS, 28.5, 22);
    pending(s, KROXIGOR, 'charge', 12);
    const p = chargePlacement(engine, s, KROXIGOR);
    expect(p).not.toBeNull();
    expect(engine.checkPlacement(s, p!)).toEqual([]);
  });
});
