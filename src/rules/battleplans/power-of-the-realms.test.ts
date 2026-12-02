import { describe, expect, it } from 'vitest';
import { chooseAction, destination } from '../../ai/baseline.js';
import { SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { cloneState } from '../../engine/engine.js';
import { createEngine, createScenario, unitsOf } from '../../engine/index.js';
import { RngCursor } from '../../engine/rng.js';
import { startGame } from '../../engine/test-helpers.js';
import { beginRound } from '../../engine/turns.js';
import { battlefieldForPlan, battleplanRules } from './index.js';
import {
  ARCANE_CHARGE_KEY,
  firstCrossedSecondary,
  primaryObjectiveId,
} from './powerOfTheRealms.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_PLACEHOLDER], {
  battlefield: battlefieldForPlan('power-of-the-realms'),
});
const engine = createEngine(scenario);
const bp = battleplanRules('power-of-the-realms');

function placeUnitAt(
  unit: { models: { x: number; y: number; alive: boolean }[] },
  x: number,
  y: number,
): void {
  for (const m of unit.models) {
    m.x = x;
    m.y = y;
    m.alive = true;
  }
}

describe('Power of the Realms battleplan (GHB 2026-27 section 12)', () => {
  it('Arcane Charge: Sun Seekers starts primary; requires underdog + controlled Place of Power; crossing none vs crossing first of two secondary objectives; NPC policy', () => {
    const fresh = engine.newGame(1);
    expect(primaryObjectiveId(fresh, scenario)).toBe('sun-seekers');
    expect(fresh.objectives.find((o) => o.id === 'sun-seekers')!.primary).toBe(true);
    expect(
      fresh.objectives.filter((o) => o.id !== 'sun-seekers').every((o) => o.primary === false),
    ).toBe(true);

    const spireW = scenario.battlefield.terrain.find((t) => t.id === 'spire-w')!;
    const spireE = scenario.battlefield.terrain.find((t) => t.id === 'spire-e')!;

    // No underdog -> no prompt even if controlling a Place of Power.
    const tied = cloneState(startGame(engine, 1));
    tied.round = 2;
    tied.players[0].vp = 5;
    tied.players[1].vp = 5;
    tied.stack = [];
    for (const u of Object.values(tied.units)) {
      if (u.status === 'battlefield') placeUnitAt(u, 2, 2);
    }
    const p0a = unitsOf(tied, 0).find(
      (u) => u.status === 'battlefield' && !scenario.profiles[u.profileId]!.isFactionTerrain,
    )!;
    placeUnitAt(p0a, spireW.centre[0] + 3, spireW.centre[1]);
    beginRound({ scenario, s: tied, events: [], rng: new RngCursor(tied.rng) });
    expect(engine.decision(tied)?.kind).not.toBe('battleplanChoice');

    // Underdog controlling NO Place of Power -> no prompt.
    const noPlace = cloneState(startGame(engine, 1));
    noPlace.round = 2;
    noPlace.players[0].vp = 0;
    noPlace.players[1].vp = 6;
    noPlace.stack = [];
    for (const u of Object.values(noPlace.units)) {
      if (u.status === 'battlefield') placeUnitAt(u, 30, 5);
    }
    beginRound({ scenario, s: noPlace, events: [], rng: new RngCursor(noPlace.rng) });
    expect(engine.decision(noPlace)?.kind).not.toBe('battleplanChoice');

    // Underdog controls BOTH spires; primary is sun-seekers (30,22); player 0 controls scions-of-the-comet (15,22).
    const s = cloneState(startGame(engine, 1));
    s.round = 2;
    s.players[0].vp = 0;
    s.players[1].vp = 6;
    s.stack = [];
    for (const o of s.objectives) o.controller = null;
    s.objectives.find((o) => o.id === 'scions-of-the-comet')!.controller = 0;
    s.objectives.find((o) => o.id === 'heldenhain')!.controller = 1;
    for (const u of Object.values(s.units)) {
      if (u.status === 'battlefield') placeUnitAt(u, 30, 40);
    }
    const p0Units = unitsOf(s, 0).filter(
      (u) => u.status === 'battlefield' && !scenario.profiles[u.profileId]!.isFactionTerrain,
    );
    placeUnitAt(p0Units[0]!, spireW.centre[0] + 3, spireW.centre[1]);
    placeUnitAt(p0Units[1]!, spireE.centre[0] - 3, spireE.centre[1]);

    beginRound({ scenario, s, events: [], rng: new RngCursor(s.rng) });
    const d = engine.decision(s);
    expect(d).toMatchObject({
      kind: 'battleplanChoice',
      player: 0,
      key: ARCANE_CHARGE_KEY,
    });

    // NPC picks spire-w because the line from sun-seekers (30,22) to spire-w (4.5,22) crosses scions-of-the-comet (controlled by player 0).
    const npcPick = chooseAction(engine, s);
    expect(npcPick).toEqual({ t: 'choose', value: 'spire-w' });

    const afterShift = engine.apply(s, npcPick).state;
    expect(primaryObjectiveId(afterShift, scenario)).toBe('scions-of-the-comet');
    expect(afterShift.objectives.find((o) => o.id === 'scions-of-the-comet')!.primary).toBe(true);
    expect(afterShift.objectives.find((o) => o.id === 'sun-seekers')!.primary).toBe(false);

    // Now scions-of-the-comet (15,22) is primary:
    // 1) Line to spire-w (4.5,22) crosses NO secondary objective -> nothing changes.
    const scionsSpec = scenario.battlefield.objectives.find((o) => o.id === 'scions-of-the-comet')!;
    expect(firstCrossedSecondary(scenario, afterShift, scionsSpec, spireW)).toBeNull();
    const sCrossNone = cloneState(afterShift);
    sCrossNone.round = 3;
    sCrossNone.stack = [];
    beginRound({ scenario, s: sCrossNone, events: [], rng: new RngCursor(sCrossNone.rng) });
    // Player 0 already controls primary (scions), so NPC passes.
    expect(chooseAction(engine, sCrossNone)).toEqual({ t: 'pass' });
    // Even if forced to choose spire-w, crossing none leaves primary unchanged.
    const afterNone = engine.apply(sCrossNone, { t: 'choose', value: 'spire-w' }).state;
    expect(primaryObjectiveId(afterNone, scenario)).toBe('scions-of-the-comet');

    // 2) Line from scions-of-the-comet (15,22) to spire-e (55.5,22) crosses TWO secondary objectives:
    //    sun-seekers (30,22) first, then heldenhain (45,22) -> sun-seekers becomes primary!
    expect(firstCrossedSecondary(scenario, afterShift, scionsSpec, spireE)?.id).toBe('sun-seekers');
    const sCrossTwo = cloneState(afterShift);
    sCrossTwo.round = 3;
    sCrossTwo.stack = [];
    beginRound({ scenario, s: sCrossTwo, events: [], rng: new RngCursor(sCrossTwo.rng) });
    const afterTwo = engine.apply(sCrossTwo, { t: 'choose', value: 'spire-e' }).state;
    expect(primaryObjectiveId(afterTwo, scenario)).toBe('sun-seekers');
    expect(afterTwo.objectives.find((o) => o.id === 'sun-seekers')!.primary).toBe(true);
    expect(afterTwo.objectives.find((o) => o.id === 'scions-of-the-comet')!.primary).toBe(false);
    expect(afterTwo.objectives.find((o) => o.id === 'heldenhain')!.primary).toBe(false);
  });

  it('scoring: 3 VP for primary, 3 VP for 2+ secondary, 4 VP for more total objectives; NPC movement weights primary higher', () => {
    const s = cloneState(startGame(engine, 1));
    for (const o of s.objectives) o.controller = null;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([]);

    // Primary only vs 1 opponent secondary (tied 1-1) -> 3 VP for primary only.
    s.objectives.find((o) => o.id === 'sun-seekers')!.controller = 0;
    s.objectives.find((o) => o.id === 'golden-lions-2')!.controller = 1;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled the primary objective' },
    ]);
    // Opponent has only 1 secondary (not primary, not 2+, not more) -> 0 VP.
    expect(bp.endOfTurnScore(s, 1, scenario)).toEqual([]);

    // Opponent takes a second secondary (2 secondaries vs player 0's 1 primary -> 2 to 1) -> 3 VP (2+ secondary) + 4 VP (more) = 7 VP.
    s.objectives.find((o) => o.id === 'heldenhain')!.controller = 1;
    expect(bp.endOfTurnScore(s, 1, scenario)).toEqual([
      { vp: 3, reason: 'Controlled 2 or more secondary objectives (2 held)' },
      { vp: 4, reason: 'Controlled more objectives than the opponent (2 to 1)' },
    ]);

    // Player 0 takes 2 secondaries as well (primary + 2 secondary = 3 vs 2) -> 3 + 3 + 4 = 10 VP.
    s.objectives.find((o) => o.id === 'golden-lions-1')!.controller = 0;
    s.objectives.find((o) => o.id === 'scions-of-the-comet')!.controller = 0;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled the primary objective' },
      { vp: 3, reason: 'Controlled 2 or more secondary objectives (2 held)' },
      { vp: 4, reason: 'Controlled more objectives than the opponent (3 to 2)' },
    ]);

    // Shift primary to scions-of-the-comet and verify scoring follows the flag.
    for (const o of s.objectives) {
      o.controller = null;
      o.primary = o.id === 'scions-of-the-comet';
    }
    s.objectives.find((o) => o.id === 'scions-of-the-comet')!.controller = 0;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled the primary objective' },
      { vp: 4, reason: 'Controlled more objectives than the opponent (1 to 0)' },
    ]);

    // NPC destination prefers the primary objective (scions at 15,22) over a slightly closer secondary (sun-seekers at 30,22).
    for (const o of s.objectives) o.controller = null;
    for (const e of unitsOf(s, 1)) {
      if (e.status === 'battlefield') placeUnitAt(e, 58, 42);
    }
    const unit = unitsOf(s, 0).find((u) => u.name === 'Dryads')!;
    // Place Dryads at (23.5, 22): distance 6.5 to sun-seekers (not contesting) vs distance 8.5 to scions (primary, +8 bonus -> wins!).
    placeUnitAt(unit, 23.5, 22);
    const goal = destination(engine, s, unit);
    expect(goal).not.toBeNull();
    expect(goal?.x).toBe(15);
    expect(goal?.y).toBe(22);
  });
});
