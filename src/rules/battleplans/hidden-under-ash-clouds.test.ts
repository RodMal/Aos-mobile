import { describe, expect, it } from 'vitest';
import { chooseAction, destination } from '../../ai/baseline.js';
import { SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { cloneState } from '../../engine/engine.js';
import {
  createEngine,
  createScenario,
  formPlacement,
  hasKeyword,
  isFactionTerrainUnit,
  unitsOf,
} from '../../engine/index.js';
import { RngCursor } from '../../engine/rng.js';
import { startGame } from '../../engine/test-helpers.js';
import { isModelVisibleToModel, isUnitVisible } from '../../engine/terrain.js';
import { beginRound } from '../../engine/turns.js';
import {
  ASH_CLOUDS_KEY,
  neutralTerritories,
  objectiveReachableOutsideNeutral,
} from './hiddenUnderAshClouds.js';
import { battlefieldForPlan, battleplanRules } from './index.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_PLACEHOLDER], {
  battlefield: battlefieldForPlan('hidden-under-ash-clouds'),
});
const engine = createEngine(scenario);
const bp = battleplanRules('hidden-under-ash-clouds');

function placeUnitAt(
  unit: { models: { x: number; y: number; alive: boolean }[] },
  x: number,
  y: number,
): void {
  unit.models.forEach((m, i) => {
    m.x = x + (i % 5) * 1.4;
    m.y = y + Math.floor(i / 5) * 1.4;
    m.alive = true;
  });
}

