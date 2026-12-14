/** DK16: Primal Energy and Krondspine Incarnate (I207 to I209), one test per ability. */
import { describe, expect, it } from 'vitest';
import { chooseAction } from '../../ai/baseline.js';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import {
  createEngine,
  createScenario,
  manifestationUnitId,
  type Action,
  type Engine,
  type GameEvent,
  type GameState,
  type Scenario,
  type UnitId,
} from '../index.js';
import { DEVOURER_FED } from '../manifestations.js';
import { applyUntil, editable, keepOnly, placeUnit, startGame } from '../test-helpers.js';
import { getAbility } from './effects.js';
import { BOUNTEOUS_HEALING_ID, RAVENING_HUNGER_ID } from './manifestations.js';

const DRYADS = '0:6';
const DURTHU = '0:2';
const KROAK = '1:0';
const SAURUS_GUARD = '1:3';

const WS_HEAD = 'e1cc-64dc-f765-b9cc';
const WS_LIFESWARM = '3071-fc11-4eb8-bbcc';
const WS_JAWS = '41c4-2f6a-0d3c-a23e';
const WS_KRONDSPINE = '4ba0-e87-36e0-db58';
const WS_SWORDS = '8cde-fafe-2b2a-ced5';

const scenario: Scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]);
const engine: Engine = createEngine(scenario);

