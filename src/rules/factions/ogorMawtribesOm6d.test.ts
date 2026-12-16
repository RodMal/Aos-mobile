/** The Beastclaw heroes of OM6d: Frostlords and Huskards on Stonehorns and Thundertusks. */
import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import { clearExpiredEffects, getAbility, unitGrants } from '../../engine/abilities/effects.js';
import { endOfMovementAbilities, startOfCombatAbilities } from '../../engine/anyPhase.js';
import { usedWeapon, weaponMods } from '../../engine/combat.js';
import { inflictMortalDamage } from '../../engine/damage.js';
import { canCharge } from '../../engine/eligibility.js';
import { profileOf } from '../../engine/query.js';
import { editable, placeUnit } from '../../engine/test-helpers.js';
import type { GameEvent, GameState, UnitState } from '../../engine/types.js';
import { resolveEruptionOfFury } from '../core/fury.js';
import {
  OGOR_BEASTCLAW_TEST,
  firstDie,
  gutSetup,
  mortalOn,
} from './ogorMawtribesGutbusters.fixtures.js';
import {
  ACCOMPLICES_ID,
  ALPHA_CAVALRY_ID,
  BEAST_ID,
  BLESSED_OF_THE_OLD_ICE_ID,
  BOUNDING_LEAPS_ID,
  BULL_CHARGE_ID,
  CHILLING_ONSLAUGHT_ID,
  COLD_FURY_ID,
  EARTH_SHATTERING_CHARGE_ID,
  ENRAGED_ROAR_ID,
  FREEZING_AURA_ID,
  FROSTLORD_STONEHORN_DAMAGED_ID,
  FROSTLORD_STONEHORN_SKELETON_ID,
  FROSTLORD_THUNDERTUSK_DAMAGED_ID,
  HUNTERS_OF_THE_FROZEN_WILDS_ID,
  HUSKARD_STONEHORN_DAMAGED_ID,
  HUSKARD_STONEHORN_SKELETON_ID,
  HUSKARD_THUNDERTUSK_DAMAGED_ID,
  JUST_A_LITTLE_CLOSER_ID,
  MASTERS_OF_AMBUSH_ID,
  OGOR_MAWTRIBES_EXTENSION as EXT,
  PLOUGH_THE_ICEPATH_ID,
  PRIMAL_BELLOW_ID,
  SABRES_GUTLESS_ID,
  SCOURGE_FROSTLORD_DAMAGED_ID,
  SNOW_PLOUGH_ID,
  STONEHORN_AVALANCHE_ID,
  STONEHORN_BEASTRIDERS_DAMAGED_ID,
  STONEHORN_BEASTRIDERS_SKELETON_ID,
  SWEEPING_TUSKS_ID,
  THE_HUNT_IS_ON_ID,
  THUNDERTUSK_BEASTRIDERS_DAMAGED_ID,
  TRAPPED_ID,
  WINTERS_CRUELTY_ID,
  bellowTargets,
  blessedTargets,
  crueltyTargets,
  shatteringTargets,
} from './ogorMawtribes.js';

/** The 32 OM6d rows of docs/ABILITIES.md. */
const OM6D_IDS = [
  FROSTLORD_STONEHORN_SKELETON_ID,
  FROSTLORD_STONEHORN_DAMAGED_ID,
  EARTH_SHATTERING_CHARGE_ID,
  ENRAGED_ROAR_ID,
  HUSKARD_STONEHORN_DAMAGED_ID,
  HUSKARD_STONEHORN_SKELETON_ID,
  PRIMAL_BELLOW_ID,
  FROSTLORD_THUNDERTUSK_DAMAGED_ID,
  BLESSED_OF_THE_OLD_ICE_ID,
  SWEEPING_TUSKS_ID,
  SCOURGE_FROSTLORD_DAMAGED_ID,
  SNOW_PLOUGH_ID,
  COLD_FURY_ID,
  HUSKARD_THUNDERTUSK_DAMAGED_ID,
  WINTERS_CRUELTY_ID,
  FREEZING_AURA_ID,
  STONEHORN_BEASTRIDERS_DAMAGED_ID,
  STONEHORN_BEASTRIDERS_SKELETON_ID,
  STONEHORN_AVALANCHE_ID,
  THUNDERTUSK_BEASTRIDERS_DAMAGED_ID,
  PLOUGH_THE_ICEPATH_ID,
  CHILLING_ONSLAUGHT_ID,
  ALPHA_CAVALRY_ID,
  HUNTERS_OF_THE_FROZEN_WILDS_ID,
  SABRES_GUTLESS_ID,
  BEAST_ID,
  MASTERS_OF_AMBUSH_ID,
  THE_HUNT_IS_ON_ID,
  BOUNDING_LEAPS_ID,
  ACCOMPLICES_ID,
  JUST_A_LITTLE_CLOSER_ID,
  TRAPPED_ID,
];

