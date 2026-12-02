import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { cloneState } from '../../engine/engine.js';
import { createEngine, createScenario, hasKeyword, unitsOf } from '../../engine/index.js';
import { RngCursor } from '../../engine/rng.js';
import { startGame } from '../../engine/test-helpers.js';
import { resolvePlaceOfPower } from '../../engine/terrain.js';
import { beginRound } from '../../engine/turns.js';
import { ECHOES_OF_BLIGHT_CITY_KEY, MAX_INSTABILITY, instabilityLevel } from './curseOfTheGnaw.js';
import { battlefieldForPlan, battleplanRules } from './index.js';

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_PLACEHOLDER], {
  battlefield: battlefieldForPlan('curse-of-the-gnaw'),
});
const engine = createEngine(scenario);
const bp = battleplanRules('curse-of-the-gnaw');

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

describe('Curse of the Gnaw battleplan (GHB 2026-27 section 8)', () => {
  it('instability level starts at 1, rises by 1 when either player uses Activate Place of Power, and caps at 6', () => {
    const s = cloneState(startGame(engine, 1));
    expect(instabilityLevel(s)).toBe(1);

    const spireW = scenario.battlefield.terrain.find((t) => t.id === 'spire-w')!;
    const hero0 = unitsOf(s, 0).find((u) => hasKeyword(scenario, u, 'HERO'))!;
    const hero1 = unitsOf(s, 1).find((u) => hasKeyword(scenario, u, 'HERO'))!;
    placeUnitAt(hero0, spireW.centre[0] + 3, spireW.centre[1]);
    placeUnitAt(hero1, spireW.centre[0] - 3, spireW.centre[1]);

    // Raise from 1 to 6 alternating both players, then try once more to verify the max-6 cap.
    const actors = [hero0, hero1, hero0, hero1, hero0, hero1];
    const expected = [2, 3, 4, 5, 6, 6];
    actors.forEach((hero, i) => {
      s.placeOfPowerUsedBy = [];
      hero.damage = 0;
      hero.status = 'battlefield';
      for (const m of hero.models) m.alive = true;
      resolvePlaceOfPower(
        { scenario, s, events: [], rng: new RngCursor(s.rng) },
        hero,
        'channelled_wrath',
      );
      expect(instabilityLevel(s)).toBe(expected[i]);
    });
    expect(instabilityLevel(s)).toBe(MAX_INSTABILITY);
  });

  it('Echoes of Blight City: skipped with no underdog; deals instability mortal damage to contesting units and resets to 1; NPC targets enemy-heavy objective or passes', () => {
    // Tied VP -> no underdog -> no prompt.
    const tied = cloneState(startGame(engine, 1));
    tied.round = 2;
    tied.players[0].vp = 4;
    tied.players[1].vp = 4;
    tied.instabilityLevel = 4;
    tied.stack = [];
    beginRound({ scenario, s: tied, events: [], rng: new RngCursor(tied.rng) });
    expect(engine.decision(tied)?.kind).not.toBe('battleplanChoice');
    expect(instabilityLevel(tied)).toBe(4);

    // Player 0 is the underdog, instability = 4.
    const s = cloneState(startGame(engine, 1));
    s.round = 2;
    s.players[0].vp = 0;
    s.players[1].vp = 6;
    s.players[0].rageDice = 0;
    s.players[1].rageDice = 0;
    s.instabilityLevel = 4;
    s.stack = [];
    for (const u of Object.values(s.units)) {
      if (u.status === 'battlefield') placeUnitAt(u, 2, 2);
    }

    // Place 2 enemy units (no ward: Saurus Warriors, Aggradon/Kroxigor/etc. — check ward) and 1 friendly unit on Golden Lions,
    // and 1 enemy unit + 1 friendly unit on Heldenhain.
    const lions = scenario.battlefield.objectives.find((o) => o.id === 'golden-lions')!;
    const helden = scenario.battlefield.objectives.find((o) => o.id === 'heldenhain')!;
    const p1Units = unitsOf(s, 1).filter(
      (u) => u.status === 'battlefield' && !scenario.profiles[u.profileId]!.isFactionTerrain,
    );
    const p0Units = unitsOf(s, 0).filter(
      (u) => u.status === 'battlefield' && !scenario.profiles[u.profileId]!.isFactionTerrain,
    );
    placeUnitAt(p1Units[0]!, lions.x, lions.y);
    placeUnitAt(p1Units[1]!, lions.x + 1, lions.y);
    placeUnitAt(p0Units[0]!, lions.x - 1, lions.y);
    placeUnitAt(p1Units[2]!, helden.x, helden.y);
    placeUnitAt(p0Units[1]!, helden.x + 1, helden.y);

    beginRound({ scenario, s, events: [], rng: new RngCursor(s.rng) });
    expect(engine.decision(s)).toMatchObject({
      kind: 'battleplanChoice',
      player: 0,
      key: ECHOES_OF_BLIGHT_CITY_KEY,
    });

    // Declining keeps instability level at 4.
    const declined = engine.apply(s, { t: 'pass' }).state;
    expect(instabilityLevel(declined)).toBe(4);

    // NPC chooses Golden Lions (2 enemy vs 1 friendly -> net +1) over Heldenhain (1 vs 1 -> net 0).
    const npcPick = chooseAction(engine, s);
    expect(npcPick).toEqual({ t: 'choose', value: 'golden-lions' });

    const res = engine.apply(s, npcPick);
    expect(instabilityLevel(res.state)).toBe(1);
    // All 3 contesting units on Golden Lions received mortal damage events from Echoes of Blight City.
    const dmgEvents = res.events.filter(
      (e) => e.t === 'damage' && e.source === 'Echoes of Blight City',
    );
    expect(dmgEvents).toHaveLength(3);

    // When no objective hurts the opponent more than the NPC (e.g. only friendly units contesting), NPC passes.
    const bad = cloneState(startGame(engine, 1));
    bad.round = 2;
    bad.players[0].vp = 0;
    bad.players[1].vp = 6;
    bad.instabilityLevel = 5;
    bad.stack = [];
    for (const u of Object.values(bad.units)) {
      if (u.status === 'battlefield') placeUnitAt(u, 2, 2);
    }
    const myUnit = unitsOf(bad, 0).find(
      (u) => u.status === 'battlefield' && !scenario.profiles[u.profileId]!.isFactionTerrain,
    )!;
    placeUnitAt(myUnit, lions.x, lions.y);
    beginRound({ scenario, s: bad, events: [], rng: new RngCursor(bad.rng) });
    expect(chooseAction(engine, bad)).toEqual({ t: 'pass' });
  });

  it('scoring: 3 VP for Golden Lions, 3 VP for Sun Seekers, 4 VP for more objectives than opponent (all 4 count)', () => {
    const s = cloneState(startGame(engine, 1));
    for (const o of s.objectives) o.controller = null;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([]);

    // Holding Heldenhain + Scions (2 vs 1 Golden Lions) -> 4 VP for more objectives only.
    s.objectives.find((o) => o.id === 'heldenhain')!.controller = 0;
    s.objectives.find((o) => o.id === 'scions-of-the-comet')!.controller = 0;
    s.objectives.find((o) => o.id === 'golden-lions')!.controller = 1;
    expect(bp.endOfTurnScore(s, 0, scenario)).toEqual([
      { vp: 4, reason: 'Controlled more objectives than the opponent (2 to 1)' },
    ]);

    // Opponent holds Golden Lions only (1 vs 2) -> 3 VP for Golden Lions only.
    expect(bp.endOfTurnScore(s, 1, scenario)).toEqual([
      { vp: 3, reason: 'Controlled the Golden Lions objective' },
    ]);

    // Player 1 also takes Sun Seekers (tied 2-2) -> 3 + 3 = 6 VP (no "more" VP).
    s.objectives.find((o) => o.id === 'sun-seekers')!.controller = 1;
    expect(bp.endOfTurnScore(s, 1, scenario)).toEqual([
      { vp: 3, reason: 'Controlled the Golden Lions objective' },
      { vp: 3, reason: 'Controlled the Sun Seekers objective' },
    ]);

    // Player 1 also takes Heldenhain (3 vs 1) -> 3 + 3 + 4 = 10 VP.
    s.objectives.find((o) => o.id === 'heldenhain')!.controller = 1;
    expect(bp.endOfTurnScore(s, 1, scenario)).toEqual([
      { vp: 3, reason: 'Controlled the Golden Lions objective' },
      { vp: 3, reason: 'Controlled the Sun Seekers objective' },
      { vp: 4, reason: 'Controlled more objectives than the opponent (3 to 1)' },
    ]);
  });
});