describe('Hidden Under Ash-Clouds battleplan (GHB 2026-27 section 6)', () => {
  it('neutral territory is derived as board minus both territories; round start keeps the previous state with no underdog (both states); underdog chooses low-lying when it protects from shooting/charges and high otherwise', () => {
    // Neutral territory on Hidden Under Ash-Clouds is the exact centre rectangle x 15..45, y 11..33.
    const neutral = neutralTerritories(scenario.battlefield);
    expect(neutral).toHaveLength(1);
    expect(neutral[0]).toEqual([
      [15, 11],
      [45, 11],
      [45, 33],
      [15, 33],
    ]);

    // No underdog -> clouds keep their previous state (owner, 2026-12-02), no battleplanChoice.
    const tied = cloneState(startGame(engine, 1));
    tied.round = 2;
    tied.players[0].vp = 4;
    tied.players[1].vp = 4;
    tied.ashCloudsLowLying = false;
    tied.stack = [];
    beginRound({ scenario, s: tied, events: [], rng: new RngCursor(tied.rng) });
    expect(engine.decision(tied)?.kind).not.toBe('battleplanChoice');
    expect(tied.ashCloudsLowLying).toBe(false);
    const tiedLow = cloneState(tied);
    tiedLow.ashCloudsLowLying = true;
    beginRound({ scenario, s: tiedLow, events: [], rng: new RngCursor(tiedLow.rng) });
    expect(tiedLow.ashCloudsLowLying).toBe(true);

    // Underdog (player 0) threatened by enemy ranged shooter across neutral territory -> NPC picks 'low'.
    const shootThreat = cloneState(startGame(engine, 1));
    shootThreat.round = 2;
    shootThreat.players[0].vp = 0;
    shootThreat.players[1].vp = 8;
    shootThreat.stack = [];
    // Clear board to far corners first.
    for (const u of Object.values(shootThreat.units)) {
      if (u.status === 'battlefield') placeUnitAt(u, 2, 2);
    }
    const enemyShooter = unitsOf(shootThreat, 1).find((u) =>
      scenario.profiles[u.profileId]!.weapons.some((w) => w.kind === 'ranged' && w.range >= 18),
    );
    // Use an enemy melee unit near neutral border and a friendly unit across neutral, plus ranged if present.
    const p0Unit = unitsOf(shootThreat, 0).find((u) => !isFactionTerrainUnit(scenario, u))!;
    const p1Melee = unitsOf(shootThreat, 1).find(
      (u) => !isFactionTerrainUnit(scenario, u) && u.models.length >= 1,
    )!;
    // Put friendly unit inside neutral territory (30, 22) and enemy melee unit at (30, 35) within charge range -> low clouds protect from charges!
    placeUnitAt(p0Unit, 30, 22);
    placeUnitAt(p1Melee, 30, 34.5);
    if (enemyShooter) placeUnitAt(enemyShooter, 30, 36);

    beginRound({ scenario, s: shootThreat, events: [], rng: new RngCursor(shootThreat.rng) });
    expect(engine.decision(shootThreat)).toMatchObject({
      kind: 'battleplanChoice',
      player: 0,
      key: ASH_CLOUDS_KEY,
      min: 1,
      max: 1,
    });
    expect(chooseAction(engine, shootThreat)).toEqual({ t: 'choose', value: 'low' });
    const afterLow = engine.apply(shootThreat, { t: 'choose', value: 'low' }).state;
    expect(afterLow.ashCloudsLowLying).toBe(true);

    // Underdog (player 0) has NO enemy shooting or charge threat across neutral (all units far apart on same side) -> NPC picks 'high'.
    const safe = cloneState(startGame(engine, 1));
    safe.round = 2;
    safe.players[0].vp = 0;
    safe.players[1].vp = 8;
    safe.stack = [];
    for (const u of unitsOf(safe, 0)) placeUnitAt(u, 4, 4);
    for (const u of unitsOf(safe, 1)) placeUnitAt(u, 55, 40);
    beginRound({ scenario, s: safe, events: [], rng: new RngCursor(safe.rng) });
    expect(chooseAction(engine, safe)).toEqual({ t: 'choose', value: 'high' });
    const afterHigh = engine.apply(safe, { t: 'choose', value: 'high' }).state;
    expect(afterHigh.ashCloudsLowLying).toBe(false);
  });

  it('Rolling Ash-Clouds: blocks set-ups and end-of-move in neutral territory while low-lying, allows moves starting wholly in neutral territory, and filters NPC goals/charges', () => {
    const s = cloneState(startGame(engine, 1));
    s.ashCloudsLowLying = true;
    s.phase = 'movement';
    s.active = 0;
    s.stack = [];
    const unit = unitsOf(s, 0).find(
      (u) => !isFactionTerrainUnit(scenario, u) && u.models.length === 1,
    )!;
    for (const u of Object.values(s.units)) {
      if (u.status === 'battlefield' && u.id !== unit.id) placeUnitAt(u, 4, 40);
    }

    // 1. Unit starting OUTSIDE neutral territory at (30, 6) tries to move into neutral territory at (30, 14) -> BLOCKED!
    placeUnitAt(unit, 30, 6);
    const declOut = engine.apply(s, { t: 'move', unit: unit.id, kind: 'normal' }).state;
    const intoNeutral = formPlacement(scenario, declOut.units[unit.id]!, { x: 30, y: 14 }, 0);
    expect(engine.checkPlacement(declOut, intoNeutral).some((v) => v.code === 'BLOCKED')).toBe(
      true,
    );
    expect(() => engine.apply(declOut, { t: 'place', placement: intoNeutral })).toThrow();

    // Moving laterally outside neutral territory at (25, 6) IS legal.
    const stayOut = formPlacement(scenario, declOut.units[unit.id]!, { x: 25, y: 6 }, 0);
    expect(engine.checkPlacement(declOut, stayOut)).toEqual([]);

    // 2. Unit starting WHOLLY IN neutral territory at (30, 22) CAN end a move in neutral territory at (30, 26)!
    const sIn = cloneState(s);
    placeUnitAt(sIn.units[unit.id]!, 30, 22);
    const declIn = engine.apply(sIn, { t: 'move', unit: unit.id, kind: 'normal' }).state;
    const moveInsideNeutral = formPlacement(scenario, declIn.units[unit.id]!, { x: 30, y: 26 }, 0);
    expect(engine.checkPlacement(declIn, moveInsideNeutral)).toEqual([]);

    // 3. Set-up (e.g. relocate / summon) in neutral territory is BLOCKED while low-lying, even if unit is currently in neutral!
    const sSetUp = cloneState(sIn);
    sSetUp.stack.push({
      t: 'place',
      unit: unit.id,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      minEnemyGap: 9,
      relocate: { kind: 'chameleon' },
    });
    const setUpInNeutral = formPlacement(scenario, sSetUp.units[unit.id]!, { x: 30, y: 20 }, 0);
    expect(engine.checkPlacement(sSetUp, setUpInNeutral).some((v) => v.code === 'BLOCKED')).toBe(
      true,
    );
    const setUpOutside = formPlacement(scenario, sSetUp.units[unit.id]!, { x: 30, y: 5 }, 0);
    expect(engine.checkPlacement(sSetUp, setUpOutside)).toEqual([]);

    // 4. While ash-clouds are HIGH, ending a move or setting up in neutral territory IS legal.
    const sHigh = cloneState(declOut);
    sHigh.ashCloudsLowLying = false;
    expect(engine.checkPlacement(sHigh, intoNeutral)).toEqual([]);
    const sSetUpHigh = cloneState(sSetUp);
    sSetUpHigh.ashCloudsLowLying = false;
    expect(engine.checkPlacement(sSetUpHigh, setUpInNeutral)).toEqual([]);

    // 5. NPC movement & charge filters: Scions (30, 22) is unreachable outside neutral, whereas border objectives are reachable.
    const scions = scenario.battlefield.objectives.find((o) => o.id === 'scions-of-the-comet')!;
    const lions1 = scenario.battlefield.objectives.find((o) => o.id === 'golden-lions-1')!;
    expect(objectiveReachableOutsideNeutral(scenario.battlefield, scions)).toBe(false);
    expect(objectiveReachableOutsideNeutral(scenario.battlefield, lions1)).toBe(true);

    // NPC destination for unit at (30, 6) skips Scions (30, 22) while low-lying, and targets it when clouds are high.
    const sGoal = cloneState(s);
    sGoal.removedObjectives = [
      'golden-lions-1',
      'golden-lions-2',
      'sun-seekers-1',
      'sun-seekers-2',
    ];
    sGoal.objectives.find((o) => o.id === 'scions-of-the-comet')!.controller = null;
    placeUnitAt(sGoal.units[unit.id]!, 30, 6);
    expect(destination(engine, sGoal, sGoal.units[unit.id]!)).toBeNull();
    const sGoalHigh = cloneState(sGoal);
    sGoalHigh.ashCloudsLowLying = false;
    expect(destination(engine, sGoalHigh, sGoalHigh.units[unit.id]!)).toMatchObject({
      x: 30,
      y: 22,
    });

    // NPC charge filter: unit outside neutral at (30, 9.5) does not declare a charge against an enemy deep inside neutral at (30, 16).
    const sCharge = cloneState(s);
    sCharge.phase = 'charge';
    const foe = unitsOf(sCharge, 1).find(
      (u) => !isFactionTerrainUnit(scenario, u) && u.models.length === 1,
    )!;
    for (const u of Object.values(sCharge.units)) {
      if (u.status === 'battlefield' && u.id !== unit.id && u.id !== foe.id) {
        u.status = 'destroyed';
        for (const m of u.models) m.alive = false;
      }
    }
    placeUnitAt(sCharge.units[unit.id]!, 30, 9.5);
    placeUnitAt(sCharge.units[foe.id]!, 30, 16);
    expect(chooseAction(engine, sCharge)).toEqual({ t: 'pass' });
  });

  it('Rolling Ash-Clouds visibility: models >3" apart across neutral are not visible (even Monsters/Fly); models <=3" apart ARE visible; lines avoiding neutral ARE visible', () => {
    const s = cloneState(startGame(engine, 1));
    s.ashCloudsLowLying = true;

    // Pick a Monster/Fly unit (Alarielle) and an enemy unit to prove Rolling Ash-Clouds applies even to Monster/Fly!
    const monster = unitsOf(s, 0).find(
      (u) => hasKeyword(scenario, u, 'MONSTER') && hasKeyword(scenario, u, 'FLY'),
    )!;
    const enemy = unitsOf(s, 1).find(
      (u) => !isFactionTerrainUnit(scenario, u) && u.models.length === 1,
    )!;

    // 1. Across neutral territory (> 3" apart): (30, 6) to (30, 38) -> every line crosses [15..45, 11..33] -> NOT visible!
    placeUnitAt(monster, 30, 6);
    placeUnitAt(enemy, 30, 38);
    expect(isModelVisibleToModel(scenario, s, enemy, 0, monster, 0)).toBe(false);
    expect(isUnitVisible(scenario, s, monster, enemy)).toBe(false);

    // 2. With high clouds, they ARE visible.
    const high = cloneState(s);
    high.ashCloudsLowLying = false;
    expect(isUnitVisible(scenario, high, monster, enemy)).toBe(true);

    // 3. Within 3" across/in neutral territory: (30, 20) and (30, 22.5) (base gap <= 3") -> VISIBLE!
    placeUnitAt(monster, 30, 20);
    placeUnitAt(enemy, 30, 22.5);
    expect(isModelVisibleToModel(scenario, s, monster, 0, enemy, 0)).toBe(true);

    // 4. Both > 3" apart on the same non-neutral flank (x = 8, y = 6 and x = 8, y = 38) -> line stays left of x=15 -> VISIBLE!
    placeUnitAt(monster, 8, 6);
    placeUnitAt(enemy, 8, 38);
    expect(isModelVisibleToModel(scenario, s, monster, 0, enemy, 0)).toBe(true);

    // 5. Base peeking around the corner of neutral territory: centre of enemy at (15.1, 6) with base radius > 0.5"
    //    extends left of x=15, and monster at (13, 22) is left of x=15 -> straight line between base points avoids neutral -> VISIBLE!
    placeUnitAt(monster, 13, 22);
    placeUnitAt(enemy, 15.1, 6);
    expect(isModelVisibleToModel(scenario, s, monster, 0, enemy, 0)).toBe(true);
  });

  it('scoring line: 3 VP for controlling at least 1 objective', () => {
    const s = cloneState(startGame(engine, 1));
    for (const o of s.objectives) o.controller = null;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([]);

    s.objectives[0]!.controller = 0;
    s.objectives[1]!.controller = 1;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (1 held)' },
    ]);
  });

  it('scoring line: 3 VP more for controlling 2 or more objectives', () => {
    const s = cloneState(startGame(engine, 1));
    for (const o of s.objectives) o.controller = null;
    s.objectives[0]!.controller = 0;
    s.objectives[1]!.controller = 0;
    s.objectives[2]!.controller = 1;
    s.objectives[3]!.controller = 1;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (2 held)' },
      { vp: 3, reason: 'Controlled 2 or more objectives (2 held)' },
    ]);
  });

  it('scoring line: 4 VP for controlling more objectives than the opponent', () => {
    const s = cloneState(startGame(engine, 1));
    for (const o of s.objectives) o.controller = null;
    s.objectives[0]!.controller = 0;
    s.objectives[1]!.controller = 0;
    s.objectives[2]!.controller = 1;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (2 held)' },
      { vp: 3, reason: 'Controlled 2 or more objectives (2 held)' },
      { vp: 4, reason: 'Controlled more objectives than the opponent (2 to 1)' },
    ]);
  });
});
