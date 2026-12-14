import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, type ArmyList } from '../../data/lists.js';
import {
  critOnOf,
  forcedFightTarget,
  getAbility,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { priestLevelOf } from '../../engine/abilities/magic.js';
import { usedWeapon } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { modelFootprint, profileOf } from '../../engine/query.js';
import { footprintOuterRadius } from '../../geom/index.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, UnitState } from '../../engine/types.js';
import { attackModifiers } from '../core/modifiers.js';
import {
  AGGRESSIVE_DEFENDERS_ID,
  BLACKPOWDER_SQUIRE_ID,
  BOLT_FROM_THE_BLUE_ID,
  CINDERS_AND_ASHES_ID,
  CITIES_OF_SIGMAR_EXTENSION as EXT,
  ANCESTRAL_GRUDGEBEARER_ID,
  CINDERBLAST_BOMB_ID,
  CONSECRATE_THE_LAND_ID,
  FORGEFIRE_ID,
  SIGMARS_BLESSING_ID,
  STERNER_STUFF_ID,
  OPEN_THE_GATES_ID,
  STEEL_OF_HELM_ID,
  UNDER_ORDERS_ID,
  cs10aCombatOptions,
} from './citiesOfSigmar.js';

const LIST: ArmyList = {
  id: 'cos-cs9-test',
  title: 'CS9 test',
  faction: 'cities-of-sigmar',
  formation: 'Zealous Hordes',
  spellLore: 'Spells of the Collegiate Arcane',
  prayerLore: 'Scriptures of Sigmar',
  manifestationLore: 'Forbidden Power',
  tacticCards: ['Burning for Vengeance', 'Blazing Onslaught'],
  units: [
    { name: 'Runelord', regiment: 0, general: true },
    { name: 'Freeguild Fusiliers', regiment: 0 },
    { name: 'Flagellants', regiment: 0 },
    { name: 'Freeguild Gallants', regiment: 0 },
    { name: 'Freeguild Steelhelms', regiment: 0 },
    { name: 'Freeguild Grenadiers', regiment: 0 },
    { name: 'Brethren of the Bolt', regiment: 0 },
    { name: 'Gate Gargants', regiment: 0 },
    { name: 'Mallus Forgepriest', regiment: 1 },
  ],
};

function setup(list: ArmyList = LIST) {
  const scenario = createScenario([list, SERAPHON_SUNCLAW_STARHOST]);
  const engine = createEngine(scenario);
  const fresh = (seed = 1): GameState => {
    const s = editable(startGame(engine, seed));
    s.effects = (s.effects ?? []).filter((e) => e.id !== UNDER_ORDERS_ID);
    s.stack = [];
    s.active = 0;
    s.players[0].rageDice = 0;
    s.players[1].rageDice = 0;
    return s;
  };
  const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
    scenario,
    s,
    events,
    rng: new RngCursor(s.rng),
  });
  const named = (s: GameState, name: string) =>
    Object.values(s.units).find((u) => u.owner === 0 && u.name === name)!;
  const foes = (s: GameState) =>
    Object.values(s.units).filter(
      (u) =>
        u.owner === 1 && u.status === 'battlefield' && !profileOf(scenario, u).isFactionTerrain,
    );
  const radius = (u: UnitState) => footprintOuterRadius(modelFootprint(scenario, u, 0));
  const gapFor = (a: UnitState, b: UnitState) => radius(a) + radius(b) + 0.5;
  const fight = (s: GameState, unit: UnitState, enemy: UnitState, keep: UnitState[] = []) => {
    keepOnly(s, [unit.id, enemy.id, ...keep.map((k) => k.id)]);
    placeUnit(scenario, s, unit.id, 20, 20);
    placeUnit(scenario, s, enemy.id, 20, 20 + gapFor(unit, enemy));
    s.phase = 'combat';
  };
  const order = (s: GameState, unit: UnitState) => {
    s.effects = [
      ...(s.effects ?? []),
      {
        id: UNDER_ORDERS_ID,
        name: 'Under orders',
        sourceUnit: unit.id,
        targetUnit: unit.id,
        owner: unit.owner,
        expires: 'battle',
      },
    ];
  };
  const mods = (
    s: GameState,
    attacker: UnitState,
    target: UnitState,
    mode: 'fight' | 'shoot',
    source: string,
  ) => {
    const weapons = profileOf(scenario, attacker).weapons;
    const weapon =
      weapons.find((w) => w.kind === (mode === 'fight' ? 'melee' : 'ranged')) ?? weapons[0]!;
    return attackModifiers(scenario, s, { attacker, target, weapon, mode }).filter(
      (m) => m.source === source,
    );
  };
  const use = (s: GameState, unit: UnitState, abilityId: string, extra = {}) => {
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, { t: 'ability', unit: unit.id, abilityId, ...extra });
    return ctx;
  };
  const optionIds = (s: GameState, unit: UnitState) =>
    engine.unitOptions(s, unit.id).flatMap((o) => (o.t === 'ability' ? [o.abilityId] : []));
  return { scenario, engine, fresh, ctxOf, named, foes, fight, order, mods, use, optionIds };
}

