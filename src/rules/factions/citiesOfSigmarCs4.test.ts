import { describe, expect, it } from 'vitest';
import {
  CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS as COS_LIST,
  SERAPHON_SUNCLAW_STARHOST,
  type ArmyList,
} from '../../data/lists.js';
import { addEffect, unitGrants } from '../../engine/abilities/effects.js';
import { usedWeapon } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { hasKeyword, inCombat, profileOf, unitDistance } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, UnitState } from '../../engine/types.js';
import { attackModifiers } from '../core/modifiers.js';
import {
  CITIES_OF_SIGMAR_EXTENSION as EXT,
  COSMOPOLITAN_LEADER_ID,
  FORM_UP_ID,
  formUpLeads,
  GRIZZLED_DRILLMASTER_ID,
  HURL_THEM_BACK_ID,
  MASTERS_OF_THE_ARCANE_ID,
  STENTORIAN_GENERAL_ID,
  TAKE_AIM_ID,
  TO_THE_LAST_ID,
  UNDER_ORDERS_ID,
  underOrders,
} from './citiesOfSigmar.js';

/** The CS3 list in another formation, with this heroic trait on the general. */
function list(formation: string, trait = 'Cosmopolitan Leader'): ArmyList {
  return {
    ...COS_LIST,
    id: `cos-${formation}-${trait}`,
    formation,
    units: COS_LIST.units.map((u) => (u.general ? { ...u, enhancements: [trait] } : u)),
  };
}

function setup(army: ArmyList) {
  const scenario = createScenario([army, SERAPHON_SUNCLAW_STARHOST]);
  const engine = createEngine(scenario);
  const fresh = (seed = 1): GameState => {
    const s = editable(startGame(engine, seed));
    s.effects = (s.effects ?? []).filter((e) => e.id !== UNDER_ORDERS_ID);
    return s;
  };
  const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
    scenario,
    s,
    events,
    rng: new RngCursor(s.rng),
  });
  const all = (s: GameState, name: string) =>
    Object.values(s.units).filter((u) => u.owner === 0 && u.name.startsWith(name));
  const named = (s: GameState, name: string) => all(s, name)[0]!;
  const order = (s: GameState, u: UnitState) =>
    addEffect(s, {
      id: UNDER_ORDERS_ID,
      name: 'Under orders',
      sourceUnit: u.id,
      targetUnit: u.id,
      owner: u.owner,
      expires: 'battle',
    });
  /** An enemy Infantry unit (not faction terrain). */
  const enemyOf = (s: GameState) =>
    Object.values(s.units).find(
      (u) => u.owner === 1 && u.status === 'battlefield' && hasKeyword(scenario, u, 'INFANTRY'),
    )!;
  /** Sets `enemy` up just in combat with `unit` at (20, 20), bases apart. */
  const meet = (s: GameState, unit: UnitState, enemy: UnitState) => {
    placeUnit(scenario, s, unit.id, 20, 20);
    for (let dy = 1; dy < 12; dy += 0.25) {
      placeUnit(scenario, s, enemy.id, 20, 20 + dy, 180);
      if (unitDistance(scenario, unit, enemy) > 0.1 && inCombat(scenario, s, unit)) return;
    }
    throw new Error('could not set up the combat');
  };
  return { scenario, engine, fresh, ctxOf, all, named, order, meet, enemyOf };
}

