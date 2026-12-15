/** DK16c: Forbidden Power (I215 to I219), one test each. */
import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import {
  createEngine,
  createScenario,
  manifestationUnitId,
  type Engine,
  type GameState,
  type Scenario,
  type UnitId,
} from '../index.js';
import { commandBlocker } from '../eligibility.js';
import { harbingerOfHorror } from '../manifestations.js';
import { RngCursor } from '../rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../test-helpers.js';
import { getAbility } from './effects.js';
import {
  DEATHLY_PASSAGE_ID,
  ensnared,
  soulDrainBarsSetUp,
  TRANSLOCATION_ID,
  TRAVERSE_ID,
} from './manifestations.js';
import { modelFootprint } from '../query.js';
import type { Placement } from '../types.js';

const DRYADS = '0:6';
const DURTHU = '0:2';
const KROAK = '1:0'; // a Wizard (the Skink Starseer is a Priest since the 2026 battletome)
const STARSEER = '1:6'; // Fly
const SAURUS_GUARD = '1:3';

const WS_HORRORGHAST = 'f935-2383-94ba-3be2';
const WS_LAUCHON = 'a26b-cd08-8f9d-90b0';
const WS_SHARDS = '94f6-4321-fd80-f20e';
const WS_BRIDGE = '523f-bd78-e418-9922';

const scenario: Scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
const engine: Engine = createEngine(scenario);

function arena(units: UnitId[], active: 0 | 1, phase: GameState['phase']): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, units);
  for (const p of s.players) {
    p.cp = 4;
    p.rageDice = 0;
  }
  s.active = active;
  s.phase = phase;
  s.stack = [];
  return s;
}

function addManifestation(
  s: GameState,
  owner: 0 | 1,
  warscroll: string,
  at: [number, number][],
  summonedBy: UnitId,
): UnitId {
  const id = manifestationUnitId(owner, warscroll);
  const profile = scenario.profiles[warscroll]!;
  expect(profile.models).toHaveLength(at.length);
  s.units[id] = {
    id,
    owner,
    profileId: warscroll,
    name: profile.name,
    armyIndex: 99,
    models: at.map(([x, y]) => ({ x, y, rot: 0, alive: true })),
    damage: 0,
    status: 'battlefield',
    moved: null,
    charged: false,
    shot: false,
    fought: false,
    setUpThisTurn: false,
    isManifestation: true,
    summonedBy,
  };
  s.unitOrder.push(id);
  return id;
}

const one = (unit: UnitId, x: number, y: number): Placement => ({
  unit,
  models: [{ i: 0, x, y, rot: 0 }],
});

describe('Forbidden Power summons (fa9f, eba, da, c400)', () => {
  it('summon the Horrorghast and Lauchon within 12" (> 9" from enemies), the Shards and Bridge within 18"', () => {
    const cases: [string, string, number, number, number][] = [
      ['fa9f-9111-a3e2-cdcd', WS_HORRORGHAST, 6, 12, 9],
      ['eba-b6d2-203a-8ba3', WS_LAUCHON, 7, 12, 9],
      ['da-661d-5e6c-46dc', WS_SHARDS, 6, 18, 0],
      ['c400-fd73-7e04-eade', WS_BRIDGE, 6, 18, 0],
    ];
    for (const [id, ws, cv, range, gap] of cases) {
      const def = getAbility(id)!;
      expect([def.kind, def.castingValue, def.summonWarscrollId]).toEqual(['summon', cv, ws]);
      expect([def.summonRange, def.summonMinEnemyGap]).toEqual([range, gap]);
    }
    expect(scenario.profiles[WS_SHARDS]!.models).toHaveLength(2);
    expect(scenario.profiles[WS_BRIDGE]!.models).toHaveLength(2);
  });
});

describe('Horrorghast: Harbinger of Horror (a59-1e45-94a8-3c90)', () => {
  it('stops the target using commands when the roll is under the models slain', () => {
    const s = arena([DURTHU, SAURUS_GUARD], 0, 'shooting');
    placeUnit(scenario, s, DURTHU, 6, 6);
    placeUnit(scenario, s, SAURUS_GUARD, 30, 30);
    const ghast = addManifestation(s, 0, WS_HORRORGHAST, [[24, 30]], DURTHU);
    const ctx = { scenario, s, events: [], rng: new RngCursor(3) };
    harbingerOfHorror(ctx, s.units[ghast]!, s.units[SAURUS_GUARD]!, 0);
    expect(s.effects ?? []).toHaveLength(0);
    // Seven slain beats any dice.
    harbingerOfHorror(ctx, s.units[ghast]!, s.units[SAURUS_GUARD]!, 7);
    s.active = 1;
    s.phase = 'hero';
    expect(commandBlocker(scenario, s, 1, 'atTheDouble', s.units[SAURUS_GUARD]!)).toMatch(
      /Harbinger of Horror/,
    );
  });
});

