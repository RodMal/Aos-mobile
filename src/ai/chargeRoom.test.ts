import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_FIXTURE } from '../data/lists.js';
import {
  createEngine,
  createScenario,
  modelFootprint,
  type GameState,
  type UnitId,
} from '../engine/index.js';
import { editable, keepOnly, placeUnit, startGame } from '../engine/test-helpers.js';
import { footprintOuterRadius } from '../geom/index.js';
import { chooseAction } from './baseline.js';
import { championAction, walledOff } from './champion.js';
import { behaviourOpts } from './heuristics.js';
import { loadChampion } from './index.js';
import { chargePlacement, hasChargeRoom } from './placement.js';

// 0:1 Belthanos, 0:5 Warsong Revenant, 0:6 Dryads (10); 1:3 Saurus Guard, 1:6 Skink Starseer.
const scenario = createScenario([SYLVANETH_FIXTURE, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);
const opts = behaviourOpts(loadChampion());

const BELTHANOS = '0:1';
const DRYADS = '0:6';
const STARSEER = '1:6';

const radius = (s: GameState, id: UnitId): number =>
  footprintOuterRadius(modelFootprint(scenario, s.units[id]!, 0));

/** The Starseer at (30, 22) with the ten Dryads round it, from `from` degrees over `arc`. */
function ringed(from: number, arc: number): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, [BELTHANOS, DRYADS, STARSEER]);
  placeUnit(scenario, s, STARSEER, 30, 22);
  const models = s.units[DRYADS]!.models;
  const d = radius(s, STARSEER) + radius(s, DRYADS) + 1.2;
  models.forEach((m, k) => {
    const a = ((from + (arc * k) / (models.length - 1)) * Math.PI) / 180;
    Object.assign(m, { x: 30 + Math.cos(a) * d, y: 22 + Math.sin(a) * d });
  });
  placeUnit(scenario, s, BELTHANOS, 22, 22);
  s.active = 0;
  s.phase = 'charge';
  return s;
}

const rolled = (s: GameState, unit: UnitId, roll: number): GameState => ({
  ...s,
  stack: [{ t: 'place', unit, reason: 'charge', allowance: roll, dice: [6, roll - 6] }],
});

describe('charges among other units', () => {
  it('finds the open side of an enemy the straight way to is taken', () => {
    // The Dryads hold the near half; the earlier placements gave this charge up on an 11.
    const s = rolled(ringed(90, 180), BELTHANOS, 11);
    const p = chargePlacement(engine, s, BELTHANOS, opts);
    expect(p).not.toBeNull();
    expect(engine.checkPlacement(s, p!)).toEqual([]);
  });

  it('knows a charge with no room, asks nothing of the state and leaves it alone', () => {
    const s = ringed(0, 324);
    const before = JSON.stringify(s);
    expect(hasChargeRoom(engine, s, BELTHANOS, 12, opts)).toBe(false);
    expect(hasChargeRoom(engine, ringed(90, 180), BELTHANOS, 12, opts)).toBe(true);
    expect(walledOff(engine, s, 0, opts)).toContain(BELTHANOS);
    expect(JSON.stringify(s)).toBe(before);
  });

  it('does not declare a charge that has no room', () => {
    let s = ringed(0, 324);
    for (let i = 0; i < 20 && s.phase === 'charge' && s.active === 0; i++) {
      const action = championAction(engine, s, loadChampion());
      expect(action).not.toEqual({ t: 'charge', unit: BELTHANOS });
      s = engine.apply(s, action).state;
    }
  });

  it('does not spend 2 CP on a Counter-charge that has no room', () => {
    const s = ringed(0, 324);
    s.active = 1;
    s.players[0].cp = 4;
    const end = engine.apply(s, { t: 'pass' }).state;
    const counter = { t: 'command', command: 'counterCharge', unit: BELTHANOS };
    const d = engine.decision(end);
    expect(d?.kind === 'reaction' && d.options).toContainEqual(
      expect.objectContaining({ command: 'counterCharge', unit: BELTHANOS }),
    );
    expect(chooseAction(engine, end)).toEqual(counter);
    expect(championAction(engine, end, loadChampion())).not.toEqual(counter);
  });
});
