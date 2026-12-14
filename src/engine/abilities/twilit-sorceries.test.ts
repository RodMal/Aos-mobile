/** DK16b: Twilit Sorceries and the Krondspine's Arcane Predator (I210 to I214), one test each. */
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
import { chargeRestriction } from '../relocate.js';
import { commandBlocker, canCharge } from '../eligibility.js';
import { weaponTargets } from '../combat.js';
import { magicOptionsForUnit } from './magic.js';
import { applyUntil, editable, keepOnly, placeUnit, startGame } from '../test-helpers.js';
import { allocateDamage } from '../damage.js';
import { RngCursor } from '../rng.js';
import { getAbility } from './effects.js';
import { ARCANE_PASSAGE_ID, partsOf } from './manifestations.js';

const DRYADS = '0:6';
const DURTHU = '0:2';
const KROAK = '1:0';
const SAURUS_GUARD = '1:3';
const HUNTERS = '1:8';
const DRYCHA = '0:3';

const WS_GEMINIDS = 'd420-1699-5ad9-1956';
const WS_PALISADE = '015a-4e4f-322f-ccff';
const WS_PORTAL = '0552-183c-1b2a-d117';
const WS_KRONDSPINE = '4ba0-e87-36e0-db58';
const WS_SWORDS = '8cde-fafe-2b2a-ced5';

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

describe('Twilit Sorceries summons (477a, c32f, 9a62)', () => {
  it('summon the Geminids within 12" (> 9" from enemies) and the Palisade and Spellportal within 18"', () => {
    const cases: [string, string, number, number][] = [
      ['477a-4ba9-95b1-5921', WS_GEMINIDS, 12, 9],
      ['c32f-88f8-b295-6f92', WS_PALISADE, 18, 0],
      ['9a62-87d2-eda2-388b', WS_PORTAL, 18, 0],
    ];
    for (const [id, ws, range, gap] of cases) {
      const def = getAbility(id)!;
      expect([def.kind, def.castingValue, def.summonWarscrollId]).toEqual(['summon', 7, ws]);
      expect([def.summonRange, def.summonMinEnemyGap]).toEqual([range, gap]);
    }
  });
});

describe('Multiple Parts of the two-part manifestations (ba4a, 7f8e)', () => {
  it('gives the Geminids and the Spellportal 2 parts within 9" of each other, destroyed together', () => {
    const s = arena([DURTHU, KROAK], 0, 'hero');
    placeUnit(scenario, s, DURTHU, 6, 6);
    placeUnit(scenario, s, KROAK, 50, 40);
    const gem = addManifestation(
      s,
      0,
      WS_GEMINIDS,
      [
        [20, 20],
        [28, 20],
      ],
      DURTHU,
    );
    expect(partsOf(scenario, s.units[gem]!)).toEqual({ parts: 2, range: 9 });
    expect(scenario.profiles[WS_PORTAL]!.models).toHaveLength(2);
    const ctx = { scenario, s, events: [], rng: new RngCursor(1) };
    allocateDamage(ctx, s.units[gem]!, scenario.profiles[WS_GEMINIDS]!.health, 'test');
    expect(s.units[gem]!.models.every((m) => !m.alive)).toBe(true);
  });
});

describe('Geminids of Uhl-Gysh: Tendrils of Light and Shadow (7752-7084-5da1-812b)', () => {
  it('stops enemy units within 3" of either part from using commands', () => {
    const s = arena([DURTHU, SAURUS_GUARD], 1, 'movement');
    placeUnit(scenario, s, DURTHU, 6, 6);
    placeUnit(scenario, s, SAURUS_GUARD, 30, 30);
    expect(commandBlocker(scenario, s, 1, 'atTheDouble', s.units[SAURUS_GUARD]!)).toBeNull();
    addManifestation(
      s,
      0,
      WS_GEMINIDS,
      [
        [20, 20],
        [30, 27],
      ],
      DURTHU,
    );
    expect(commandBlocker(scenario, s, 1, 'atTheDouble', s.units[SAURUS_GUARD]!)).toMatch(
      /Geminids/,
    );
  });
});

describe('Prismatic Palisade: Blinding Light (fc0c-9252-758c-533c)', () => {
  it('cannot be shot, and blocks shots whose every line passes across it', () => {
    const s = arena([HUNTERS, DRYADS], 1, 'shooting');
    placeUnit(scenario, s, HUNTERS, 30, 30);
    placeUnit(scenario, s, DRYADS, 30, 42);
    const targets = (st: GameState) =>
      weaponTargets(scenario, st, st.units[HUNTERS]!, 'shoot').flatMap((w) =>
        w.targets.map((t) => t.unit),
      );
    expect(targets(s)).toContain(DRYADS);
    const pal = manifestationUnitId(0, WS_PALISADE);
    const withFar = editable(s);
    addManifestation(withFar, 0, WS_PALISADE, [[40, 34]], DURTHU);
    expect(targets(withFar)).toContain(DRYADS);
    expect(targets(withFar)).not.toContain(pal);
    // A Palisade bigger than the gap between the two units blocks every line.
    const blocked = editable(s);
    addManifestation(blocked, 0, WS_PALISADE, [[30, 36]], DURTHU);
    const big = { ...scenario, profiles: { ...scenario.profiles } };
    const p = scenario.profiles[WS_PALISADE]!;
    big.profiles[WS_PALISADE] = {
      ...p,
      models: [{ ...p.models[0]!, base: { kind: 'oval', lengthMm: 600, widthMm: 40 } }],
    };
    expect(
      weaponTargets(big, blocked, blocked.units[HUNTERS]!, 'shoot').flatMap((w) =>
        w.targets.map((t) => t.unit),
      ),
    ).not.toContain(DRYADS);
  });
});

