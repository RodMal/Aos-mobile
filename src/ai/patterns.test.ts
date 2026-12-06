import { describe, expect, it } from 'vitest';
import { battlefieldFor } from '../data/battlefield.js';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../data/lists.js';
import {
  createEngine,
  createScenario,
  unitBounds,
  unitCentre,
  unitDistance,
  type Action,
  type GameState,
  type Placement,
} from '../engine/index.js';
import { applyUntil, editable, keepOnly, placeUnit, startGame } from '../engine/test-helpers.js';
import { pointInPolygon } from '../geom/index.js';
import { BURNING_FOR_VENGEANCE_ID } from '../rules/core/tactics/shared.js';
import { chooseAction } from './baseline.js';
import { championAction } from './champion.js';
import { loadChampion, type NpcConfig } from './index.js';
import { movementCandidates } from './movementPlan.js';
import { enemyCanLand, pinTarget, purpleSunPlacement } from './patterns.js';
import { chargePlacement } from './placement.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
const engine = createEngine(scenario);
const cfg = (features: Record<string, boolean>): NpcConfig => ({ ...loadChampion(), features });
const centreOf = (p: Placement): { x: number; y: number } => ({
  x: p.models.reduce((n, m) => n + m.x, 0) / p.models.length,
  y: p.models.reduce((n, m) => n + m.y, 0) / p.models.length,
});
/** Seraphon (player 1) deploy in territory A; their home objective is golden-lions-2 (45, 22). */
const territoryA = scenario.battlefield.territories[scenario.sides[1]];

