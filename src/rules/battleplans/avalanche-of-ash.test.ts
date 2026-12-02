import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import type { TerrainFeature } from '../../data/battlefield.js';
import { SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { cloneState } from '../../engine/engine.js';
import { createEngine, createScenario, unitsOf } from '../../engine/index.js';
import { RngCursor } from '../../engine/rng.js';
import { startGame } from '../../engine/test-helpers.js';
import { beginRound } from '../../engine/turns.js';
import { activeObjectives } from '../core/objectives.js';
import { COLLAPSING_PASS_KEY, terrainInEnemyTerritory } from './avalancheOfAsh.js';
import { battlefieldForPlan, battleplanRules } from './index.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_PLACEHOLDER], {
  battlefield: battlefieldForPlan('avalanche-of-ash'),
});
const engine = createEngine(scenario);
const bp = battleplanRules('avalanche-of-ash');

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

describe('Avalanche of Ash battleplan (GHB 2026-27 section 3)', () => {
  it('Collapsing Pass: skipped with no underdog; mandatory for underdog; contesting units and focus +/-3 govern 8+ removal; NPC chooses sensibly', () => {
    // Tied VP -> no underdog -> no battleplanChoice.
    const tied = cloneState(startGame(engine, 1));
    tied.round = 2;
    tied.players[0].vp = 5;
    tied.players[1].vp = 5;
    tied.stack = [];
    beginRound({ scenario, s: tied, events: [], rng: new RngCursor(tied.rng) });
    expect(engine.decision(tied)?.kind).not.toBe('battleplanChoice');

    // Player 0 is the underdog -> mandatory Collapsing Pass prompt.
    const s = cloneState(startGame(engine, 1));
    s.round = 2;
    s.players[0].vp = 0;
    s.players[1].vp = 6;
    s.stack = [];
    for (const o of s.objectives) o.controller = null;
    // Give opponent control of golden-lions-2 (45, 33) and place 2 units contesting it so 1D6 + 2 + 3 >= 6,
    // and let's place 4 units contesting golden-lions-2 so even a 1 + 4 + 3 = 8 guarantees removal!
    const targetObj = scenario.battlefield.objectives.find((o) => o.id === 'golden-lions-2')!;
    s.objectives.find((o) => o.id === 'golden-lions-2')!.controller = 1;
    // Move all units away from objectives first, then stack 4 units on golden-lions-2.
    for (const u of Object.values(s.units)) {
      if (u.status === 'battlefield') placeUnitAt(u, 2, 2);
    }
    const p1Units = unitsOf(s, 1).filter(
      (u) => u.status === 'battlefield' && !scenario.profiles[u.profileId]!.isFactionTerrain,
    );
    for (const u of p1Units.slice(0, 4)) {
      placeUnitAt(u, targetObj.x, targetObj.y);
    }

    beginRound({ scenario, s, events: [], rng: new RngCursor(s.rng) });
    const d = engine.decision(s);
    expect(d).toMatchObject({
      kind: 'battleplanChoice',
      player: 0,
      key: COLLAPSING_PASS_KEY,
      min: 1,
      max: 1,
    });

    // Mandatory: passing must be rejected.
    expect(() => engine.apply(s, { t: 'pass' })).toThrow();

    // NPC focuses opponent-controlled objective with +3.
    const npcPick = chooseAction(engine, s);
    expect(npcPick).toEqual({ t: 'choose', value: 'golden-lions-2:+3' });

    const res = engine.apply(s, npcPick);
    expect(res.state.removedObjectives).toContain('golden-lions-2');
    expect(res.state.objectives.find((o) => o.id === 'golden-lions-2')!.controller).toBeNull();
    expect(activeObjectives(scenario, res.state).some((o) => o.id === 'golden-lions-2')).toBe(
      false,
    );

    // Focus with -3 protects an NPC-controlled objective that has 3 contesting units (max 6 + 3 - 3 = 6 < 8).
    const protect = cloneState(startGame(engine, 1));
    protect.round = 2;
    protect.players[0].vp = 0;
    protect.players[1].vp = 6;
    protect.stack = [];
    for (const o of protect.objectives) o.controller = null;
    const ownObj = scenario.battlefield.objectives.find((o) => o.id === 'golden-lions-1')!;
    protect.objectives.find((o) => o.id === 'golden-lions-1')!.controller = 0;
    for (const u of Object.values(protect.units)) {
      if (u.status === 'battlefield') placeUnitAt(u, 2, 2);
    }
    const p0Units = unitsOf(protect, 0).filter(
      (u) => u.status === 'battlefield' && !scenario.profiles[u.profileId]!.isFactionTerrain,
    );
    for (const u of p0Units.slice(0, 3)) {
      placeUnitAt(u, ownObj.x, ownObj.y);
    }
    beginRound({ scenario, s: protect, events: [], rng: new RngCursor(protect.rng) });
    const protectPick = chooseAction(engine, protect);
    expect(protectPick).toEqual({ t: 'choose', value: 'golden-lions-1:-3' });
    const afterProtect = engine.apply(protect, protectPick).state;
    expect(afterProtect.removedObjectives ?? []).not.toContain('golden-lions-1');
  });

  it('scoring: objective lines plus terrain scores with 1 objective and with 0 objectives left (any part in enemy territory counts)', () => {
    const s = cloneState(startGame(engine, 1));
    for (const o of s.objectives) o.controller = null;
    // Move all units off terrain so nobody controls terrain initially.
    for (const u of Object.values(s.units)) {
      if (u.status === 'battlefield') placeUnitAt(u, 5, 5);
    }

    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([]);

    // Standard objective lines: 1 held vs 1 -> 3 VP; 2 held vs 1 -> 3 + 3 + 4 = 10 VP.
    s.objectives[0]!.controller = 0;
    s.objectives[1]!.controller = 1;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (1 held)' },
    ]);

    s.objectives[2]!.controller = 0;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (2 held)' },
      { vp: 3, reason: 'Controlled 2 or more objectives (2 held)' },
      { vp: 4, reason: 'Controlled more objectives than the opponent (2 to 1)' },
    ]);

    // Put a player 0 unit on a terrain feature in enemy (defender) territory: outcrop-ce at (37.5, 22).
    const enemyTerrain = scenario.battlefield.terrain.find((t) => t.id === 'outcrop-ce')!;
    expect(terrainInEnemyTerritory(scenario, 0, enemyTerrain)).toBe(true);
    const p0Unit = unitsOf(s, 0).find(
      (u) => u.status === 'battlefield' && !scenario.profiles[u.profileId]!.isFactionTerrain,
    )!;
    placeUnitAt(p0Unit, enemyTerrain.centre[0], enemyTerrain.centre[1]);

    // With 2 objectives remaining, terrain score does NOT apply yet.
    const allIds = s.objectives.map((o) => o.id);
    s.removedObjectives = allIds.slice(2);
    expect(
      bp.endOfTurnScore(s, 0, scenario).some((l) => l.reason.includes('terrain feature')),
    ).toBe(false);

    // With 1 objective remaining (controlled by player 0): objective scores (3 + 4) AND enemy-territory terrain score (+3) both apply!
    s.removedObjectives = allIds.slice(1);
    s.objectives[0]!.controller = 0;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled at least 1 objective (1 held)' },
      { vp: 4, reason: 'Controlled more objectives than the opponent (1 to 0)' },
      { vp: 3, reason: 'Controlled a terrain feature within enemy territory' },
    ]);

    // With 0 objectives remaining: 3 VP for terrain in enemy territory + 7 VP for more terrain features than opponent (1 to 0).
    s.removedObjectives = [...allIds];
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled a terrain feature within enemy territory' },
      { vp: 7, reason: 'Controlled more terrain features than the opponent (1 to 0)' },
    ]);

    // If opponent also controls 1 terrain feature (tied 1-1), the 7 VP line does not score, but the 3 VP enemy-territory line still does.
    const ownTerrain = scenario.battlefield.terrain.find((t) => t.id === 'ruin-nw')!;
    const p1Unit = unitsOf(s, 1).find(
      (u) => u.status === 'battlefield' && !scenario.profiles[u.profileId]!.isFactionTerrain,
    )!;
    placeUnitAt(p1Unit, ownTerrain.centre[0], ownTerrain.centre[1]);
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 3, reason: 'Controlled a terrain feature within enemy territory' },
    ]);

    // Owner ruling (2026-12-01): any part of a terrain feature within enemy territory counts, even if its centre is outside.
    // Defender territory is x 30-60, y 11-44; a feature centred at (29, 22) in attacker territory extending to x=31 overlaps enemy territory.
    const straddling: TerrainFeature = {
      id: 'straddle-test',
      name: 'Straddling Ruin',
      kind: 'ruin',
      centre: [29, 22],
      polygon: [
        [27, 20],
        [31, 20],
        [31, 24],
        [27, 24],
      ],
      traits: ['cover', 'unstable'],
    };
    expect(terrainInEnemyTerritory(scenario, 0, straddling)).toBe(true);
    // Fully outside enemy territory (in neutral x 30-60, y 0-11): spire-n at (37.5, 3.5).
    const neutralSpire = scenario.battlefield.terrain.find((t) => t.id === 'spire-n')!;
    expect(terrainInEnemyTerritory(scenario, 0, neutralSpire)).toBe(false);
  });
});
