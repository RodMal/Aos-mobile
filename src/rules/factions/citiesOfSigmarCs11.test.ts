import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, type ArmyList } from '../../data/lists.js';
import {
  critOnOf,
  getAbility,
  strikeOrder,
  unitGrants,
  weaponAgainst,
} from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { hasKeyword, modelFootprint, profileOf, unitFootprints } from '../../engine/query.js';
import { footprintGap } from '../../geom/geometry.js';
import { footprintOuterRadius } from '../../geom/index.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, UnitState } from '../../engine/types.js';
import { attackModifiers } from '../core/modifiers.js';
import { inflictMortalDamage } from '../../engine/damage.js';
import { effectHidesUnit } from '../../engine/abilities/effects.js';
import { usedWeapon } from '../../engine/combat.js';
import { remainingPowerLevel, setUpManifestation } from '../../engine/abilities/magic.js';
import { eligibleFighters } from '../../engine/eligibility.js';
import { chargeRestriction } from '../../engine/relocate.js';
import { reserveDeployDef } from '../../engine/reserve.js';
import { nearPointPlacement, nearTargetPlacement } from '../../ai/replacement.js';

import { eligibleUnbinders } from '../../engine/abilities/magic.js';
import { npcDeployPlacement } from '../../engine/deployment.js';
import type { Action } from '../../engine/types.js';
import { chooseAction } from '../../ai/baseline.js';
import {
  CITIES_OF_SIGMAR_EXTENSION as EXT,
  DEATHLY_CANDLELIGHT_ID,
  FLAMEWOOD_STAKES_ID,
  HUNT_WITH_CONVICTION_ID,
  OMINOUS_PRESENCE_ID,
  PROWLING_ASH_PANTHER_ID,
  RELENTLESS_HUNTERS_ID,
  RUN_DOWN_THE_FOE_ID,
  SCYTHED_RUNNERS_ID,
  UNDER_ORDERS_ID,
  INTO_THEM_ID,
  STORM_OF_STEEL_ID,
  FOR_SIGMAR_ID,
  SPHERE_CELESTIAL_ID,
  ALL_ABOARD_ID,
  HAULED_TO_WAR_ID,
  REALMSPHERE_ID,
  SALLY_FORTH_ID,
  SWIFT_SHOTS_ID,
  RUNES_OF_SPELLBREAKING_ID,
  VESSEL_OF_SIGMAR_ID,
  COMBAT_TACTICIAN_ID,
  HIDDEN_AGENTS_ID,
  EXPERT_PATHFINDERS_ID,
  FURY_OF_THE_FAITHFUL_ID,
  FOUR_CORNERS_ID,
  LANTERN_ID,
  SIGMARS_BLESSING_ID,
  nearCorner,
  underOrders,
  WEAPONS_OF_BANISHMENT_ID,
  cs10aCombatOptions,
  markOf,
} from './citiesOfSigmar.js';

const LIST: ArmyList = {
  id: 'cos-cs11-test',
  title: 'CS11 test',
  faction: 'cities-of-sigmar',
  formation: 'Zealous Hordes',
  spellLore: 'Spells of the Collegiate Arcane',
  prayerLore: 'Scriptures of Sigmar',
  manifestationLore: 'Forbidden Power',
  tacticCards: ['Burning for Vengeance', 'Blazing Onslaught'],
  units: [
    { name: 'Freeguild Cavalier-Marshal', regiment: 0, general: true },
    { name: 'Freeguild Cavaliers', regiment: 0 },
    { name: 'Freeguild Cavaliers', regiment: 0 },
    { name: 'Drakespawn Chariot', regiment: 0 },
    { name: 'Amethyst Knellmage', regiment: 1 },
    { name: 'Callis and Toll', regiment: 1 },
    { name: "Toll's Companions", regiment: 1 },
    { name: 'Galen and Doralia ven Denst', regiment: 1 },
    { name: "Hexbane's Hunters", regiment: 1 },
    { name: 'Jorvan Kreel, Heir of the Kraken', regiment: 1 },
  ],
};

const DEVOTED_LIST: ArmyList = {
  ...LIST,
  id: 'cos-cs11b-test',
  units: [
    { name: 'Pontifex Zenestra, Matriarch of the Great Wheel', regiment: 0, general: true },
    { name: 'Flagellants', regiment: 0 },
    { name: 'Runelord', regiment: 0 },
  ],
};

const TAHLIA_LIST: ArmyList = {
  ...LIST,
  id: 'cos-cs11c-test',
  units: [
    { name: 'Tahlia Vedra, Lioness of the Parch', regiment: 0, general: true },
    { name: 'Freeguild Steelhelms', regiment: 0 },
  ],
};

const SCOUT_LIST: ArmyList = {
  ...LIST,
  id: 'cos-cs11e-test',
  units: [
    { name: 'Freeguild Cavalier-Marshal', regiment: 0, general: true },
    { name: 'Wildercorps Hunters', regiment: 0 },
    { name: 'Freeguild Steelhelms', regiment: 0 },
    { name: 'Freeguild Fusiliers', regiment: 0 },
    { name: 'Freeguild Steelhelms', regiment: 0 },
  ],
};

const DAWNER_LIST: ArmyList = {
  ...LIST,
  id: 'cos-cs11f-test',
  factionTerrain: "Dawner's Triumph",
  units: [
    { name: 'Freeguild Cavalier-Marshal', regiment: 0, general: true },
    { name: 'Flagellants', regiment: 0 },
  ],
};

const ZONN_LIST: ArmyList = {
  ...LIST,
  id: 'cos-cs11g-test',
  units: [
    { name: 'Erasmus Zonn, the Enlightened One', regiment: 0, general: true },
    { name: 'Freeguild Steelhelms', regiment: 0 },
  ],
};

const AQSHY_LIST: ArmyList = {
  ...LIST,
  id: 'cos-cs11h-test',
  units: [
    {
      name: 'Pontifex Zenestra, Matriarch of the Great Wheel (Scourge of Aqshy)',
      regiment: 0,
      general: true,
    },
    { name: 'Flagellants', regiment: 0 },
  ],
};

const FOLLOW_LIST: ArmyList = {
  ...LIST,
  id: 'cos-cs11i-test',
  units: [
    { name: 'Warden King', regiment: 0, general: true },
    { name: 'Ironbreakers', regiment: 0 },
    { name: 'Longbeards', regiment: 0 },
    { name: 'Black Ark Fleetmaster', regiment: 1 },
    { name: 'Black Ark Corsairs', regiment: 1 },
    { name: 'Freeguild Marshal and Relic Envoy', regiment: 2 },
    { name: 'Freeguild Steelhelms', regiment: 2 },
  ],
};

const CAV_LIST: ArmyList = {
  ...LIST,
  id: 'cos-cs11k-test',
  units: [
    { name: 'Freeguild Cavalier-Marshal', regiment: 0, general: true },
    { name: 'Freeguild Cavaliers', regiment: 0 },
  ],
};

const KREEL_LIST: ArmyList = {
  ...LIST,
  id: 'cos-cs11n-test',
  units: [
    { name: 'Jorvan Kreel, Heir of the Kraken', regiment: 0, general: true },
    { name: 'Freeguild Steelhelms', regiment: 0 },
  ],
};

const SPHERE_LIST: ArmyList = {
  ...LIST,
  id: 'cos-cs11s-test',
  units: [
    {
      name: 'Amethyst Knellmage',
      regiment: 0,
      general: true,
      enhancements: ['The Sphere Celestial'],
    },
    { name: 'Freeguild Steelhelms', regiment: 0 },
  ],
};

const FORT_LIST: ArmyList = {
  ...LIST,
  id: 'cos-cs11t-test',
  units: [
    { name: 'Freeguild Marshal and Relic Envoy', regiment: 0, general: true },
    { name: 'Conqueror Cogfort', regiment: 0 },
    { name: 'Freeguild Steelhelms', regiment: 0 },
    { name: 'Freeguild Steelhelms', regiment: 0 },
  ],
};

