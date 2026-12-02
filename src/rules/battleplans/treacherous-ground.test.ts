import { describe, expect, it } from 'vitest';
import { chooseAction, destination } from '../../ai/baseline.js';
import { SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { cloneState } from '../../engine/engine.js';
import { createEngine, createScenario, unitsOf } from '../../engine/index.js';
import { RngCursor } from '../../engine/rng.js';
import { startGame } from '../../engine/test-helpers.js';
import { beginRound } from '../../engine/turns.js';
import { battlefieldForPlan, battleplanRules } from './index.js';
import { TREAD_CAREFULLY_KEY, VIOLENT_TREMOR_KEY, isObjectiveStable } from './treacherousGround.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_PLACEHOLDER], {
  battlefield: battlefieldForPlan('treacherous-ground'),
});
const engine = createEngine(scenario);
const bp = battleplanRules('treacherous-ground');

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

describe('Treacherous Ground battleplan (GHB 2026-27 section 10)', () => {
  it('Tread Carefully: all objectives start stable; round 1 requires both players to make an own-territory objective unstable; NPC picks least likely to hold', () => {
    const fresh = engine.newGame(1);
    expect(fresh.objectives.every((o) => o.stable === true)).toBe(true);

    // Advance to beginRound in round 1 with player 0's army clustered near sun-seekers-1 (15, 11)
    // and far from sun-seekers-2 (45, 11), so NPC makes sun-seekers-2 unstable.
    const s = cloneState(fresh);
    s.stack = [];
    s.round = 1;
    s.firstPlayer = 0;
    for (const u of unitsOf(s, 0)) {
      if (u.status === 'battlefield') placeUnitAt(u, 15, 11);
    }
    for (const u of unitsOf(s, 1)) {
      if (u.status === 'battlefield') placeUnitAt(u, 45, 33);
    }

    beginRound({ scenario, s, events: [], rng: new RngCursor(s.rng) });
    const d0 = engine.decision(s);
    expect(d0).toMatchObject({
      kind: 'battleplanChoice',
      player: 0,
      key: TREAD_CAREFULLY_KEY,
      min: 1,
      max: 1,
    });
    if (d0?.kind !== 'battleplanChoice') throw new Error('expected battleplanChoice');
    expect(d0.options.map((o) => o.id).sort()).toEqual(['sun-seekers-1', 'sun-seekers-2']);
    // Mandatory: pass is illegal.
    expect(() => engine.apply(s, { t: 'pass' })).toThrow();

    const pick0 = chooseAction(engine, s);
    expect(pick0).toEqual({ t: 'choose', value: 'sun-seekers-2' });
    const s1 = engine.apply(s, pick0).state;
    expect(isObjectiveStable(s1, 'sun-seekers-2')).toBe(false);
    expect(isObjectiveStable(s1, 'sun-seekers-1')).toBe(true);

    // Next, player 1 must answer Tread Carefully for defender territory (golden-lions-1, golden-lions-2).
    const d1 = engine.decision(s1);
    expect(d1).toMatchObject({
      kind: 'battleplanChoice',
      player: 1,
      key: TREAD_CAREFULLY_KEY,
      min: 1,
      max: 1,
    });
    if (d1?.kind !== 'battleplanChoice') throw new Error('expected battleplanChoice');
    expect(d1.options.map((o) => o.id).sort()).toEqual(['golden-lions-1', 'golden-lions-2']);

    // Player 1 is clustered at golden-lions-2 (45, 33), so NPC makes golden-lions-1 unstable.
    const pick1 = chooseAction(engine, s1);
    expect(pick1).toEqual({ t: 'choose', value: 'golden-lions-1' });
    const s2 = engine.apply(s1, pick1).state;
    expect(isObjectiveStable(s2, 'golden-lions-1')).toBe(false);
    expect(isObjectiveStable(s2, 'golden-lions-2')).toBe(true);
    expect(s2.phase).toBe('hero');
  });

  it('Violent Tremor: round 2+ underdog only; rejects invalid pairs; swaps one stable and one unstable; NPC picks helpful pair or passes', () => {
    // Tied VP -> no underdog -> no prompt.
    const tied = cloneState(startGame(engine, 1));
    tied.round = 2;
    tied.players[0].vp = 6;
    tied.players[1].vp = 6;
    tied.stack = [];
    beginRound({ scenario, s: tied, events: [], rng: new RngCursor(tied.rng) });
    expect(engine.decision(tied)?.kind).not.toBe('battleplanChoice');

    // Player 0 is the underdog in round 2.
    const s = cloneState(startGame(engine, 1));
    s.round = 2;
    s.players[0].vp = 0;
    s.players[1].vp = 6;
    s.stack = [];
    for (const o of s.objectives) {
      o.controller = null;
      o.stable = true;
    }
    // Make sun-seekers-1 and golden-lions-1 unstable; player 0 controls sun-seekers-1, opponent controls golden-lions-2 (stable).
    s.objectives.find((o) => o.id === 'sun-seekers-1')!.stable = false;
    s.objectives.find((o) => o.id === 'sun-seekers-1')!.controller = 0;
    s.objectives.find((o) => o.id === 'golden-lions-1')!.stable = false;
    s.objectives.find((o) => o.id === 'golden-lions-2')!.controller = 1;

    beginRound({ scenario, s, events: [], rng: new RngCursor(s.rng) });
    const d = engine.decision(s);
    expect(d).toMatchObject({
      kind: 'battleplanChoice',
      player: 0,
      key: VIOLENT_TREMOR_KEY,
      min: 0,
      max: 2,
    });

    // Invalid pairs: two stable, two unstable, or only one objective -> all rejected.
    expect(() => engine.apply(s, { t: 'choose', value: 'sun-seekers-2,golden-lions-2' })).toThrow();
    expect(() => engine.apply(s, { t: 'choose', value: 'sun-seekers-1,golden-lions-1' })).toThrow();
    expect(() => engine.apply(s, { t: 'choose', value: 'sun-seekers-1' })).toThrow();

    // NPC picks the pair that makes opponent-held golden-lions-2 unstable and NPC-held sun-seekers-1 stable.
    const npcPick = chooseAction(engine, s);
    expect(npcPick).toEqual({ t: 'choose', value: 'golden-lions-2,sun-seekers-1' });
    const after = engine.apply(s, npcPick).state;
    expect(isObjectiveStable(after, 'golden-lions-2')).toBe(false);
    expect(isObjectiveStable(after, 'sun-seekers-1')).toBe(true);

    // When no pair helps (all objectives uncontrolled), NPC passes.
    const noGain = cloneState(s);
    for (const o of noGain.objectives) o.controller = null;
    expect(chooseAction(engine, noGain)).toEqual({ t: 'pass' });
  });

  it('scoring: counts only stable objectives for 1+, 2+, and more than opponent; NPC movement ignores unstable objectives', () => {
    const s = cloneState(startGame(engine, 1));
    for (const o of s.objectives) {
      o.controller = null;
      o.stable = true;
    }

    // Player 0 controls 2 unstable objectives -> scores 0 VP!
    s.objectives[0]!.stable = false;
    s.objectives[0]!.controller = 0;
    s.objectives[1]!.stable = false;
    s.objectives[1]!.controller = 0;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([]);

    // Player 0 controls 1 stable + 2 unstable; player 1 controls 1 stable -> tied 1-1 on stable -> 3 VP only.
    s.objectives[2]!.controller = 0;
    s.objectives[3]!.controller = 1;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 stable objective (1 held)' },
    ]);

    // Player 0 takes a second stable objective (2 stable vs 1 stable) -> 3 + 3 + 4 = 10 VP.
    s.objectives[4]!.controller = 0;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 stable objective (2 held)' },
      { vp: 3, reason: 'Controlled 2 or more stable objectives (2 held)' },
      { vp: 4, reason: 'Controlled more stable objectives than the opponent (2 to 1)' },
    ]);

    // NPC destination skips unstable objectives even when standing right next to one.
    const unit = unitsOf(s, 0).find(
      (u) => u.status === 'battlefield' && !scenario.profiles[u.profileId]!.isFactionTerrain,
    )!;
    // Move all enemies far away so unit looks for objectives.
    for (const e of unitsOf(s, 1)) {
      if (e.status === 'battlefield') placeUnitAt(e, 58, 42);
    }
    const unstableSpec = scenario.battlefield.objectives.find((o) => o.id === s.objectives[0]!.id)!;
    placeUnitAt(unit, unstableSpec.x, unstableSpec.y);
    // Keep only objectives[5] (golden-lions-2) uncontrolled and stable.
    for (const o of s.objectives) o.controller = null;
    for (let i = 0; i < 5; i++) s.objectives[i]!.stable = false;
    s.objectives[5]!.stable = true;
    const targetSpec = scenario.battlefield.objectives.find((o) => o.id === s.objectives[5]!.id)!;
    const goal = destination(engine, s, unit);
    expect(goal).not.toBeNull();
    expect(goal?.x).toBe(targetSpec.x);
    expect(goal?.y).toBe(targetSpec.y);
  });
});