function arena(units: UnitId[], active: 0 | 1, phase: GameState['phase']): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, units);
  for (const p of s.players) {
    p.cp = 0;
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
  x: number,
  y: number,
  summonedBy: UnitId,
): UnitId {
  const id = manifestationUnitId(owner, warscroll);
  const profile = scenario.profiles[warscroll]!;
  s.units[id] = {
    id,
    owner,
    profileId: warscroll,
    name: profile.name,
    armyIndex: 99,
    models: [{ x, y, rot: 0, alive: true }],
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

/** Applies `action`, then the default action until the active player has a free choice again. */
function drive(s: GameState, action: Action): { state: GameState; events: GameEvent[] } {
  let r = engine.apply(s, action);
  const events = [...r.events];
  for (let i = 0; i < 30 && engine.decision(r.state)?.kind !== 'main'; i++) {
    r = engine.apply(r.state, engine.defaultAction(r.state));
    events.push(...r.events);
  }
  return { state: r.state, events };
}

const damageFrom = (events: GameEvent[], source: string): number[] =>
  events.flatMap((e) => (e.t === 'damage' && e.source === source ? [e.amount] : []));

describe('Primal Energy and Krondspine summons (be33, 3287, 5c89, c684)', () => {
  it('summon their manifestations wholly within 12" and more than 9" from enemy units', () => {
    const cases: [string, number, string][] = [
      ['be33-a164-e7f7-918c', 5, WS_HEAD],
      ['3287-7355-d3c6-3f71', 6, WS_LIFESWARM],
      ['5c89-2809-149c-7e83', 7, WS_JAWS],
      ['c684-4dbe-dd58-981c', 8, WS_KRONDSPINE],
    ];
    for (const [id, cv, ws] of cases) {
      const def = getAbility(id)!;
      expect(def.kind).toBe('summon');
      expect(def.castingValue).toBe(cv);
      expect(def.summonWarscrollId).toBe(ws);
      expect([def.summonRange, def.summonMinEnemyGap]).toEqual([12, 9]);
    }
  });
});

describe('The Burning Head: Burning Up (c08-79dc-f4d5-dc9f)', () => {
  it('allocates 1 damage point to the Head after it shoots', () => {
    const s = arena([DURTHU, SAURUS_GUARD], 0, 'shooting');
    placeUnit(scenario, s, DURTHU, 6, 6);
    placeUnit(scenario, s, SAURUS_GUARD, 30, 30);
    const head = addManifestation(s, 0, WS_HEAD, 30, 24, DURTHU);
    const action = chooseAction(engine, s);
    expect(action).toMatchObject({ t: 'shoot', unit: head });
    const { state, events } = drive(s, action!);
    expect(damageFrom(events, 'Burning Up')).toEqual([1]);
    expect(state.units[head]!.damage).toBe(1);
  });
});

describe('Emerald Lifeswarm: Restored Vigour (2899-7afa-38bc-a40e)', () => {
  it('heals the Lifeswarm 3 at the end of any turn', () => {
    const s = arena([DURTHU, KROAK], 1, 'end');
    placeUnit(scenario, s, DURTHU, 6, 6);
    placeUnit(scenario, s, KROAK, 50, 40);
    const swarm = addManifestation(s, 0, WS_LIFESWARM, 20, 20, DURTHU);
    s.units[swarm]!.damage = 4;
    const ended = drive(s, { t: 'pass' });
    expect(ended.events).toContainEqual({
      t: 'note',
      text: 'Emerald Lifeswarm heals 3 (Restored Vigour).',
    });
  });
});

describe('Emerald Lifeswarm: Bounteous Healing (5d6d-9bfb-60e3-db42)', () => {
  it('heals 3 on a friendly unit within 3" once in your movement phase; the NPC picks the most hurt', () => {
    const s = arena([DURTHU, DRYADS, KROAK], 0, 'movement');
    placeUnit(scenario, s, DURTHU, 20, 20);
    placeUnit(scenario, s, DRYADS, 6, 40);
    placeUnit(scenario, s, KROAK, 50, 40);
    s.units[DURTHU]!.damage = 5;
    const swarm = addManifestation(s, 0, WS_LIFESWARM, 20, 25, DURTHU);
    const opt = engine
      .unitOptions(s, swarm)
      .find((o) => o.t === 'ability' && o.abilityId === BOUNTEOUS_HEALING_ID);
    expect(opt).toMatchObject({ targets: [DURTHU] });
    expect(chooseAction(engine, s)).toEqual({
      t: 'ability',
      unit: swarm,
      abilityId: BOUNTEOUS_HEALING_ID,
      target: DURTHU,
    });
    const r = engine.apply(s, {
      t: 'ability',
      unit: swarm,
      abilityId: BOUNTEOUS_HEALING_ID,
      target: DURTHU,
    });
    expect(r.state.units[DURTHU]!.damage).toBe(2);
    expect(
      engine
        .unitOptions(r.state, swarm)
        .some((o) => o.t === 'ability' && o.abilityId === BOUNTEOUS_HEALING_ID),
    ).toBe(false);
    const shooting = editable(s);
    shooting.phase = 'shooting';
    expect(
      engine
        .unitOptions(shooting, swarm)
        .some((o) => o.t === 'ability' && o.abilityId === BOUNTEOUS_HEALING_ID),
    ).toBe(false);
  });
});

describe("Ravenak's Gnashing Jaws: Ravening Hunger (9b8b-617a-3c69-2af9)", () => {
  it('rolls 10 dice after the Jaws charge; each 5+ is 1 mortal damage on an enemy within 1"', () => {
    const s = arena([DURTHU, SAURUS_GUARD], 0, 'charge');
    placeUnit(scenario, s, DURTHU, 6, 6);
    placeUnit(scenario, s, SAURUS_GUARD, 30, 30);
    const jaws = addManifestation(s, 0, WS_JAWS, 30, 27.2, DURTHU);
    const has = (st: GameState) =>
      engine
        .unitOptions(st, jaws)
        .some((o) => o.t === 'ability' && o.abilityId === RAVENING_HUNGER_ID);
    expect(has(s)).toBe(false); // has not charged
    s.units[jaws]!.charged = true;
    expect(has(s)).toBe(true);
    expect(chooseAction(engine, s)).toEqual({
      t: 'ability',
      unit: jaws,
      abilityId: RAVENING_HUNGER_ID,
      target: SAURUS_GUARD,
    });
    const r = applyUntil(
      engine,
      s,
      { t: 'ability', unit: jaws, abilityId: RAVENING_HUNGER_ID, target: SAURUS_GUARD },
      (x) =>
        x.events.some(
          (e) => e.t === 'roll' && e.label === 'Ravening Hunger' && e.dice.some((d) => d >= 5),
        ),
    );
    const dice = r.events.find((e) => e.t === 'roll' && e.label === 'Ravening Hunger');
    expect(dice && dice.t === 'roll' ? dice.dice : []).toHaveLength(10);
    const hits = dice && dice.t === 'roll' ? dice.dice.filter((d) => d >= 5).length : 0;
    expect(r.events.some((e) => e.t === 'damage' && e.source === 'Ravening Hunger')).toBe(hits > 0);
    expect(has(r.state)).toBe(false);
  });
});

describe('Krondspine Incarnate: Devourer of Magics (61af-1ae8-5d5e-d349)', () => {
  it('heals 6 at the end of a turn in which it destroyed an enemy manifestation', () => {
    const s = arena([DURTHU, KROAK], 0, 'end');
    placeUnit(scenario, s, DURTHU, 6, 6);
    placeUnit(scenario, s, KROAK, 50, 40);
    const krond = addManifestation(s, 0, WS_KRONDSPINE, 20, 20, DURTHU);
    s.units[krond]!.damage = 8;
    const fed = editable(s);
    fed.units[krond]!.abilitiesUsed = [DEVOURER_FED];
    expect(drive(fed, { t: 'pass' }).events).toContainEqual({
      t: 'note',
      text: 'Krondspine Incarnate of Ghur heals 6 (Devourer of Magics).',
    });
    expect(
      drive(s, { t: 'pass' }).events.some(
        (e) => e.t === 'note' && e.text.includes('Devourer of Magics'),
      ),
    ).toBe(false);
  });

  it('remembers an enemy manifestation destroyed by its attacks', () => {
    const s = arena([DURTHU, KROAK], 0, 'combat');
    placeUnit(scenario, s, DURTHU, 6, 6);
    placeUnit(scenario, s, KROAK, 50, 40);
    const krond = addManifestation(s, 0, WS_KRONDSPINE, 20, 20, DURTHU);
    const swords = addManifestation(s, 1, WS_SWORDS, 20, 24.5, KROAK);
    s.units[swords]!.damage = scenario.profiles[WS_SWORDS]!.health - 1;
    const r = applyUntil(engine, s, { t: 'fight', unit: krond }, () => true);
    let t = r.state;
    for (let i = 0; i < 30 && t.units[swords]!.status === 'battlefield'; i++) {
      const next = engine.apply(t, engine.defaultAction(t));
      t = next.state;
      if (engine.decision(t)?.kind === 'main') break;
    }
    expect(t.units[swords]!.status).toBe('destroyed');
    expect(t.units[krond]!.abilitiesUsed).toContain(DEVOURER_FED);
  });
});

describe('Krondspine Incarnate: Wild Form (4f4-6041-9f7e-2585)', () => {
  it('takes 6 damage points with no ward rolls instead of being banished', () => {
    const s = arena([DURTHU, KROAK], 1, 'hero');
    placeUnit(scenario, s, DURTHU, 6, 6);
    placeUnit(scenario, s, KROAK, 30, 30);
    const krond = addManifestation(s, 0, WS_KRONDSPINE, 30, 20, DURTHU);
    const r = applyUntil(
      engine,
      s,
      { t: 'ability', unit: KROAK, abilityId: 'banish', target: krond },
      (x) => x.events.some((e) => e.t === 'banish' && e.banished),
    );
    expect(r.state.units[krond]!.status).toBe('battlefield');
    expect(r.state.units[krond]!.damage).toBe(6);
    expect(damageFrom(r.events, 'Wild Form')).toEqual([6]);
  });
});