const armyUsedIds = (s: GameState) => s.players[0].usedOncePerTurn ?? [];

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
  return {
    scenario,
    engine,
    fresh,
    ctxOf,
    named,
    foes,
    fight,
    gapFor,
    order,
    mods,
    use,
    optionIds,
  };
}

describe('Cities of Sigmar named heroes (CS11a)', () => {
  it('Ominous Presence and Deathly Candlelight: 18" range, and no commands for the target', () => {
    const { fresh, named, foes, use, optionIds, scenario, ctxOf } = setup();
    const s = fresh();
    const km = named(s, 'Amethyst Knellmage');
    const enemy = foes(s)[0]!;
    keepOnly(s, [km.id, enemy.id]);
    placeUnit(scenario, s, km.id, 20, 20);
    placeUnit(scenario, s, enemy.id, 20, 35);
    const spell = getAbility(DEATHLY_CANDLELIGHT_ID)!;
    const ok = () => spell.target!.filter!(scenario, s, km, enemy);
    expect(ok()).toBe(false);
    s.phase = 'hero';
    expect(optionIds(s, km)).toContain(OMINOUS_PRESENCE_ID);
    // Roll until it passes: the effect is laid only on a 3+.
    let tries = 0;
    while (!s.effects?.some((e) => e.id === OMINOUS_PRESENCE_ID) && tries++ < 20) {
      s.players[0].usedOncePerTurn = [];
      use(s, km, OMINOUS_PRESENCE_ID);
    }
    expect(ok()).toBe(true);
    const ctx = ctxOf(s);
    spell.resolve!({ ctx, unit: km, target: enemy, roll: 8 } as never);
    expect(unitGrants(scenario, s, enemy).cannotUseCommands).toBe(true);
  });

  it('Relentless Hunters and Right Tools: the mark takes double melee Damage', () => {
    const { fresh, named, foes, mods, scenario } = setup();
    const s = fresh();
    const ct = named(s, 'Callis and Toll');
    const mark = markOf(s, 0);
    expect(mark).toBeDefined();
    expect(profileOf(scenario, mark!).keywords).toContain('HERO');
    const melee = profileOf(scenario, ct).weapons.find((w) => w.kind === 'melee')!;
    expect(mods(s, ct, mark!, 'fight', 'Right Tools for the Job')).toEqual([
      { stat: 'damage', value: melee.damage.plus, source: 'Right Tools for the Job' },
    ]);
    const other = foes(s).find((f) => f.id !== mark!.id)!;
    expect(mods(s, ct, other, 'fight', 'Right Tools for the Job')).toHaveLength(0);
    expect(getAbility(RELENTLESS_HUNTERS_ID)).toBeDefined();
  });

  it("Saviours of Cinderfall: ward 5+ for Callis and Toll and Toll's Companions together", () => {
    const { fresh, named, scenario } = setup();
    const s = fresh();
    const ct = named(s, 'Callis and Toll');
    const comp = named(s, "Toll's Companions");
    placeUnit(scenario, s, ct.id, 20, 20);
    placeUnit(scenario, s, comp.id, 50, 40);
    expect(unitGrants(scenario, s, comp).ward).toBeUndefined();
    const m = ct.models.find((x) => x.alive)!;
    placeUnit(scenario, s, comp.id, m.x + 2.2, m.y);
    expect(unitGrants(scenario, s, comp).ward).toBe(5);
    expect(unitGrants(scenario, s, ct).ward).toBe(5);
  });

  it('Guardian and Mentor: ward 5+ while both Galen and Doralia live', () => {
    const { fresh, named, scenario } = setup();
    const s = fresh();
    const gd = named(s, 'Galen and Doralia ven Denst');
    expect(unitGrants(scenario, s, gd).ward).toBe(5);
    gd.models[1]!.alive = false;
    expect(unitGrants(scenario, s, gd).ward).toBeUndefined();
  });

  it('Weapons of Banishment: +1 Damage in combat against Wizards and Priests', () => {
    const { fresh, named, foes, order, use, mods, optionIds, scenario } = setup();
    const s = fresh();
    const gd = named(s, 'Galen and Doralia ven Denst');
    const wiz = foes(s).find((f) =>
      profileOf(scenario, f).keywords.some((k) => k.startsWith('WIZARD')),
    )!;
    const plain = foes(s).find(
      (f) => !profileOf(scenario, f).keywords.some((k) => k.startsWith('WIZARD') || k === 'PRIEST'),
    )!;
    s.phase = 'hero';
    expect(optionIds(s, gd)).not.toContain(WEAPONS_OF_BANISHMENT_ID);
    order(s, gd);
    expect(optionIds(s, gd)).toContain(WEAPONS_OF_BANISHMENT_ID);
    use(s, gd, WEAPONS_OF_BANISHMENT_ID, { target: gd.id });
    expect(mods(s, gd, wiz, 'fight', 'Weapons of Banishment')).toEqual([
      { stat: 'damage', value: 1, source: 'Weapons of Banishment' },
    ]);
    expect(mods(s, gd, plain, 'fight', 'Weapons of Banishment')).toHaveLength(0);
  });

  it('Hunt with Conviction: +1 Damage against the unit picked at the start', () => {
    const { fresh, named, foes, mods } = setup();
    const s = fresh();
    const hx = named(s, "Hexbane's Hunters");
    const eff = s.effects?.find((e) => e.id === HUNT_WITH_CONVICTION_ID);
    expect(eff).toBeDefined();
    const hunted = s.units[eff!.targetUnit]!;
    expect(mods(s, hx, hunted, 'fight', 'Hunt with Conviction')).toEqual([
      { stat: 'damage', value: 1, source: 'Hunt with Conviction' },
    ]);
    const other = foes(s).find((f) => f.id !== hunted.id)!;
    expect(mods(s, hx, other, 'fight', 'Hunt with Conviction')).toHaveLength(0);
  });

  it('Flamewood Stakes: mortal damage at the end of the turn to an enemy in combat', () => {
    const { fresh, named, foes, fight, ctxOf } = setup();
    const s = fresh();
    const hx = named(s, "Hexbane's Hunters");
    const enemy = foes(s)[0]!;
    fight(s, hx, enemy);
    const before = JSON.stringify(enemy.models);
    let changed = false;
    for (let seed = 1; seed < 10 && !changed; seed++) {
      const t = fresh(seed);
      const h = named(t, "Hexbane's Hunters");
      const e = t.units[enemy.id]!;
      fight(t, h, e);
      const b = JSON.stringify(e.models) + (e.damage ?? 0);
      EXT.turnEndChoices!(ctxOf(t), 0);
      changed = JSON.stringify(e.models) + (e.damage ?? 0) !== b;
    }
    expect(before).toBeTruthy();
    expect(changed).toBe(true);
    expect(getAbility(FLAMEWOOD_STAKES_ID)).toBeDefined();
  });

  it('Prowling Ash Panther and Harrying Attacks: the enemy Thexa watches cannot score crits', () => {
    const { fresh, named, foes, fight, ctxOf, scenario } = setup();
    const s = fresh();
    const jk = named(s, 'Jorvan Kreel, Heir of the Kraken');
    const enemy = foes(s)[0]!;
    fight(s, jk, enemy);
    const opts = cs10aCombatOptions(scenario, s, jk).filter(
      (o) => o.abilityId === PROWLING_ASH_PANTHER_ID,
    );
    expect(opts.length).toBeGreaterThan(0);
    EXT.useAbility!(ctxOf(s), {
      t: 'ability',
      unit: jk.id,
      abilityId: PROWLING_ASH_PANTHER_ID,
      target: enemy.id,
    });
    const w = profileOf(scenario, enemy).weapons[0]!;
    expect(critOnOf(scenario, s, { attacker: enemy, target: jk, weapon: w, mode: 'fight' })).toBe(
      7,
    );
  });

  it('Scythed Runners: after charging, D3 mortal damage to an enemy within 1"', () => {
    const { fresh, named, foes, fight, optionIds } = setup();
    const s = fresh();
    const dc = named(s, 'Drakespawn Chariot');
    fight(s, dc, foes(s)[0]!);
    s.phase = 'charge';
    expect(optionIds(s, dc)).not.toContain(SCYTHED_RUNNERS_ID);
    dc.charged = true;
    expect(optionIds(s, dc)).toContain(SCYTHED_RUNNERS_ID);
  });

  it('Run Down the Foe: offered only once the Cavalier-Marshal has charged; piles in, then D3', () => {
    const { fresh, named, foes, fight, optionIds, use, ctxOf } = setup();
    const s = fresh();
    const cm = named(s, 'Freeguild Cavalier-Marshal');
    const enemy = foes(s)[0]!;
    fight(s, cm, enemy);
    s.phase = 'charge';
    expect(optionIds(s, cm)).not.toContain(RUN_DOWN_THE_FOE_ID);
    cm.charged = true;
    expect(optionIds(s, cm)).toContain(RUN_DOWN_THE_FOE_ID);
    const ctx = use(s, cm, RUN_DOWN_THE_FOE_ID);
    const top = s.stack[s.stack.length - 1];
    expect(top?.t === 'place' && top.reason === 'pileIn' && top.unit === cm.id).toBe(true);
    EXT.afterAction!(ctx, 0);
    expect(ctx.events.some((e) => e.t === 'roll' && /Run Down the Foe/.test(e.label))).toBe(false);
    s.stack.pop();
    const after = ctxOf(s);
    EXT.afterAction!(after, 0);
    expect(after.events.some((e) => e.t === 'roll' && /Run Down the Foe/.test(e.label))).toBe(true);
  });
});

