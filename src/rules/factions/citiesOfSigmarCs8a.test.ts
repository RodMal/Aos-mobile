import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, type ArmyList } from '../../data/lists.js';
import {
  controlOf,
  getAbility,
  oneRerolls,
  spendOneRerolls,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { usedWeapon } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { hasKeyword, profileOf } from '../../engine/query.js';
import { attackModifiers } from '../core/modifiers.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, UnitState } from '../../engine/types.js';
import {
  AURA_OF_PROTECTION_IDS,
  BATTLEMAGE_GRIFFON_DAMAGED_ID,
  CANNONADE_DAMAGED_ID,
  CITIES_OF_SIGMAR_EXTENSION as EXT,
  CONQUEROR_DAMAGED_ID,
  CRUCIBLE_OF_RAGE_ID,
  GRUDGEBUSTER_BOMBS_ID,
  GUILD_BOMBS_ID,
  TACTICAL_ACUMEN_ID,
  DIRECT_THE_GYROCORPS_ID,
  FULL_CHARGE_ID,
  GRAPESHOT_ID,
  HEAVY_SHOT_ID,
  NULLSHOT_ID,
  SEARING_BEAM_IDS,
  SPECIAL_AMMUNITION_ID,
  beamCrosses,
  FULL_POWER_ID,
  HEAT_ID,
  answerHeat,
  heatOf,
  DIVISION_COMMANDER_ID,
  FLAMES_OF_AQSHY_ID,
  GHURISH_FEROCITY_ID,
  INCANDESCENT_ID,
  INCANDESCENT_INCINERATION_ID,
  MARSHAL_GRIFFON_DAMAGED_ID,
  MORE_PRESSURE_IDS,
  PIERCING_BLOODROAR_ID,
  PORTENTS_OF_BATTLE_IDS,
  RUNIC_CRUCIBLE_ID,
  STORM_OF_SHEMTEK_IDS,
  UNDER_ORDERS_ID,
} from './citiesOfSigmar.js';

const LIST: ArmyList = {
  id: 'cos-cs8a-test',
  title: 'CS8a test',
  faction: 'cities-of-sigmar',
  formation: 'Collegiate Exemplars',
  spellLore: 'Spells of the Collegiate Arcane',
  prayerLore: 'Scriptures of Sigmar',
  manifestationLore: 'Forbidden Power',
  tacticCards: ['Burning for Vengeance', 'Blazing Onslaught'],
  units: [
    { name: 'Freeguild Marshal on Griffon', regiment: 0, general: true },
    { name: 'Battlemage on Griffon', regiment: 1 },
    { name: 'Conqueror Cogfort', regiment: 2, enhancements: ['Emergency Bellows'] },
    { name: 'Cannonade Cogfort', regiment: 3 },
    { name: 'Celestial Hurricanum', regiment: 0 },
    { name: 'Battlemage on Celestial Hurricanum', regiment: 4 },
    { name: 'Luminark of Hysh', regiment: 0 },
    { name: 'Battlemage on Luminark of Hysh', regiment: 4 },
    { name: 'Alchemite Warforger', regiment: 0 },
    { name: 'Aqshian Pyrocaster', regiment: 0 },
    { name: 'Steam Tank Commander', regiment: 0 },
    { name: 'Steam Tank', regiment: 0 },
    { name: 'Steam Tank', regiment: 0 },
    { name: 'Cogsmith', regiment: 0 },
    { name: 'Gyrocopter', regiment: 0 },
    { name: 'Gyrobomber', regiment: 0 },
    { name: 'Alchemite Warforger (Scourge of Aqshy)', regiment: 0 },
    { name: 'Freeguild Cavaliers', regiment: 0 },
  ],
};

function setup() {
  const scenario = createScenario([LIST, SERAPHON_SUNCLAW_STARHOST]);
  const engine = createEngine(scenario);
  const fresh = (seed = 1): GameState => {
    const s = editable(startGame(engine, seed));
    s.effects = (s.effects ?? []).filter((e) => e.id !== UNDER_ORDERS_ID);
    s.stack = [];
    s.active = 0;
    return s;
  };
  const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
    scenario,
    s,
    events,
    rng: new RngCursor(s.rng),
  });
  const all = (s: GameState, name: string) =>
    Object.values(s.units).filter((u) => u.owner === 0 && u.name === name);
  const named = (s: GameState, name: string) => all(s, name)[0]!;
  const foeWith = (s: GameState, kw: string, without?: string) =>
    Object.values(s.units).find(
      (u) =>
        u.owner === 1 &&
        hasKeyword(scenario, u, kw) &&
        !(without && hasKeyword(scenario, u, without)),
    )!;
  const offered = (s: GameState, u: UnitState, id: string) =>
    engine.unitOptions(s, u.id).filter((o) => o.t === 'ability' && o.abilityId === id);
  const use = (s: GameState, unit: UnitState, abilityId: string, extra = {}) => {
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, { t: 'ability', unit: unit.id, abilityId, ...extra });
    return ctx;
  };
  const rolls = (ctx: Ctx, label: string) =>
    ctx.events.flatMap((e) => (e.t === 'roll' && e.label.startsWith(label) ? e.dice : []));
  /** The hit modifier from `source` on the attacker's first weapon, in `mode`. */
  const hitMod = (
    s: GameState,
    attacker: UnitState,
    target: UnitState,
    mode: 'fight' | 'shoot',
    source: string,
  ) => {
    const weapon = profileOf(scenario, attacker).weapons[0]!;
    return attackModifiers(scenario, s, { attacker, target, weapon, mode })
      .filter((m) => m.stat === 'hit' && m.source === source)
      .reduce((a, m) => a + m.value, 0);
  };
  return { scenario, engine, fresh, ctxOf, all, named, foeWith, offered, use, rolls, hitMod };
}

