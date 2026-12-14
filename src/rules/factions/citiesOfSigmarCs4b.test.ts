import { describe, expect, it } from 'vitest';
import {
  CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS as COS_LIST,
  SERAPHON_SUNCLAW_STARHOST,
  type ArmyList,
  type ArmyListUnit,
} from '../../data/lists.js';
import {
  addEffect,
  rollReactionOptions,
  unitGrants,
  useRollReaction,
} from '../../engine/abilities/effects.js';
import { usedWeapon } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { hasKeyword, inCombat, profileOf, unitDistance } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, UnitState } from '../../engine/types.js';
import { attackModifiers } from '../core/modifiers.js';
import { controlScores } from '../core/objectives.js';
import {
  ARCO_COMBUSTOR_ID,
  BONES_OF_SAINT_IGNIFUS_ID,
  CITIES_OF_SIGMAR_EXTENSION as EXT,
  GRAPPLE_NET_ID,
  HAVE_NO_MERCY_ID,
  LAST_BLADE_ID,
  LIVING_CITY_CROSS_ID,
  SEEN_WORSE_ID,
  TWIN_TAILED_COMET_ID,
  UNDER_ORDERS_ID,
} from './citiesOfSigmar.js';

/** The CS3 list in `formation`, with enhancements by unit name and extra units. */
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
      ...COS_LIST.units.map((u) => (enh[u.name] ? { ...u, enhancements: [enh[u.name]!] } : u)),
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
  const meet = (s: GameState, unit: UnitState, enemy: UnitState) => {
    placeUnit(scenario, s, unit.id, 20, 20);
    for (let dy = 1; dy < 12; dy += 0.25) {
      placeUnit(scenario, s, enemy.id, 20, 20 + dy, 180);
      if (unitDistance(scenario, unit, enemy) > 0.1 && inCombat(scenario, s, unit)) return;
    }
    throw new Error('could not set up the combat');
  };
  return { scenario, engine, fresh, ctxOf, named, enemyOf, order, meet };
}