describe('Cities of Sigmar Runelord and Pontifex Zenestra (CS11b)', () => {
  it('Runes of Spellbreaking: the Runelord can unbind as if it were a Wizard (1)', () => {
    const { fresh, named, foes, scenario } = setup(DEVOTED_LIST);
    const s = fresh();
    const rl = named(s, 'Runelord');
    const caster = foes(s).find((f) => (profileOf(scenario, f).wizard ?? 0) > 0)!;
    keepOnly(s, [rl.id, caster.id]);
    placeUnit(scenario, s, rl.id, 20, 20);
    placeUnit(scenario, s, caster.id, 20, 40);
    expect(getAbility(RUNES_OF_SPELLBREAKING_ID)?.unbindsAsWizard).toBe(true);
    expect(eligibleUnbinders(scenario, s, caster).map((u) => u.id)).toContain(rl.id);
    rl.castsUsed = 1;
    expect(eligibleUnbinders(scenario, s, caster).map((u) => u.id)).not.toContain(rl.id);
  });

  it('The Great Wheel Turns: slain Flagellants hit back with zealotry rolls', () => {
    const { fresh, named, foes, ctxOf, scenario } = setup(DEVOTED_LIST);
    let hurt = false;
    for (let seed = 1; seed < 8 && !hurt; seed++) {
      const s = fresh(seed);
      const zen = named(s, 'Pontifex Zenestra, Matriarch of the Great Wheel');
      const fl = named(s, 'Flagellants');
      const enemy = foes(s)[0]!;
      keepOnly(s, [zen.id, fl.id, enemy.id]);
      placeUnit(scenario, s, fl.id, 20, 20);
      placeUnit(scenario, s, zen.id, 20, 26);
      placeUnit(scenario, s, enemy.id, 40, 40);
      const before = JSON.stringify(enemy.models) + (enemy.damage ?? 0);
      const events: GameEvent[] = [
        {
          t: 'attacks',
          attacker: enemy.id,
          target: fl.id,
          weapon: 'x',
          mode: 'fight',
          attacks: 10,
          hits: 6,
          crits: 0,
          wounds: 6,
          unsaved: 6,
          mortal: 0,
          damage: 6,
          warded: 0,
          dice: [],
        } as never,
        { t: 'damage', unit: fl.id, amount: 6, slain: 6, destroyed: false, source: 'x' },
      ];
      EXT.afterAction!(ctxOf(s, events), 0);
      hurt = JSON.stringify(enemy.models) + (enemy.damage ?? 0) !== before;
    }
    expect(hurt).toBe(true);
  });

  it('Vessel of Sigmar: asks for one effect, or two on 10+; Sanctified Ground makes chargers strike last', () => {
    const { fresh, named, foes, ctxOf, scenario } = setup(DEVOTED_LIST);
    const s = fresh();
    const zen = named(s, 'Pontifex Zenestra, Matriarch of the Great Wheel');
    const enemy = foes(s)[0]!;
    keepOnly(s, [zen.id, enemy.id]);
    placeUnit(scenario, s, zen.id, 20, 20);
    placeUnit(scenario, s, enemy.id, 20, 27);
    const ctx = ctxOf(s);
    getAbility(VESSEL_OF_SIGMAR_ID)!.resolve!({ ctx, unit: zen, roll: 11 } as never);
    const frame = s.stack.at(-1) as unknown as { key: string; max: number; player: 0 };
    expect(frame.max).toBe(2);
    EXT.onChoice!(ctx, frame as never, ['sanctified']);
    EXT.afterAction!(
      ctxOf(s, [{ t: 'chargeRoll', unit: enemy.id, dice: [4, 4], success: true }]),
      0,
    );
    expect(strikeOrder(scenario, s, enemy)).toBe('strikeLast');
  });
});

describe('Cities of Sigmar Combat Tactician (CS11c)', () => {
  it('in the enemy hero phase, a Sigmarite Infantry unit moves and is under orders', () => {
    const { fresh, named, foes, ctxOf, scenario, engine } = setup(TAHLIA_LIST);
    const s = fresh();
    const tv = named(s, 'Tahlia Vedra, Lioness of the Parch');
    const sh = named(s, 'Freeguild Steelhelms');
    keepOnly(s, [tv.id, sh.id, foes(s)[0]!.id]);
    placeUnit(scenario, s, tv.id, 20, 20);
    placeUnit(scenario, s, sh.id, 28, 20);
    placeUnit(scenario, s, foes(s)[0]!.id, 40, 50);
    s.phase = 'hero';
    s.active = 1;
    const ctx = ctxOf(s);
    EXT.startOfPhase!(ctx, 0);
    const frame = s.stack.at(-1) as unknown as { key: string; options: { id: string }[] };
    expect(frame.options.map((o) => o.id)).toEqual([sh.id, 'none']);
    s.stack.pop();
    EXT.onChoice!(ctx, frame as never, [sh.id]);
    expect(underOrders(s, sh)).toBe(true);
    const top = s.stack.at(-1)!;
    expect(top.t === 'place' && top.unit === sh.id && top.reason === 'normal').toBe(true);
    expect(engine.decision(s)).toMatchObject({ kind: 'place', unit: sh.id });
    expect(getAbility(COMBAT_TACTICIAN_ID)).toBeDefined();
  });
});

