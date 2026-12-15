/**
 * The NPC plays the 2026 Seraphon (task D1h, I282): the Raptadon Hunters list's Stegadons shoot
 * better than they fight (`isRanged`), yet the plan sends them in as hammers; Lead the Stampede
 * waits until every friendly charge is in; the Bastiladon keeps among the army's Monsters when it
 * has nothing to fight.
 */
import { describe, expect, it } from 'vitest';
import { SERAPHON_RAPTADON_HUNTERS, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import { createEngine, createScenario, type GameState } from '../engine/index.js';
import { unitCentre, unitDistance } from '../engine/query.js';
import { editable, keepOnly, placeUnit, startGame } from '../engine/test-helpers.js';
import { LEAD_THE_STAMPEDE_ID } from '../rules/factions/seraphonExtension.js';
import { chooseAction, isRanged, staysOutOfCombat } from './baseline.js';
import { seraphonGoal, seraphonMeleeCharger, seraphonRole } from './seraphonPlan.js';

const scenario = createScenario([SERAPHON_RAPTADON_HUNTERS, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

const TETAXI = '0:0';
const BASTILADON = '0:1';
const STEG_A = '0:2';
const STEG_B = '0:3';
const STARSEER = '0:5';
const CHIEF = '0:9';
const WARSONG = '1:5';
const DRYADS = '1:6';

function arena(at: Record<string, [number, number, number?]>, phase: GameState['phase']) {
  const s = editable(startGame(engine, 1));
  keepOnly(s, Object.keys(at));
  for (const [id, [x, y, facing]] of Object.entries(at)) placeUnit(scenario, s, id, x, y, facing);
  s.active = 0;
  s.phase = phase;
  s.stack = [];
  s.round = 2;
  for (const p of [0, 1] as const) {
    s.players[p].cp = 0;
    s.players[p].usedOncePerTurn = [];
    s.players[p].usedOncePerBattle = [];
  }
  return s;
}

describe('the Raptadon Hunters in the Seraphon plan (D1h)', () => {
  it('reads the Chief as the hammer, the Stegadons as hammers too and the Bastiladon as the bastion', () => {
    const s = arena(
      {
        [TETAXI]: [5, 5],
        [BASTILADON]: [5, 20],
        [STEG_A]: [20, 5],
        [STEG_B]: [20, 20],
        [STARSEER]: [5, 35],
        [CHIEF]: [20, 35],
        [DRYADS]: [55, 40],
      },
      'movement',
    );
    const role = (id: string) => seraphonRole(scenario, s, s.units[id]!);
    expect(role(CHIEF)).toBe('hammer');
    expect([role(STEG_A), role(STEG_B)]).toEqual(['secondHammer', 'secondHammer']);
    expect(role(BASTILADON)).toBe('bastion');
    // The priests keep the baseline's play: sent behind the hammer they scored fewer objectives.
    expect([role(TETAXI), role(STARSEER)]).toEqual(['support', 'support']);
  });

  it('sends a Stegadon into combat although it shoots better than it fights', () => {
    const s = arena({ [STEG_A]: [30, 34, 0], [WARSONG]: [30, 24] }, 'charge');
    const steg = s.units[STEG_A]!;
    expect(isRanged(engine, steg)).toBe(true);
    expect(seraphonMeleeCharger(scenario, s, steg)).toBe(true);
    expect(staysOutOfCombat(engine, s, steg)).toBe(false);
    const gap = unitDistance(scenario, steg, s.units[WARSONG]!);
    expect(gap).toBeGreaterThan(3);
    expect(gap).toBeLessThan(7);
    expect(chooseAction(engine, s)).toEqual({ t: 'charge', unit: STEG_A });
  });

  it('keeps Lead the Stampede until no other friendly unit will charge', () => {
    // One Stegadon has charged the Dryads; the other can still join the fight.
    const s = arena(
      { [STEG_A]: [30, 25.5, 180], [STEG_B]: [30, 39.5, 0], [DRYADS]: [30, 30] },
      'charge',
    );
    s.units[STEG_A]!.charged = true;
    expect(unitDistance(scenario, s.units[STEG_A]!, s.units[DRYADS]!)).toBeLessThanOrEqual(1);
    const stampede = engine
      .unitOptions(s, STEG_A)
      .some((o) => o.t === 'ability' && o.abilityId === LEAD_THE_STAMPEDE_ID);
    expect(stampede).toBe(true);
    expect(chooseAction(engine, s)).toEqual({ t: 'charge', unit: STEG_B });
    // Once the second Stegadon is in too, the stampede goes in with both.
    const after = arena(
      { [STEG_A]: [30, 25.5, 180], [STEG_B]: [30, 34.5, 0], [DRYADS]: [30, 30] },
      'charge',
    );
    after.units[STEG_A]!.charged = true;
    after.units[STEG_B]!.charged = true;
    expect(chooseAction(engine, after)).toMatchObject({
      t: 'ability',
      abilityId: LEAD_THE_STAMPEDE_ID,
      target: DRYADS,
    });
  });

  it('keeps the Bastiladon among the Monsters when it has nothing to fight', () => {
    const s = arena(
      {
        [BASTILADON]: [5, 15],
        [STEG_A]: [10, 30],
        [STEG_B]: [20, 30],
        [CHIEF]: [15, 38],
        [DRYADS]: [50, 4],
      },
      'movement',
    );
    const goal = seraphonGoal(scenario, s, s.units[BASTILADON]!);
    const mid = [STEG_A, STEG_B, CHIEF].map((id) => unitCentre(s.units[id]!));
    expect(goal).toMatchObject({
      x: expect.closeTo((mid[0]!.x + mid[1]!.x + mid[2]!.x) / 3, 5),
      y: expect.closeTo((mid[0]!.y + mid[1]!.y + mid[2]!.y) / 3, 5),
    });
  });
});