describe('Cities of Sigmar battle traits, formations and enhancements (CS4)', () => {
  const exemplars = setup(COS_LIST);

  it(`Form Up (${FORM_UP_ID}): a unit and 2 others of different types wholly within 12" are under orders`, () => {
    const { engine, fresh, ctxOf, named, all, scenario } = exemplars;
    const s = fresh();
    const general = named(s, 'Fusil-Major');
    const cavaliers = named(s, 'Freeguild Cavaliers');
    const [cannon, cannon2] = all(s, 'Ironweld Great Cannon');
    const mage = named(s, 'Battlemage');
    keepOnly(s, [general.id, cavaliers.id, cannon!.id, cannon2!.id, mage.id]);
    placeUnit(scenario, s, general.id, 20, 20);
    placeUnit(scenario, s, cavaliers.id, 26, 20);
    placeUnit(scenario, s, cannon!.id, 14, 20);
    placeUnit(scenario, s, cannon2!.id, 20, 14);
    placeUnit(scenario, s, mage.id, 20, 40);
    s.stack = [];
    EXT.startOfRound!(ctxOf(s), 0);
    expect(engine.decision(s)).toMatchObject({ kind: 'packChoice', key: 'formUpLead' });
    const partners = editable(engine.apply(s, { t: 'choose', value: general.id }).state);
    expect(engine.decision(partners)).toMatchObject({ kind: 'packChoice', key: 'formUpPartners' });
    // The two Great Cannons are the same unit type.
    expect(() =>
      engine.apply(partners, { t: 'choose', value: `${cannon!.id},${cannon2!.id}` }),
    ).toThrow();
    const done = engine.apply(partners, {
      t: 'choose',
      value: `${cavaliers.id},${cannon!.id}`,
    }).state;
    for (const u of [general, cavaliers, cannon!]) expect(underOrders(done, u)).toBe(true);
    for (const u of [cannon2!, mage]) expect(underOrders(done, u)).toBe(false);
    // The next battle round's Form Up starts again from no orders.
    const next = editable(done);
    next.stack = [];
    EXT.startOfRound!(ctxOf(next), 0);
    expect(underOrders(next, general)).toBe(false);
  });

  it(`Form Up (${FORM_UP_ID}): a pick left without partners since the question was asked lapses, and Form Up is asked again (I575)`, () => {
    const { engine, fresh, ctxOf, named, all, scenario } = exemplars;
    const s = fresh();
    const general = named(s, 'Fusil-Major');
    const cavaliers = named(s, 'Freeguild Cavaliers');
    const [cannon, cannon2] = all(s, 'Ironweld Great Cannon');
    const mage = named(s, 'Battlemage');
    keepOnly(s, [general.id, cavaliers.id, cannon!.id, cannon2!.id, mage.id]);
    placeUnit(scenario, s, general.id, 20, 20);
    placeUnit(scenario, s, cavaliers.id, 26, 20);
    placeUnit(scenario, s, cannon!.id, 14, 20);
    placeUnit(scenario, s, cannon2!.id, 20, 14);
    placeUnit(scenario, s, mage.id, 20, 40);
    s.stack = [];
    EXT.startOfRound!(ctxOf(s), 0);
    expect(engine.decision(s)).toMatchObject({ kind: 'packChoice', key: 'formUpLead' });
    // Another answer destroys the Cavaliers before this one: the two Great Cannons left are the
    // same unit type, so the general can no longer use Form Up.
    s.units[cavaliers.id]!.status = 'destroyed';
    const leads = formUpLeads(scenario, s, 0).map((u) => u.id);
    expect(leads).not.toContain(general.id);
    const next = engine.apply(s, { t: 'choose', value: general.id }).state;
    const d = engine.decision(next);
    if (leads.length > 0) {
      expect(d).toMatchObject({ kind: 'packChoice', key: 'formUpLead' });
      expect(d?.kind === 'packChoice' && d.options.map((o) => o.id)).toEqual(leads);
    } else {
      expect(d?.kind === 'packChoice' && d.key === 'formUpLead').toBe(false);
    }
    for (const u of [general, cannon!, cannon2!, mage]) expect(underOrders(next, u)).toBe(false);
  });

  it(`Take Aim (${TAKE_AIM_ID}): +1 to hit with 1 ranged weapon of a unit under orders, once per turn`, () => {
    const { engine, fresh, named, order, enemyOf, scenario } = exemplars;
    const s = fresh();
    const cannon = named(s, 'Ironweld Great Cannon');
    const general = named(s, 'Fusil-Major');
    s.phase = 'shooting';
    s.active = 0;
    s.stack = [];
    expect(
      engine
        .unitOptions(s, cannon.id)
        .some((o) => o.t === 'ability' && o.abilityId === TAKE_AIM_ID),
    ).toBe(false);
    order(s, cannon);
    order(s, general);
    const gun = profileOf(scenario, cannon).weapons.find((w) => w.kind === 'ranged')!;
    const r = engine.apply(s, {
      t: 'ability',
      unit: cannon.id,
      abilityId: TAKE_AIM_ID,
      choice: gun.name,
    });
    const enemy = enemyOf(r.state);
    const hit = (w = gun, attacker = r.state.units[cannon.id]!) =>
      attackModifiers(scenario, r.state, { attacker, target: enemy, weapon: w, mode: 'shoot' })
        .filter((m) => m.source === 'Take Aim')
        .reduce((n, m) => n + m.value, 0);
    expect(hit()).toBe(1);
    const melee = profileOf(scenario, cannon).weapons.find((w) => w.kind === 'melee')!;
    expect(hit(melee)).toBe(0);
    expect(
      engine
        .unitOptions(r.state, general.id)
        .some((o) => o.t === 'ability' && o.abilityId === TAKE_AIM_ID),
    ).toBe(false);
  });

  it(`Hurl Them Back! (${HURL_THEM_BACK_ID}): +1 Rend in combat with an enemy that charged`, () => {
    const { fresh, ctxOf, named, order, meet, enemyOf, scenario } = exemplars;
    const s = fresh();
    const cavaliers = named(s, 'Freeguild Cavaliers');
    const enemy = enemyOf(s);
    keepOnly(s, [cavaliers.id, enemy.id]);
    meet(s, cavaliers, enemy);
    s.phase = 'combat';
    s.stack = [];
    order(s, cavaliers);
    expect(EXT.startOfCombatOptions!(scenario, s, 0)).toHaveLength(0);
    enemy.charged = true;
    expect(EXT.startOfCombatOptions!(scenario, s, 0)).toMatchObject([
      { abilityId: HURL_THEM_BACK_ID, unit: cavaliers.id },
    ]);
    EXT.useAbility!(ctxOf(s), { t: 'ability', unit: cavaliers.id, abilityId: HURL_THEM_BACK_ID });
    const w = profileOf(scenario, cavaliers).weapons.find((x) => x.kind === 'melee')!;
    expect(usedWeapon(scenario, s, cavaliers, w).rend).toBe(w.rend + 1);
    expect(EXT.startOfCombatOptions!(scenario, s, 0)).toHaveLength(0);
  });

  it('Hurl Them Back! is not offered to faction terrain, which has no melee weapons', () => {
    const { fresh, named, order, meet, enemyOf, scenario } = exemplars;
    const s = fresh();
    const triumph = named(s, "Dawner's Triumph");
    const enemy = enemyOf(s);
    keepOnly(s, [triumph.id, enemy.id]);
    meet(s, triumph, enemy);
    s.phase = 'combat';
    s.stack = [];
    order(s, triumph);
    enemy.charged = true;
    expect(EXT.startOfCombatOptions!(scenario, s, 0).map((o) => o.abilityId)).not.toContain(
      HURL_THEM_BACK_ID,
    );
  });

  it(`To the Last (${TO_THE_LAST_ID}, Stalwart Guardians): 3 more rally rolls under orders`, () => {
    const { fresh, named, order, scenario } = setup(list('Stalwart Guardians'));
    const s = fresh();
    const cavaliers = named(s, 'Freeguild Cavaliers');
    expect(unitGrants(scenario, s, cavaliers).extraRallyRolls ?? 0).toBe(0);
    order(s, cavaliers);
    expect(unitGrants(scenario, s, cavaliers).extraRallyRolls).toBe(3);
    expect(unitGrants(exemplars.scenario, s, cavaliers).extraRallyRolls ?? 0).toBe(0);
  });

  it(`Masters of the Arcane (${MASTERS_OF_THE_ARCANE_ID}): +1 to banishment for Wizards under orders`, () => {
    const { fresh, named, order, scenario } = exemplars;
    const s = fresh();
    const mage = named(s, 'Battlemage');
    const cavaliers = named(s, 'Freeguild Cavaliers');
    expect(unitGrants(scenario, s, mage).banishBonus ?? 0).toBe(0);
    order(s, mage);
    order(s, cavaliers);
    expect(unitGrants(scenario, s, mage).banishBonus).toBe(1);
    expect(unitGrants(scenario, s, cavaliers).banishBonus ?? 0).toBe(0);
  });

  it(`Stentorian General (${STENTORIAN_GENERAL_ID}): -1 to ward rolls for enemies in combat with nearby units under orders`, () => {
    const { fresh, named, order, meet, enemyOf, scenario } = setup(
      list('Collegiate Exemplars', 'Stentorian General'),
    );
    const s = fresh();
    const general = named(s, 'Fusil-Major');
    const cavaliers = named(s, 'Freeguild Cavaliers');
    const enemy = enemyOf(s);
    keepOnly(s, [general.id, cavaliers.id, enemy.id]);
    meet(s, cavaliers, enemy);
    placeUnit(scenario, s, general.id, 20, 12, 0);
    expect(unitGrants(scenario, s, enemy).wardRollModifier ?? 0).toBe(0);
    order(s, cavaliers);
    expect(unitGrants(scenario, s, enemy).wardRollModifier).toBe(-1);
  });

  it(`Grizzled Drillmaster (${GRIZZLED_DRILLMASTER_ID}): Ward (6+) for other nearby units under orders`, () => {
    const { fresh, named, order, scenario } = setup(
      list('Collegiate Exemplars', 'Grizzled Drillmaster'),
    );
    const s = fresh();
    const general = named(s, 'Fusil-Major');
    const cavaliers = named(s, 'Freeguild Cavaliers');
    keepOnly(s, [general.id, cavaliers.id]);
    placeUnit(scenario, s, general.id, 20, 10);
    placeUnit(scenario, s, cavaliers.id, 20, 16);
    expect(unitGrants(scenario, s, cavaliers).ward).toBeUndefined();
    order(s, cavaliers);
    order(s, general);
    expect(unitGrants(scenario, s, cavaliers).ward).toBe(6);
    expect(unitGrants(scenario, s, general).ward).toBe(
      profileOf(scenario, general).ward ?? undefined,
    );
  });

  it(`Cosmopolitan Leader (${COSMOPOLITAN_LEADER_ID}): 1 rage die each, +1 to wound in combat until your next turn`, () => {
    const { engine, fresh, named, enemyOf, scenario } = exemplars;
    const s = fresh();
    const general = named(s, 'Fusil-Major');
    const cavaliers = named(s, 'Freeguild Cavaliers');
    const cannon = named(s, 'Ironweld Great Cannon');
    const mage = named(s, 'Battlemage');
    const foe = enemyOf(s);
    keepOnly(s, [general.id, cavaliers.id, cannon.id, mage.id, foe.id]);
    placeUnit(scenario, s, foe.id, 50, 50);
    placeUnit(scenario, s, general.id, 20, 20);
    placeUnit(scenario, s, cavaliers.id, 26, 20);
    placeUnit(scenario, s, cannon.id, 14, 20);
    placeUnit(scenario, s, mage.id, 20, 26);
    s.phase = 'hero';
    s.active = 0;
    s.stack = [];
    s.players[0].rageDice = 3;
    s.players[0].furyLevel = 3;
    s.players[1].furyLevel = 2;
    const option = engine
      .unitOptions(s, general.id)
      .find((o) => o.t === 'ability' && o.abilityId === COSMOPOLITAN_LEADER_ID);
    expect(option).toMatchObject({ maxTargets: 3 });
    // War Machines are not targets.
    expect(option?.t === 'ability' && option.targets.includes(cannon.id)).toBe(false);
    const r = engine.apply(s, {
      t: 'ability',
      unit: general.id,
      abilityId: COSMOPOLITAN_LEADER_ID,
      targets: [cavaliers.id, mage.id],
    }).state;
    expect(r.players[0].rageDice).toBe(1);
    expect(r.players[1].furyLevel).toBe(3);
    const enemy = r.units[foe.id]!;
    const wound = (u: UnitState, mode: 'fight' | 'shoot') =>
      attackModifiers(scenario, r, {
        attacker: r.units[u.id]!,
        target: enemy,
        weapon: profileOf(scenario, u).weapons[0]!,
        mode,
      })
        .filter((m) => m.source === 'Cosmopolitan Leader')
        .reduce((n, m) => n + m.value, 0);
    expect(wound(cavaliers, 'fight')).toBe(1);
    expect(wound(cavaliers, 'shoot')).toBe(0);
    expect(wound(general, 'fight')).toBe(0);
  });
});