describe("Cities of Sigmar Toll's Companions in the shadows (CS11d)", () => {
  it('Hidden Agents takes Callis and Toll into the shadows; Emerge sets both up again', () => {
    const { scenario, engine, named, ctxOf } = setup();
    let s = engine.newGame(3, { deploy: true });
    let offered = false;
    for (let i = 0; i < 200; i++) {
      const d = engine.decision(s);
      if (!d || d.kind !== 'place' || d.reason !== 'deploy') break;
      const unit = s.units[d.unit]!;
      let action: Action;
      if (unit.name === "Toll's Companions") {
        expect(d).toMatchObject({ canAmbush: true, ambushAbilityId: HIDDEN_AGENTS_ID });
        offered = true;
        action = { t: 'ability', unit: d.unit, abilityId: HIDDEN_AGENTS_ID };
      } else {
        action = { t: 'place', placement: npcDeployPlacement(scenario, s, unit)! };
      }
      s = engine.apply(s, action).state;
    }
    expect(offered).toBe(true);
    const comp = named(s, "Toll's Companions");
    const ct = named(s, 'Callis and Toll');
    expect(comp).toMatchObject({ status: 'reserve', inAmbush: true });
    expect(ct).toMatchObject({ status: 'reserve', inAmbush: true });

    const t = editable(s);
    t.stack = [];
    t.phase = 'movement';
    t.active = 0;
    t.round = 2;
    const ctx = ctxOf(t);
    EXT.startOfPhase!(ctx, 0);
    const frame = t.stack.pop() as unknown as { key: string; defaults: string[] };
    expect(frame.defaults).toEqual(['yes']);
    EXT.onChoice!(ctx, frame as never, ['yes']);
    const top = t.stack.at(-1)!;
    const under = t.stack.at(-2)!;
    expect(top.t === 'place' && top.unit === named(t, "Toll's Companions").id).toBe(true);
    expect(under.t === 'place' && under.relocate?.kind === 'emerge').toBe(true);
  });
});

describe('Cities of Sigmar Emerge from the Shadows near the mark (CS11w)', () => {
  it('Toll\'s Companions may be set up more than 6" from the mark, other enemies stay 9" away', () => {
    const { fresh, named, foes, ctxOf, scenario, engine } = setup();
    const s = fresh();
    const comp = named(s, "Toll's Companions");
    const ct = named(s, 'Callis and Toll');
    const mark = markOf(s, 0)!;
    const other = foes(s).find((f) => f.id !== mark.id)!;
    keepOnly(s, [comp.id, ct.id, mark.id, other.id]);
    placeUnit(scenario, s, mark.id, 30, 30);
    placeUnit(scenario, s, other.id, 30, 58);
    for (const u of [comp, ct]) {
      const live = s.units[u.id]!;
      live.status = 'reserve';
      live.inAmbush = true;
    }
    s.phase = 'movement';
    s.round = 2;
    const ctx = ctxOf(s);
    EXT.onChoice!(ctx, { key: 'cosEmerge', data: { unit: comp.id } } as never, ['yes']);
    const top = s.stack.at(-1)!;
    expect(top.t === 'place' && top.nearerGap).toEqual({ unit: mark.id, gap: 6 });
    const placement = nearTargetPlacement(engine, s, s.units[comp.id]!, s.units[mark.id]!, 12)!;
    expect(placement).not.toBeNull();
    const gap = Math.min(
      ...placement.models.flatMap((m) =>
        unitFootprints(scenario, s.units[mark.id]!).map((efp) =>
          footprintGap(modelFootprint(scenario, s.units[comp.id]!, m.i, m), efp),
        ),
      ),
    );
    expect(gap).toBeGreaterThan(6);
    expect(gap).toBeLessThan(9);
    expect(engine.checkPlacement(s, placement)).toEqual([]);
    if (top.t === 'place') delete top.nearerGap;
    expect(engine.checkPlacement(s, placement).map((v) => v.code)).toContain('ENEMY_COMBAT_RANGE');
  });
});

describe('Cities of Sigmar Wildercorps scouts (CS11e)', () => {
  it('Expert Pathfinders takes the Hunters and up to two others; Prepared Arrival sets them up', () => {
    const { scenario, engine, ctxOf } = setup(SCOUT_LIST);
    let s = engine.newGame(3, { deploy: true });
    const joined: string[] = [];
    let huntersDone = false;
    for (let i = 0; i < 200; i++) {
      const d = engine.decision(s);
      if (!d || d.kind !== 'place' || d.reason !== 'deploy') break;
      const unit = s.units[d.unit]!;
      let action: Action;
      if (unit.owner === 0 && unit.name === 'Wildercorps Hunters') {
        expect(d).toMatchObject({ canAmbush: true, ambushAbilityId: EXPERT_PATHFINDERS_ID });
        action = { t: 'ability', unit: d.unit, abilityId: EXPERT_PATHFINDERS_ID };
        huntersDone = true;
      } else if (
        unit.owner === 0 &&
        huntersDone &&
        'canAmbush' in d &&
        d.canAmbush &&
        d.ambushAbilityId === EXPERT_PATHFINDERS_ID
      ) {
        joined.push(unit.name);
        action = { t: 'ability', unit: d.unit, abilityId: EXPERT_PATHFINDERS_ID };
      } else {
        action = { t: 'place', placement: npcDeployPlacement(scenario, s, unit)! };
      }
      s = engine.apply(s, action).state;
    }
    expect(huntersDone).toBe(true);
    expect(joined.length).toBe(2);
    const scouting = Object.values(s.units).filter((u) => u.owner === 0 && u.status === 'reserve');
    expect(scouting.length).toBe(3);

    const t = editable(s);
    t.stack = [];
    t.phase = 'movement';
    t.active = 0;
    t.round = 2;
    const ctx = ctxOf(t);
    EXT.startOfPhase!(ctx, 0);
    const frame = t.stack.pop() as unknown as { key: string; defaults: string[] };
    expect(frame.key).toBe('cosPreparedArrival');
    expect(frame.defaults).toEqual(['yes']);
    EXT.onChoice!(ctx, frame as never, ['yes']);
    const kinds = t.stack.map((f) => (f.t === 'place' ? f.relocate?.kind : undefined));
    expect(kinds).toEqual(['emerge', 'emerge', 'edge']);
    let u: GameState = t;
    for (let i = 0; i < 3; i++) u = engine.apply(u, chooseAction(engine, u)).state;
    expect(Object.values(u.units).filter((x) => x.owner === 0 && x.status === 'reserve')).toEqual(
      [],
    );
  });
});

describe("Cities of Sigmar Dawner's Triumph (CS11f)", () => {
  it('Fury of the Faithful gives Cities infantry Crit (Auto-wound) against its target', () => {
    const { scenario, fresh, named, foes, ctxOf, gapFor } = setup(DAWNER_LIST);
    const s = fresh();
    const wagon = Object.values(s.units).find(
      (u) => u.owner === 0 && profileOf(scenario, u).isFactionTerrain,
    )!;
    const flag = named(s, 'Flagellants');
    const enemy = foes(s)[0]!;
    keepOnly(s, [wagon.id, flag.id, enemy.id]);
    placeUnit(scenario, s, wagon.id, 20, 20);
    placeUnit(scenario, s, enemy.id, 20, 20 + gapFor(wagon, enemy));
    placeUnit(scenario, s, flag.id, 30, 20);
    s.phase = 'combat';
    const opts = cs10aCombatOptions(scenario, s, wagon).filter(
      (o) => o.abilityId === FURY_OF_THE_FAITHFUL_ID,
    );
    expect(opts[0]?.targets).toContain(enemy.id);
    EXT.useAbility!(ctxOf(s), {
      t: 'ability',
      unit: wagon.id,
      abilityId: FURY_OF_THE_FAITHFUL_ID,
      target: enemy.id,
    });
    const w = profileOf(scenario, flag).weapons.find((x) => x.kind === 'melee')!;
    const used = weaponAgainst(scenario, s, {
      attacker: flag,
      target: enemy,
      weapon: w,
      mode: 'fight',
    });
    expect(used.abilities.some((a) => a.t === 'critAutoWound')).toBe(true);
    const ew = profileOf(scenario, enemy).weapons.find((x) => x.kind === 'melee')!;
    const theirs = weaponAgainst(scenario, s, {
      attacker: enemy,
      target: flag,
      weapon: ew,
      mode: 'fight',
    });
    expect(theirs).toBe(ew);
  });
});