describe('Prismatic Palisade base (I212, owner 2026-12-14)', () => {
  it('is a 7" by 1.5" wall that blocks lines across its length but not along it', () => {
    expect(scenario.profiles[WS_PALISADE]!.models[0]!.base).toEqual({
      kind: 'rect',
      lengthMm: 177.8,
      widthMm: 38.1,
    });
    const s = arena([HUNTERS, DRYADS], 1, 'shooting');
    placeUnit(scenario, s, HUNTERS, 30, 30);
    placeUnit(scenario, s, DRYADS, 30, 42);
    const targets = (st: GameState) =>
      weaponTargets(scenario, st, st.units[HUNTERS]!, 'shoot').flatMap((w) =>
        w.targets.map((t) => t.unit),
      );
    // Lying across the line of fire, the wall blocks it.
    const across = editable(s);
    addManifestation(across, 0, WS_PALISADE, [[30, 36]], DURTHU);
    expect(targets(across)).not.toContain(DRYADS);
    // Turned to lie along the line of fire, 6" to one side, it does not.
    const beside = editable(s);
    const pal = addManifestation(beside, 0, WS_PALISADE, [[36, 36]], DURTHU);
    beside.units[pal]!.models[0]!.rot = 90;
    expect(targets(beside)).toContain(DRYADS);
  });
});

describe('Umbral Spellportal: Arcane Passage (b327-e576-8829-814d)', () => {
  it('lets a Wizard within 3" measure its next spell from either part, at +1 casting value', () => {
    const s = arena([DRYCHA, SAURUS_GUARD], 0, 'hero');
    placeUnit(scenario, s, DRYCHA, 6, 6);
    placeUnit(scenario, s, SAURUS_GUARD, 50, 40);
    const portal = addManifestation(
      s,
      0,
      WS_PORTAL,
      [
        [9, 10],
        [44, 36],
      ],
      DRYCHA,
    );
    const spells = (st: GameState) =>
      magicOptionsForUnit(scenario, st, st.units[DRYCHA]!).filter(
        (o) => o.t === 'ability' && o.kind === 'spell',
      );
    const before = spells(s);
    const opt = engine
      .unitOptions(s, portal)
      .find((o) => o.t === 'ability' && o.abilityId === ARCANE_PASSAGE_ID);
    expect(opt).toMatchObject({ targets: [DRYCHA] });
    const r = engine.apply(s, {
      t: 'ability',
      unit: portal,
      abilityId: ARCANE_PASSAGE_ID,
      target: DRYCHA,
    });
    const after = spells(r.state);
    for (const o of after) {
      if (o.t !== 'ability') continue;
      const was = before.find((b) => b.t === 'ability' && b.abilityId === o.abilityId);
      if (was && was.t === 'ability') expect(o.targetValue).toBe((was.targetValue ?? 0) + 1);
    }
    // An enemy spell target far from Durthu but near the far part becomes reachable.
    const enemyTargets = (list: typeof before) =>
      list.flatMap((o) => (o.t === 'ability' ? o.targets : [])).filter((t) => t === SAURUS_GUARD);
    expect(enemyTargets(before)).toEqual([]);
    expect(enemyTargets(after).length).toBeGreaterThan(0);
    // Once a turn.
    expect(
      engine
        .unitOptions(r.state, portal)
        .some((o) => o.t === 'ability' && o.abilityId === ARCANE_PASSAGE_ID),
    ).toBe(false);
  });
});

describe('Krondspine Incarnate: Arcane Predator (9456-22b9-7885-e464)', () => {
  it('rolls a third charge die near enemy manifestations and must reach one', () => {
    const s = arena([DURTHU, KROAK, SAURUS_GUARD], 0, 'charge');
    placeUnit(scenario, s, DURTHU, 6, 6);
    placeUnit(scenario, s, KROAK, 50, 40);
    placeUnit(scenario, s, SAURUS_GUARD, 26, 34);
    const krond = addManifestation(s, 0, WS_KRONDSPINE, [[20, 20]], DURTHU);
    expect(chargeRestriction(scenario, s, s.units[krond]!)).toBeNull();
    const swords = addManifestation(s, 1, WS_SWORDS, [[20, 36]], KROAK);
    expect(chargeRestriction(scenario, s, s.units[krond]!)).toEqual([swords]);
    expect(canCharge(scenario, s, s.units[krond]!)).toBe(true);
    const r = applyUntil(engine, s, { t: 'charge', unit: krond }, (x) =>
      x.events.some((e) => e.t === 'roll' && e.label === 'Arcane Predator'),
    );
    const top = r.state.stack[r.state.stack.length - 1];
    if (top?.t === 'place') expect(top.dice).toHaveLength(3);
  });
});