describe('Cities of Sigmar war machines and monsters (CS8a)', () => {
  it.each([
    [
      MARSHAL_GRIFFON_DAMAGED_ID,
      'Freeguild Marshal on Griffon',
      "Griffon's Razor Claws and Deadly Beak",
      4,
    ],
    [
      BATTLEMAGE_GRIFFON_DAMAGED_ID,
      'Battlemage on Griffon',
      "Griffon's Razor Claws and Twin Beaks",
      4,
    ],
    [CONQUEROR_DAMAGED_ID, 'Conqueror Cogfort', 'Crushing Iron Feet', 3],
    [CANNONADE_DAMAGED_ID, 'Cannonade Cogfort', 'Crushing Iron Feet', 3],
  ])(
    'Battle Damaged (%s, %s): %s has %i attacks from 10 damage points',
    (_id, unitName, weapon, attacks) => {
      const { fresh, named, scenario } = setup();
      const s = fresh();
      const u = named(s, unitName);
      const w = profileOf(scenario, u).weapons.find((x) => x.name === weapon)!;
      const control = controlOf(scenario, s, u);
      expect(usedWeapon(scenario, s, u, w).attacks).toEqual(w.attacks);
      u.damage = 10;
      expect(usedWeapon(scenario, s, u, w).attacks.plus).toBe(attacks);
      expect(controlOf(scenario, s, u)).toBe(unitName.includes('Cogfort') ? 5 : control);
    },
  );

  it.each(STORM_OF_SHEMTEK_IDS)(
    'Storm of Shemtek (%s): a D3 per battle round, each 2+ deals that much',
    (id) => {
      const { fresh, all, foeWith, offered, use, rolls, scenario } = setup();
      const s = fresh();
      const hurricanum = all(s, 'Celestial Hurricanum')
        .concat(all(s, 'Battlemage on Celestial Hurricanum'))
        .find((u) => getAbility(id) && profileOf(scenario, u).abilities.some((a) => a.id === id))!;
      const foe = foeWith(s, 'INFANTRY');
      keepOnly(s, [hurricanum.id, foe.id]);
      placeUnit(scenario, s, hurricanum.id, 20, 10);
      placeUnit(scenario, s, foe.id, 20, 18, 180);
      s.phase = 'hero';
      expect(offered(s, hurricanum, id)).toHaveLength(0);
      s.phase = 'shooting';
      s.round = 3;
      expect(offered(s, hurricanum, id)).toHaveLength(1);
      const ctx = use(s, hurricanum, id, { target: foe.id });
      const dice = rolls(ctx, 'Storm of Shemtek');
      expect(dice).toHaveLength(3);
      const dealt = ctx.events
        .filter((e) => e.t === 'damage' && e.unit === foe.id)
        .reduce((a, e) => a + (e.t === 'damage' ? e.amount : 0), 0);
      expect(dealt).toBeLessThanOrEqual(dice.filter((d) => d >= 2).reduce((a, d) => a + d, 0));
      expect(offered(ctx.s, hurricanum, STORM_OF_SHEMTEK_IDS[0]!)).toHaveLength(0);
      expect(offered(ctx.s, hurricanum, STORM_OF_SHEMTEK_IDS[1]!)).toHaveLength(0);
    },
  );

  it.each(PORTENTS_OF_BATTLE_IDS)(
    'Portents of Battle (%s): on a 3+, +1 to hit for combat attacks',
    (id) => {
      const { fresh, all, named, foeWith, use, rolls, hitMod, scenario } = setup();
      const s = fresh();
      const src = all(s, 'Celestial Hurricanum')
        .concat(all(s, 'Battlemage on Celestial Hurricanum'))
        .find((u) => profileOf(scenario, u).abilities.some((a) => a.id === id))!;
      const cav = named(s, 'Freeguild Cavaliers');
      const foe = foeWith(s, 'INFANTRY');
      keepOnly(s, [src.id, cav.id, foe.id]);
      placeUnit(scenario, s, src.id, 20, 10);
      placeUnit(scenario, s, cav.id, 26, 10);
      s.phase = 'hero';
      const ctx = use(s, src, id, { target: cav.id });
      const ok = rolls(ctx, 'Portents of Battle')[0]! >= 3;
      expect(hitMod(ctx.s, cav, foe, 'fight', 'Portents of Battle')).toBe(ok ? 1 : 0);
      expect(hitMod(ctx.s, cav, foe, 'shoot', 'Portents of Battle')).toBe(0);
    },
  );

  it.each(AURA_OF_PROTECTION_IDS)(
    'Aura of Protection (%s): on a 3+, Ward (6+) while wholly within 12"',
    (id) => {
      const { fresh, all, named, use, rolls, scenario } = setup();
      const s = fresh();
      const src = all(s, 'Luminark of Hysh')
        .concat(all(s, 'Battlemage on Luminark of Hysh'))
        .find((u) => profileOf(scenario, u).abilities.some((a) => a.id === id))!;
      const cav = named(s, 'Freeguild Cavaliers');
      keepOnly(s, [src.id, cav.id]);
      placeUnit(scenario, s, src.id, 20, 10);
      placeUnit(scenario, s, cav.id, 26, 10);
      s.phase = 'hero';
      const ctx = use(s, src, id, { target: cav.id });
      const ok = rolls(ctx, 'Aura of Protection')[0]! >= 3;
      expect(unitGrants(scenario, ctx.s, cav).ward).toBe(ok ? 6 : undefined);
      placeUnit(scenario, ctx.s, cav.id, 50, 40);
      expect(unitGrants(scenario, ctx.s, ctx.s.units[cav.id]!).ward).toBeUndefined();
    },
  );

  it(`Runic Crucible (${RUNIC_CRUCIBLE_ID}): on a 3+, melee weapons have Crit (Mortal)`, () => {
    const { fresh, named, use, rolls, scenario } = setup();
    const s = fresh();
    const smith = named(s, 'Alchemite Warforger');
    const cav = named(s, 'Freeguild Cavaliers');
    keepOnly(s, [smith.id, cav.id]);
    placeUnit(scenario, s, smith.id, 20, 10);
    placeUnit(scenario, s, cav.id, 26, 10);
    s.phase = 'hero';
    const ctx = use(s, smith, RUNIC_CRUCIBLE_ID, { target: cav.id });
    const ok = rolls(ctx, 'Runic Crucible')[0]! >= 3;
    const w = profileOf(scenario, cav).weapons.find((x) => x.kind === 'melee')!;
    expect(usedWeapon(scenario, ctx.s, cav, w).abilities.some((a) => a.t === 'critMortal')).toBe(
      ok,
    );
  });

  it(`Piercing Bloodroar (${PIERCING_BLOODROAR_ID}): each enemy in combat on a 4+ cannot use commands`, () => {
    const { fresh, named, foeWith, ctxOf, rolls, scenario } = setup();
    const s = fresh();
    const griffon = named(s, 'Freeguild Marshal on Griffon');
    const foe = foeWith(s, 'INFANTRY');
    keepOnly(s, [griffon.id, foe.id]);
    placeUnit(scenario, s, griffon.id, 20, 10);
    s.phase = 'combat';
    expect(EXT.startOfCombatOptions!(scenario, s, 0)).toHaveLength(0);
    placeUnit(scenario, s, foe.id, 20, 13.2, 180);
    expect(EXT.startOfCombatOptions!(scenario, s, 0)).toMatchObject([
      { abilityId: PIERCING_BLOODROAR_ID, unit: griffon.id },
    ]);
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, { t: 'ability', unit: griffon.id, abilityId: PIERCING_BLOODROAR_ID });
    const ok = rolls(ctx, 'Piercing Bloodroar')[0]! >= 4;
    expect(unitGrants(scenario, ctx.s, foe).cannotUseCommands ?? false).toBe(ok);
  });

  it(`Ghurish Ferocity (${GHURISH_FEROCITY_ID}): on a 2+, +1 Damage for the Griffon against Monsters`, () => {
    const { fresh, named, foeWith, ctxOf, rolls, scenario } = setup();
    const s = fresh();
    const mage = named(s, 'Battlemage on Griffon');
    const monster = foeWith(s, 'MONSTER');
    keepOnly(s, [mage.id, monster.id]);
    placeUnit(scenario, s, mage.id, 20, 10);
    placeUnit(scenario, s, monster.id, 20, 15, 180);
    s.phase = 'combat';
    s.active = 1;
    const opts = EXT.startOfCombatOptions!(scenario, s, 0);
    expect(opts.map((o) => o.abilityId)).toContain(GHURISH_FEROCITY_ID);
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, { t: 'ability', unit: mage.id, abilityId: GHURISH_FEROCITY_ID });
    const ok = rolls(ctx, 'Ghurish Ferocity')[0]! >= 2;
    const weapon = profileOf(scenario, mage).weapons.find(
      (w) => w.name === "Griffon's Razor Claws and Twin Beaks",
    )!;
    const dmg = attackModifiers(scenario, ctx.s, {
      attacker: mage,
      target: monster,
      weapon,
      mode: 'fight',
    }).filter((m) => m.source === 'Ghurish Ferocity');
    expect(dmg.length).toBe(ok ? 1 : 0);
  });

  it(`Division Commander (${DIVISION_COMMANDER_ID}): once per battle, +1 to hit shooting for it and 2 Steam Tanks`, () => {
    const { fresh, named, all, foeWith, offered, use, hitMod } = setup();
    const s = fresh();
    const cmd = named(s, 'Steam Tank Commander');
    const tanks = all(s, 'Steam Tank');
    const foe = foeWith(s, 'INFANTRY');
    s.phase = 'shooting';
    expect(offered(s, cmd, DIVISION_COMMANDER_ID)).toHaveLength(1);
    const ctx = use(s, cmd, DIVISION_COMMANDER_ID);
    for (const u of [cmd, ...tanks])
      expect(hitMod(ctx.s, u, foe, 'shoot', 'Division Commander')).toBe(1);
    expect(hitMod(ctx.s, cmd, foe, 'fight', 'Division Commander')).toBe(0);
    ctx.s.players[0].usedOncePerTurn = [];
    expect(offered(ctx.s, cmd, DIVISION_COMMANDER_ID)).toHaveLength(0);
  });

  it(`Direct the Gyrocorps (${DIRECT_THE_GYROCORPS_ID}): on a 3+, +1 to hit and +2" Move`, () => {
    const { fresh, named, foeWith, use, rolls, hitMod, scenario } = setup();
    const s = fresh();
    const smith = named(s, 'Cogsmith');
    const gyro = named(s, 'Gyrocopter');
    const foe = foeWith(s, 'INFANTRY');
    keepOnly(s, [smith.id, gyro.id, foe.id]);
    placeUnit(scenario, s, smith.id, 20, 10);
    placeUnit(scenario, s, gyro.id, 30, 10);
    s.phase = 'hero';
    const ctx = use(s, smith, DIRECT_THE_GYROCORPS_ID);
    const ok = rolls(ctx, 'Direct the Gyrocorps')[0]! >= 3;
    expect(hitMod(ctx.s, gyro, foe, 'shoot', 'Direct the Gyrocorps')).toBe(ok ? 1 : 0);
    expect(unitGrants(scenario, ctx.s, gyro).moveBonus ?? 0).toBe(ok ? 2 : 0);
  });

  it(`Incandescent Incineration (${INCANDESCENT_INCINERATION_ID}) and The Flames of Aqshy (${FLAMES_OF_AQSHY_ID})`, () => {
    const { fresh, named, foeWith, use, rolls, ctxOf, scenario } = setup();
    const s = fresh();
    const pyro = named(s, 'Aqshian Pyrocaster');
    const foe = foeWith(s, 'INFANTRY');
    keepOnly(s, [pyro.id, foe.id]);
    placeUnit(scenario, s, pyro.id, 20, 10);
    placeUnit(scenario, s, foe.id, 20, 25, 180);
    s.players[1].rageDice = 0;
    const spec = getAbility(INCANDESCENT_INCINERATION_ID)!.target!;
    expect(spec.filter!(scenario, s, pyro, foe)).toBe(false);
    s.phase = 'hero';
    const flames = use(s, pyro, FLAMES_OF_AQSHY_ID);
    expect(spec.filter!(scenario, flames.s, pyro, foe)).toBe(rolls(flames, 'The Flames')[0]! >= 3);
    const resolve = () => {
      const ctx = ctxOf(s);
      getAbility(INCANDESCENT_INCINERATION_ID)!.resolve!({ ctx, unit: pyro, target: foe, roll: 7 });
      return ctx;
    };
    const lit = () =>
      (s.effects ?? []).some((e) => e.id === INCANDESCENT_ID && e.targetUnit === foe.id);
    resolve();
    expect(lit()).toBe(foe.status === 'battlefield');
    const second = resolve();
    expect(lit()).toBe(false);
    expect(second.events.some((e) => e.t === 'roll' && e.label === 'Ward')).toBe(false);
    expect(second.events.some((e) => e.t === 'damage' && e.unit === foe.id && e.amount === 3)).toBe(
      true,
    );
  });

  it.each(MORE_PRESSURE_IDS)(
    'More Pressure! (%s): 2D6 under the damage points hurts it; otherwise wheels or guns',
    (id) => {
      const { fresh, all, named, use, rolls, scenario } = setup();
      for (const choice of ['cos-more-pressure-wheels', 'cos-more-pressure-guns']) {
        const s = fresh();
        const tank = [named(s, 'Steam Tank Commander'), ...all(s, 'Steam Tank')].find((u) =>
          profileOf(scenario, u).abilities.some((a) => a.id === id),
        )!;
        s.phase = 'hero';
        const ctx = use(s, tank, id, { choice });
        const [a, b] = rolls(ctx, 'More Pressure!');
        expect(a! + b!).toBeGreaterThanOrEqual(0);
        const gun = profileOf(scenario, tank).weapons.find((w) => w.name === 'Steam Gun')!;
        if (choice.endsWith('wheels')) {
          expect(unitGrants(scenario, ctx.s, tank).runAndShoot).toBe(true);
        } else {
          expect(usedWeapon(scenario, ctx.s, tank, gun).attacks.plus).toBe(gun.attacks.plus + 3);
        }
        const hurt = editable(fresh());
        const t2 = hurt.units[tank.id]!;
        t2.damage = 13;
        hurt.phase = 'hero';
        const c2 = use(hurt, t2, id, { choice });
        expect(c2.events.some((e) => e.t === 'note' && e.text.startsWith('More Pressure!:'))).toBe(
          false,
        );
      }
    },
  );

  it(`Tactical Acumen (${TACTICAL_ACUMEN_ID}): Redeploy rolls of 1 to 3 count as 4 wholly within 12"`, () => {
    const { fresh, named, scenario } = setup();
    const s = fresh();
    const griffon = named(s, 'Freeguild Marshal on Griffon');
    const cav = named(s, 'Freeguild Cavaliers');
    keepOnly(s, [griffon.id, cav.id]);
    placeUnit(scenario, s, griffon.id, 20, 20);
    placeUnit(scenario, s, cav.id, 26, 20);
    expect(unitGrants(scenario, s, cav).redeployMinimum).toBe(4);
    placeUnit(scenario, s, cav.id, 50, 40);
    expect(unitGrants(scenario, s, s.units[cav.id]!).redeployMinimum ?? 0).toBe(0);
  });

  it(`Guild Bombs (${GUILD_BOMBS_ID}): once per battle, a D3 on a non-Fly enemy passed across after a move`, () => {
    const { engine, fresh, named, foeWith, offered, use, rolls, scenario } = setup();
    const s = fresh();
    const gyro = named(s, 'Gyrocopter');
    // Lord Kroak is Infantry with Fly in the 2026 battletome: the bombs need a non-Fly foe.
    const foe = foeWith(s, 'INFANTRY', 'FLY');
    s.phase = 'movement';
    keepOnly(s, [gyro.id, foe.id]);
    placeUnit(scenario, s, gyro.id, 20, 10);
    placeUnit(scenario, s, foe.id, 20, 16, 180);
    expect(offered(s, gyro, GUILD_BOMBS_ID)).toHaveLength(0);
    // A real move over the enemy records it.
    const moving = engine.apply(s, { t: 'move', unit: gyro.id, kind: 'normal' }).state;
    const g = moving.units[gyro.id]!;
    const moved = engine.apply(moving, {
      t: 'place',
      placement: {
        unit: gyro.id,
        models: g.models.map((m, i) => ({ i, x: m.x, y: m.y + 12, rot: m.rot })),
      },
    }).state;
    expect(moved.units[gyro.id]!.passedAcross).toEqual([foe.id]);
    gyro.passedAcross = [foe.id];
    gyro.moved = 'normal';
    expect(offered(s, gyro, GUILD_BOMBS_ID)[0]).toMatchObject({ targets: [foe.id] });
    const ctx = use(s, gyro, GUILD_BOMBS_ID, { target: foe.id });
    const d = rolls(ctx, 'Guild Bombs')[0]!;
    const hit =
      ctx.events.some((e) => e.t === 'damage' && e.unit === foe.id) ||
      (ctx.s.pendingMortal ?? []).some((m) => m.target === foe.id);
    expect(hit).toBe(d >= 2);
    ctx.s.players[0].usedOncePerTurn = [];
    expect(offered(ctx.s, gyro, GUILD_BOMBS_ID)).toHaveLength(0);
  });

  it(`Grudgebuster Bombs (${GRUDGEBUSTER_BOMBS_ID}): Tactical Bombing, or Drop It All! once per battle`, () => {
    const { fresh, named, foeWith, offered, use, rolls } = setup();
    const s = fresh();
    const bomber = named(s, 'Gyrobomber');
    // Lord Kroak is Infantry with Fly in the 2026 battletome: the bombs need a non-Fly foe.
    const foe = foeWith(s, 'INFANTRY', 'FLY');
    s.phase = 'movement';
    bomber.moved = 'normal';
    bomber.passedAcross = [foe.id];
    expect(offered(s, bomber, GRUDGEBUSTER_BOMBS_ID)).toHaveLength(2);
    const drop = use(editable(s), bomber, GRUDGEBUSTER_BOMBS_ID, {
      target: foe.id,
      choice: 'cos-drop-it-all',
    });
    expect(rolls(drop, 'Drop It All!').length).toBeGreaterThanOrEqual(2);
    drop.s.players[0].usedOncePerTurn = [];
    expect(offered(drop.s, drop.s.units[bomber.id]!, GRUDGEBUSTER_BOMBS_ID)).toHaveLength(0);
    const tac = use(s, bomber, GRUDGEBUSTER_BOMBS_ID, {
      target: foe.id,
      choice: 'cos-tactical-bombing',
    });
    expect(rolls(tac, 'Tactical Bombing')).toHaveLength(1);
    tac.s.players[0].usedOncePerTurn = [];
    expect(offered(tac.s, bomber, GRUDGEBUSTER_BOMBS_ID)).toHaveLength(2);
  });

  it(`Crucible of Rage (${CRUCIBLE_OF_RAGE_ID}): a rage die, or a 3+, gives +1 to casting rolls wholly within 6"`, () => {
    const { fresh, named, offered, use, rolls, scenario } = setup();
    const s = fresh();
    const forger = named(s, 'Alchemite Warforger (Scourge of Aqshy)');
    const pyro = named(s, 'Aqshian Pyrocaster');
    keepOnly(s, [forger.id, pyro.id]);
    placeUnit(scenario, s, forger.id, 20, 20);
    placeUnit(scenario, s, pyro.id, 23, 20);
    s.phase = 'hero';
    s.players[0].rageDice = 0;
    expect(
      offered(s, forger, CRUCIBLE_OF_RAGE_ID).map((o) => o.t === 'ability' && o.choice),
    ).toEqual(['cos-roll-for-rage']);
    const spend = editable(s);
    spend.players[0].rageDice = 2;
    spend.players[0].furyLevel = 3;
    spend.players[1].furyLevel = 1;
    const c1 = use(spend, forger, CRUCIBLE_OF_RAGE_ID, { choice: 'cos-spend-rage' });
    expect(c1.s.players[0].rageDice).toBe(1);
    expect(c1.s.players[1].furyLevel).toBe(2);
    expect(unitGrants(scenario, c1.s, c1.s.units[pyro.id]!).castingBonus).toBe(1);
    const c2 = use(s, forger, CRUCIBLE_OF_RAGE_ID, { choice: 'cos-roll-for-rage' });
    const ok = rolls(c2, 'Crucible of Rage')[0]! >= 3;
    expect(unitGrants(scenario, c2.s, pyro).castingBonus ?? 0).toBe(ok ? 1 : 0);
  });

  describe('heat tokens (CS8b)', () => {
    it('Full Charge! is offered in your hero phase only, once per turn for the army', () => {
      const { fresh, named, offered, use } = setup();
      const s = fresh();
      s.phase = 'hero';
      const fort = named(s, 'Conqueror Cogfort');
      expect(offered(s, fort, FULL_CHARGE_ID)).toHaveLength(1);
      const ctx = use(s, fort, FULL_CHARGE_ID);
      expect(ctx.s.stack.at(-1)).toMatchObject({ key: 'cosHeat' });
      expect(offered(s, fort, FULL_CHARGE_ID)).toHaveLength(0);
      const s2 = fresh();
      s2.phase = 'shooting';
      expect(offered(s2, named(s2, 'Conqueror Cogfort'), FULL_CHARGE_ID)).toHaveLength(0);
    });

    it('Full Throttle, Repel Boarders! and Disengage Safeties! change the Cogfort for the turn', () => {
      const { fresh, named, ctxOf, scenario } = setup();
      const s = fresh();
      const fort = named(s, 'Conqueror Cogfort');
      const ctx = ctxOf(s);
      answerHeat(ctx, fort.id, FULL_CHARGE_ID, [
        'cos-full-throttle',
        'cos-repel-boarders',
        'cos-disengage-safeties',
      ]);
      expect(unitGrants(scenario, s, fort).moveBonus).toBe(4);
      const w = (n: string) => profileOf(scenario, fort).weapons.find((x) => x.name === n)!;
      expect(usedWeapon(scenario, s, fort, w('Realmscorcher Flame Cannon')).attacks).toEqual({
        n: 0,
        sides: 0,
        plus: 22,
      });
      expect(usedWeapon(scenario, s, fort, w("Crew's Leadshotters")).attacks.plus).toBe(8);
      expect(usedWeapon(scenario, s, fort, w('Crushing Iron Feet')).attacks.plus).toBe(6);
    });

    it('Overheating rolls a dice per heat token: each 5+ is 1 damage and removes a token', () => {
      const { fresh, named, ctxOf, rolls } = setup();
      const s = fresh(7);
      const fort = named(s, 'Conqueror Cogfort');
      const ctx = ctxOf(s);
      answerHeat(ctx, fort.id, FULL_CHARGE_ID, ['cos-get-us-out', 'cos-disengage-safeties']);
      const dice = rolls(ctx, 'Overheating');
      expect(dice).toHaveLength(10);
      const hot = dice.filter((d) => d >= 5).length;
      expect(heatOf(s, fort)).toBe(10 - hot);
      expect(fort.damage).toBe(hot);
    });

    it('Emergency Bellows removes 1 heat token at the end of the turn', () => {
      const { fresh, named, ctxOf } = setup();
      const s = fresh();
      const fort = named(s, 'Conqueror Cogfort');
      s.effects = [
        ...(s.effects ?? []),
        {
          id: HEAT_ID,
          name: 'Heat tokens: 3',
          sourceUnit: fort.id,
          targetUnit: fort.id,
          owner: 0,
          expires: 'battle',
          data: { heat: 3 },
        },
      ];
      EXT.turnEndChoices!(ctxOf(s), 0);
      expect(heatOf(s, fort)).toBe(2);
      const cannonade = named(s, 'Cannonade Cogfort');
      expect(heatOf(s, cannonade)).toBe(0);
    });

    it('Launch Countermeasures! gives -1 to hit for shooting at other friendly SIGMARITE units under orders nearby', () => {
      const { fresh, named, ctxOf, foeWith, hitMod, scenario } = setup();
      const s = fresh();
      const fort = named(s, 'Cannonade Cogfort');
      const tank = named(s, 'Steam Tank');
      placeUnit(scenario, s, fort.id, 30, 20);
      placeUnit(scenario, s, tank.id, 34, 20);
      s.effects = [
        ...(s.effects ?? []),
        {
          id: UNDER_ORDERS_ID,
          name: 'Under orders',
          sourceUnit: tank.id,
          targetUnit: tank.id,
          owner: 0,
          expires: 'battle',
        },
      ];
      answerHeat(ctxOf(s), fort.id, FULL_POWER_ID, ['cos-launch-countermeasures']);
      const foe = foeWith(s, 'INFANTRY');
      const src = 'Launch Countermeasures!';
      expect(hitMod(s, foe, tank, 'shoot', src)).toBe(-1);
      expect(hitMod(s, foe, tank, 'fight', src)).toBe(0);
      expect(hitMod(s, foe, fort, 'shoot', src)).toBe(0);
    });
    it('Calculate Firing Solution! gives 1 hit and 1 wound re-roll for the Godbreaker Cannon', () => {
      const { fresh, named, ctxOf, foeWith, scenario } = setup();
      const s = fresh();
      const fort = named(s, 'Cannonade Cogfort');
      answerHeat(ctxOf(s), fort.id, FULL_POWER_ID, ['cos-calculate-firing-solution']);
      const target = foeWith(s, 'INFANTRY');
      const weapons = profileOf(scenario, fort).weapons;
      const cannon = weapons.find((w) => w.name === 'Godbreaker Cannon')!;
      const other = weapons.find((w) => w.name === 'Breacher Cannon')!;
      const sit = { attacker: fort, target, weapon: cannon, mode: 'shoot' as const };
      const id = 'cos-calculate-firing-solution';
      expect(oneRerolls(scenario, s, sit)).toEqual({ hit: id, wound: id });
      expect(oneRerolls(scenario, s, { ...sit, weapon: other })).toEqual({});
      expect(oneRerolls(scenario, s, { ...sit, mode: 'fight' })).toEqual({});
      const used = spendOneRerolls(s, fort, { hit: id, wound: id }, { hit: true, wound: false });
      expect(used).toEqual(['Calculate Firing Solution!']);
      expect(oneRerolls(scenario, s, sit)).toEqual({ wound: id });
    });
  });

  describe('Special Ammunition and Searing Beam of Light (CS8c)', () => {
    const orders = (s: GameState, u: UnitState) => {
      s.effects = [
        ...(s.effects ?? []),
        {
          id: UNDER_ORDERS_ID,
          name: 'Under orders',
          sourceUnit: u.id,
          targetUnit: u.id,
          owner: 0,
          expires: 'battle',
        },
      ];
    };

    it('Special Ammunition is offered in your shooting phase to a Cannonade under orders', () => {
      const { fresh, named, offered } = setup();
      const s = fresh();
      s.phase = 'shooting';
      const fort = named(s, 'Cannonade Cogfort');
      expect(offered(s, fort, SPECIAL_AMMUNITION_ID)).toHaveLength(0);
      orders(s, fort);
      expect(
        offered(s, fort, SPECIAL_AMMUNITION_ID).map((o) => o.t === 'ability' && o.choice),
      ).toEqual([NULLSHOT_ID, HEAVY_SHOT_ID, GRAPESHOT_ID]);
      fort.shot = true;
      expect(offered(s, fort, SPECIAL_AMMUNITION_ID)).toHaveLength(0);
    });

    it('Nullshot and Heavy Shot change the Godbreaker Cannon only, on a 3+', () => {
      const { fresh, named, use, rolls, foeWith, scenario } = setup();
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const s = fresh(seed);
        s.phase = 'shooting';
        const fort = named(s, 'Cannonade Cogfort');
        orders(s, fort);
        const ctx = use(s, fort, SPECIAL_AMMUNITION_ID, { choice: HEAVY_SHOT_ID });
        const ok = rolls(ctx, 'Special Ammunition')[0]! >= 3;
        const foe = foeWith(s, 'INFANTRY');
        const rend = (name: string) =>
          attackModifiers(scenario, s, {
            attacker: fort,
            target: foe,
            weapon: profileOf(scenario, fort).weapons.find((w) => w.name === name)!,
            mode: 'shoot',
          })
            .filter((m) => m.source === 'Heavy Shot')
            .reduce((a, m) => a + m.value, 0);
        expect(rend('Godbreaker Cannon')).toBe(ok ? 1 : 0);
        expect(rend('Breacher Cannon')).toBe(0);
      }
      const s = fresh();
      s.phase = 'shooting';
      const fort = named(s, 'Cannonade Cogfort');
      s.effects = [
        ...(s.effects ?? []),
        {
          id: NULLSHOT_ID,
          name: 'Nullshot',
          sourceUnit: fort.id,
          targetUnit: fort.id,
          owner: 0,
          expires: 'turn',
        },
      ];
      expect(unitGrants(scenario, s, fort).weaponWardPenalty).toEqual({ 'Godbreaker Cannon': 1 });
    });

    it('Grapeshot: D3 mortal damage on each other enemy unit near the one the Godbreaker shot', () => {
      const { fresh, named, ctxOf, scenario } = setup();
      const s = fresh();
      const fort = named(s, 'Cannonade Cogfort');
      const foes = Object.values(s.units).filter(
        (u) =>
          u.owner === 1 && u.status === 'battlefield' && !profileOf(scenario, u).isFactionTerrain,
      );
      const [a, b, c] = foes as [UnitState, UnitState, UnitState];
      keepOnly(s, [fort.id, a.id, b.id, c.id]);
      placeUnit(scenario, s, fort.id, 10, 10);
      placeUnit(scenario, s, a.id, 30, 20);
      placeUnit(scenario, s, b.id, 30, 23);
      placeUnit(scenario, s, c.id, 50, 40);
      s.effects = [
        ...(s.effects ?? []),
        {
          id: GRAPESHOT_ID,
          name: 'Grapeshot',
          sourceUnit: fort.id,
          targetUnit: fort.id,
          owner: 0,
          expires: 'turn',
        },
      ];
      const ctx = ctxOf(s, [
        {
          t: 'attacks',
          attacker: fort.id,
          target: a.id,
          weapon: 'Godbreaker Cannon',
          mode: 'shoot',
          attacks: 4,
          hits: 0,
          crits: 0,
          wounds: 0,
          unsaved: 0,
          mortal: 0,
          damage: 0,
          warded: 0,
          dice: { hit: [], wound: [], save: [], ward: [] },
        },
      ]);
      s.players[1].rageDice = 0;
      EXT.afterAction!(ctx, 0);
      const hurt = ctx.events.filter((e) => e.t === 'damage' && e.source === 'Grapeshot');
      expect(hurt.map((e) => e.t === 'damage' && e.unit)).toEqual([b.id]);
      expect((s.effects ?? []).some((e) => e.id === GRAPESHOT_ID)).toBe(false);
    });

    it('Searing Beam of Light hits every unit across the line, friend or foe', () => {
      const { fresh, named, use, rolls, scenario, offered } = setup();
      let checked = 0;
      for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
        const s = fresh(seed);
        s.phase = 'shooting';
        const lum = named(s, 'Luminark of Hysh');
        const tank = named(s, 'Steam Tank');
        const foe = Object.values(s.units).find(
          (u) =>
            u.owner === 1 && u.status === 'battlefield' && !profileOf(scenario, u).isFactionTerrain,
        )!;
        keepOnly(s, [lum.id, tank.id, foe.id]);
        placeUnit(scenario, s, lum.id, 10, 20);
        placeUnit(scenario, s, tank.id, 18, 20);
        placeUnit(scenario, s, foe.id, 28, 20);
        s.players[1].rageDice = 0;
        expect(
          beamCrosses(scenario, s, lum, foe)
            .map((u) => u.id)
            .sort(),
        ).toEqual([tank.id, foe.id].sort());
        expect(offered(s, lum, SEARING_BEAM_IDS[0])).toHaveLength(1);
        const ctx = use(s, lum, SEARING_BEAM_IDS[0], { targets: [foe.id] });
        expect(lum.shot).toBe(true);
        const hit = rolls(ctx, 'Searing Beam of Light (2+)')[0]!;
        const damaged = ctx.events.filter(
          (e) => e.t === 'damage' && e.source === 'Searing Beam of Light',
        );
        expect(damaged).toHaveLength(hit >= 2 ? 2 : 0);
        checked++;
      }
      expect(checked).toBe(8);
    });
  });
});