describe('Cities of Sigmar Erasmus Zonn (CS11g)', () => {
  it('The Four Corners of the Realms sets him up again by a corner', () => {
    const { scenario, engine, fresh, named, ctxOf } = setup(ZONN_LIST);
    const s = fresh();
    const zonn = named(s, 'Erasmus Zonn, the Enlightened One');
    placeUnit(scenario, s, zonn.id, 30, 22);
    expect(nearCorner(scenario, s.units[zonn.id]!)).toBe(false);
    s.phase = 'hero';
    getAbility(FOUR_CORNERS_ID)!.resolve!({ ctx: ctxOf(s), unit: zonn, roll: 8 } as never);
    const u = engine.apply(s, chooseAction(engine, s)).state;
    expect(nearCorner(scenario, u.units[zonn.id]!)).toBe(true);
  });
});

describe('Cities of Sigmar Unquenchable Faith (CS11h)', () => {
  it('Zenestra blesses the Flagellants for the rest of the battle as she falls', () => {
    const { scenario, fresh, named, ctxOf } = setup(AQSHY_LIST);
    const s = fresh();
    const z = named(s, 'Pontifex Zenestra, Matriarch of the Great Wheel (Scourge of Aqshy)');
    const flag = named(s, 'Flagellants');
    keepOnly(s, [z.id, flag.id]);
    placeUnit(scenario, s, z.id, 20, 20);
    placeUnit(scenario, s, flag.id, 24, 20);
    const ctx = ctxOf(s);
    inflictMortalDamage(ctx, s.units[z.id]!, 50, 'test', { immediate: true });
    expect(s.units[z.id]!.status).toBe('destroyed');
    EXT.afterAction!(ctx, 0);
    const eff = (s.effects ?? []).find((e) => e.id === SIGMARS_BLESSING_ID);
    expect(eff).toMatchObject({ targetUnit: flag.id, expires: 'battle', data: { high: true } });
  });
});

describe('Cities of Sigmar Lantern of All-Knowledge (CS11g)', () => {
  it('works only by a corner, and gives each of its three effects', () => {
    const { scenario, fresh, named, foes, use, optionIds } = setup(ZONN_LIST);
    const s = fresh();
    const zonn = named(s, 'Erasmus Zonn, the Enlightened One');
    const helms = named(s, 'Freeguild Steelhelms');
    const enemy = foes(s)[0]!;
    keepOnly(s, [zonn.id, helms.id, enemy.id]);
    s.phase = 'hero';
    placeUnit(scenario, s, zonn.id, 30, 22);
    expect(optionIds(s, s.units[zonn.id]!)).not.toContain(LANTERN_ID);
    placeUnit(scenario, s, zonn.id, 5, 4);
    placeUnit(scenario, s, helms.id, 5, 7);
    placeUnit(scenario, s, enemy.id, 30, 30);
    expect(optionIds(s, s.units[zonn.id]!)).toContain(LANTERN_ID);

    const before = remainingPowerLevel(scenario, s.units[zonn.id]!);
    const lambent = use(editable(s), zonn, LANTERN_ID, { target: zonn.id, choice: 'lambent' });
    expect(remainingPowerLevel(scenario, lambent.s.units[zonn.id]!)).toBe(before + 1);

    const prism = use(editable(s), zonn, LANTERN_ID, { target: zonn.id, choice: 'prismatic' });
    const rod = profileOf(scenario, zonn).weapons.find((w) => /rod of radiance/i.test(w.name))!;
    const used = usedWeapon(scenario, prism.s, prism.s.units[zonn.id]!, rod);
    expect(used.attacks.plus).toBe(rod.attacks.plus + 3);
    expect(used.damage).toEqual({ n: 0, sides: 0, plus: 3 });

    const sear = use(editable(s), zonn, LANTERN_ID, { target: zonn.id, choice: 'searing' });
    const t = sear.s;
    expect(effectHidesUnit(scenario, t, t.units[enemy.id]!, t.units[helms.id]!)).toBe(true);
    placeUnit(scenario, t, enemy.id, 5, 14);
    expect(effectHidesUnit(scenario, t, t.units[enemy.id]!, t.units[helms.id]!)).toBe(false);
  });
});

describe('Cities of Sigmar fighting straight after another unit (CS11i)', () => {
  const fightEvent = (attacker: UnitState, target: UnitState): GameEvent =>
    ({
      t: 'attacks',
      attacker: attacker.id,
      target: target.id,
      weapon: 'w',
      mode: 'fight',
      attacks: 1,
      hits: 0,
      crits: 0,
      wounds: 0,
      unsaved: 0,
      mortal: 0,
      damage: 0,
      dice: { hit: [], wound: [], save: [] },
    }) as unknown as GameEvent;

  it('Fearless Leader: a Duardin unit in combat range fights next, then loses Strike-first', () => {
    const { scenario, fresh, named, foes, ctxOf, gapFor } = setup(FOLLOW_LIST);
    const s = fresh();
    const king = named(s, 'Warden King');
    const iron = named(s, 'Ironbreakers');
    const enemy = foes(s)[0]!;
    keepOnly(s, [king.id, iron.id, enemy.id]);
    placeUnit(scenario, s, enemy.id, 20, 20);
    placeUnit(scenario, s, king.id, 20 - gapFor(king, enemy), 20);
    placeUnit(scenario, s, iron.id, 20 + gapFor(iron, enemy), 20);
    s.phase = 'combat';
    s.units[king.id]!.fought = true;
    EXT.afterAction!(ctxOf(s, [fightEvent(king, enemy)]), 0);
    expect(eligibleFighters(scenario, s, 0).map((u) => u.id)).toEqual([iron.id]);
    expect(eligibleFighters(scenario, s, 1)).toEqual([]);
    s.units[iron.id]!.fought = true;
    EXT.afterAction!(ctxOf(s, [fightEvent(iron, enemy)]), 0);
    expect(s.effects?.some((e) => e.targetUnit === iron.id && e.name === 'Fearless Leader')).toBe(
      false,
    );
  });

  it("'At Them, You Curs!': the Corsairs fight next with 1 more attack", () => {
    const { scenario, fresh, named, foes, ctxOf, gapFor } = setup(FOLLOW_LIST);
    const s = fresh();
    const fm = named(s, 'Black Ark Fleetmaster');
    const cors = named(s, 'Black Ark Corsairs');
    const enemy = foes(s)[0]!;
    keepOnly(s, [fm.id, cors.id, enemy.id]);
    placeUnit(scenario, s, enemy.id, 20, 20);
    placeUnit(scenario, s, fm.id, 20 - gapFor(fm, enemy), 20);
    placeUnit(scenario, s, cors.id, 20 + gapFor(cors, enemy), 20);
    s.phase = 'combat';
    s.units[fm.id]!.fought = true;
    EXT.afterAction!(ctxOf(s, [fightEvent(fm, enemy)]), 0);
    expect(eligibleFighters(scenario, s, 0).map((u) => u.id)).toEqual([cors.id]);
    const w = profileOf(scenario, cors).weapons.find((x) => x.kind === 'melee')!;
    expect(usedWeapon(scenario, s, s.units[cors.id]!, w).attacks.plus).toBe(w.attacks.plus + 1);
  });

  it('Front-line Commander: once per battle, a unit fights next and then once more with Strike-last', () => {
    const { scenario, fresh, named, foes, ctxOf, gapFor, order } = setup(FOLLOW_LIST);
    const s = fresh();
    const marshal = named(s, 'Freeguild Marshal and Relic Envoy');
    const helms = named(s, 'Freeguild Steelhelms');
    const enemy = foes(s)[0]!;
    keepOnly(s, [marshal.id, helms.id, enemy.id]);
    placeUnit(scenario, s, enemy.id, 20, 20);
    placeUnit(scenario, s, marshal.id, 20 - gapFor(marshal, enemy), 20);
    placeUnit(scenario, s, helms.id, 20, 20 + gapFor(helms, enemy));
    s.phase = 'combat';
    s.units[marshal.id]!.fought = true;
    EXT.afterAction!(ctxOf(s, [fightEvent(marshal, enemy)]), 0);
    expect(s.effects?.some((e) => e.targetUnit === helms.id)).toBe(false);
    order(s, marshal);
    EXT.afterAction!(ctxOf(s, [fightEvent(marshal, enemy)]), 0);
    expect(eligibleFighters(scenario, s, 0).map((u) => u.id)).toEqual([helms.id]);
    s.units[helms.id]!.fought = true;
    EXT.afterAction!(ctxOf(s, [fightEvent(helms, enemy)]), 0);
    expect(s.units[helms.id]!.fought).toBe(false);
    expect(strikeOrder(scenario, s, s.units[helms.id]!)).toBe('strikeLast');
    s.units[helms.id]!.fought = true;
    EXT.afterAction!(ctxOf(s, [fightEvent(helms, enemy)]), 0);
    expect(s.units[helms.id]!.fought).toBe(true);
  });

  it('Into Them, You Dogs!: the inspirited target fights after the field officer, then the emboldened one', () => {
    const { scenario, fresh, named, foes, ctxOf, gapFor, order, use } = setup(FOLLOW_LIST);
    const s = fresh();
    const fm = named(s, 'Black Ark Fleetmaster');
    const iron = named(s, 'Ironbreakers');
    const helms = named(s, 'Freeguild Steelhelms');
    const enemy = foes(s)[0]!;
    keepOnly(s, [fm.id, iron.id, helms.id, enemy.id]);
    placeUnit(scenario, s, enemy.id, 20, 20);
    placeUnit(scenario, s, fm.id, 20 - gapFor(fm, enemy), 20);
    placeUnit(scenario, s, iron.id, 20 + gapFor(iron, enemy), 20);
    placeUnit(scenario, s, helms.id, 20, 20 + gapFor(helms, enemy));
    s.phase = 'combat';
    expect(
      EXT.startOfCombatOptions!(scenario, s, 0).some((o) => o.abilityId === INTO_THEM_ID),
    ).toBe(false);
    for (const u of [fm, iron, helms]) order(s, u);
    const offer = EXT.startOfCombatOptions!(scenario, s, 0).find(
      (o) => o.abilityId === INTO_THEM_ID,
    );
    expect(offer?.unit).toBe(fm.id);
    expect([...(offer?.targets ?? [])].sort()).toEqual([iron.id, helms.id].sort());
    const t = use(s, fm, INTO_THEM_ID).s;
    expect(
      EXT.startOfCombatOptions!(scenario, t, 0).some((o) => o.abilityId === INTO_THEM_ID),
    ).toBe(false);
    const [first, second] = [t.units[iron.id]!, t.units[helms.id]!].sort(
      (a, b) => b.models.filter((m) => m.alive).length - a.models.filter((m) => m.alive).length,
    );
    t.units[fm.id]!.fought = true;
    EXT.afterAction!(ctxOf(t, [fightEvent(fm, enemy)]), 0);
    expect(eligibleFighters(scenario, t, 0).map((u) => u.id)).toEqual([first!.id]);
    t.units[first!.id]!.fought = true;
    EXT.afterAction!(ctxOf(t, [fightEvent(first!, enemy)]), 0);
    expect(eligibleFighters(scenario, t, 0).map((u) => u.id)).toEqual([second!.id]);
  });
});

