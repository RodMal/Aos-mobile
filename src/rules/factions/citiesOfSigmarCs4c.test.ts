import { describe, expect, it } from 'vitest';
import {
  CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS as COS_LIST,
  SERAPHON_SUNCLAW_STARHOST,
  type ArmyList,
  type ArmyListUnit,
} from '../../data/lists.js';
import { addEffect, registerAbility, unitGrants } from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { hasKeyword, profileOf } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, UnitState } from '../../engine/types.js';
import { attackModifiers } from '../core/modifiers.js';
import { unitWhollyWithinRangeOfFriendlyTerritory } from '../core/tactics/shared.js';
import {
  AQSHIAN_ORDER_ID,
  BELOVED_LEADER_ID,
  BRISTLING_ATTITUDE_ID,
  CITIES_OF_SIGMAR_EXTENSION as EXT,
  DAWNBRINGER_CRUSADE_ID,
  SOUND_THE_ATTACK_ID,
  THRONGS_OF_THE_FAITHFUL_ID,
  UNDER_ORDERS_ID,
} from './citiesOfSigmar.js';

function list(
  formation: string,
  enh: Record<string, string>,
  extra: ArmyListUnit[] = [],
): ArmyList {
  return {
    ...COS_LIST,
    id: `cos-${formation}-${Object.values(enh).join('-')}`,
    formation,
    units: [
      ...COS_LIST.units.map((u) =>
        u.name in enh ? { ...u, enhancements: enh[u.name] ? [enh[u.name]!] : [] } : u,
      ),
      ...extra,
    ],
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
  const named = (s: GameState, name: string) =>
    Object.values(s.units).find((u) => u.owner === 0 && u.name.startsWith(name))!;
  const enemyOf = (s: GameState) =>
    Object.values(s.units).find(
      (u) => u.owner === 1 && u.status === 'battlefield' && hasKeyword(scenario, u, 'INFANTRY'),
    )!;
  const order = (s: GameState, u: UnitState) =>
    addEffect(s, {
      id: UNDER_ORDERS_ID,
      name: 'Under orders',
      sourceUnit: u.id,
      targetUnit: u.id,
      owner: u.owner,
      expires: 'battle',
    });
  return { scenario, engine, fresh, ctxOf, named, enemyOf, order };
}

const PENALTY_ID = 'cs4c-test-penalty';
registerAbility({
  id: PENALTY_ID,
  name: 'Test penalty',
  kind: 'activated',
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit
      ? [
          { stat: 'hit', value: -1, source: 'Test penalty' },
          { stat: 'wound', value: -1, source: 'Test penalty' },
        ]
      : [],
});

describe('Cities of Sigmar battle traits, formations and enhancements (CS4c)', () => {
  it(`Sound the Attack (${SOUND_THE_ATTACK_ID}): the lowest charge die matches the highest, once per turn`, () => {
    const { engine, fresh, named, enemyOf, order, scenario } = setup(COS_LIST);
    let checked = false;
    for (let seed = 1; seed <= 30 && !checked; seed++) {
      const s = fresh(seed);
      const cav = named(s, 'Freeguild Cavaliers');
      const foe = enemyOf(s);
      keepOnly(s, [cav.id, foe.id]);
      placeUnit(scenario, s, cav.id, 20, 20);
      placeUnit(scenario, s, foe.id, 20, 30, 180);
      s.phase = 'charge';
      s.active = 0;
      s.stack = [];
      expect(
        engine
          .unitOptions(s, cav.id)
          .some((o) => o.t === 'ability' && o.abilityId === SOUND_THE_ATTACK_ID),
      ).toBe(false);
      order(s, cav);
      const r = engine.apply(s, { t: 'ability', unit: cav.id, abilityId: SOUND_THE_ATTACK_ID });
      const raw = r.events.find((e) => e.t === 'roll' && e.label === 'Charge roll');
      const charge = r.events.find((e) => e.t === 'chargeRoll');
      expect(charge).toBeDefined();
      expect(r.state.units[cav.id]!.chargeDeclared).toBe(true);
      if (charge?.t === 'chargeRoll' && raw?.t === 'roll') {
        const high = Math.max(...raw.dice);
        expect(charge.dice).toEqual([high, high]);
        checked = true;
      }
      expect(r.state.players[0].usedOncePerTurn).toContain(SOUND_THE_ATTACK_ID);
    }
    expect(checked).toBe(true);
  });

  it('Sound the Attack is asked on a Counter-charge of a unit under orders, before the roll (I1103)', () => {
    const { engine, fresh, named, enemyOf, order, scenario } = setup(COS_LIST);
    const s = fresh();
    const cav = named(s, 'Freeguild Cavaliers');
    const foe = enemyOf(s);
    keepOnly(s, [cav.id, foe.id]);
    placeUnit(scenario, s, cav.id, 20, 20);
    placeUnit(scenario, s, foe.id, 20, 30, 180);
    s.phase = 'charge';
    s.active = 1;
    s.stack = [];
    s.players[0].cp = 4;
    s.players[1].rageDice = 0;
    const counter = (from: GameState) =>
      engine.apply(engine.apply(from, { t: 'pass' }).state, {
        t: 'command',
        command: 'counterCharge',
        unit: cav.id,
      });
    // Not under orders: rolled at once.
    expect(counter(s).events.some((e) => e.t === 'chargeRoll')).toBe(true);
    order(s, cav);
    const asked = counter(s);
    expect(asked.events.some((e) => e.t === 'chargeRoll')).toBe(false);
    expect(engine.decision(asked.state)).toMatchObject({
      kind: 'reaction',
      player: 0,
      trigger: `ownCharge:${cav.id}`,
      options: [{ abilityId: SOUND_THE_ATTACK_ID, unit: cav.id }],
    });
    const use = { t: 'ability' as const, unit: cav.id, abilityId: SOUND_THE_ATTACK_ID };
    const r = engine.apply(asked.state, use);
    const raw = r.events.find((e) => e.t === 'roll' && e.label === 'Charge roll');
    const charge = r.events.find((e) => e.t === 'chargeRoll');
    if (charge?.t !== 'chargeRoll') throw new Error('no charge roll');
    if (raw?.t === 'roll') expect(charge.dice).toEqual(Array(2).fill(Math.max(...raw.dice)));
    else expect(charge.dice[0]).toBe(charge.dice[1]);
    expect(r.state.players[0].usedOncePerTurn).toContain(SOUND_THE_ATTACK_ID);
    // Declined: an ordinary roll, and the use is kept.
    const kept = engine.apply(asked.state, { t: 'pass' });
    expect(kept.events.some((e) => e.t === 'chargeRoll')).toBe(true);
    expect(kept.state.players[0].usedOncePerTurn ?? []).not.toContain(SOUND_THE_ATTACK_ID);
  });

  it('Bristling Attitude is offered against an enemy Counter-charge (I1103)', () => {
    const { engine, fresh, named, enemyOf, scenario } = setup(
      list('Collegiate Exemplars', { 'Fusil-Major on Ogor Warhulk': 'Bristling Attitude' }),
    );
    const s = fresh();
    const general = named(s, 'Fusil-Major');
    const foe = enemyOf(s);
    keepOnly(s, [general.id, foe.id]);
    placeUnit(scenario, s, general.id, 20, 20);
    placeUnit(scenario, s, foe.id, 20, 30, 180);
    s.phase = 'charge';
    s.active = 0;
    s.stack = [];
    s.players[0].rageDice = 2;
    s.players[1].cp = 4;
    const offer = engine.apply(s, { t: 'pass' }).state;
    const asked = engine.apply(offer, { t: 'command', command: 'counterCharge', unit: foe.id });
    expect(asked.events.some((e) => e.t === 'chargeRoll')).toBe(false);
    expect(engine.decision(asked.state)).toMatchObject({
      kind: 'reaction',
      player: 0,
      trigger: `charge:${foe.id}`,
      options: [{ abilityId: BRISTLING_ATTITUDE_ID, unit: general.id }],
    });
    const r = engine.apply(asked.state, {
      t: 'ability',
      unit: general.id,
      abilityId: BRISTLING_ATTITUDE_ID,
    });
    expect(r.events.some((e) => e.t === 'chargeRoll')).toBe(true);
    expect(r.state.players[0].rageDice).toBe(0);
  });

  it(`Throngs of the Faithful (${THRONGS_OF_THE_FAITHFUL_ID}): +1 to wound for Sigmarite combat attacks on the enemy that fights`, () => {
    const { fresh, ctxOf, named, enemyOf, scenario } = setup(list('Zealous Hordes', {}));
    const s = fresh();
    const cav = named(s, 'Freeguild Cavaliers');
    const foe = enemyOf(s);
    expect(EXT.enemyAttackOptions!(scenario, s, foe, 'shoot')).toEqual([]);
    const [opt] = EXT.enemyAttackOptions!(scenario, s, foe, 'fight');
    expect(opt?.abilityId).toBe(THRONGS_OF_THE_FAITHFUL_ID);
    s.stack = [
      {
        t: 'resolve',
        unit: foe.id,
        mode: 'fight',
        allocations: [],
        allOutAttack: false,
        defended: [],
      },
    ];
    EXT.useAbility!(ctxOf(s), {
      t: 'ability',
      unit: opt!.unit,
      abilityId: THRONGS_OF_THE_FAITHFUL_ID,
    });
    const weapon = profileOf(scenario, cav).weapons.find((w) => w.kind === 'melee')!;
    const wound = (mode: 'fight' | 'shoot') =>
      attackModifiers(scenario, s, { attacker: cav, target: foe, weapon, mode }).filter(
        (m) => m.source === 'Throngs of the Faithful',
      );
    expect(wound('fight')).toEqual([
      { stat: 'wound', value: 1, source: 'Throngs of the Faithful' },
    ]);
    expect(wound('shoot')).toEqual([]);
    expect(EXT.enemyAttackOptions!(scenario, s, foe, 'fight')).toEqual([]);
  });

  it(`Dawnbringer Crusade (${DAWNBRINGER_CRUSADE_ID}): a non-Hero infantry unit in friendly territory moves 6" in the hero phase`, () => {
    const { engine, fresh, named, scenario } = setup(
      list('Swift Reinforcements', {}, [{ name: 'Freeguild Steelhelms', regiment: 0 }]),
    );
    const s = fresh();
    const helms = named(s, 'Freeguild Steelhelms');
    const adjutants = named(s, 'Freeguild Command Corps Adjutants');
    s.phase = 'hero';
    s.active = 0;
    s.stack = [];
    expect(unitWhollyWithinRangeOfFriendlyTerritory(scenario, 0, helms, 0)).toBe(true);
    const offered = (st: GameState, u: UnitState) =>
      engine
        .unitOptions(st, u.id)
        .some((o) => o.t === 'ability' && o.abilityId === DAWNBRINGER_CRUSADE_ID);
    expect(offered(s, helms)).toBe(true);
    // Command Corps units are infantry, not Heroes, so they can use it too; the cavalry cannot.
    expect(offered(s, adjutants)).toBe(true);
    expect(offered(s, named(s, 'Freeguild Cavaliers'))).toBe(false);
    const r = engine.apply(s, {
      t: 'ability',
      unit: helms.id,
      abilityId: DAWNBRINGER_CRUSADE_ID,
    }).state;
    expect(r.stack.at(-1)).toMatchObject({
      t: 'place',
      unit: helms.id,
      reason: 'normal',
      allowance: 6,
      neverInCombat: true,
      extraMove: true,
    });
    expect(offered({ ...r, stack: [] }, adjutants)).toBe(false);
  });

  it(`Beloved Leader (${BELOVED_LEADER_ID}): units under orders nearby ignore negative hit and wound modifiers`, () => {
    const { fresh, named, enemyOf, order, scenario } = setup(
      list('Collegiate Exemplars', { 'Fusil-Major on Ogor Warhulk': 'Beloved Leader' }),
    );
    const s = fresh();
    const general = named(s, 'Fusil-Major');
    const cav = named(s, 'Freeguild Cavaliers');
    const foe = enemyOf(s);
    keepOnly(s, [general.id, cav.id, foe.id]);
    placeUnit(scenario, s, general.id, 20, 20);
    placeUnit(scenario, s, cav.id, 20, 27);
    addEffect(s, {
      id: PENALTY_ID,
      name: 'Test penalty',
      sourceUnit: foe.id,
      targetUnit: cav.id,
      owner: 1,
      expires: 'battle',
    });
    const weapon = profileOf(scenario, cav).weapons.find((w) => w.kind === 'melee')!;
    const penalties = () =>
      attackModifiers(scenario, s, { attacker: cav, target: foe, weapon, mode: 'fight' }).filter(
        (m) => m.source === 'Test penalty',
      ).length;
    expect(penalties()).toBe(2);
    order(s, cav);
    expect(unitGrants(scenario, s, cav).ignoreEnemyHitWoundPenalties).toBe(true);
    expect(penalties()).toBe(0);
    placeUnit(scenario, s, cav.id, 20, 40);
    expect(penalties()).toBe(2);
  });

  it(`Aqshian Order of Merit (${AQSHIAN_ORDER_ID}): no Eruption of Fury mortal damage while the unit has a champion`, () => {
    const { fresh, named, scenario } = setup(
      list('Collegiate Exemplars', { 'Freeguild Cavaliers': 'Aqshian Order of Merit' }),
    );
    const s = fresh();
    const cav = named(s, 'Freeguild Cavaliers');
    expect(unitGrants(scenario, s, cav).eruptionSixesImmune).toBe(true);
    const models = profileOf(scenario, cav).models;
    cav.models.forEach((m, i) => {
      if (models[i]?.champion) m.alive = false;
    });
    expect(unitGrants(scenario, s, cav).eruptionSixesImmune).toBeUndefined();
  });

  it(`Bristling Attitude (${BRISTLING_ATTITUDE_ID}): rage dice cut an enemy charge roll before it is rolled`, () => {
    const { engine, fresh, named, enemyOf, scenario } = setup(
      list('Collegiate Exemplars', { 'Fusil-Major on Ogor Warhulk': 'Bristling Attitude' }),
    );
    const s = fresh();
    const general = named(s, 'Fusil-Major');
    const foe = enemyOf(s);
    keepOnly(s, [general.id, foe.id]);
    placeUnit(scenario, s, general.id, 20, 20);
    placeUnit(scenario, s, foe.id, 20, 30, 180);
    s.phase = 'charge';
    s.active = 1;
    s.stack = [];
    s.players[0].rageDice = 0;
    // No rage dice, no reaction: the charge is rolled at once.
    const plain = engine.apply(s, { t: 'charge', unit: foe.id });
    expect(plain.events.some((e) => e.t === 'chargeRoll')).toBe(true);
    s.players[0].rageDice = 3;
    s.players[0].furyLevel = 3;
    s.players[1].furyLevel = 1;
    const asked = engine.apply(s, { t: 'charge', unit: foe.id }).state;
    const d = engine.decision(asked);
    expect(d?.kind).toBe('reaction');
    if (d?.kind !== 'reaction') return;
    expect(d.player).toBe(0);
    expect(d.options.map((o) => o.abilityId)).toEqual([BRISTLING_ATTITUDE_ID]);
    const r = engine.apply(asked, {
      t: 'ability',
      unit: general.id,
      abilityId: BRISTLING_ATTITUDE_ID,
      rageDice: 2,
    });
    expect(r.state.players[0].rageDice).toBe(1);
    expect(r.state.players[1].furyLevel).toBe(2);
    const roll = r.events.find((e) => e.t === 'roll' && e.label === 'Bristling Attitude');
    const minus = roll?.t === 'roll' ? roll.dice.filter((x) => x >= 3).length : -1;
    expect(r.events.some((e) => e.t === 'chargeRoll')).toBe(true);
    expect(unitGrants(scenario, r.state, r.state.units[foe.id]!).chargeRollModifier).toBe(-minus);
  });
});