const setup = () => gutSetup(OGOR_BEASTCLAW_TEST);

describe('Ogor Mawtribes OM6d abilities match the data', () => {
  it('registers each Beastclaw ability with its BSData id and name', () => {
    const faction = FACTIONS['ogor-mawtribes']!;
    const names = new Map<string, string>();
    for (const ws of faction.warscrolls) for (const a of ws.abilities) names.set(a.id, a.name);
    expect(new Set(OM6D_IDS).size).toBe(32);
    for (const id of OM6D_IDS) {
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });
});

describe('Ogor Mawtribes Beastclaw heroes (OM6d)', () => {
  it.each([
    [FROSTLORD_STONEHORN_DAMAGED_ID, 'Frostlord on Stonehorn', "Stonehorn's Rock-hard Horns", 4],
    [HUSKARD_STONEHORN_DAMAGED_ID, 'Huskard on Stonehorn', "Stonehorn's Rock-hard Horns", 4],
    [STONEHORN_BEASTRIDERS_DAMAGED_ID, 'Stonehorn Beastriders', "Stonehorn's Rock-hard Horns", 4],
    [FROSTLORD_THUNDERTUSK_DAMAGED_ID, 'Frostlord on Thundertusk', "Thundertusk's Colossal", 2],
    [
      SCOURGE_FROSTLORD_DAMAGED_ID,
      'Frostlord on Thundertusk (Scourge of Aqshy)',
      "Thundertusk's Colossal",
      2,
    ],
    [HUSKARD_THUNDERTUSK_DAMAGED_ID, 'Huskard on Thundertusk', "Thundertusk's Colossal", 2],
    [THUNDERTUSK_BEASTRIDERS_DAMAGED_ID, 'Thundertusk Beastriders', "Thundertusk's Colossal", 2],
  ])(
    'Battle Damaged (%s, %s): %s has %i attacks from 10 damage points',
    (_id, unitName, weapon, attacks) => {
      const { scenario, fresh, named } = setup();
      const s = fresh();
      const u = named(s, unitName);
      const w = profileOf(scenario, u).weapons.find((x) => x.name.startsWith(weapon))!;
      u.damage = 9;
      expect(usedWeapon(scenario, s, u, w).attacks).toEqual(w.attacks);
      u.damage = 10;
      expect(usedWeapon(scenario, s, u, w).attacks.plus).toBe(attacks);
    },
  );

  it.each([
    [FROSTLORD_STONEHORN_SKELETON_ID, 'Frostlord on Stonehorn'],
    [HUSKARD_STONEHORN_SKELETON_ID, 'Huskard on Stonehorn'],
    [STONEHORN_BEASTRIDERS_SKELETON_ID, 'Stonehorn Beastriders'],
  ])('Stone Skeleton (%s, %s): the first damage point in each phase is ignored', (_id, name) => {
    const { fresh, ctxOf, named } = setup();
    const s = fresh();
    const u = named(s, name);
    const hit = () =>
      inflictMortalDamage(ctxOf(s), s.units[u.id]!, 2, 'test', { noWard: true, immediate: true });
    hit();
    expect(s.units[u.id]!.damage).toBe(1);
    hit();
    expect(s.units[u.id]!.damage).toBe(3);
    // Not for another unit.
    const gnoblars = named(s, 'Gnoblars');
    inflictMortalDamage(ctxOf(s), gnoblars, 1, 'test', { noWard: true, immediate: true });
    expect(s.units[gnoblars.id]!.models.filter((m) => !m.alive)).toHaveLength(1);
    // A new phase: the first point is ignored again.
    clearExpiredEffects(s, 'phase');
    hit();
    expect(s.units[u.id]!.damage).toBe(4);
  });

  it(`Earth-Shattering Charge (${EARTH_SHATTERING_CHARGE_ID}): D3 mortal damage, then a 2D6" move that ends in combat`, () => {
    const { scenario, engine, fresh, named, foe, gapFor, only, option } = setup();
    const s0 = fresh();
    s0.phase = 'charge';
    const horn = named(s0, 'Frostlord on Stonehorn');
    const dryads = foe(s0, 'Dryads');
    only(s0, [horn, dryads]);
    placeUnit(scenario, s0, horn.id, 30, 30);
    placeUnit(scenario, s0, dryads.id, 30, 30 + gapFor(horn, dryads));
    // Only after a charge.
    expect(option(s0, horn, EARTH_SHATTERING_CHARGE_ID)).toBeUndefined();
    s0.units[horn.id]!.charged = true;
    expect(shatteringTargets(scenario, s0, s0.units[horn.id]!).map((u) => u.id)).toEqual([
      dryads.id,
    ]);
    expect(option(s0, horn, EARTH_SHATTERING_CHARGE_ID)).toMatchObject({ targets: [dryads.id] });
    // Not after Bull Charge.
    const bulled = editable(s0);
    bulled.units[horn.id]!.abilitiesUsed = [BULL_CHARGE_ID];
    expect(option(bulled, bulled.units[horn.id]!, EARTH_SHATTERING_CHARGE_ID)).toBeUndefined();
    const r = engine.apply(editable(s0), {
      t: 'ability',
      unit: horn.id,
      abilityId: EARTH_SHATTERING_CHARGE_ID,
      target: dryads.id,
    });
    const d3 = firstDie(r.events);
    expect(mortalOn(r.state, r.events, dryads.id)).toBe(d3);
    const twoD6 = r.events.find((e) => e.t === 'roll' && e.label.includes('2D6'));
    const top = r.state.stack.find((f) => f.t === 'place' && f.unit === horn.id);
    expect(top).toMatchObject({
      extraMove: true,
      throughCombat: true,
      stayInCombatWith: [dryads.id],
      allowance: twoD6 && twoD6.t === 'roll' ? twoD6.dice[0]! + twoD6.dice[1]! : -1,
    });
    // Bull Charge is no longer offered after it (it is a Rampage-free unit ability once per turn).
    const after = editable(r.state);
    after.stack = [];
    expect(option(after, after.units[horn.id]!, EARTH_SHATTERING_CHARGE_ID)).toBeUndefined();
  });

  it(`Enraged Roar (${ENRAGED_ROAR_ID}): +1 Attacks for Companion weapons of other units in the damaged Frostlord's combat range`, () => {
    const { scenario, fresh, ctxOf, named, gapFor, only } = setup();
    const s = fresh();
    const horn = named(s, 'Frostlord on Stonehorn');
    const riders = named(s, 'Stonehorn Beastriders');
    const mournfang = named(s, 'Mournfang Pack');
    only(s, [horn, riders, mournfang]);
    placeUnit(scenario, s, horn.id, 30, 30);
    placeUnit(scenario, s, riders.id, 30 + gapFor(horn, riders), 30);
    placeUnit(scenario, s, mournfang.id, 30, 60);
    EXT.startOfPhase!(ctxOf(s), 0);
    const hooves = profileOf(scenario, riders).weapons.find((w) => w.name.startsWith('Stonehorn'))!;
    const punches = profileOf(scenario, riders).weapons.find((w) => w.name.startsWith('Punches'))!;
    const tusks = profileOf(scenario, mournfang).weapons.find((w) =>
      w.name.startsWith('Mournfang'),
    )!;
    const ownHooves = profileOf(scenario, horn).weapons.find((w) =>
      w.name.startsWith('Stonehorn'),
    )!;
    const attacks = (u: UnitState, w: typeof hooves) =>
      usedWeapon(scenario, s, s.units[u.id]!, w).attacks.plus;
    expect(attacks(riders, hooves)).toBe(hooves.attacks.plus);
    s.units[horn.id]!.damage = 1;
    expect(attacks(riders, hooves)).toBe(hooves.attacks.plus + 1);
    // Not a non-Companion weapon, not a unit out of range, not the Frostlord itself.
    expect(attacks(riders, punches)).toBe(punches.attacks.plus);
    expect(attacks(mournfang, tusks)).toBe(tusks.attacks.plus);
    expect(attacks(horn, ownHooves)).toBe(ownHooves.attacks.plus);
  });

  it(`Primal Bellow (${PRIMAL_BELLOW_ID}): on a 4+ (+2 after a charge), Crit (2 Hits) for a friend's Companion weapons or -1 to hit for a foe`, () => {
    const { scenario, fresh, ctxOf, named, foe, gapFor, only } = setup();
    const s0 = fresh();
    s0.phase = 'combat';
    const husk = named(s0, 'Huskard on Stonehorn');
    const riders = named(s0, 'Stonehorn Beastriders');
    const durthu = foe(s0, 'Spirit of Durthu');
    only(s0, [husk, riders, durthu]);
    placeUnit(scenario, s0, husk.id, 30, 30);
    placeUnit(scenario, s0, riders.id, 30 + gapFor(husk, riders), 30);
    placeUnit(scenario, s0, durthu.id, 30, 30 + gapFor(husk, durthu));
    expect(bellowTargets(scenario, s0, husk).map((u) => u.id)).toEqual([
      husk.id,
      riders.id,
      durthu.id,
    ]);
    expect(startOfCombatAbilities(scenario, s0, 0)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ abilityId: PRIMAL_BELLOW_ID, unit: husk.id }),
      ]),
    );
    const hooves = profileOf(scenario, riders).weapons.find((w) => w.name.startsWith('Stonehorn'))!;
    const sword = profileOf(scenario, durthu).weapons.find((w) => w.name === 'Guardian Sword')!;
    const seen = new Set<string>();
    for (let rng = 1; rng < 80 && seen.size < 4; rng++) {
      for (const charged of [false, true]) {
        const s = editable({ ...s0, rng });
        s.units[husk.id]!.charged = charged;
        const friend = rng % 2 === 0;
        const ctx = ctxOf(s);
        EXT.useAbility!(ctx, {
          t: 'ability',
          unit: husk.id,
          abilityId: PRIMAL_BELLOW_ID,
          target: friend ? riders.id : durthu.id,
        });
        const works = firstDie(ctx.events) + (charged ? 2 : 0) >= 4;
        if (friend) {
          const tags = usedWeapon(scenario, s, s.units[riders.id]!, hooves).abilities.map(
            (a) => a.t,
          );
          expect(tags.includes('crit2Hits')).toBe(works);
        } else {
          expect(weaponMods(scenario, s, s.units[durthu.id]!, husk, sword, 'fight').hit).toBe(
            works ? -1 : 0,
          );
        }
        seen.add(`${friend}:${works}`);
        // Once per turn (army).
        expect(
          startOfCombatAbilities(scenario, s, 0).some((o) => o.abilityId === PRIMAL_BELLOW_ID),
        ).toBe(false);
      }
    }
    expect(seen.size).toBe(4);
  });

  it(`Blessed of the Old Ice (${BLESSED_OF_THE_OLD_ICE_ID}): on a 3+ a unit wholly within 12" can shoot and charge after a run or retreat`, () => {
    const { scenario, engine, fresh, named, only, option } = setup();
    const s0 = fresh();
    s0.phase = 'movement';
    const tusk = named(s0, 'Frostlord on Thundertusk');
    const mournfang = named(s0, 'Mournfang Pack');
    const yhetees = named(s0, 'Icefall Yhetees');
    only(s0, [tusk, mournfang, yhetees]);
    placeUnit(scenario, s0, tusk.id, 30, 30);
    placeUnit(scenario, s0, mournfang.id, 36, 30);
    placeUnit(scenario, s0, yhetees.id, 30, 60);
    expect(blessedTargets(scenario, s0, tusk).map((u) => u.id)).toEqual(
      expect.arrayContaining([tusk.id, mournfang.id]),
    );
    expect(blessedTargets(scenario, s0, tusk).map((u) => u.id)).not.toContain(yhetees.id);
    // Your movement phase only.
    const theirs = editable(s0);
    theirs.active = 1;
    expect(option(theirs, theirs.units[tusk.id]!, BLESSED_OF_THE_OLD_ICE_ID)).toBeUndefined();
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 60 && seen.size < 2; rng++) {
      const r = engine.apply(editable({ ...s0, rng }), {
        t: 'ability',
        unit: tusk.id,
        abilityId: BLESSED_OF_THE_OLD_ICE_ID,
        target: mournfang.id,
      });
      const blessed = firstDie(r.events) >= 3;
      const g = unitGrants(scenario, r.state, r.state.units[mournfang.id]!);
      expect(!!(g.runAndCharge && g.runAndShoot && g.retreatAndCharge && g.retreatAndShoot)).toBe(
        blessed,
      );
      seen.add(blessed);
      expect(option(r.state, r.state.units[tusk.id]!, BLESSED_OF_THE_OLD_ICE_ID)).toBeUndefined();
    }
    expect(seen.size).toBe(2);
  });

  it(`Sweeping Tusks (${SWEEPING_TUSKS_ID}): a dice per model in the target, 1 mortal damage per 5+`, () => {
    const { scenario, engine, fresh, named, foe, gapFor, only, option } = setup();
    const s0 = fresh();
    s0.phase = 'movement';
    const tusk = named(s0, 'Frostlord on Thundertusk');
    const dryads = foe(s0, 'Dryads');
    only(s0, [tusk, dryads]);
    placeUnit(scenario, s0, tusk.id, 30, 30);
    expect(option(s0, tusk, SWEEPING_TUSKS_ID)).toBeUndefined();
    placeUnit(scenario, s0, dryads.id, 30, 30 + gapFor(tusk, dryads));
    expect(option(s0, tusk, SWEEPING_TUSKS_ID)).toMatchObject({ targets: [dryads.id] });
    // Any movement phase: in the opponent's, once they have finished it.
    const theirs = editable(s0);
    theirs.active = 1;
    expect(endOfMovementAbilities(scenario, theirs, 0)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ abilityId: SWEEPING_TUSKS_ID, unit: tusk.id }),
      ]),
    );
    const models = dryads.models.filter((m) => m.alive).length;
    for (const rng of [1, 2, 3]) {
      const r = engine.apply(editable({ ...s0, rng }), {
        t: 'ability',
        unit: tusk.id,
        abilityId: SWEEPING_TUSKS_ID,
        target: dryads.id,
      });
      const roll = r.events.find((e) => e.t === 'roll' && e.label.startsWith('Sweeping'));
      const dice = roll && roll.t === 'roll' ? roll.dice : [];
      expect(dice).toHaveLength(models);
      expect(mortalOn(r.state, r.events, dryads.id)).toBe(dice.filter((d) => d >= 5).length);
    }
  });

  it(`Snow Plough (${SNOW_PLOUGH_ID}): charge from combat; a charge roll of 2 or less is not a charge`, () => {
    const { scenario, engine, fresh, ctxOf, named, foe, gapFor, only, option } = setup();
    const s0 = fresh();
    s0.phase = 'charge';
    const scourge = named(s0, 'Frostlord on Thundertusk (Scourge of Aqshy)');
    const dryads = foe(s0, 'Dryads');
    const durthu = foe(s0, 'Spirit of Durthu');
    only(s0, [scourge, dryads, durthu]);
    placeUnit(scenario, s0, scourge.id, 30, 30);
    placeUnit(scenario, s0, durthu.id, 30, 40);
    // Only while in combat.
    expect(option(s0, scourge, SNOW_PLOUGH_ID)).toBeUndefined();
    placeUnit(scenario, s0, dryads.id, 30, 30 - gapFor(scourge, dryads));
    expect(canCharge(scenario, s0, s0.units[scourge.id]!)).toBe(false);
    expect(option(s0, scourge, SNOW_PLOUGH_ID)).toBeDefined();
    const s = editable(
      engine.apply(s0, { t: 'ability', unit: scourge.id, abilityId: SNOW_PLOUGH_ID }).state,
    );
    expect(canCharge(scenario, s, s.units[scourge.id]!)).toBe(true);
    expect(option(s, s.units[scourge.id]!, SNOW_PLOUGH_ID)).toBeUndefined();
    // A charge roll of 2: it does not count as having charged.
    const low = editable(s);
    low.units[scourge.id]!.chargeDeclared = true;
    low.units[scourge.id]!.charged = true;
    EXT.afterAction!(
      ctxOf(low, [{ t: 'chargeRoll', unit: scourge.id, dice: [1, 1], success: true }]),
      0,
    );
    expect(low.units[scourge.id]!.charged).toBe(false);
    // A charge roll of 3: it does.
    const high = editable(s);
    high.units[scourge.id]!.chargeDeclared = true;
    high.units[scourge.id]!.charged = true;
    EXT.afterAction!(
      ctxOf(high, [{ t: 'chargeRoll', unit: scourge.id, dice: [1, 2], success: true }]),
      0,
    );
    expect(high.units[scourge.id]!.charged).toBe(true);
    expect(unitGrants(scenario, high, high.units[scourge.id]!).chargeInCombat).toBeUndefined();
  });

  it(`Cold Fury (${COLD_FURY_ID}): Eruption of Fury deals 3 per 6 to each engaged enemy and 1 per 1 to itself`, () => {
    const { scenario, fresh, ctxOf, named, foe, gapFor, only } = setup();
    const s0 = fresh();
    s0.phase = 'combat';
    const scourge = named(s0, 'Frostlord on Thundertusk (Scourge of Aqshy)');
    const tusk = named(s0, 'Frostlord on Thundertusk');
    const durthu = foe(s0, 'Spirit of Durthu');
    only(s0, [scourge, durthu]);
    expect(unitGrants(scenario, s0, scourge).coldFury).toBe(true);
    expect(unitGrants(scenario, s0, tusk).coldFury).toBeUndefined();
    placeUnit(scenario, s0, scourge.id, 30, 30);
    placeUnit(scenario, s0, durthu.id, 30, 30 + gapFor(scourge, durthu));
    const spear = profileOf(scenario, scourge).weapons.find((w) => w.name === 'Frost Spear')!;
    let checked = 0;
    for (let rng = 1; rng < 200 && checked < 3; rng++) {
      const s = editable({ ...s0, rng });
      s.players[0].rageDice = 3;
      const events: GameEvent[] = [];
      const res = resolveEruptionOfFury(
        ctxOf(s, events),
        s.units[scourge.id]!,
        s.units[durthu.id]!,
        spear,
        3,
      );
      if (res.opponentFuryGained === 0 && res.selfMortalDamage === 0) continue;
      expect(res.mortalDamageBySixes).toBe(3 * res.opponentFuryGained);
      // No D3 is rolled for the 6s or the 1s.
      expect(events.some((e) => e.t === 'roll' && e.label.startsWith('Eruption of Fury ('))).toBe(
        false,
      );
      expect(res.selfMortalDamage).toBeLessThanOrEqual(3);
      checked++;
    }
    expect(checked).toBe(3);
  });

  it(`Winter's Cruelty (${WINTERS_CRUELTY_ID}): roll at most the Ice Blast damage for -1 Damage on the target's weapons`, () => {
    const { scenario, engine, fresh, ctxOf, named, foe, only, option } = setup();
    const s0 = fresh();
    s0.phase = 'shooting';
    const husk = named(s0, 'Huskard on Thundertusk');
    const durthu = foe(s0, 'Spirit of Durthu');
    const dryads = foe(s0, 'Dryads');
    only(s0, [husk, durthu, dryads]);
    placeUnit(scenario, s0, husk.id, 30, 30);
    placeUnit(scenario, s0, durthu.id, 30, 42);
    placeUnit(scenario, s0, dryads.id, 50, 42);
    expect(option(s0, husk, WINTERS_CRUELTY_ID)).toBeUndefined();
    const attack = (weapon: string, target: string, damage: number) =>
      ({
        t: 'attacks',
        attacker: husk.id,
        target,
        weapon,
        mode: 'shoot',
        attacks: 1,
        hits: 1,
        crits: 0,
        wounds: 1,
        unsaved: 1,
        mortal: 0,
        damage,
        warded: 0,
        dice: { hit: [], wound: [], save: [], ward: [] },
      }) as GameEvent;
    // Only Ice Blast damage counts.
    EXT.afterAction!(
      ctxOf(s0, [attack('Ice Blast', durthu.id, 3), attack('Chaintrap', dryads.id, 3)]),
      0,
    );
    expect(crueltyTargets(scenario, s0, husk).map((u) => u.id)).toEqual([durthu.id]);
    expect(option(s0, husk, WINTERS_CRUELTY_ID)).toMatchObject({ targets: [durthu.id] });
    const sword = profileOf(scenario, durthu).weapons.find((w) => w.name === 'Guardian Sword')!;
    const blast = profileOf(scenario, durthu).weapons.find((w) => w.name === 'Verdant Blast')!;
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 60 && seen.size < 2; rng++) {
      const r = engine.apply(editable({ ...s0, rng }), {
        t: 'ability',
        unit: husk.id,
        abilityId: WINTERS_CRUELTY_ID,
        target: durthu.id,
      });
      const chilled = firstDie(r.events) <= 3;
      const d = r.state.units[durthu.id]!;
      expect(usedWeapon(scenario, r.state, d, sword).damage.plus).toBe(chilled ? 3 : 4);
      expect(usedWeapon(scenario, r.state, d, blast).damage.plus).toBe(chilled ? 1 : 2);
      seen.add(chilled);
      // Until the start of your next turn: it lasts through the opponent's turn.
      if (chilled) {
        const later = editable(r.state);
        clearExpiredEffects(later, 'turn');
        expect(usedWeapon(scenario, later, later.units[durthu.id]!, sword).damage.plus).toBe(3);
      }
    }
    expect(seen.size).toBe(2);
    // Damage from an earlier phase does not count.
    const next = editable(s0);
    next.phase = 'combat';
    expect(crueltyTargets(scenario, next, husk)).toEqual([]);
  });

  it(`Freezing Aura (${FREEZING_AURA_ID}): if the Huskard did not charge, on a 3+ -1 Attacks for the target's melee weapons`, () => {
    const { scenario, fresh, ctxOf, named, foe, gapFor, only } = setup();
    const s0 = fresh();
    s0.phase = 'combat';
    const husk = named(s0, 'Huskard on Thundertusk');
    const durthu = foe(s0, 'Spirit of Durthu');
    only(s0, [husk, durthu]);
    placeUnit(scenario, s0, husk.id, 30, 30);
    placeUnit(scenario, s0, durthu.id, 30, 30 + gapFor(husk, durthu));
    const offered = (s: GameState) =>
      startOfCombatAbilities(scenario, s, 0).find((o) => o.abilityId === FREEZING_AURA_ID);
    expect(offered(s0)).toMatchObject({ unit: husk.id, targets: [durthu.id] });
    const charged = editable(s0);
    charged.units[husk.id]!.charged = true;
    expect(offered(charged)).toBeUndefined();
    const sword = profileOf(scenario, durthu).weapons.find((w) => w.name === 'Guardian Sword')!;
    const blast = profileOf(scenario, durthu).weapons.find((w) => w.name === 'Verdant Blast')!;
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 60 && seen.size < 2; rng++) {
      const s = editable({ ...s0, rng });
      const ctx = ctxOf(s);
      EXT.useAbility!(ctx, {
        t: 'ability',
        unit: husk.id,
        abilityId: FREEZING_AURA_ID,
        target: durthu.id,
      });
      const frozen = firstDie(ctx.events) >= 3;
      const d = s.units[durthu.id]!;
      expect(usedWeapon(scenario, s, d, sword).attacks.plus).toBe(
        frozen ? sword.attacks.plus - 1 : sword.attacks.plus,
      );
      // Shooting attacks are not affected.
      expect(usedWeapon(scenario, s, d, blast).attacks).toEqual(blast.attacks);
      seen.add(frozen);
      expect(offered(s)).toBeUndefined();
    }
    expect(seen.size).toBe(2);
  });
});