describe('Cities of Sigmar Storm of Steel (CS11k)', () => {
  it('the Cavaliers and the Cavalier-Marshal charge from combat, ending in combat with the target', () => {
    const { scenario, fresh, named, foes, gapFor, order, use, optionIds } = setup(CAV_LIST);
    const s = fresh();
    const marshal = named(s, 'Freeguild Cavalier-Marshal');
    const cav = named(s, 'Freeguild Cavaliers');
    const enemy = foes(s)[0]!;
    keepOnly(s, [marshal.id, cav.id, enemy.id]);
    placeUnit(scenario, s, enemy.id, 20, 20);
    placeUnit(scenario, s, cav.id, 20 + gapFor(cav, enemy), 20);
    placeUnit(scenario, s, marshal.id, 20 + gapFor(cav, enemy) + gapFor(cav, marshal) - 0.4, 20);
    s.phase = 'charge';
    expect(optionIds(s, cav)).toContain(STORM_OF_STEEL_ID);
    order(s, cav);
    const t = use(s, cav, STORM_OF_STEEL_ID, { target: enemy.id }).s;
    const frames = t.stack.filter((f) => f.t === 'place' && f.reason === 'charge');
    expect(frames.map((f) => (f as { unit: string }).unit).sort()).toEqual(
      [cav.id, marshal.id].sort(),
    );
    expect(chargeRestriction(scenario, t, t.units[cav.id]!)).toEqual([enemy.id]);
    expect(chargeRestriction(scenario, t, t.units[marshal.id]!)).toEqual([enemy.id]);
    expect(optionIds(t, cav)).not.toContain(STORM_OF_STEEL_ID);
  });
});

describe('Cities of Sigmar Swift Shots (CS11l)', () => {
  it('the Corsairs shoot a unit that charged them, once per turn', () => {
    const { scenario, fresh, named, foes, ctxOf, gapFor } = setup(FOLLOW_LIST);
    const s = fresh();
    const cors = named(s, 'Black Ark Corsairs');
    const enemy = foes(s)[0]!;
    keepOnly(s, [cors.id, enemy.id]);
    placeUnit(scenario, s, enemy.id, 20, 20);
    placeUnit(scenario, s, cors.id, 20 + gapFor(cors, enemy), 20);
    s.active = 1;
    s.phase = 'charge';
    EXT.afterActionChoices!(ctxOf(s), 0);
    expect(s.stack).toEqual([]);
    s.units[enemy.id]!.charged = true;
    EXT.afterActionChoices!(ctxOf(s), 0);
    const frame = s.stack.pop()!;
    expect(frame.t === 'packChoice' && frame.key).toBe('cosSwiftShots');
    const ctx = ctxOf(s);
    EXT.onChoice!(ctx, frame as Extract<typeof frame, { t: 'packChoice' }>, [enemy.id]);
    const shot =
      ctx.events.some((e) => e.t === 'attacks' && e.attacker === cors.id && e.mode === 'shoot') ||
      s.stack.some((f) => f.t === 'resolve' && f.unit === cors.id && f.mode === 'shoot');
    expect(shot).toBe(true);
    expect(armyUsedIds(s)).toContain(SWIFT_SHOTS_ID);
    s.stack = [];
    EXT.afterActionChoices!(ctxOf(s), 0);
    expect(s.stack).toEqual([]);
  });
});

describe('Cities of Sigmar Fluid Combat Style (CS11n)', () => {
  it('a unit near Jorvan Kreel that has fought can be set up again out of combat', () => {
    const { scenario, fresh, named, foes, ctxOf, gapFor } = setup(KREEL_LIST);
    const s = fresh();
    const kreel = named(s, 'Jorvan Kreel, Heir of the Kraken');
    const helms = named(s, 'Freeguild Steelhelms');
    const enemy = foes(s)[0]!;
    keepOnly(s, [kreel.id, helms.id, enemy.id]);
    placeUnit(scenario, s, enemy.id, 20, 20);
    placeUnit(scenario, s, helms.id, 20 + gapFor(helms, enemy), 20);
    placeUnit(scenario, s, kreel.id, 26, 26);
    s.phase = 'combat';
    EXT.afterActionChoices!(ctxOf(s), 0);
    expect(s.stack).toEqual([]);
    s.units[helms.id]!.fought = true;
    EXT.afterActionChoices!(ctxOf(s), 0);
    const frame = s.stack.pop()!;
    expect(frame.t === 'packChoice' && frame.key).toBe('cosFluidCombat');
    EXT.onChoice!(ctxOf(s), frame as Extract<typeof frame, { t: 'packChoice' }>, ['move']);
    const top = s.stack[s.stack.length - 1];
    expect(top?.t === 'place' && top.reason === 'relocate' && top.unit === helms.id).toBe(true);
    expect(top?.t === 'place' && top.relocate).toEqual({
      kind: 'emerge',
      target: kreel.id,
      reach: 12,
    });
    s.stack = [];
    EXT.afterActionChoices!(ctxOf(s), 0);
    expect(s.stack).toEqual([]);
  });
});

