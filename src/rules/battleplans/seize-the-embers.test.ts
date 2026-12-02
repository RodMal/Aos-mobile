import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { destroyUnit } from '../../engine/damage.js';
import { cloneState } from '../../engine/engine.js';
import {
  createEngine,
  createScenario,
  formPlacement,
  isFactionTerrainUnit,
  profileOf,
  unitsOf,
} from '../../engine/index.js';
import { RngCursor } from '../../engine/rng.js';
import { startGame } from '../../engine/test-helpers.js';
import { battlefieldForPlan, battleplanRules } from './index.js';
import { BACK_TO_BASE_CAMP_ID, SEARCH_THE_RUIN_ID, hasEmberstoneNugget } from './seizeTheEmbers.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_PLACEHOLDER], {
  battlefield: battlefieldForPlan('seize-the-embers'),
});
const engine = createEngine(scenario);
const bp = battleplanRules('seize-the-embers');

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

describe('Seize the Embers battleplan (GHB 2026-27 section 9)', () => {
  it('Search the Ruin: grants nugget, blocks Back to Base Camp and core Power Through for rest of turn, and gives underdog a 6" move that cannot end in combat', () => {
    const s = cloneState(startGame(engine, 1));
    s.round = 2;
    s.phase = 'end';
    s.active = 0;
    s.stack = [];
    s.players[0].cp = 4;
    // Equal VP -> not underdog -> no 6" move after Search the Ruin.
    s.players[0].vp = 5;
    s.players[1].vp = 5;

    const sun1 = scenario.battlefield.objectives.find((o) => o.id === 'sun-seekers-1')!;
    // Pick a high-health single-model unit (Durthu/Alarielle) that could normally Power Through a lower-health enemy.
    const bigUnit = unitsOf(s, 0).find(
      (u) => !isFactionTerrainUnit(scenario, u) && profileOf(scenario, u).health >= 10,
    )!;
    const smallEnemy = unitsOf(s, 1).find(
      (u) => !isFactionTerrainUnit(scenario, u) && profileOf(scenario, u).health <= 2,
    )!;
    for (const u of Object.values(s.units)) {
      if (u.status === 'battlefield' && u.id !== bigUnit.id && u.id !== smallEnemy.id) {
        placeUnitAt(u, 55, 5);
      }
    }
    placeUnitAt(bigUnit, sun1.x, sun1.y);
    bigUnit.charged = true;
    // Place low-health enemy in combat range so Power Through IS available before Search the Ruin.
    placeUnitAt(smallEnemy, sun1.x + 2, sun1.y);
    expect(
      engine
        .unitOptions(s, bigUnit.id)
        .some((o) => o.t === 'command' && o.command === 'powerThrough'),
    ).toBe(true);

    // Non-underdog uses Search the Ruin: gains nugget, NO 6" move, Power Through now blocked!
    const afterNoUd = engine.apply(s, {
      t: 'ability',
      unit: bigUnit.id,
      abilityId: SEARCH_THE_RUIN_ID,
    }).state;
    expect(hasEmberstoneNugget(afterNoUd, bigUnit.id)).toBe(true);
    expect(engine.decision(afterNoUd)).toEqual({ kind: 'main', player: 0, phase: 'end' });
    expect(
      engine
        .unitOptions(afterNoUd, bigUnit.id)
        .some((o) => o.t === 'command' && o.command === 'powerThrough'),
    ).toBe(false);
    expect(() =>
      engine.apply(afterNoUd, {
        t: 'command',
        command: 'powerThrough',
        unit: bigUnit.id,
        target: smallEnemy.id,
      }),
    ).toThrow();

    // Even if moved onto a Golden Lions objective in the same turn, Back to Base Camp is blocked for the target.
    const lions1 = scenario.battlefield.objectives.find((o) => o.id === 'golden-lions-1')!;
    const blockedCheck = cloneState(afterNoUd);
    placeUnitAt(blockedCheck.units[bigUnit.id]!, lions1.x, lions1.y);
    expect(
      engine
        .unitOptions(blockedCheck, bigUnit.id)
        .some((o) => o.t === 'ability' && o.abilityId === BACK_TO_BASE_CAMP_ID),
    ).toBe(false);

    // Underdog branch: player 0 is behind on VP -> Search the Ruin pushes an up-to-6" move that cannot end in combat.
    const udState = cloneState(s);
    udState.players[0].vp = 0;
    udState.players[1].vp = 8;
    const afterUd = engine.apply(udState, {
      t: 'ability',
      unit: bigUnit.id,
      abilityId: SEARCH_THE_RUIN_ID,
    }).state;

    // Owner ruling 2026-12-02: a unit in combat cannot make this move; it stays put.
    // (The scenario above has bigUnit in combat, so the underdog gets no place decision.)
    expect(engine.decision(afterUd)).toEqual({ kind: 'main', player: 0, phase: 'end' });
    expect(hasEmberstoneNugget(afterUd, bigUnit.id)).toBe(true);

    // Not in combat: the underdog moves as before and cannot end within 3" of an enemy.
    const free = cloneState(udState);
    placeUnitAt(free.units[smallEnemy.id]!, sun1.x + 9, sun1.y);
    const afterFree = engine.apply(free, {
      t: 'ability',
      unit: bigUnit.id,
      abilityId: SEARCH_THE_RUIN_ID,
    }).state;
    expect(engine.decision(afterFree)).toMatchObject({ kind: 'place', unit: bigUnit.id });
    const inCombatSpot = formPlacement(
      scenario,
      afterFree.units[bigUnit.id]!,
      {
        x: sun1.x + 4,
        y: sun1.y,
      },
      0,
    );
    expect(
      engine.checkPlacement(afterFree, inCombatSpot).some((v) => v.code === 'ENEMY_COMBAT_RANGE'),
    ).toBe(true);

    // Moving 5.5" away is legal!
    const safeSpot = formPlacement(
      scenario,
      afterFree.units[bigUnit.id]!,
      {
        x: sun1.x - 5.5,
        y: sun1.y,
      },
      0,
    );
    expect(engine.checkPlacement(afterFree, safeSpot)).toEqual([]);
    const moved = engine.apply(afterFree, { t: 'place', placement: safeSpot }).state;
    expect(engine.decision(moved)).toEqual({ kind: 'main', player: 0, phase: 'end' });
  });

  it('Back to Base Camp & nugget loss on death: removes nugget once per turn per army, bars units set up this turn, clears nugget on death; NPC delivers in round 2+ only', () => {
    const s = cloneState(startGame(engine, 1));
    s.round = 2;
    s.phase = 'end';
    s.active = 0;
    s.stack = [];
    const lions2 = scenario.battlefield.objectives.find((o) => o.id === 'golden-lions-2')!;
    const unit = unitsOf(s, 0).find(
      (u) => !isFactionTerrainUnit(scenario, u) && u.models.length === 1,
    )!;
    for (const u of Object.values(s.units)) {
      if (u.status === 'battlefield' && u.id !== unit.id) placeUnitAt(u, 55, 5);
    }
    placeUnitAt(unit, lions2.x, lions2.y);
    s.emberstoneNuggets = [unit.id];

    // A unit set up this turn cannot use Back to Base Camp.
    const setUpTurn = cloneState(s);
    setUpTurn.units[unit.id]!.setUpThisTurn = true;
    expect(
      engine
        .unitOptions(setUpTurn, unit.id)
        .some((o) => o.t === 'ability' && o.abilityId === BACK_TO_BASE_CAMP_ID),
    ).toBe(false);

    // Nugget is lost when the unit is destroyed.
    const deathState = cloneState(s);
    destroyUnit(
      { scenario, s: deathState, events: [], rng: new RngCursor(deathState.rng) },
      deathState.units[unit.id]!,
      'test',
    );
    expect(hasEmberstoneNugget(deathState, unit.id)).toBe(false);

    // In round 1, Back to Base Camp does not score VP, so the NPC holds the nugget.
    const r1 = cloneState(s);
    r1.round = 1;
    expect(chooseAction(engine, r1)).not.toEqual({
      t: 'ability',
      unit: unit.id,
      abilityId: BACK_TO_BASE_CAMP_ID,
    });

    // In round 2+, NPC uses Back to Base Camp whenever legal.
    const npcAct = chooseAction(engine, s);
    expect(npcAct).toEqual({ t: 'ability', unit: unit.id, abilityId: BACK_TO_BASE_CAMP_ID });
    const delivered = engine.apply(s, npcAct).state;
    expect(hasEmberstoneNugget(delivered, unit.id)).toBe(false);
    expect(delivered.backToBaseCampUsed).toContain(0);

    // Once per turn per army: a second unit with a nugget on Golden Lions cannot also use it this turn.
    const unit2 = unitsOf(delivered, 0).find(
      (u) => !isFactionTerrainUnit(scenario, u) && u.id !== unit.id,
    )!;
    placeUnitAt(unit2, lions2.x, lions2.y);
    delivered.emberstoneNuggets = [unit2.id];
    expect(
      engine
        .unitOptions(delivered, unit2.id)
        .some((o) => o.t === 'ability' && o.abilityId === BACK_TO_BASE_CAMP_ID),
    ).toBe(false);
  });

  it('scoring line: 3 VP for 1+ objective; round 1 scores 3 VP for 2+ objectives (not Back to Base Camp)', () => {
    const s = cloneState(startGame(engine, 1));
    s.round = 1;
    for (const o of s.objectives) o.controller = null;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([]);

    s.objectives[0]!.controller = 0;
    s.objectives[1]!.controller = 1;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (1 held)' },
    ]);

    // Round 1: 2 objectives held (tied 2-2) scores 3 + 3 = 6 VP; Back to Base Camp does NOT add extra VP in round 1.
    s.objectives[2]!.controller = 0;
    s.objectives[3]!.controller = 1;
    s.backToBaseCampUsed = [0];
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (2 held)' },
      { vp: 3, reason: 'Controlled 2 or more objectives (2 held)' },
    ]);
  });

  it('scoring line: round 2+ scores 3 VP for using Back to Base Camp instead of the 2+ objective rule', () => {
    const s = cloneState(startGame(engine, 1));
    s.round = 2;
    for (const o of s.objectives) o.controller = null;
    // Holding 2 objectives (tied 2-2) WITHOUT Back to Base Camp -> only 3 VP for 1+!
    s.objectives[0]!.controller = 0;
    s.objectives[1]!.controller = 0;
    s.objectives[2]!.controller = 1;
    s.objectives[3]!.controller = 1;
    s.backToBaseCampUsed = [];
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (2 held)' },
    ]);

    // With Back to Base Camp used this turn -> +3 VP.
    s.backToBaseCampUsed = [0];
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (2 held)' },
      { vp: 3, reason: 'Used Back to Base Camp this turn' },
    ]);
  });

  it('scoring line: 4 VP for controlling more objectives than the opponent', () => {
    const s = cloneState(startGame(engine, 1));
    s.round = 2;
    for (const o of s.objectives) o.controller = null;
    s.objectives[0]!.controller = 0;
    s.objectives[1]!.controller = 0;
    s.objectives[2]!.controller = 1;
    s.backToBaseCampUsed = [0];
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (2 held)' },
      { vp: 3, reason: 'Used Back to Base Camp this turn' },
      { vp: 4, reason: 'Controlled more objectives than the opponent (2 to 1)' },
    ]);
  });
});
