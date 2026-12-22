/** Models without FLY go round other models, and the way round counts toward the move (I826). */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { footprintOuterRadius } from '../geom/index.js';
import {
  createEngine,
  createScenario,
  modelFootprint,
  moveDistances,
  profileOf,
  type GameState,
  type PlaceReason,
  type UnitId,
} from './index.js';
import { hasEffectiveKeyword } from './abilities/effects.js';
import { passedAcross } from './sweep.js';
import { editable, keepOnly, placeUnit, startGame } from './test-helpers.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);
const fresh = startGame(engine, 1);

/** The units without FLY of both armies, each cut down to one model. */
const lone = fresh.unitOrder.filter((id) => {
  const u = fresh.units[id]!;
  return (
    !profileOf(scenario, u).isFactionTerrain &&
    !u.isManifestation &&
    !hasEffectiveKeyword(scenario, fresh, u, 'FLY')
  );
});
const kindOf = (id: UnitId) => modelFootprint(scenario, fresh.units[id]!, 0).kind;
const radius = (id: UnitId) => footprintOuterRadius(modelFootprint(scenario, fresh.units[id]!, 0));

/** `mover` at (22, 24), `blocker` right in front of it at (22 + gap, 24), everything else gone. */
function board(mover: UnitId, others: [UnitId, number, number][], reason: PlaceReason, n: number) {
  const s = editable(fresh);
  keepOnly(s, [mover, ...others.map(([id]) => id)]);
  for (const id of [mover, ...others.map(([o]) => o)]) {
    s.units[id]!.models.forEach((m, i) => (m.alive = i === 0));
  }
  placeUnit(scenario, s, mover, 22, 24, 0);
  for (const [id, x, y] of others) placeUnit(scenario, s, id, x, y, 0);
  s.active = s.units[mover]!.owner;
  s.stack = [{ t: 'place', unit: mover, reason, allowance: n, dice: [] }];
  return s;
}
const at = (unit: UnitId, x: number, y: number) => ({ unit, models: [{ i: 0, x, y, rot: 0 }] });
const codes = (s: GameState, unit: UnitId, x: number, y: number) =>
  engine.checkPlacement(s, at(unit, x, y)).map((v) => v.code);

describe('the way round other models', () => {
  const walkers = lone.filter((id) => kindOf(id) === 'circle');

  it('has walkers of several base sizes to try', () => {
    expect(new Set(walkers.map((id) => radius(id).toFixed(2))).size).toBeGreaterThan(1);
    expect(lone.some((id) => kindOf(id) !== 'circle')).toBe(true);
  });

  for (const mover of walkers) {
    const owner = fresh.units[mover]!.owner;
    const friend = walkers.find((id) => id !== mover && fresh.units[id]!.owner === owner);
    if (!friend) continue;
    it(`a charge by ${fresh.units[mover]!.name} (${mover}) goes round a friend and uses the whole roll`, () => {
      const enemy = walkers.find((id) => fresh.units[id]!.owner !== owner)!;
      const R = radius(mover) + radius(friend);
      const d = R + 0.5;
      // The exact shortest way from one side of the friend to the other.
      const way = 2 * Math.sqrt(d * d - R * R) + 2 * R * Math.asin(R / d);
      const far = 22 + 2 * d + radius(mover) + radius(enemy) + 0.3;
      const others: [UnitId, number, number][] = [
        [friend, 22 + d, 24],
        [enemy, far, 24],
      ];
      expect(codes(board(mover, others, 'charge', way + 0.02), mover, 22 + 2 * d, 24)).toEqual([]);
      expect(codes(board(mover, others, 'charge', way - 0.1), mover, 22 + 2 * d, 24)).toEqual([
        'BLOCKED',
      ]);
      const s = board(mover, others, 'charge', way + 0.02);
      const shown = moveDistances(scenario, s, at(mover, 22 + 2 * d, 24)).get(0)!;
      expect(Math.abs(shown - way)).toBeLessThan(0.05);
      // The player sees how long the way is even when the roll is too short for it.
      const short = board(mover, others, 'charge', way - 1);
      expect(moveDistances(scenario, short, at(mover, 22 + 2 * d, 24)).get(0)!).toBeCloseTo(
        shown,
        6,
      );
    });
  }

  it('a pile-in goes round the model it is touching', () => {
    const mover = walkers[0]!;
    const owner = fresh.units[mover]!.owner;
    const enemy = walkers.find((id) => fresh.units[id]!.owner !== owner)!;
    const R = radius(mover) + radius(enemy) + 0.02;
    // From the west of the enemy to its north-east: 135 degrees along its base.
    const s = board(mover, [[enemy, 22 + R, 24]], 'pileIn', 3);
    const turn = Math.min(170, ((2.9 / R) * 180) / Math.PI);
    const a = Math.PI - (turn * Math.PI) / 180;
    const x = 22 + R + Math.cos(a) * R;
    const y = 24 + Math.sin(a) * R;
    expect(codes(s, mover, x, y)).toEqual([]);
  });

  it('a normal move goes round an enemy combat range, never through it', () => {
    const mover = walkers[0]!;
    const owner = fresh.units[mover]!.owner;
    const enemy = walkers.find((id) => fresh.units[id]!.owner !== owner)!;
    // The straight line passes 2" from the enemy base; the way round bows out to 3".
    const y = 24 + radius(mover) + radius(enemy) + 2;
    const others: [UnitId, number, number][] = [[enemy, 27, y]];
    expect(codes(board(mover, others, 'normal', 10.01), mover, 32, 24)).toEqual([
      'ENEMY_COMBAT_RANGE',
    ]);
    expect(codes(board(mover, others, 'normal', 11), mover, 32, 24)).toEqual([]);
  });

  it('passing round a unit is not passing across it', () => {
    const mover = walkers[0]!;
    const owner = fresh.units[mover]!.owner;
    const enemy = walkers.find((id) => fresh.units[id]!.owner !== owner)!;
    const s = board(mover, [[enemy, 26, 24]], 'charge', 12);
    expect(passedAcross(scenario, s, s.units[mover]!, at(mover, 30, 24))).toEqual([]);
  });

  it('a model walled in still cannot leave', () => {
    const mover = walkers[0]!;
    const wall = lone.find((id) => fresh.units[id]!.models.length >= 10)!;
    const s = board(mover, [[wall, 40, 24]], 'charge', 6);
    const R = radius(mover) + footprintOuterRadius(modelFootprint(scenario, s.units[wall]!, 0));
    s.units[wall]!.models.forEach((m, k) => {
      m.alive = true;
      const a = (k / s.units[wall]!.models.length) * 2 * Math.PI;
      m.x = 22 + Math.cos(a) * (R + 0.1);
      m.y = 24 + Math.sin(a) * (R + 0.1);
    });
    expect(codes(s, mover, 22 + 2 * R + 0.5, 24)).toContain('BLOCKED');
  });
});