describe('Cities of Sigmar Freeguild and Devoted (CS9a)', () => {
  it('Fortified Position: under orders, Shoot in Combat and -1 Rend against the Fusiliers', () => {
    const { fresh, named, foes, order, mods, scenario } = setup();
    const s = fresh();
    const fus = named(s, 'Freeguild Fusiliers');
    const enemy = foes(s)[0]!;
    const cannon = profileOf(scenario, fus).weapons.find((w) => w.kind === 'ranged')!;
    const sic = (w: typeof cannon) => w.abilities.some((a) => a.t === 'shootInCombat');
    expect(sic(usedWeapon(scenario, s, fus, cannon))).toBe(false);
    expect(mods(s, enemy, fus, 'fight', 'Fortified Position')).toHaveLength(0);
    order(s, fus);
    expect(sic(usedWeapon(scenario, s, fus, cannon))).toBe(true);
    expect(mods(s, enemy, fus, 'fight', 'Fortified Position')).toEqual([
      { stat: 'rend', value: -1, source: 'Fortified Position' },
    ]);
  });

  it('Blackpowder Squire: once per battle in combat, +1 Rend for ranged weapons this turn', () => {
    const { fresh, named, foes, fight, use, optionIds, scenario } = setup();
    const s = fresh();
    const fus = named(s, 'Freeguild Fusiliers');
    s.phase = 'shooting';
    expect(optionIds(s, fus)).not.toContain(BLACKPOWDER_SQUIRE_ID);
    fight(s, fus, foes(s)[0]!);
    s.phase = 'shooting';
    expect(optionIds(s, fus)).toContain(BLACKPOWDER_SQUIRE_ID);
    use(s, fus, BLACKPOWDER_SQUIRE_ID);
    const cannon = profileOf(scenario, fus).weapons.find((w) => w.kind === 'ranged')!;
    expect(usedWeapon(scenario, s, fus, cannon).rend).toBe(cannon.rend + 1);
    s.players[0].usedOncePerTurn = [];
    expect(optionIds(s, fus)).not.toContain(BLACKPOWDER_SQUIRE_ID);
  });

  it('Glorious Martyrs: +1 to wound in combat with a Sigmarite Priest wholly within 3"', () => {
    const { fresh, named, foes, mods, scenario } = setup();
    const s = fresh();
    const fl = named(s, 'Flagellants');
    const priest = named(s, 'Mallus Forgepriest');
    const rune = named(s, 'Runelord');
    const enemy = foes(s)[0]!;
    placeUnit(scenario, s, fl.id, 20, 20);
    placeUnit(scenario, s, priest.id, 50, 40);
    expect(mods(s, fl, enemy, 'fight', 'Glorious Martyrs')).toHaveLength(0);
    const m = fl.models.find((x) => x.alive)!;
    placeUnit(scenario, s, rune.id, m.x, m.y - 1.3);
    expect(mods(s, fl, enemy, 'fight', 'Glorious Martyrs')).toHaveLength(0);
    placeUnit(scenario, s, rune.id, 60, 40);
    placeUnit(scenario, s, priest.id, m.x, m.y - 1.3);
    const near = mods(s, fl, enemy, 'fight', 'Glorious Martyrs');
    expect(near).toEqual([{ stat: 'wound', value: 1, source: 'Glorious Martyrs' }]);
    expect(mods(s, fl, enemy, 'shoot', 'Glorious Martyrs')).toHaveLength(0);
  });

  it('Not One Step Back: +1 Attacks and Damage in melee unless the Gallants charged', () => {
    const { fresh, named, scenario } = setup();
    const s = fresh();
    const g = named(s, 'Freeguild Gallants');
    const w = profileOf(scenario, g).weapons.find((x) => x.kind === 'melee')!;
    const used = usedWeapon(scenario, s, g, w);
    expect(used.attacks.plus).toBe(w.attacks.plus + 1);
    expect(used.damage.plus).toBe(w.damage.plus + 1);
    g.charged = true;
    expect(usedWeapon(scenario, s, g, w).attacks).toEqual(w.attacks);
  });

  it('Break Them Upon the Walls: +1 Rend for other Sigmarite units against a charger', () => {
    const { fresh, named, foes, order, mods, scenario } = setup();
    const s = fresh();
    const g = named(s, 'Freeguild Gallants');
    const sh = named(s, 'Freeguild Steelhelms');
    const enemy = foes(s)[0]!;
    placeUnit(scenario, s, g.id, 20, 20);
    placeUnit(scenario, s, sh.id, 26, 20);
    enemy.charged = true;
    const src = 'Break Them Upon the Walls';
    expect(mods(s, sh, enemy, 'fight', src)).toHaveLength(0);
    order(s, g);
    expect(mods(s, sh, enemy, 'fight', src)).toEqual([{ stat: 'rend', value: 1, source: src }]);
    expect(mods(s, g, enemy, 'fight', src)).toHaveLength(0);
    enemy.charged = false;
    expect(mods(s, sh, enemy, 'fight', src)).toHaveLength(0);
  });

  it('Pater Filius gives Priest (1) and Bolt from the Blue wards and strikes the closest foe', () => {
    const { fresh, named, foes, ctxOf, scenario } = setup();
    const s = fresh(3);
    const b = named(s, 'Brethren of the Bolt');
    expect(priestLevelOf(scenario, b)).toBe(1);
    const enemy = foes(s)[0]!;
    keepOnly(s, [b.id, enemy.id]);
    placeUnit(scenario, s, b.id, 20, 20);
    placeUnit(scenario, s, enemy.id, 20, 28);
    const ctx = ctxOf(s);
    const before = JSON.stringify(enemy);
    getAbility(BOLT_FROM_THE_BLUE_ID)!.resolve!({ ctx, unit: b, roll: 10 });
    expect(unitGrants(scenario, s, b).ward).toBe(5);
    expect(JSON.stringify(enemy)).not.toBe(before);
    const pater = profileOf(scenario, b).models.findIndex((m) => m.champion);
    b.models[pater]!.alive = false;
    expect(priestLevelOf(scenario, b)).toBe(0);
  });

  it('Crackling with Faith: each critical hit in combat strikes another enemy within 6"', () => {
    const { fresh, named, foes, ctxOf, scenario } = setup();
    const s = fresh();
    const b = named(s, 'Brethren of the Bolt');
    const [a, other] = foes(s);
    keepOnly(s, [b.id, a!.id, other!.id]);
    placeUnit(scenario, s, b.id, 20, 20);
    placeUnit(scenario, s, a!.id, 20, 23);
    placeUnit(scenario, s, other!.id, 25, 20);
    const ctx = ctxOf(s, [
      {
        t: 'attacks',
        attacker: b.id,
        target: a!.id,
        weapon: 'Brethren Weapons',
        mode: 'fight',
        attacks: 4,
        hits: 3,
        crits: 2,
        wounds: 2,
        unsaved: 1,
        mortal: 0,
        damage: 1,
        warded: 0,
        dice: { hit: [], wound: [], save: [], ward: [] },
      },
    ]);
    const before = JSON.stringify(other);
    EXT.afterAction!(ctx, 0);
    expect(JSON.stringify(other)).not.toBe(before);
  });

  it('Aggressive Defenders: Sigmarite units fighting the same foe may retreat and still shoot', () => {
    const { fresh, named, foes, fight, use, optionIds, scenario } = setup();
    const s = fresh();
    const gg = named(s, 'Gate Gargants');
    const sh = named(s, 'Freeguild Steelhelms');
    const enemy = foes(s)[0]!;
    fight(s, gg, enemy, [sh]);
    const m = enemy.models.find((x) => x.alive)!;
    placeUnit(scenario, s, sh.id, m.x + gapForPair(scenario, sh, enemy), m.y);
    s.phase = 'movement';
    expect(optionIds(s, gg)).toContain(AGGRESSIVE_DEFENDERS_ID);
    use(s, gg, AGGRESSIVE_DEFENDERS_ID);
    const g = unitGrants(scenario, s, sh);
    expect([g.retreatAndShoot, g.retreatAndCharge, g.noRetreatDamage]).toEqual([true, true, true]);
  });

  it('Open the Gates!: +2 to charge rolls for a friendly non-War Machine unit wholly within 12"', () => {
    const { fresh, named, use, optionIds, scenario } = setup();
    const s = fresh();
    const gg = named(s, 'Gate Gargants');
    const sh = named(s, 'Freeguild Steelhelms');
    keepOnly(s, [gg.id, sh.id]);
    placeUnit(scenario, s, gg.id, 20, 20);
    placeUnit(scenario, s, sh.id, 26, 20);
    s.phase = 'charge';
    expect(optionIds(s, gg)).toContain(OPEN_THE_GATES_ID);
    use(s, gg, OPEN_THE_GATES_ID, { targets: [sh.id] });
    expect(unitGrants(scenario, s, sh).chargeRollModifier).toBe(2);
  });

  it('Cinders and Ashes: D3 mortal damage on 2+ on foes contesting the same objective', () => {
    const { fresh, named, foes, ctxOf, scenario } = setup();
    const s = fresh(5);
    const gr = named(s, 'Freeguild Grenadiers');
    const enemy = foes(s)[0]!;
    keepOnly(s, [gr.id, enemy.id]);
    const spec = scenario.battlefield.objectives[0]!;
    placeUnit(scenario, s, gr.id, spec.x - 2, spec.y);
    placeUnit(scenario, s, enemy.id, spec.x + 4, spec.y);
    const ctx = ctxOf(s);
    EXT.turnEndChoices!(ctx, 0);
    expect(ctx.events.some((e) => e.t === 'roll' && e.label.startsWith('Cinders and Ashes'))).toBe(
      true,
    );
    expect(s.players[0].usedOncePerTurn).toContain(CINDERS_AND_ASHES_ID);
  });

  it('Cinders and Ashes: also on foes contesting the same terrain feature (I258)', () => {
    const { fresh, named, foes, ctxOf, scenario } = setup();
    const s = fresh(5);
    const gr = named(s, 'Freeguild Grenadiers');
    const enemy = foes(s)[0]!;
    keepOnly(s, [gr.id, enemy.id]);
    const objs = scenario.battlefield.objectives;
    const [x, y] = scenario.battlefield.terrain
      .map((t) => t.polygon[0]!)
      .find(([px, py]) => objs.every((o) => Math.hypot(o.x - px, o.y - py) > 12))!;
    placeUnit(scenario, s, gr.id, x, y);
    placeUnit(scenario, s, enemy.id, x, y);
    const ctx = ctxOf(s);
    EXT.turnEndChoices!(ctx, 0);
    expect(ctx.events.some((e) => e.t === 'roll' && e.label.startsWith('Cinders and Ashes'))).toBe(
      true,
    );
  });

  it('Steel of Helm and Heart: under orders, the target must fight the Steelhelms', () => {
    const { fresh, named, foes, fight, order, use, scenario } = setup();
    const s = fresh();
    const sh = named(s, 'Freeguild Steelhelms');
    const enemy = foes(s)[0]!;
    fight(s, sh, enemy);
    order(s, sh);
    expect(cs10aCombatOptions(scenario, s, sh).map((o) => o.abilityId)).toContain(STEEL_OF_HELM_ID);
    use(s, sh, STEEL_OF_HELM_ID, { target: enemy.id });
    expect(forcedFightTarget(scenario, s, enemy)).toBe(sh.id);
  });
});