describe('M5z Seraphon game-plan patterns', () => {
  it('engineScreen: the Realmshaper Engine is deployed in front of the home objective', () => {
    // On Into the Fire the baseline already sets it up there (37.5, 21.5, in front of
    // golden-lions-2), so the switch changes nothing; Treacherous Ground shows the difference.
    const sc = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST], {
      battlefield: battlefieldFor('treacherous-ground'),
    });
    const e = createEngine(sc);
    let s = e.newGame(1, { deploy: true });
    for (let i = 0; i < 100; i++) {
      const d = e.decision(s);
      if (d?.kind === 'place' && d.reason === 'deploy' && d.unit === '1:terrain') break;
      s = e.apply(s, chooseAction(e, s)).state;
    }
    const d = e.decision(s);
    expect(d?.kind === 'place' && d.unit).toBe('1:terrain');
    const own = sc.battlefield.territories[sc.sides[1]];
    const mid = { x: sc.battlefield.width / 2, y: sc.battlefield.height / 2 };
    const toMid = (p: { x: number; y: number }): number => Math.hypot(p.x - mid.x, p.y - mid.y);
    const home = sc.battlefield.objectives
      .filter((o) => own.some((poly) => pointInPolygon([o.x, o.y], poly)))
      .sort((a, b) => toMid(a) - toMid(b))[0]!;
    // In front: next to the home objective, on the side towards the centre.
    const front = (a: Action): boolean => {
      if (a.t !== 'place') throw new Error('not a placement');
      const c = centreOf(a.placement);
      return Math.hypot(c.x - home.x, c.y - home.y) <= home.radius + 9 && toMid(c) < toMid(home);
    };
    expect(front(chooseAction(e, s))).toBe(false);
    expect(front(chooseAction(e, s, { engineScreen: true }))).toBe(true);
    expect(front(championAction(e, s, cfg({ deployment: true })))).toBe(false);
    expect(front(championAction(e, s, cfg({ deployment: true, engineScreen: true })))).toBe(true);
  });

  /** Kroak has cast Purple Sun; its set-up decision is pending. */
  function purpleSun(enemy: string): GameState {
    const s = editable(startGame(engine, 1));
    keepOnly(s, ['1:0', '1:3', enemy]);
    placeUnit(scenario, s, '1:0', 50, 22);
    placeUnit(scenario, s, '1:3', 46, 16);
    placeUnit(scenario, s, enemy, 10, 22);
    s.active = 1;
    s.phase = 'hero';
    s.stack = [];
    s.players[0].rageDice = 0;
    s.players[1].rageDice = 0;
    return applyUntil(
      engine,
      s,
      { t: 'ability', unit: '1:0', abilityId: '1b29-60f4-48d2-a6bb' },
      (r) => {
        const d = engine.decision(r.state);
        return d?.kind === 'place' && d.reason === 'summon';
      },
    ).state;
  }

  it('purpleSunBackfield: Purple Sun takes landing room in its own territory', () => {
    // Spite-Revenants have Shadowcreep, so Sylvaneth can land mid-battle.
    const s = purpleSun('0:4');
    const d = engine.decision(s);
    if (d?.kind !== 'place') throw new Error('no set-up decision');
    expect(enemyCanLand(scenario, s, 1)).toBe(true);
    const suggested = unitCentre(s.units[d.unit]!);
    const off = chooseAction(engine, s);
    expect(off.t === 'place' && centreOf(off.placement)).toEqual(suggested);
    const on = chooseAction(engine, s, { purpleSunBackfield: true });
    if (on.t !== 'place') throw new Error('no placement');
    expect(engine.checkPlacement(s, on.placement)).toEqual([]);
    const c = centreOf(on.placement);
    expect(territoryA.some((poly) => pointInPolygon([c.x, c.y], poly))).toBe(true);
    expect(Math.hypot(c.x - suggested.x, c.y - suggested.y)).toBeGreaterThan(2);
    // Further from the enemy than the engine's suggestion (which is the closest legal spot).
    expect(c.x).toBeGreaterThan(suggested.x);
  });

  it('purpleSunBackfield: keeps the suggested spot when the enemy cannot land', () => {
    const s = purpleSun('0:6'); // Dryads: no set-up ability
    const d = engine.decision(s);
    if (d?.kind !== 'place') throw new Error('no set-up decision');
    expect(enemyCanLand(scenario, s, 1)).toBe(false);
    expect(purpleSunPlacement(engine, s, s.units[d.unit]!)).toBeNull();
  });

  it('burningHeroes: a support hero gets a Quick Pursuit spot within 12" of the fugitive', () => {
    const s = editable(startGame(engine, 1));
    keepOnly(s, ['0:5', '0:6', '0:7', '1:4']);
    placeUnit(scenario, s, '1:4', 40, 22); // the fugitive, Saurus Astrolith Bearer
    placeUnit(scenario, s, '0:5', 22, 22); // Warsong Revenant, 18" away
    placeUnit(scenario, s, '0:6', 10, 8);
    placeUnit(scenario, s, '0:7', 10, 36);
    s.players[0].fugitiveUnit = '1:4';
    s.players[0].tacticProgress = {
      ...s.players[0].tacticProgress,
      [BURNING_FOR_VENGEANCE_ID]: 'strike',
    };
    s.active = 0;
    s.phase = 'movement';
    s.stack = [];
    s.players[0].cp = 0;
    const base = { movement: true, tacticMovement: true };
    const pursuit = (features: Record<string, boolean>) =>
      movementCandidates(engine, s, cfg(features), 0).filter(
        (c) => c.unit === '0:5' && c.why === 'tactic' && Math.hypot(c.at.x - 40, c.at.y - 22) <= 14,
      );
    // Off: the Quick Pursuit spot (9.5" from the fugitive) is in its charge reach, so a safe
    // support hero is never offered it.
    expect(pursuit(base)).toEqual([]);
    const on = pursuit({ ...base, burningHeroes: true });
    expect(on.length).toBeGreaterThan(0);
    // Its base just within 12" of the fugitive's centre, well out of combat range.
    const r = unitBounds(scenario, s.units['0:5']!).r;
    const gap = Math.hypot(on[0]!.at.x - 40, on[0]!.at.y - 22) - r;
    expect(gap).toBeGreaterThan(10.5);
    expect(gap).toBeLessThanOrEqual(12);
  });

  /** Seraphon's charge phase: Saurus Warriors 6" from Alarielle, the Kroxigor behind them. */
  function pinState(): GameState {
    const s = editable(startGame(engine, 1));
    keepOnly(s, ['0:0', '0:6', '1:5', '1:1']);
    placeUnit(scenario, s, '0:0', 26, 22); // Alarielle, the enemy hammer
    placeUnit(scenario, s, '0:6', 34, 34); // Dryads, nearer the Saurus Warriors' flank
    placeUnit(scenario, s, '1:5', 37, 28);
    placeUnit(scenario, s, '1:1', 50, 22); // Kroxigor, within Alarielle's threat
    s.active = 1;
    s.phase = 'charge';
    s.stack = [];
    s.players[1].cp = 0;
    return s;
  }

  it('sacrificialPins: a cheap unit charges the enemy hammer threatening a friend', () => {
    const s = pinState();
    expect(pinTarget(engine, s, s.units['1:5']!)?.id).toBe('0:0');
    // The Kroxigor is not cheap, so it never pins.
    expect(pinTarget(engine, s, s.units['1:1']!)).toBeNull();
    expect(chooseAction(engine, s, { sacrificialPins: true })).toEqual({
      t: 'charge',
      unit: '1:5',
    });
    // With a 12 on the charge roll, the placement ends in combat with the hammer, not with the
    // nearer Dryads.
    const rolled = applyUntil(engine, s, { t: 'charge', unit: '1:5' }, (r) => {
      const d = engine.decision(r.state);
      return d?.kind === 'place' && d.reason === 'charge' && d.allowance >= 12;
    }).state;
    const near = chargePlacement(engine, rolled, '1:5');
    const pin = chooseAction(engine, rolled, { sacrificialPins: true });
    if (pin.t !== 'place' || !near) throw new Error('no charge placement');
    const after = (p: Placement): GameState =>
      engine.apply(rolled, { t: 'place', placement: p }).state;
    const gap = (st: GameState, enemy: string): number =>
      unitDistance(scenario, st.units['1:5']!, st.units[enemy]!);
    expect(gap(after(near), '0:6')).toBeLessThanOrEqual(0.5 + 1e-6);
    expect(gap(after(near), '0:0')).toBeGreaterThan(0.5);
    expect(gap(after(pin.placement), '0:0')).toBeLessThanOrEqual(0.5 + 1e-6);
  });

  it("sacrificialPins: no pin without a friend worth more in the hammer's reach", () => {
    const s = pinState();
    placeUnit(scenario, s, '1:1', 58, 42);
    expect(pinTarget(engine, s, s.units['1:5']!)).toBeNull();
  });
});
