import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { cloneState } from '../../engine/engine.js';
import {
  createEngine,
  createScenario,
  formPlacement,
  isFactionTerrainUnit,
  unitsOf,
} from '../../engine/index.js';
import { RngCursor } from '../../engine/rng.js';
import { startGame } from '../../engine/test-helpers.js';
import { beginRound } from '../../engine/turns.js';
import {
  NAVIGATE_THE_TUNNELS_ID,
  SHIFTING_PASSAGES_KEY,
  controlsSameKindPair,
} from './cavernsOfSlaughter.js';
import { battlefieldForPlan, battleplanRules } from './index.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_PLACEHOLDER], {
  battlefield: battlefieldForPlan('caverns-of-slaughter'),
});
const engine = createEngine(scenario);
const bp = battleplanRules('caverns-of-slaughter');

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

describe('Caverns of Slaughter battleplan (GHB 2026-27 section 4)', () => {
  it('Shifting Passages: skipped with no underdog; underdog replaces all tokens with 2 terrain features; NPC picks toward wanted objectives', () => {
    // Tied VP -> no underdog -> no Shifting Passages prompt.
    const tied = cloneState(startGame(engine, 1));
    tied.round = 2;
    tied.players[0].vp = 6;
    tied.players[1].vp = 6;
    tied.hiddenPassageTerrain = ['outcrop-nw', 'outcrop-se'];
    tied.stack = [];
    beginRound({ scenario, s: tied, events: [], rng: new RngCursor(tied.rng) });
    expect(engine.decision(tied)?.kind).not.toBe('battleplanChoice');
    expect(tied.hiddenPassageTerrain).toEqual(['outcrop-nw', 'outcrop-se']);

    // Player 0 is the underdog -> offered Shifting Passages (0 or 2 terrain features).
    const s = cloneState(startGame(engine, 1));
    s.round = 2;
    s.players[0].vp = 0;
    s.players[1].vp = 6;
    s.hiddenPassageTerrain = ['outcrop-nw', 'spire-n'];
    s.stack = [];
    for (const o of s.objectives) o.controller = null;
    s.objectives.find((o) => o.id === 'sun-seekers-1')!.controller = 0;
    s.objectives.find((o) => o.id === 'sun-seekers-2')!.controller = 1;

    beginRound({ scenario, s, events: [], rng: new RngCursor(s.rng) });
    expect(engine.decision(s)).toMatchObject({
      kind: 'battleplanChoice',
      player: 0,
      key: SHIFTING_PASSAGES_KEY,
      min: 0,
      max: 2,
    });

    // Picking only 1 feature is illegal.
    expect(() => engine.apply(s, { t: 'choose', value: 'ruin-sw' })).toThrow();

    // Passing leaves tokens unchanged.
    const passed = engine.apply(s, { t: 'pass' }).state;
    expect(passed.hiddenPassageTerrain).toEqual(['outcrop-nw', 'spire-n']);

    // Picking 2 features removes all old tokens and places tokens on the chosen 2.
    const chosen = engine.apply(s, { t: 'choose', value: 'ruin-sw,outcrop-se' }).state;
    expect(chosen.hiddenPassageTerrain).toEqual(['ruin-sw', 'outcrop-se']);
  });

  it("Shifting Passages NPC (owner, 2026-12-02): places tokens only when its gain minus the opponent's gain is clearly positive; skips when a placement helps the opponent more", () => {
    const setup = (heroOwner: 0 | 1) => {
      const s = cloneState(startGame(engine, 1));
      s.round = 2;
      s.players[0].vp = 0;
      s.players[1].vp = 6;
      s.hiddenPassageTerrain = [];
      s.stack = [];
      for (const o of s.objectives) o.controller = null;
      const hero = unitsOf(s, heroOwner).find(
        (u) => !isFactionTerrainUnit(scenario, u) && u.models.length === 1,
      )!;
      for (const u of Object.values(s.units)) {
        if (u.status === 'battlefield' && u.id !== hero.id) placeUnitAt(u, 57, 1);
      }
      // The hero stands wholly within 6" of ruin-sw, far from every objective.
      placeUnitAt(hero, 7.5, 32);
      beginRound({ scenario, s, events: [], rng: new RngCursor(s.rng) });
      return s;
    };

    // Only the NPC (underdog, player 0) has a unit that can use a token on ruin-sw: place tokens there.
    const own = setup(0);
    expect(engine.decision(own)).toMatchObject({
      kind: 'battleplanChoice',
      key: SHIFTING_PASSAGES_KEY,
    });
    const pick = chooseAction(engine, own);
    expect(pick.t).toBe('choose');
    const afterOwn = engine.apply(own, pick).state;
    expect(afterOwn.hiddenPassageTerrain).toHaveLength(2);
    expect(afterOwn.hiddenPassageTerrain).toContain('ruin-sw');

    // Only the opponent has a unit by ruin-sw: every pair with it favours the opponent -> no tokens.
    const foe = setup(1);
    expect(chooseAction(engine, foe)).toEqual({ t: 'pass' });
    expect(engine.apply(foe, { t: 'pass' }).state.hiddenPassageTerrain).toEqual([]);
  });

  it('Navigate the Tunnels: requires wholly within 6" of token feature; enforces >9" from enemies, different token feature, once per turn per army, and no further move that phase', () => {
    const s = cloneState(startGame(engine, 1));
    s.phase = 'movement';
    s.active = 0;
    s.stack = [];
    // Place tokens on ruin-sw (7.5, 32) and ruin-ne (52.5, 11).
    s.hiddenPassageTerrain = ['ruin-sw', 'ruin-ne'];

    // Pick a single-model hero for clean exact geometry.
    const hero = unitsOf(s, 0).find(
      (u) => !isFactionTerrainUnit(scenario, u) && u.models.length === 1,
    )!;
    const enemies = unitsOf(s, 1).filter((u) => !isFactionTerrainUnit(scenario, u));
    for (const u of Object.values(s.units)) {
      if (u.status === 'battlefield' && u.id !== hero.id) {
        placeUnitAt(u, 30, 40);
      }
    }
    // Put hero right next to ruin-sw (7.5, 32) — wholly within 6" of ruin-sw.
    placeUnitAt(hero, 7.5, 32);
    // Put an enemy unit at (50, 15) — within 9" of ruin-ne (52.5, 11) on the south side,
    // and let's test an illegal placement within 9" of that enemy first.
    const enemy = enemies[0]!;
    placeUnitAt(enemy, 48, 17);

    // Eligible to use Navigate the Tunnels.
    expect(
      engine
        .unitOptions(s, hero.id)
        .some((o) => o.t === 'ability' && o.abilityId === NAVIGATE_THE_TUNNELS_ID),
    ).toBe(true);

    const declared = engine.apply(s, {
      t: 'ability',
      unit: hero.id,
      abilityId: NAVIGATE_THE_TUNNELS_ID,
    }).state;
    expect(engine.decision(declared)).toMatchObject({
      kind: 'place',
      unit: hero.id,
      reason: 'relocate',
    });

    // Illegal 1: within 9" of enemy (at 52.5, 11, distance to enemy at 48, 17 is ~7.5" <= 9").
    const tooClose = formPlacement(scenario, hero, { x: 52.5, y: 11 }, 0);
    const closeViolations = engine.checkPlacement(declared, tooClose);
    expect(closeViolations.some((v) => v.code === 'ENEMY_COMBAT_RANGE')).toBe(true);
    expect(() => engine.apply(declared, { t: 'place', placement: tooClose })).toThrow();

    // Illegal 2: wholly within 6" of the SAME token feature (ruin-sw), NOT a different one.
    const sameFeature = formPlacement(scenario, hero, { x: 7.5, y: 28 }, 0);
    const sameViolations = engine.checkPlacement(declared, sameFeature);
    expect(sameViolations.some((v) => v.code === 'TOO_FAR')).toBe(true);

    // Move enemy far away so ruin-ne (52.5, 11) is > 9" from all enemies.
    const clear = cloneState(declared);
    placeUnitAt(clear.units[enemy.id]!, 30, 40);
    const legalSpot = formPlacement(scenario, clear.units[hero.id]!, { x: 52.5, y: 11 }, 0);
    expect(engine.checkPlacement(clear, legalSpot)).toEqual([]);

    const after = engine.apply(clear, { t: 'place', placement: legalSpot }).state;
    const movedHero = after.units[hero.id]!;
    // Owner ruling (2026-12-01): after using Navigate the Tunnels, the unit may make no further move that phase.
    expect(movedHero.setUpThisTurn).toBe(true);
    expect(engine.unitOptions(after, hero.id).some((o) => o.t === 'move')).toBe(false);
    expect(() => engine.apply(after, { t: 'move', unit: hero.id, kind: 'normal' })).toThrow();

    // Once per turn per army: another friendly unit next to ruin-sw cannot also use it this turn.
    const other = unitsOf(after, 0).find(
      (u) => !isFactionTerrainUnit(scenario, u) && u.id !== hero.id,
    )!;
    placeUnitAt(other, 7.5, 32);
    expect(
      engine
        .unitOptions(after, other.id)
        .some((o) => o.t === 'ability' && o.abilityId === NAVIGATE_THE_TUNNELS_ID),
    ).toBe(false);
  });

  it('scoring line: 3 VP for controlling at least 1 objective', () => {
    const s = cloneState(startGame(engine, 1));
    for (const o of s.objectives) o.controller = null;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([]);

    s.objectives.find((o) => o.id === 'scions-of-the-comet')!.controller = 0;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (1 held)' },
    ]);
  });

  it('scoring line: 3 VP more for controlling 2 or more objectives (mismatched kinds do not score pair)', () => {
    const s = cloneState(startGame(engine, 1));
    for (const o of s.objectives) o.controller = null;
    s.objectives.find((o) => o.id === 'golden-lions-1')!.controller = 0;
    s.objectives.find((o) => o.id === 'sun-seekers-1')!.controller = 0;
    s.objectives.find((o) => o.id === 'scions-of-the-comet')!.controller = 0;
    expect(controlsSameKindPair(s, 0, scenario)).toBe(false);
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (3 held)' },
      { vp: 3, reason: 'Controlled 2 or more objectives (3 held)' },
    ]);
  });

  it('scoring line: 4 VP for controlling any pair of objectives of the same kind (owner, 2026-12-01)', () => {
    const s = cloneState(startGame(engine, 1));
    for (const o of s.objectives) o.controller = null;
    // Both Golden Lions -> 3 + 3 + 4 = 10 VP.
    s.objectives.find((o) => o.id === 'golden-lions-1')!.controller = 0;
    s.objectives.find((o) => o.id === 'golden-lions-2')!.controller = 0;
    expect(controlsSameKindPair(s, 0, scenario)).toBe(true);
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (2 held)' },
      { vp: 3, reason: 'Controlled 2 or more objectives (2 held)' },
      { vp: 4, reason: 'Controlled a pair of objectives of the same kind' },
    ]);

    // Both Sun Seekers also scores the 4 VP pair line.
    for (const o of s.objectives) o.controller = null;
    s.objectives.find((o) => o.id === 'sun-seekers-1')!.controller = 1;
    s.objectives.find((o) => o.id === 'sun-seekers-2')!.controller = 1;
    expect(controlsSameKindPair(s, 1, scenario)).toBe(true);
    expect(bp.endOfTurnScore(s, 1, scenario).reduce((sum, l) => sum + l.vp, 0)).toBe(10);
  });
});