describe("Cities of Sigmar 'For Sigmar, For Glory!' (CS11r)", () => {
  it('after the Marshal counter-charges into combat, Cavaliers within 12" charge with re-rolls', () => {
    const { scenario, fresh, named, foes, gapFor, ctxOf } = setup(CAV_LIST);
    const s = fresh();
    const marshal = named(s, 'Freeguild Cavalier-Marshal');
    const cav = named(s, 'Freeguild Cavaliers');
    const enemy = foes(s)[0]!;
    keepOnly(s, [marshal.id, cav.id, enemy.id]);
    placeUnit(scenario, s, enemy.id, 20, 20);
    placeUnit(scenario, s, marshal.id, 20 + gapFor(marshal, enemy), 20);
    placeUnit(scenario, s, cav.id, 20 + gapFor(marshal, enemy) + 6, 26);
    s.active = 1;
    s.phase = 'charge';
    const declared: GameEvent[] = [
      { t: 'command', player: 0, command: 'counterCharge', unit: marshal.id },
    ];
    EXT.afterAction!(ctxOf(s, declared), 0);
    EXT.afterActionChoices!(ctxOf(s), 0);
    const frame = s.stack.pop()!;
    expect(frame.t === 'packChoice' && frame.key).toBe('cosForSigmar');
    EXT.onChoice!(ctxOf(s), frame as Extract<typeof frame, { t: 'packChoice' }>, [cav.id]);
    expect(s.stack.some((f) => f.t === 'place' && f.reason === 'charge' && f.unit === cav.id)).toBe(
      true,
    );
    expect(unitGrants(scenario, s, s.units[cav.id]!).chargeReroll).toBeTruthy();
    expect(getAbility(FOR_SIGMAR_ID)?.name).toBe("'For Sigmar, For Glory!'");
  });

  it('keeps waiting while the counter-charge waits for its roll under a reaction (I1103)', () => {
    const { scenario, fresh, named, foes, ctxOf } = setup(CAV_LIST);
    const s = fresh();
    const marshal = named(s, 'Freeguild Cavalier-Marshal');
    const cav = named(s, 'Freeguild Cavaliers');
    const enemy = foes(s)[0]!;
    keepOnly(s, [marshal.id, cav.id, enemy.id]);
    placeUnit(scenario, s, enemy.id, 10, 10);
    placeUnit(scenario, s, marshal.id, 30, 30);
    placeUnit(scenario, s, cav.id, 36, 30);
    s.active = 1;
    s.phase = 'charge';
    EXT.afterAction!(
      ctxOf(s, [{ t: 'command', player: 0, command: 'counterCharge', unit: marshal.id }]),
      0,
    );
    const noted = (s.effects ?? []).length;
    s.stack = [{ t: 'chargeRoll', unit: marshal.id }];
    EXT.afterActionChoices!(ctxOf(s), 0);
    expect((s.effects ?? []).length).toBe(noted);
    s.stack = [];
    EXT.afterActionChoices!(ctxOf(s), 0);
    expect((s.effects ?? []).length).toBe(noted - 1);
  });

  it('is not asked when the Marshal ends out of combat', () => {
    const { scenario, fresh, named, foes, ctxOf } = setup(CAV_LIST);
    const s = fresh();
    const marshal = named(s, 'Freeguild Cavalier-Marshal');
    const cav = named(s, 'Freeguild Cavaliers');
    const enemy = foes(s)[0]!;
    keepOnly(s, [marshal.id, cav.id, enemy.id]);
    placeUnit(scenario, s, enemy.id, 10, 10);
    placeUnit(scenario, s, marshal.id, 30, 30);
    placeUnit(scenario, s, cav.id, 36, 30);
    s.active = 1;
    s.phase = 'charge';
    EXT.afterAction!(
      ctxOf(s, [{ t: 'command', player: 0, command: 'counterCharge', unit: marshal.id }]),
      0,
    );
    EXT.afterActionChoices!(ctxOf(s), 0);
    expect(s.stack).toEqual([]);
  });
});

describe('Cities of Sigmar The Sphere Celestial (CS11s)', () => {
  it('the bearer and a unit wholly within 18" swap places, and both can still move', () => {
    const { scenario, engine, fresh, named, foes, optionIds } = setup(SPHERE_LIST);
    const s = fresh();
    const mage = named(s, 'Amethyst Knellmage');
    const helms = named(s, 'Freeguild Steelhelms');
    const enemy = foes(s)[0]!;
    keepOnly(s, [mage.id, helms.id, enemy.id]);
    s.phase = 'hero';
    const spots: [number, number][] = [];
    for (let x = 6; x < 54; x += 2) for (let y = 6; y < 38; y += 2) spots.push([x, y]);
    // A spot more than 3" from all terrain, with the Steelhelms 8" away and the enemy far off.
    const free = spots.find(([x, y]) => {
      placeUnit(scenario, s, enemy.id, 58, 2);
      placeUnit(scenario, s, mage.id, x, y);
      placeUnit(scenario, s, helms.id, x + 8, y);
      return optionIds(s, mage).includes(SPHERE_CELESTIAL_ID);
    });
    expect(free).toBeDefined();
    const [mx, my] = free!;
    let t = engine.apply(s, {
      t: 'ability',
      unit: mage.id,
      abilityId: SPHERE_CELESTIAL_ID,
      target: helms.id,
    }).state;
    expect(engine.decision(t)).toMatchObject({ kind: 'place', unit: mage.id, reason: 'relocate' });
    const far = {
      unit: mage.id,
      models: t.units[mage.id]!.models.map((_, i) => ({ i, x: mx, y: my, rot: 0 })),
    };
    expect(engine.checkPlacement(t, far).map((v) => v.code)).toContain('TOO_FAR');
    const h = t.units[helms.id]!.models[0]!;
    const by = { ...far, models: far.models.map((m) => ({ ...m, x: h.x, y: h.y + 2.2 })) };
    expect(engine.checkPlacement(t, by)).toEqual([]);
    t = engine.apply(t, { t: 'place', placement: by }).state;
    expect(engine.decision(t)).toMatchObject({ kind: 'place', unit: helms.id, reason: 'relocate' });
    const top = t.stack.at(-1)!;
    expect(top.t === 'place' && top.relocate).toMatchObject({
      kind: 'sphere',
      point: { x: mx, y: my },
    });
    expect(t.units[mage.id]!.setUpThisTurn).toBeFalsy();
  });
});