describe('Lauchon the Soulseeker: Traverse the Tides of Death (2e3f-3b03-af72-7a50)', () => {
  it('moves Lauchon, then sets the Wizard up within 3" of it, not in combat, for 1 mortal damage', () => {
    const s = arena([KROAK, DRYADS], 1, 'movement');
    placeUnit(scenario, s, KROAK, 10, 10);
    placeUnit(scenario, s, DRYADS, 40, 40);
    const lauchon = addManifestation(s, 1, WS_LAUCHON, [[12, 10]], KROAK);
    const opt = engine
      .unitOptions(s, lauchon)
      .find((o) => o.t === 'ability' && o.abilityId === TRAVERSE_ID);
    expect(opt).toMatchObject({ targets: [KROAK] });
    let st = engine.apply(s, {
      t: 'ability',
      unit: lauchon,
      abilityId: TRAVERSE_ID,
      target: KROAK,
    }).state;
    expect(st.stack.at(-1)).toMatchObject({ unit: lauchon, reason: 'normal', allowance: 12 });
    st = engine.apply(st, { t: 'place', placement: one(lauchon, 20, 16) }).state;
    expect(st.stack.at(-1)).toMatchObject({ unit: KROAK, relocate: { kind: 'traverse' } });
    expect(engine.checkPlacement(st, one(KROAK, 10, 10)).length).toBeGreaterThan(0);
    const before = st.units[KROAK]!.damage;
    st = engine.apply(st, { t: 'place', placement: one(KROAK, 20, 19.5) }).state;
    expect(st.units[KROAK]!.models[0]).toMatchObject({ x: 20, y: 19.5 });
    expect(st.units[KROAK]!.damage).toBe(before + 1);
  });
});

describe('Shards of Valagharr (425b, 86da, 9d0c)', () => {
  it('Phantasmal Translocation sets one part up again wholly within 9" of the other', () => {
    const s = arena([DURTHU, SAURUS_GUARD], 0, 'movement');
    placeUnit(scenario, s, DURTHU, 6, 6);
    placeUnit(scenario, s, SAURUS_GUARD, 50, 40);
    const shards = addManifestation(
      s,
      0,
      WS_SHARDS,
      [
        [20, 20],
        [26, 20],
      ],
      DURTHU,
    );
    const st = engine.apply(s, { t: 'ability', unit: shards, abilityId: TRANSLOCATION_ID }).state;
    expect(st.stack.at(-1)).toMatchObject({ unit: shards, relocate: { kind: 'translocation' } });
    const at = (a: [number, number], b: [number, number]): Placement => ({
      unit: shards,
      models: [
        { i: 0, x: a[0], y: a[1], rot: 0 },
        { i: 1, x: b[0], y: b[1], rot: 0 },
      ],
    });
    expect(engine.checkPlacement(st, at([20, 20], [20, 27]))).toEqual([]);
    expect(engine.checkPlacement(st, at([20, 20], [20, 34])).length).toBeGreaterThan(0);
    expect(engine.checkPlacement(st, at([21, 21], [20, 27])).length).toBeGreaterThan(0);
  });

  it('Ensnaring Soul-drain takes Fly from enemy units within 9" and bars set-up there', () => {
    const s = arena([DURTHU, STARSEER], 0, 'movement');
    placeUnit(scenario, s, DURTHU, 6, 6);
    placeUnit(scenario, s, STARSEER, 30, 30);
    const shards = addManifestation(
      s,
      0,
      WS_SHARDS,
      [
        [30, 24],
        [36, 24],
      ],
      DURTHU,
    );
    expect(ensnared(scenario, s, s.units[STARSEER]!)).toBe(true);
    expect(ensnared(scenario, s, s.units[DURTHU]!)).toBe(false);
    const near = modelFootprint(scenario, s.units[STARSEER]!, 0, { x: 30, y: 30, rot: 0 });
    const far = modelFootprint(scenario, s.units[STARSEER]!, 0, { x: 30, y: 44, rot: 0 });
    expect(soulDrainBarsSetUp(scenario, s, 1, near)).toBe(true);
    expect(soulDrainBarsSetUp(scenario, s, 1, far)).toBe(false);
    expect(soulDrainBarsSetUp(scenario, s, 0, near)).toBe(false);
    s.units[shards]!.status = 'destroyed';
    expect(ensnared(scenario, s, s.units[STARSEER]!)).toBe(false);
  });
});

describe('Soulscream Bridge: Deathly Passage (f4c4-3de7-898a-b7d8)', () => {
  it('sets a unit wholly within 6" of one part up wholly within 6" of the other, > 9" from enemies', () => {
    const s = arena([DURTHU, SAURUS_GUARD], 0, 'movement');
    placeUnit(scenario, s, DURTHU, 10, 10);
    placeUnit(scenario, s, SAURUS_GUARD, 56, 10);
    const bridge = addManifestation(
      s,
      0,
      WS_BRIDGE,
      [
        [13, 10],
        [20, 34],
      ],
      DURTHU,
    );
    const opt = engine
      .unitOptions(s, bridge)
      .find((o) => o.t === 'ability' && o.abilityId === DEATHLY_PASSAGE_ID);
    expect(opt).toMatchObject({ targets: [DURTHU] });
    const st = engine.apply(s, {
      t: 'ability',
      unit: bridge,
      abilityId: DEATHLY_PASSAGE_ID,
      target: DURTHU,
    }).state;
    expect(st.stack.at(-1)).toMatchObject({
      unit: DURTHU,
      minEnemyGap: 9,
      relocate: { kind: 'deathlyPassage', target: bridge, part: 1 },
    });
    expect(engine.checkPlacement(st, one(DURTHU, 20, 38))).toEqual([]);
    expect(engine.checkPlacement(st, one(DURTHU, 10, 10)).length).toBeGreaterThan(0);
  });
});
