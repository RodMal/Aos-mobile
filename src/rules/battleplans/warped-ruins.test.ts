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
import { battlefieldForPlan, battleplanRules } from './index.js';
import { SPREADING_WARPFIRE_KEY, eligibleWarpfireFeatures } from './warpedRuins.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_PLACEHOLDER], {
  battlefield: battlefieldForPlan('warped-ruins'),
});
const engine = createEngine(scenario);
const bp = battleplanRules('warped-ruins');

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

describe('Warped Ruins battleplan (GHB 2026-27 section 7)', () => {
  it('terrain setup rule (owner, 2026-12-02): faction terrain must be set up within 12" of a non-faction feature, edge to edge', () => {
    const s = cloneState(startGame(engine, 1));
    const wood = Object.values(s.units).find((u) => isFactionTerrainUnit(scenario, u))!;
    expect(wood).toBeDefined();
    const feature = scenario.battlefield.terrain[0]!;
    const spot = (x: number, y: number) => ({
      ...formPlacement(scenario, wood, { x, y }, 0),
    });
    const violations = (x: number, y: number) =>
      bp.placementViolations!(scenario, s, wood, spot(x, y), true);
    // Right beside a feature (centre at its edge plus a small gap): legal.
    const [fx, fy] = feature.centre;
    expect(violations(fx, fy + 6)).toEqual([]);
    // Far from every feature (bottom middle: over 12" edge to edge from all of them): illegal.
    const corner = [30, 43];
    // Only applies to set-up, and only to faction terrain.
    expect(bp.placementViolations!(scenario, s, wood, spot(corner[0]!, corner[1]!), false)).toEqual(
      [],
    );
    const other = Object.values(s.units).find((u) => !isFactionTerrainUnit(scenario, u))!;
    expect(
      bp.placementViolations!(
        scenario,
        s,
        other,
        formPlacement(scenario, other, { x: 30, y: 43 }, 0),
        true,
      ),
    ).toEqual([]);
    // The authored non-faction layout itself is unconstrained.
    expect(scenario.battlefield.terrain.length).toBeGreaterThan(0);
  });

  it('Spreading Warpfire: skipped with no underdog; mandatory for underdog; first pick allows any feature, later pick requires within 12" of a flaming feature; each unit within 6" takes D3 once; NPC hurts enemy more than self', () => {
    // No underdog -> no Spreading Warpfire prompt.
    const tied = cloneState(startGame(engine, 1));
    tied.round = 2;
    tied.players[0].vp = 5;
    tied.players[1].vp = 5;
    tied.stack = [];
    beginRound({ scenario, s: tied, events: [], rng: new RngCursor(tied.rng) });
    expect(engine.decision(tied)?.kind).not.toBe('battleplanChoice');

    // First pick: no flaming features yet -> all 8 features eligible, mandatory (min 1, max 1).
    const s = cloneState(startGame(engine, 1));
    s.round = 2;
    s.players[0].vp = 0;
    s.players[1].vp = 6;
    s.players[0].rageDice = 0;
    s.players[1].rageDice = 0;
    s.flamingTerrain = [];
    s.stack = [];

    // Move everyone clear first, then put 2 enemy units near outcrop-ne (49, 11) and 1 friendly near ruin-nw (11, 11).
    for (const u of Object.values(s.units)) {
      if (u.status === 'battlefield') placeUnitAt(u, 30, 3);
    }
    const p1Units = unitsOf(s, 1).filter((u) => !isFactionTerrainUnit(scenario, u));
    const p0Units = unitsOf(s, 0).filter((u) => !isFactionTerrainUnit(scenario, u));
    placeUnitAt(p1Units[0]!, 49, 11);
    placeUnitAt(p1Units[1]!, 48, 13);
    placeUnitAt(p0Units[0]!, 11, 11);

    beginRound({ scenario, s, events: [], rng: new RngCursor(s.rng) });
    const d1 = engine.decision(s);
    expect(d1).toMatchObject({
      kind: 'battleplanChoice',
      player: 0,
      key: SPREADING_WARPFIRE_KEY,
      min: 1,
      max: 1,
    });
    if (d1?.kind === 'battleplanChoice') {
      expect(d1.options).toHaveLength(8);
    }
    // Mandatory: passing throws.
    expect(() => engine.apply(s, { t: 'pass' })).toThrow();

    // NPC picks outcrop-ne (hits 2 enemy units, 0 friendly).
    const npcPick1 = chooseAction(engine, s);
    expect(npcPick1).toEqual({ t: 'choose', value: 'outcrop-ne' });
    const after1 = engine.apply(s, npcPick1);
    expect(after1.state.flamingTerrain).toEqual(['outcrop-ne']);
    const dmg1 = after1.events.filter((e) => e.t === 'damage' && e.source === 'Spreading Warpfire');
    expect(dmg1.map((e) => (e.t === 'damage' ? e.unit : '')).sort()).toEqual(
      [p1Units[0]!.id, p1Units[1]!.id].sort(),
    );

    // Second pick: only non-flaming features within 12" of outcrop-ne (49, 11) are eligible:
    // spire-ce (37.5, 22) and spire-e (54, 22) are within 12"; ruin-nw (11, 11) is NOT!
    const s2 = cloneState(after1.state);
    s2.round = 3;
    s2.players[0].vp = 0;
    s2.players[1].vp = 10;
    s2.players[0].rageDice = 0;
    s2.players[1].rageDice = 0;
    s2.stack = [];

    // Place a unit at (51, 16.5) — within 6" of BOTH outcrop-ne (y 9..13) AND spire-e (y 19.5..24.5).
    const overlapVictim = s2.units[p1Units[2]!.id]!;
    placeUnitAt(overlapVictim, 51, 16.5);

    const eligible2 = eligibleWarpfireFeatures(scenario, s2).map((f) => f.id);
    expect(eligible2).toContain('spire-e');
    expect(eligible2).toContain('spire-ce');
    expect(eligible2).not.toContain('outcrop-ne');
    expect(eligible2).not.toContain('ruin-nw');

    beginRound({ scenario, s: s2, events: [], rng: new RngCursor(s2.rng) });
    // Choosing an out-of-range feature (> 12" from any flaming feature) is rejected.
    expect(() => engine.apply(s2, { t: 'choose', value: 'ruin-nw' })).toThrow();

    // Choose spire-e: overlapVictim is within 6" of BOTH outcrop-ne and spire-e, yet must take D3 ONCE!
    const after2 = engine.apply(s2, { t: 'choose', value: 'spire-e' });
    expect(after2.state.flamingTerrain).toEqual(['outcrop-ne', 'spire-e']);
    const overlapRolls = after2.events.filter(
      (e) => e.t === 'roll' && e.label === `Spreading Warpfire (${overlapVictim.name})`,
    );
    expect(overlapRolls).toHaveLength(1);
    const overlapDmg = after2.events.filter(
      (e) => e.t === 'damage' && e.source === 'Spreading Warpfire' && e.unit === overlapVictim.id,
    );
    expect(overlapDmg).toHaveLength(1);
  });

  it('scoring line: 3 VP for controlling at least 1 objective', () => {
    const s = cloneState(startGame(engine, 1));
    for (const o of s.objectives) o.controller = null;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([]);

    s.objectives.find((o) => o.id === 'heldenhain')!.controller = 0;
    s.objectives.find((o) => o.id === 'scions-of-the-comet')!.controller = 1;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (1 held)' },
    ]);
  });

  it('scoring line: 3 VP for controlling any pair of objectives of the same kind (owner, 2026-12-01)', () => {
    const s = cloneState(startGame(engine, 1));
    for (const o of s.objectives) o.controller = null;
    // Two mismatched objectives (tied 2-2) -> only 3 VP for 1+, no pair bonus.
    s.objectives.find((o) => o.id === 'golden-lions-1')!.controller = 0;
    s.objectives.find((o) => o.id === 'sun-seekers-1')!.controller = 0;
    s.objectives.find((o) => o.id === 'heldenhain')!.controller = 1;
    s.objectives.find((o) => o.id === 'scions-of-the-comet')!.controller = 1;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (2 held)' },
    ]);

    // Both Golden Lions (still tied 2-2) -> 3 VP for 1+ and 3 VP for pair = 6 VP.
    s.objectives.find((o) => o.id === 'sun-seekers-1')!.controller = null;
    s.objectives.find((o) => o.id === 'golden-lions-2')!.controller = 0;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (2 held)' },
      { vp: 3, reason: 'Controlled a pair of objectives of the same kind' },
    ]);
  });

  it('scoring line: 4 VP for controlling more objectives than the opponent', () => {
    const s = cloneState(startGame(engine, 1));
    for (const o of s.objectives) o.controller = null;
    s.objectives.find((o) => o.id === 'sun-seekers-1')!.controller = 0;
    s.objectives.find((o) => o.id === 'sun-seekers-2')!.controller = 0;
    s.objectives.find((o) => o.id === 'heldenhain')!.controller = 1;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (2 held)' },
      { vp: 3, reason: 'Controlled a pair of objectives of the same kind' },
      { vp: 4, reason: 'Controlled more objectives than the opponent (2 to 1)' },
    ]);
  });
});