describe('Cities of Sigmar All Aboard! and Sally Forth (CS11t)', () => {
  const board = (s: GameState, scenario: ReturnType<typeof createScenario>, u: UnitState) => {
    const def = reserveDeployDef(ALL_ABOARD_ID)!;
    expect(def.offeredTo!(scenario, s, u)).toBe(true);
    u.status = 'reserve';
    u.inAmbush = true;
    def.after!({ scenario, s, events: [], rng: new RngCursor(s.rng) }, u, []);
  };

  it('takes up to 1 HERO and up to 1 other SIGMARITE INFANTRY unit as passengers', () => {
    const { scenario, fresh, all } = setupFort();
    const s = fresh();
    const [helms, helms2] = all(s, 'Freeguild Steelhelms');
    const marshal = all(s, 'Freeguild Marshal and Relic Envoy')[0]!;
    const fort = all(s, 'Conqueror Cogfort')[0]!;
    const def = reserveDeployDef(ALL_ABOARD_ID)!;
    expect(def.offeredTo!(scenario, s, fort)).toBe(false);
    board(s, scenario, helms!);
    expect(def.offeredTo!(scenario, s, helms2!)).toBe(false);
    board(s, scenario, marshal);
  });

  it('Sally Forth sets the passengers up within 6" of the Cogfort, under orders', () => {
    const { scenario, engine, fresh, all, foes, optionIds } = setupFort();
    const s = fresh();
    const helms = all(s, 'Freeguild Steelhelms')[0]!;
    const fort = all(s, 'Conqueror Cogfort')[0]!;
    const enemy = foes(s)[0]!;
    keepOnly(s, [helms.id, fort.id, enemy.id]);
    placeUnit(scenario, s, fort.id, 20, 20);
    placeUnit(scenario, s, enemy.id, 50, 30);
    board(s, scenario, helms);
    s.effects = [
      ...(s.effects ?? []),
      {
        id: 'cos-breaching-assist',
        name: 'Breaching Assist!',
        sourceUnit: fort.id,
        targetUnit: fort.id,
        owner: 0,
        expires: 'turn',
      },
    ];
    s.phase = 'charge';
    expect(optionIds(s, fort)).toContain(SALLY_FORTH_ID);
    let t = engine.apply(s, { t: 'ability', unit: fort.id, abilityId: SALLY_FORTH_ID }).state;
    expect(engine.decision(t)).toMatchObject({ kind: 'place', unit: helms.id, reason: 'relocate' });
    const far = {
      unit: helms.id,
      models: t.units[helms.id]!.models.map((_, i) => ({ i, x: 40, y: 10 + i * 1.2, rot: 0 })),
    };
    expect(engine.checkPlacement(t, far).map((v) => v.code)).toContain('TOO_FAR');
    const by = nearTargetPlacement(engine, t, t.units[helms.id]!, t.units[fort.id]!, 8)!;
    expect(engine.checkPlacement(t, by)).toEqual([]);
    t = engine.apply(t, { t: 'place', placement: by }).state;
    expect(t.units[helms.id]!.status).toBe('battlefield');
    const ordered = (id: string) =>
      (t.effects ?? []).some((e) => e.id === UNDER_ORDERS_ID && e.targetUnit === id);
    expect(ordered(fort.id) && ordered(helms.id)).toBe(true);
    expect(
      (t.effects ?? []).some((e) => e.id === 'cos-breaching' && e.targetUnit === helms.id),
    ).toBe(true);
    expect(optionIds(t, fort)).not.toContain(SALLY_FORTH_ID);
  });

  it('is asked at the start of the enemy charge phase', () => {
    const { scenario, fresh, all, ctxOf } = setupFort();
    const s = fresh();
    const helms = all(s, 'Freeguild Steelhelms')[0]!;
    board(s, scenario, helms);
    s.active = 1;
    s.phase = 'charge';
    EXT.startOfPhase!(ctxOf(s), 0);
    const frame = s.stack.at(-1)!;
    expect(frame.t === 'packChoice' && frame.key).toBe('cosSallyForth');
  });
});

function setupFort() {
  const base = setup(FORT_LIST);
  const all = (s: GameState, name: string) =>
    Object.values(s.units).filter((u) => u.owner === 0 && u.name === name);
  return { ...base, all };
}

describe('Cities of Sigmar Hauled to War (CS11u)', () => {
  it('after a Normal Move from within 3", Dawner\'s Triumph is set up again near the unit', () => {
    const { scenario, engine, fresh, named, foes, gapFor } = setup(DAWNER_LIST);
    const s = fresh();
    const wagon = named(s, "Dawner's Triumph");
    const flag = named(s, 'Flagellants');
    const enemy = foes(s)[0]!;
    keepOnly(s, [wagon.id, flag.id, enemy.id]);
    placeUnit(scenario, s, wagon.id, 20, 20);
    placeUnit(scenario, s, flag.id, 20 + gapFor(wagon, flag) + 2, 20);
    placeUnit(scenario, s, enemy.id, 55, 40);
    s.phase = 'movement';
    let t = engine.apply(s, { t: 'move', unit: flag.id, kind: 'normal' }).state;
    const f = t.units[flag.id]!;
    t = engine.apply(t, {
      t: 'place',
      placement: {
        unit: flag.id,
        models: f.models.map((m, i) => ({ i, x: m.x + 4, y: m.y, rot: m.rot })),
      },
    }).state;
    const ask = t.stack.at(-1)!;
    expect(ask.t === 'packChoice' && ask.key).toBe('cosHauledToWar');
    t = engine.apply(t, { t: 'choose', value: 'haul' }).state;
    expect(engine.decision(t)).toMatchObject({ kind: 'place', unit: wagon.id, reason: 'relocate' });
    const w = t.units[wagon.id]!.models[0]!;
    const far = { unit: wagon.id, models: [{ i: 0, x: 45, y: 10, rot: w.rot }] };
    expect(engine.checkPlacement(t, far).map((v) => v.code)).toContain('TOO_FAR');
    const by = nearTargetPlacement(engine, t, t.units[wagon.id]!, t.units[flag.id]!, 14)!;
    expect(by).not.toBeNull();
    t = engine.apply(t, { t: 'place', placement: by }).state;
    expect(t.units[wagon.id]!.models[0]!.x).not.toBe(w.x);
    expect(armyUsedIds(t)).toContain(HAULED_TO_WAR_ID);
  });
});

describe('Cities of Sigmar Realmsphere Mastery (CS11v)', () => {
  it("on a roll at least the banishment value, an Endless Spell takes the enemy one's place", () => {
    const { scenario, engine, fresh, named, foes, ctxOf, optionIds, use } = setup(ZONN_LIST);
    let done = false;
    for (let seed = 1; seed < 40 && !done; seed++) {
      const s = fresh(seed);
      const zonn = named(s, 'Erasmus Zonn, the Enlightened One');
      const caster = foes(s).find((u) => hasKeyword(scenario, u, 'WIZARD'))!;
      keepOnly(s, [zonn.id, caster.id]);
      placeUnit(scenario, s, zonn.id, 20, 20);
      placeUnit(scenario, s, caster.id, 34, 20);
      s.phase = 'hero';
      const summons = scenario.armies[1].manifestationLore!.summons!;
      const ws = summons.find((x) =>
        scenario.profiles[x.warscrollId]!.keywords.includes('ENDLESS SPELL'),
      )!.warscrollId;
      const c = ctxOf(s);
      expect(setUpManifestation(c, caster, ws, 30, 0)).toBe(true);
      s.stack = [];
      const spell = Object.values(s.units).find((u) => u.isManifestation && u.owner === 1)!;
      placeUnit(scenario, s, spell.id, 28, 20);
      spell.setUpThisTurn = false;
      expect(optionIds(s, zonn)).toContain(REALMSPHERE_ID);
      const ctx = use(s, zonn, REALMSPHERE_ID, { target: spell.id });
      const frame = ctx.s.stack.at(-1);
      if (frame?.t !== 'packChoice') {
        expect(s.units[spell.id]!.status).toBe('battlefield');
        continue;
      }
      done = true;
      expect(frame.key).toBe('cosRealmsphere');
      ctx.s.stack.pop();
      EXT.onChoice!(ctxOf(ctx.s), frame, [frame.options[0]!.id]);
      const t = ctx.s;
      expect(t.units[spell.id]!.status).toBe('destroyed');
      const place = t.stack.at(-1)!;
      expect(place.t === 'place' && place.reason).toBe('relocate');
      const mine = t.units[(place as { unit: string }).unit]!;
      expect(mine.owner).toBe(0);
      expect(mine.summonedBy).toBe(zonn.id);
      const far = {
        unit: mine.id,
        models: mine.models.map((m, i) => ({ i, x: 5 + i * 4, y: 5, rot: m.rot })),
      };
      expect(engine.checkPlacement(t, far).map((v) => v.code)).toContain('TOO_FAR');
      const rel = place.t === 'place' ? place.relocate! : null;
      const spot = nearPointPlacement(engine, t, mine, rel!.point!, 6);
      expect(spot).not.toBeNull();
    }
    expect(done).toBe(true);
  });
});