describe('Cities of Sigmar formations and enhancements (CS4b)', () => {
  it(`Bones of Saint Ignifus (${BONES_OF_SAINT_IGNIFUS_ID}): +1 to a cast by a nearby unit under orders, once per phase`, () => {
    const { fresh, ctxOf, named, order, scenario } = setup(COS_LIST);
    const s = fresh();
    const envoy = Object.values(s.units).find(
      (u) =>
        u.owner === 0 &&
        u.name.startsWith('Freeguild Marshal') &&
        s.units[u.id] &&
        scenario.armies[0].units[u.armyIndex]!.enhancements.length > 0,
    )!;
    const mage = named(s, 'Battlemage');
    keepOnly(s, [envoy.id, mage.id]);
    placeUnit(scenario, s, envoy.id, 20, 20);
    placeUnit(scenario, s, mage.id, 20, 26);
    const offered = () =>
      rollReactionOptions(scenario, s, mage, 'cast').some(
        (o) => o.abilityId === BONES_OF_SAINT_IGNIFUS_ID,
      );
    expect(offered()).toBe(false);
    order(s, mage);
    expect(offered()).toBe(true);
    expect(useRollReaction(ctxOf(s), BONES_OF_SAINT_IGNIFUS_ID, mage, 'cast')).toBe(1);
    expect(offered()).toBe(false);
  });

  it(`The Living City Cross (${LIVING_CITY_CROSS_ID}): -1 to hit for shooting at the bearer while it has a champion`, () => {
    const { fresh, named, enemyOf, scenario } = setup(
      list('Collegiate Exemplars', { 'Freeguild Cavaliers': 'The Living City Cross' }),
    );
    const s = fresh();
    const cav = named(s, 'Freeguild Cavaliers');
    const enemy = enemyOf(s);
    const gun = profileOf(scenario, enemy).weapons[0]!;
    const hit = (mode: 'shoot' | 'fight') =>
      attackModifiers(scenario, s, { attacker: enemy, target: cav, weapon: gun, mode })
        .filter((m) => m.source === 'The Living City Cross')
        .reduce((n, m) => n + m.value, 0);
    expect(hit('shoot')).toBe(-1);
    expect(hit('fight')).toBe(0);
    const models = profileOf(scenario, cav).models;
    cav.models.forEach((m, i) => {
      if (models[i]!.champion) m.alive = false;
    });
    expect(hit('shoot')).toBe(0);
  });

  it(`Twin-tailed Comet of Honour (${TWIN_TAILED_COMET_ID}): +5 to the bearer's control score while it has a champion`, () => {
    const { fresh, named, scenario } = setup(
      list('Collegiate Exemplars', { 'Freeguild Cavaliers': 'Twin-tailed Comet of Honour' }),
    );
    const s = fresh();
    const cav = named(s, 'Freeguild Cavaliers');
    keepOnly(s, [cav.id]);
    const obj = scenario.battlefield.objectives[0]!;
    placeUnit(scenario, s, cav.id, obj.x, obj.y);
    const mine = () => controlScores(scenario, s).get(obj.id)![0];
    const withComet = mine();
    const models = profileOf(scenario, cav).models;
    const champ = cav.models.findIndex((_, i) => models[i]!.champion);
    cav.models[champ]!.alive = false;
    const control = profileOf(scenario, cav).control;
    expect(withComet - control).toBe(mine() + 5);
  });

  it(`Have No Mercy (${HAVE_NO_MERCY_ID}, Thrall Warhost): +1 to wound for Aelf combat attacks on the damaged target`, () => {
    const { engine, fresh, ctxOf, named, enemyOf, scenario } = setup(
      list('Thrall Warhost', {}, [{ name: 'Bleakswords', regiment: 0 }]),
    );
    const s = fresh();
    const enemy = enemyOf(s);
    s.stack = [];
    EXT.startOfRound!(ctxOf(s), 0);
    expect(engine.decision(s)).toMatchObject({ kind: 'packChoice', key: 'haveNoMercy' });
    const r = editable(engine.apply(s, { t: 'choose', value: enemy.id }).state);
    const aelf = named(r, 'Bleakswords');
    const human = named(r, 'Freeguild Cavaliers');
    const target = r.units[enemy.id]!;
    const wound = (u: UnitState) =>
      attackModifiers(scenario, r, {
        attacker: u,
        target,
        weapon: profileOf(scenario, u).weapons[0]!,
        mode: 'fight',
      })
        .filter((m) => m.source === 'Have No Mercy')
        .reduce((n, m) => n + m.value, 0);
    expect(wound(aelf)).toBe(0);
    target.damage = 1;
    expect(wound(aelf)).toBe(1);
    expect(wound(human)).toBe(0);
  });

  it(`I've Seen Worse and Killed Better (${SEEN_WORSE_ID}, Grudgebound War Throng): on a 4+ a charger's weapon abilities are off`, () => {
    const { fresh, ctxOf, named, enemyOf, meet, scenario } = setup(
      list('Grudgebound War Throng', {}, [{ name: 'Ironbreakers', regiment: 0 }]),
    );
    const s = fresh();
    const dwarfs = named(s, 'Ironbreakers');
    const enemy = enemyOf(s);
    keepOnly(s, [dwarfs.id, enemy.id]);
    meet(s, dwarfs, enemy);
    s.phase = 'combat';
    s.active = 1;
    s.stack = [];
    expect(EXT.startOfCombatOptions!(scenario, s, 0)).toHaveLength(0);
    enemy.charged = true;
    expect(EXT.startOfCombatOptions!(scenario, s, 0)).toMatchObject([
      { abilityId: SEEN_WORSE_ID, unit: dwarfs.id, targets: [enemy.id] },
    ]);
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, {
      t: 'ability',
      unit: dwarfs.id,
      abilityId: SEEN_WORSE_ID,
      target: enemy.id,
    });
    const rolled = ctx.events.find((e) => e.t === 'roll');
    const off = unitGrants(scenario, ctx.s, ctx.s.units[enemy.id]!).weaponAbilitiesOff ?? false;
    expect(rolled && rolled.t === 'roll' ? rolled.dice[0]! >= 4 : false).toBe(off);
    expect(EXT.startOfCombatOptions!(scenario, ctx.s, 0)).toHaveLength(0);
  });

  it(`Grapple-net Launcher (${GRAPPLE_NET_ID}): once per battle, -1 Attacks for a charger's melee weapons`, () => {
    const { fresh, ctxOf, named, enemyOf, meet, scenario } = setup(
      list('Collegiate Exemplars', { 'Ironweld Great Cannon': 'Grapple-net Launcher' }),
    );
    const s = fresh();
    const cannon = named(s, 'Ironweld Great Cannon');
    const enemy = enemyOf(s);
    keepOnly(s, [cannon.id, enemy.id]);
    meet(s, cannon, enemy);
    s.phase = 'combat';
    s.active = 1;
    enemy.charged = true;
    EXT.useAbility!(ctxOf(s), {
      t: 'ability',
      unit: cannon.id,
      abilityId: GRAPPLE_NET_ID,
      target: enemy.id,
    });
    const w = profileOf(scenario, enemy).weapons.find((x) => x.kind === 'melee')!;
    const after = usedWeapon(scenario, s, enemy, w).attacks;
    if (w.attacks.n === 0) expect(after.plus).toBe(Math.max(1, w.attacks.plus - 1));
    else expect(after.plus).toBe(w.attacks.plus - 1);
    s.effects = [];
    expect(EXT.startOfCombatOptions!(scenario, s, 0)).toHaveLength(0);
  });

  it(`The Last Blade of Embergard (${LAST_BLADE_ID}): +2 Attacks and Rend for the weapon picked at deployment`, () => {
    const { engine, fresh, ctxOf, named, scenario } = setup(
      list('Collegiate Exemplars', {
        'Fusil-Major on Ogor Warhulk': 'The Last Blade of Embergard',
      }),
    );
    const s = fresh();
    const general = named(s, 'Fusil-Major');
    // The default answer (the first melee weapon) was given as the game started.
    expect(s.effects?.some((e) => e.id === LAST_BLADE_ID)).toBe(true);
    s.effects = s.effects!.filter((e) => e.id !== LAST_BLADE_ID);
    s.stack = [];
    EXT.startOfGame!(ctxOf(s), 0);
    const mace = profileOf(scenario, general).weapons.find((w) => w.kind === 'melee')!;
    expect(engine.decision(s)).toMatchObject({ kind: 'packChoice', key: 'lastBlade' });
    const r = engine.apply(s, { t: 'choose', value: mace.name }).state;
    const used = usedWeapon(scenario, r, r.units[general.id]!, mace);
    expect([used.attacks.plus, used.rend]).toEqual([mace.attacks.plus + 2, mace.rend + 2]);
  });

  it(`Prototype Arco-Combustor Uninhibitor (${ARCO_COMBUSTOR_ID}): once per battle, +3" Move, shoot after retreating, no retreat damage`, () => {
    const { engine, fresh, named, scenario } = setup(
      list('Collegiate Exemplars', {
        'Ironweld Great Cannon': 'Prototype Arco-Combustor Uninhibitor',
      }),
    );
    const s = fresh();
    const cannon = named(s, 'Ironweld Great Cannon');
    s.phase = 'movement';
    s.active = 0;
    s.stack = [];
    const use = { t: 'ability' as const, unit: cannon.id, abilityId: ARCO_COMBUSTOR_ID };
    const r = engine.apply(s, use).state;
    expect(unitGrants(scenario, r, r.units[cannon.id]!)).toMatchObject({
      moveBonus: 3,
      retreatAndShoot: true,
      noRetreatDamage: true,
    });
    expect(
      engine
        .unitOptions(r, cannon.id)
        .some((o) => o.t === 'ability' && o.abilityId === ARCO_COMBUSTOR_ID),
    ).toBe(false);
  });
});
