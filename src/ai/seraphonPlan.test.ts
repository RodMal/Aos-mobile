/**
 * M5t: the Seraphon game plan (the Seraphon research notes in docs/research), one test per behaviour, keyed
 * by keyword and BSData id. Seraphon are player 0 (west, side B), Sylvaneth player 1.
 */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import {
  createEngine,
  createScenario,
  unitCentre,
  type GameState,
  type Scenario,
} from '../engine/index.js';
import { editable, keepOnly, placeUnit, startGame } from '../engine/test-helpers.js';
import {
  centralObjective,
  forwardObjective,
  hasAntiCharge,
  intruders,
  isBait,
  planObjectives,
  seraphonChargeOk,
  seraphonGoal,
  seraphonRole,
} from './seraphonPlan.js';

const scenario = createScenario([SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

const KROAK = '0:0';
const KROXIGOR = '0:1';
const SUNBLOOD = '0:2';
const GUARD = '0:3';
const ASTROLITH = '0:4';
const WARRIORS = '0:5';
const STARSEER = '0:6';
const BASTILADON = '0:7';
const HUNTERS = '0:8';
const BELTHANOS = '1:1';
const DRYADS = '1:6';

const objective = (id: string) => scenario.battlefield.objectives.find((o) => o.id === id)!;
const HOME = objective('golden-lions-1'); // (15, 22), in the west territory
const NORTH = objective('sun-seekers'); // (30, 5.5)
const SOUTH = objective('heldenhain'); // (30, 38.5)

function arena(
  at: Record<string, [number, number]>,
  phase: GameState['phase'] = 'movement',
  sc: Scenario = scenario,
): GameState {
  const e = sc === scenario ? engine : createEngine(sc);
  const s = editable(startGame(e, 1));
  keepOnly(s, Object.keys(at));
  for (const [id, [x, y]] of Object.entries(at)) placeUnit(sc, s, id, x, y);
  s.active = 0;
  s.phase = phase;
  s.stack = [];
  s.round = 2;
  for (const o of s.objectives) o.controller = null;
  return s;
}

describe('Seraphon roles (M5t)', () => {
  it('reads each unit its job from its keywords', () => {
    const s = arena({
      [KROAK]: [5, 5],
      [KROXIGOR]: [5, 15],
      [SUNBLOOD]: [5, 25],
      [GUARD]: [5, 35],
      [ASTROLITH]: [15, 5],
      [WARRIORS]: [15, 15],
      [STARSEER]: [15, 35],
      [BASTILADON]: [25, 5],
      [HUNTERS]: [25, 15],
      [DRYADS]: [55, 40],
    });
    const role = (id: string) => seraphonRole(scenario, s, s.units[id]!);
    expect(role(KROAK)).toBe('slann');
    expect(role(KROXIGOR)).toBe('hammer');
    expect(role(BASTILADON)).toBe('secondHammer');
    expect(role(WARRIORS)).toBe('anvil');
    expect(role(GUARD)).toBe('anvil');
    expect(role(HUNTERS)).toBe('skirmisher');
    expect([role(SUNBLOOD), role(ASTROLITH), role(STARSEER)]).toEqual([
      'support',
      'support',
      'support',
    ]);
    expect(role(DRYADS)).toBeNull();
  });
});

describe('Park the Saurus on objectives and make the enemy charge (M5t)', () => {
  it('an anvil holding an objective the enemy can reach stays and does not charge out', () => {
    const s = arena({ [WARRIORS]: [HOME.x, HOME.y], [DRYADS]: [HOME.x + 9, HOME.y] });
    s.objectives.find((o) => o.id === HOME.id)!.controller = 0;
    const warriors = s.units[WARRIORS]!;
    expect(seraphonGoal(scenario, s, warriors)).toBeNull();
    expect(seraphonChargeOk(scenario, s, warriors, s.units[DRYADS]!)).toBe(false);
  });
});

describe('Overload one flank (M5t)', () => {
  it('plays for the home objectives, the centre and the flank nearer the army, not both flanks', () => {
    const north = arena({ [WARRIORS]: [24, 10], [KROAK]: [20, 12], [DRYADS]: [55, 40] });
    const ids = (s: GameState) => planObjectives(scenario, s, 0).map((o) => o.id);
    expect(ids(north)).toContain(NORTH.id);
    expect(ids(north)).not.toContain(SOUTH.id);
    expect(ids(north)).toContain(centralObjective(scenario)!.id);
    expect(ids(north)).toContain(HOME.id);
    const south = arena({ [WARRIORS]: [24, 34], [KROAK]: [20, 32], [DRYADS]: [55, 4] });
    expect(ids(south)).toContain(SOUTH.id);
    expect(ids(south)).not.toContain(NORTH.id);
  });
});

describe('The Kroxigor hammer stays on the central fight (M5t)', () => {
  it('is not baited away by a cheap unit on a flank', () => {
    const s = arena({ [KROXIGOR]: [20, 22], [DRYADS]: [12, 41], [BELTHANOS]: [34, 22] });
    const krox = s.units[KROXIGOR]!;
    expect(isBait(scenario, s, krox, s.units[DRYADS]!)).toBe(true);
    expect(isBait(scenario, s, krox, s.units[BELTHANOS]!)).toBe(false);
    const goal = seraphonGoal(scenario, s, krox)!;
    const b = unitCentre(s.units[BELTHANOS]!);
    expect([goal.x, goal.y]).toEqual([b.x, b.y]);
    expect(seraphonChargeOk(scenario, s, krox, s.units[DRYADS]!)).toBe(false);
  });
});

describe('Commit units together, never piecemeal (M5t)', () => {
  it('a unit does not charge alone into an enemy that out-fights it, but does with a friend', () => {
    const alone = arena({ [WARRIORS]: [24, 13], [BELTHANOS]: [32, 13] }, 'charge');
    const warriors = alone.units[WARRIORS]!;
    expect(seraphonChargeOk(scenario, alone, warriors, alone.units[BELTHANOS]!)).toBe(false);
    const together = arena(
      { [WARRIORS]: [24, 13], [KROXIGOR]: [29, 19], [BELTHANOS]: [32, 13] },
      'charge',
    );
    const w = together.units[WARRIORS]!;
    expect(seraphonChargeOk(scenario, together, w, together.units[BELTHANOS]!)).toBe(true);
  });
});

describe('The Kroxigor guard Kroak (M5t)', () => {
  it('with nothing central in reach it stands between Kroak and the nearest enemy', () => {
    const s = arena({ [KROAK]: [6, 10], [KROXIGOR]: [12, 16], [DRYADS]: [6, 26] });
    const goal = seraphonGoal(scenario, s, s.units[KROXIGOR]!)!;
    const k = unitCentre(s.units[KROAK]!);
    const d = unitCentre(s.units[DRYADS]!);
    // On the line from Kroak to the threat, a few inches out from Kroak.
    expect(Math.abs(goal.x - k.x)).toBeLessThan(0.01);
    expect(goal.y).toBeGreaterThan(k.y + 3);
    expect(goal.y).toBeLessThan(d.y);
  });

  it('and Kroak keeps behind the hammer, away from the threat', () => {
    const s = arena({ [KROAK]: [26, 30], [KROXIGOR]: [24, 22], [BELTHANOS]: [40, 22] });
    const goal = seraphonGoal(scenario, s, s.units[KROAK]!)!;
    expect(goal.x).toBeLessThan(unitCentre(s.units[KROXIGOR]!).x);
  });
});

describe('A secondary hammer clears arrivals in our territory (M5t)', () => {
  it('the Bastiladon goes for an enemy unit wholly within our territory', () => {
    const sc = createScenario([SERAPHON_SUNCLAW_STARHOST, SERAPHON_SUNCLAW_STARHOST]);
    // The enemy's Hunters of Huanchi, arrived from reserve deep in our territory.
    const s = arena(
      { [KROXIGOR]: [20, 14], [BASTILADON]: [20, 30], '1:8': [6, 8], '1:1': [40, 22] },
      'movement',
      sc,
    );
    expect(intruders(sc, s, 0).map((u) => u.id)).toEqual(['1:8']);
    const goal = seraphonGoal(sc, s, s.units[BASTILADON]!)!;
    const h = unitCentre(s.units['1:8']!);
    expect([goal.x, goal.y]).toEqual([h.x, h.y]);
  });
});

describe('Do not charge Anti-charge head-on: bait it (M5t)', () => {
  it('a Rend 1 unit does not charge a 3+ save enemy with Anti-charge alone', () => {
    const sc = createScenario([SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN]);
    const s = arena({ [KROXIGOR]: [24, 13], [BELTHANOS]: [32, 13] }, 'charge', sc);
    const belthanos = s.units[BELTHANOS]!;
    const krox = s.units[KROXIGOR]!;
    expect(hasAntiCharge(sc, s, belthanos, krox)).toBe(false);
    expect(seraphonChargeOk(sc, s, krox, belthanos)).toBe(true);
    for (const w of sc.profiles[belthanos.profileId]!.weapons) {
      if (w.kind === 'melee') w.abilities.push({ t: 'anti', keyword: 'CHARGE', rend: 1 });
    }
    expect(hasAntiCharge(sc, s, belthanos, krox)).toBe(true);
    expect(seraphonChargeOk(sc, s, krox, belthanos)).toBe(false);
  });
});

describe('Skinks go to forward objectives (M5t)', () => {
  it('the Hunters head for the nearest forward objective nobody contests', () => {
    const s = arena({ [HUNTERS]: [20, 36], [DRYADS]: [55, 4] });
    const hunters = s.units[HUNTERS]!;
    expect(forwardObjective(scenario, s, hunters)!.id).toBe(SOUTH.id);
    expect(seraphonGoal(scenario, s, hunters)).toMatchObject({ x: SOUTH.x, y: SOUTH.y });
    placeUnit(scenario, s, DRYADS, SOUTH.x, SOUTH.y);
    expect(forwardObjective(scenario, s, hunters)!.id).not.toBe(SOUTH.id);
  });

  it('never picks a removed objective', () => {
    const s = arena({ [HUNTERS]: [20, 36], [DRYADS]: [55, 4] });
    const hunters = s.units[HUNTERS]!;
    expect(forwardObjective(scenario, s, hunters)!.id).toBe(SOUTH.id);
    s.removedObjectives = [SOUTH.id];
    expect(forwardObjective(scenario, s, hunters)?.id).not.toBe(SOUTH.id);
  });
});