const DUARDIN_LIST: ArmyList = {
  id: 'cos-cs9b-test',
  title: 'CS9b test',
  faction: 'cities-of-sigmar',
  formation: 'Grudgebound War Throng',
  spellLore: 'Spells of the Collegiate Arcane',
  prayerLore: 'Scriptures of Sigmar',
  manifestationLore: 'Forbidden Power',
  tacticCards: ['Burning for Vengeance', 'Blazing Onslaught'],
  units: [
    { name: 'Warden King', regiment: 0, general: true },
    { name: 'Hammerers', regiment: 0 },
    { name: 'Ironbreakers', regiment: 0 },
    { name: 'Irondrakes', regiment: 0 },
    { name: 'Longbeards', regiment: 0 },
    { name: 'Runelord', regiment: 1 },
    { name: 'Mallus Forgepriest', regiment: 2 },
    { name: 'Freeguild Steelhelms', regiment: 2 },
    { name: 'Pontifex Zenestra, Matriarch of the Great Wheel (Scourge of Aqshy)', regiment: 3 },
  ],
};

describe('Cities of Sigmar Duardin and Devoted (CS9b)', () => {
  it('Oathsworn: Ward (5+) for the Hammerers and a Warden King wholly within 3"', () => {
    const { fresh, named, scenario } = setup(DUARDIN_LIST);
    const s = fresh();
    const h = named(s, 'Hammerers');
    const k = named(s, 'Warden King');
    placeUnit(scenario, s, h.id, 20, 20);
    placeUnit(scenario, s, k.id, 50, 40);
    expect(unitGrants(scenario, s, h).ward).toBeUndefined();
    const m = h.models.find((x) => x.alive)!;
    placeUnit(scenario, s, k.id, m.x, m.y - 1.4);
    expect(unitGrants(scenario, s, h).ward).toBe(5);
    expect(unitGrants(scenario, s, k).ward).toBe(5);
  });

  it('Gromril Shieldwall: no critical hits against Ironbreakers that have not moved', () => {
    const { fresh, named, foes, scenario } = setup(DUARDIN_LIST);
    const s = fresh();
    const ib = named(s, 'Ironbreakers');
    const enemy = foes(s)[0]!;
    const sit = {
      attacker: enemy,
      target: ib,
      weapon: profileOf(scenario, enemy).weapons[0]!,
      mode: 'fight' as const,
    };
    ib.moved = null;
    ib.setUpThisTurn = false;
    expect(critOnOf(scenario, s, sit)).toBe(7);
    ib.moved = 'normal';
    expect(critOnOf(scenario, s, sit)).toBeLessThan(7);
  });

  it('Cinderblast Bomb: on a 3+, mortal damage equal to the roll on an enemy within 6"', () => {
    const { fresh, named, foes, use, optionIds, scenario } = setup(DUARDIN_LIST);
    const s = fresh(4);
    const id = named(s, 'Irondrakes');
    const enemy = foes(s)[0]!;
    keepOnly(s, [id.id, enemy.id]);
    placeUnit(scenario, s, id.id, 20, 20);
    placeUnit(scenario, s, enemy.id, 20, 26);
    s.phase = 'shooting';
    expect(optionIds(s, id)).toContain(CINDERBLAST_BOMB_ID);
    const ctx = use(s, id, CINDERBLAST_BOMB_ID, { targets: [enemy.id] });
    expect(ctx.events.some((e) => e.t === 'roll' && e.label.startsWith('Cinderblast Bomb'))).toBe(
      true,
    );
  });

  it('Sterner Stuff: on a 3+, +1 to wound in combat for another Duardin unit, not Longbeards', () => {
    const { fresh, named, foes, fight, mods, use, scenario } = setup(DUARDIN_LIST);
    const s = fresh(2);
    const lb = named(s, 'Longbeards');
    const h = named(s, 'Hammerers');
    const enemy = foes(s)[0]!;
    fight(s, lb, enemy, [h]);
    placeUnit(scenario, s, h.id, 27, 20);
    const opt = cs10aCombatOptions(scenario, s, lb).find((o) => o.abilityId === STERNER_STUFF_ID)!;
    expect(opt.targets).toEqual([h.id]);
    const ctx = use(s, lb, STERNER_STUFF_ID, { target: h.id });
    const die = ctx.events.flatMap((e) =>
      e.t === 'roll' && e.label.startsWith('Sterner Stuff') ? e.dice : [],
    )[0]!;
    expect(mods(s, h, enemy, 'fight', 'Sterner Stuff')).toHaveLength(die >= 3 ? 1 : 0);
  });

  it('Consecrate the Land: Ward (5+) under orders wholly within 6" of the objective', () => {
    const { fresh, named, order, use, optionIds, scenario } = setup(DUARDIN_LIST);
    const s = fresh();
    const fp = named(s, 'Mallus Forgepriest');
    const sh = named(s, 'Freeguild Steelhelms');
    keepOnly(s, [fp.id, sh.id]);
    const spec = scenario.battlefield.objectives[0]!;
    s.objectives.find((o) => o.id === spec.id)!.controller = 0;
    placeUnit(scenario, s, fp.id, spec.x, spec.y);
    placeUnit(scenario, s, sh.id, spec.x + 2.5, spec.y);
    s.phase = 'movement';
    expect(optionIds(s, fp)).toContain(CONSECRATE_THE_LAND_ID);
    use(s, fp, CONSECRATE_THE_LAND_ID);
    expect(unitGrants(scenario, s, fp).ward).toBeUndefined();
    order(s, fp);
    expect(unitGrants(scenario, s, fp).ward).toBe(5);
  });

  it("Forgefire and Sigmar's Blessing change melee weapons until your next turn", () => {
    const { fresh, named, ctxOf, scenario } = setup(DUARDIN_LIST);
    const s = fresh();
    const rl = named(s, 'Runelord');
    const h = named(s, 'Hammerers');
    const sh = named(s, 'Freeguild Steelhelms');
    const zen = named(s, 'Pontifex Zenestra, Matriarch of the Great Wheel (Scourge of Aqshy)');
    const hw = profileOf(scenario, h).weapons[0]!;
    getAbility(FORGEFIRE_ID)!.resolve!({ ctx: ctxOf(s), unit: rl, target: h, roll: 6 });
    expect(usedWeapon(scenario, s, h, hw).rend).toBe(hw.rend + 1);
    const sw = profileOf(scenario, sh).weapons.find((w) => w.kind === 'melee')!;
    getAbility(SIGMARS_BLESSING_ID)!.resolve!({ ctx: ctxOf(s), unit: zen, target: sh, roll: 10 });
    expect(usedWeapon(scenario, s, sh, sw).abilities).toContainEqual({
      t: 'chargeDamage',
      value: 1,
    });
    expect(unitGrants(scenario, s, sh).ward).toBeUndefined();
    sh.charged = true;
    expect(unitGrants(scenario, s, sh).ward).toBe(5);
  });

  it('Ancestral Grudgebearer: +1 to wound for Duardin combat attacks against the picked unit', () => {
    const { fresh, named, ctxOf, mods } = setup(DUARDIN_LIST);
    const s = fresh();
    // Asked at the start of the battle; the default answer picks the costliest enemy unit.
    const eff = (s.effects ?? []).find((e) => e.id === ANCESTRAL_GRUDGEBEARER_ID)!;
    expect(eff).toBeDefined();
    const enemy = s.units[eff.targetUnit]!;
    s.stack = [];
    EXT.startOfGame!(ctxOf(s), 0);
    expect(s.stack.some((f) => f.t === 'packChoice' && f.key === 'cosGrudge')).toBe(false);
    const h = named(s, 'Hammerers');
    const sh = named(s, 'Freeguild Steelhelms');
    expect(mods(s, h, enemy, 'fight', 'Ancestral Grudgebearer')).toHaveLength(1);
    expect(mods(s, sh, enemy, 'fight', 'Ancestral Grudgebearer')).toHaveLength(0);
    expect(s.players[0].usedOncePerBattle).toContain(ANCESTRAL_GRUDGEBEARER_ID);
  });
});

function gapForPair(
  scenario: Parameters<typeof modelFootprint>[0],
  a: UnitState,
  b: UnitState,
): number {
  const r = (u: UnitState) => footprintOuterRadius(modelFootprint(scenario, u, 0));
  return r(a) + r(b) + 0.5;
}
