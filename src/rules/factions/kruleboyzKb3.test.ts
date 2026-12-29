import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import {
  abilityWeapon,
  critOnOf,
  getAbility,
  strikeOrder,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { eligibleUnbinders, remainingPowerLevel } from '../../engine/abilities/magic.js';
import { weaponTargets } from '../../engine/combat.js';
import { inflictMortalDamage } from '../../engine/damage.js';
import { profileOf } from '../../engine/query.js';
import { isUnitVisible } from '../../engine/terrain.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Action, Frame, GameState } from '../../engine/types.js';
import * as KB from './kruleboyz.js';
import { krewKit, notes } from './kruleboyz.fixtures.js';
import { KRULEBOYZ_EXTENSION as EXT, readState, stateOf, trickNeeds } from './kruleboyzCore.js';
import { BLACK_PIT_ID } from './kruleboyzLores.js';

const units = [
  {
    name: 'Killaboss with Stab-grot',
    regiment: 0,
    general: true,
    enhancements: ['Slippery Skumbag', "Mork's Eye Pebble"],
  },
  { name: 'Hobgrot Slittaboss', regiment: 0, enhancements: ['Egomaniak', 'Woggly Bogstikk'] },
  {
    name: 'Swampcalla Shaman with Pot-grot',
    regiment: 0,
    enhancements: ['Swamp Staff'],
  },
  {
    name: 'Murknob with Belcha-banna',
    regiment: 1,
    enhancements: ['Backstabba', 'Spell in a Rattle'],
  },
  {
    name: 'Killaboss on Great Gnashtoof',
    regiment: 1,
    enhancements: ['Tattermask', 'Eye-biter Ash', 'Swamp Staff'],
  },
  { name: 'Breaka-boss on Mirebrute Troggoth', regiment: 1, enhancements: ["Sly 'Un"] },
  { name: 'Snatchaboss on Sludgeraker Beast', regiment: 2, enhancements: ["Quick 'Un"] },
  { name: 'Killaboss on Corpse-rippa Vulcha', regiment: 2, enhancements: ["Spittin' 'Un"] },
  { name: 'Gutrippaz', regiment: 2 },
  { name: 'Hobgrot Slittaz', regiment: 3 },
  { name: 'Man-skewer Boltboyz', regiment: 3 },
  { name: 'Man-skewer Boltboyz', regiment: 3 },
  { name: 'Man-skewer Boltboyz', regiment: 4 },
  { name: 'Beast-skewer Killbow', regiment: 4 },
];
const kitOf = (formation: string) =>
  krewKit(units, { formation, factionTerrain: 'Skaregob Totem' });
const kit = kitOf('Middul Finga');
const { scenario } = kit;
const ids = units.map((_, i) => `0:${i}`);
const [KILLABOSS, SLITTABOSS, SHAMAN, MURKNOB, GNASH, BREAKA, SNATCHA] = ids as [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];
const [VULCHA, GUTRIPPAZ, SLITTAZ, BOLTS, BOLTS2, BOLTS3, KILLBOW] = ids.slice(7) as [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];
const TOTEM = '0:terrain';
const [ALARIELLE, DURTHU, DRYADS] = ['1:0', '1:2', '1:6'] as const;

type Place = Extract<Frame, { t: 'place' }>;
const place = (s: GameState) => s.stack[s.stack.length - 1] as Place;
const grants = (s: GameState, id: string, k = kit) => unitGrants(k.scenario, s, s.units[id]!);
const weapon = (s: GameState, id: string, name: string, k = kit) =>
  abilityWeapon(
    k.scenario,
    s,
    s.units[id]!,
    profileOf(k.scenario, s.units[id]!).weapons.find((w) => w.name === name)!,
  );
const critOn = (s: GameState, id: string, target: string, name: string) =>
  critOnOf(scenario, s, {
    attacker: s.units[id]!,
    target: s.units[target]!,
    weapon: weapon(s, id, name),
    mode: 'fight',
  });
const strikesLast = (s: GameState, id: string) =>
  strikeOrder(scenario, s, s.units[id]!) === 'strikeLast';

describe('Kruleboyz battle traits (KB3)', () => {
  it('registers every trait, formation and enhancement under its BSData id', () => {
    const f = FACTIONS.kruleboyz;
    const all = [
      ...f.battleTraits,
      ...f.battleFormations.flatMap((x) => x.abilities),
      ...f.enhancements.flatMap((g) => g.options.map((e) => e.ability)),
    ];
    expect(all).toHaveLength(21);
    for (const a of all)
      expect([a.name, getAbility(a.id)?.name, getAbility(a.id)?.bsdata]).toEqual([
        a.name,
        a.name,
        true,
      ]);
  });

  it('Dirty Tricks: each one used in a battle round makes the next roll harder', () => {
    const s = kit.fresh([KILLABOSS, GUTRIPPAZ, SLITTAZ, DRYADS]);
    placeUnit(scenario, s, DRYADS, 50, 40);
    expect(trickNeeds(s, 0)).toBe(2);
    kit.use(s, KILLABOSS, KB.VENOM_WEAPONS_ID, GUTRIPPAZ, [1]);
    // A trick that failed was used all the same.
    expect(trickNeeds(s, 0)).toBe(3);
    expect(s.effects!.some((e) => e.id === KB.VENOM_WEAPONS_ID)).toBe(false);
    kit.use(s, KILLABOSS, KB.SNEAKY_SNEAKIN_ID, SLITTAZ, [2]);
    expect(s.stack).toHaveLength(0);
    expect(trickNeeds(s, 0)).toBe(4);
    stateOf(s, 0).tricks!.used = 7;
    expect(trickNeeds(s, 0)).toBe(5);
    s.round += 1;
    expect(trickNeeds(s, 0)).toBe(2);
  });

  it('Venom-encrusted Weapons: an Infantry unit scores critical hits on 5+ until your next turn', () => {
    const s = kit.fresh([KILLABOSS, GUTRIPPAZ, BREAKA, DRYADS]);
    kit.near(s, GUTRIPPAZ, DRYADS, 1);
    const option = kit.engine
      .unitOptions(s, KILLABOSS)
      .find((o) => o.t === 'ability' && o.abilityId === KB.VENOM_WEAPONS_ID);
    expect(option?.t === 'ability' && [...option.targets].sort()).toEqual([KILLABOSS, GUTRIPPAZ]);
    kit.use(s, KILLABOSS, KB.VENOM_WEAPONS_ID, GUTRIPPAZ, [2]);
    expect(critOn(s, GUTRIPPAZ, DRYADS, 'Stikka or Hacka')).toBe(5);
    expect(critOn(s, KILLABOSS, DRYADS, 'Boss-hacka')).toBe(6);
    expect(s.effects!.find((e) => e.id === KB.VENOM_WEAPONS_ID)?.expires).toBe('startOfNextTurn');
    expect(kit.offered(s, KILLABOSS)).not.toContain(KB.VENOM_WEAPONS_ID);
  });

  it('Lethal Surprise: a charger in combat takes D3 and loses Charge (+1 Damage)', () => {
    const s = kit.fresh([KILLABOSS, GUTRIPPAZ, DURTHU, DRYADS], 'charge', 1);
    kit.near(s, GUTRIPPAZ, DURTHU, 1);
    const offers = () =>
      EXT.endOfPhaseOptions!(scenario, s, 0).find((o) => o.abilityId === KB.LETHAL_SURPRISE_ID);
    expect(offers()).toBeUndefined();
    s.units[DURTHU]!.charged = true;
    expect(offers()?.targets).toEqual([DURTHU]);
    kit.use(s, KILLABOSS, KB.LETHAL_SURPRISE_ID, DURTHU, [2, 3]);
    expect(kit.hurt(s, DURTHU)).toBeGreaterThan(0);
    const lance = {
      ...profileOf(scenario, s.units[DURTHU]!).weapons[0]!,
      abilities: [{ t: 'chargeDamage' as const, value: 1 }],
    };
    expect(abilityWeapon(scenario, s, s.units[DURTHU]!, lance).abilities).toEqual([]);
  });

  it("Sneaky Sneakin': an Infantry unit of up to 10 models turns up near terrain", () => {
    const s = kit.fresh([KILLABOSS, GUTRIPPAZ, SLITTAZ, DRYADS]);
    placeUnit(scenario, s, DRYADS, 50, 40);
    kit.near(s, SLITTAZ, DRYADS, 2, 40, 40);
    const targets = () =>
      kit.engine
        .unitOptions(s, KILLABOSS)
        .flatMap((o) =>
          o.t === 'ability' && o.abilityId === KB.SNEAKY_SNEAKIN_ID ? o.targets : [],
        );
    expect(targets().sort()).toEqual([KILLABOSS, GUTRIPPAZ]);
    // Not one that has been the target of a Dirty Trick this turn.
    kit.use(s, KILLABOSS, KB.VENOM_WEAPONS_ID, GUTRIPPAZ, [6]);
    expect(targets()).toEqual([KILLABOSS]);
    kit.use(s, KILLABOSS, KB.SNEAKY_SNEAKIN_ID, KILLABOSS, [3]);
    expect(place(s)).toMatchObject({
      unit: KILLABOSS,
      reason: 'relocate',
      minEnemyGap: 9,
      relocate: { kind: 'frosts', reach: 3 },
    });
    s.stack = [];
    expect(kit.offered(s, KILLABOSS)).not.toContain(KB.SNEAKY_SNEAKIN_ID);
  });

  it('Noisy Racket: an enemy in combat with your units has Strike-last', () => {
    const s = kit.fresh([KILLABOSS, GUTRIPPAZ, DURTHU, DRYADS], 'combat');
    placeUnit(scenario, s, DRYADS, 50, 40);
    kit.near(s, GUTRIPPAZ, DURTHU, 1);
    expect(kit.targetsOf(s, KILLABOSS, KB.NOISY_RACKET_ID)).toEqual([DURTHU]);
    kit.use(s, KILLABOSS, KB.NOISY_RACKET_ID, DURTHU, [2]);
    expect(strikesLast(s, DURTHU)).toBe(true);
  });

  it('Sinister Stare: +1 to the roll near the Totem, 18" with a Shouty Boss on it', () => {
    const s = kit.fresh([KILLABOSS, SLITTABOSS, GUTRIPPAZ, DRYADS, TOTEM]);
    placeUnit(scenario, s, DRYADS, 50, 40);
    placeUnit(scenario, s, TOTEM, 10, 10);
    kit.near(s, TOTEM, GUTRIPPAZ, 2, 10, 10);
    expect(profileOf(scenario, s.units[TOTEM]!).name).toBe('Skaregob Totem');
    stateOf(s, 0).tricks = { round: s.round, used: 1 };
    const label = (ctx: ReturnType<typeof kit.ctx>) =>
      ctx.events.flatMap((e) => (e.t === 'roll' ? [e.label] : []))[0];
    // Needs 3+: a 2 is enough beside the Totem.
    const ctx = kit.use(s, KILLABOSS, KB.VENOM_WEAPONS_ID, GUTRIPPAZ, [2]);
    expect(label(ctx)).toBe('Venom-encrusted Weapons (3+, +1 Sinister Stare)');
    expect(critOn(s, GUTRIPPAZ, DRYADS, 'Stikka or Hacka')).toBe(5);
    // 15" away: only while a Shouty Boss shouts.
    placeUnit(scenario, s, KILLABOSS, 24, 10);
    const again = () => {
      s.players[0].usedOncePerTurn = [];
      return label(kit.use(s, KILLABOSS, KB.VENOM_WEAPONS_ID, KILLABOSS, [6]));
    };
    expect(again()).toBe('Venom-encrusted Weapons (4+)');
    s.units[SLITTABOSS]!.aboard = { on: TOTEM, profileId: s.units[TOTEM]!.profileId };
    expect(again()).toBe('Venom-encrusted Weapons (5+, +1 Sinister Stare)');
  });
});

describe('Kruleboyz battle formations (KB3)', () => {
  it("Ded Sneaky: Sneaky Sneakin' twice a turn, and no more", () => {
    const k = kitOf('Light Finga');
    const s = k.fresh([KILLABOSS, GUTRIPPAZ, SLITTAZ, BOLTS, DRYADS]);
    placeUnit(k.scenario, s, DRYADS, 50, 40);
    for (const [target, dice] of [
      [GUTRIPPAZ, 6],
      [SLITTAZ, 1],
    ] as const) {
      expect(k.offered(s, KILLABOSS)).toContain(KB.SNEAKY_SNEAKIN_ID);
      k.use(s, KILLABOSS, KB.SNEAKY_SNEAKIN_ID, target, [dice]);
      s.stack = [];
    }
    expect(k.offered(s, KILLABOSS)).not.toContain(KB.SNEAKY_SNEAKIN_ID);
  });

  it('Meanest Beasts: Companion weapons have Crit (2 Hits)', () => {
    const k = kitOf('Trophy Finga');
    const s = k.fresh([BREAKA, VULCHA, DRYADS]);
    const has = (id: string, name: string) =>
      weapon(s, id, name, k).abilities.some((a) => a.t === 'crit2Hits');
    expect(has(BREAKA, "Mirebrute's Clubs")).toBe(true);
    expect(has(VULCHA, "Vulcha's Stinger")).toBe(true);
    expect(has(BREAKA, 'Bident-goad')).toBe(false);
    expect(
      weapon(kit.fresh([BREAKA]), BREAKA, "Mirebrute's Clubs").abilities.some(
        (a) => a.t === 'crit2Hits',
      ),
    ).toBe(false);
  });

  it('Swamp Shroud: a unit wholly within 3" of terrain cannot be seen from more than 12"', () => {
    const k = kitOf('Kruleboyz Klaw');
    const s = k.fresh([SHAMAN, DURTHU, TOTEM]);
    placeUnit(k.scenario, s, TOTEM, 30, 22);
    const sees = (gap: number, x: number) => {
      placeUnit(k.scenario, s, SHAMAN, x, 22);
      k.near(s, SHAMAN, DURTHU, gap, x, 22);
      // Whatever the terrain between them does: the shroud alone is asked.
      const eff = s.effects!.find((e) => e.id === KB.SWAMP_SHROUD_ID)!;
      return !getAbility(KB.SWAMP_SHROUD_ID)!.effectAuraHidesUnit!(
        eff,
        s.units[DURTHU]!,
        s.units[SHAMAN]!,
        k.scenario,
        s,
      );
    };
    expect(sees(13, 33)).toBe(false);
    expect(isUnitVisible(k.scenario, s, s.units[DURTHU]!, s.units[SHAMAN]!)).toBe(false);
    expect(sees(11, 33)).toBe(true);
  });

  it('Far-killa Bolts: up to 3 Boltboyz or Killbow units have +3" Range', () => {
    const s = kit.fresh([BOLTS, BOLTS2, BOLTS3, KILLBOW, DRYADS], 'shooting');
    placeUnit(scenario, s, DRYADS, 50, 40);
    const user = [BOLTS, BOLTS2, BOLTS3, KILLBOW].find((id) =>
      kit.offered(s, id).includes(KB.FAR_KILLA_BOLTS_ID),
    )!;
    const ctx = kit.use(s, user, KB.FAR_KILLA_BOLTS_ID);
    expect(kit.question(s)).toMatchObject({ min: 1, max: 3 });
    kit.answer(ctx, KILLBOW, BOLTS);
    expect(weapon(s, KILLBOW, 'Beast-skewer Bolts').range).toBe(27);
    expect(weapon(s, BOLTS, 'Man-skewer Crossbow: Aimed Shot').range).toBe(21);
    expect(weapon(s, BOLTS2, 'Man-skewer Crossbow: Aimed Shot').range).toBe(18);
    // It shoots that much further.
    kit.near(s, KILLBOW, DRYADS, 26, 10, 22);
    const reach = () => weaponTargets(scenario, s, s.units[KILLBOW]!, 'shoot').length;
    const now = reach();
    s.effects = s.effects!.filter((e) => e.id !== KB.FAR_KILLA_BOLTS_ID);
    expect([now, reach()]).toEqual([1, 0]);
  });
});

describe('Kruleboyz heroic traits (KB3)', () => {
  it('Slippery Skumbag: in combat, a 3+ lets it retreat unharmed', () => {
    const s = kit.fresh([KILLABOSS, DRYADS], 'combat');
    placeUnit(scenario, s, DRYADS, 50, 40);
    const offers = () =>
      EXT.startOfCombatOptions!(scenario, s, 0).some((o) => o.abilityId === KB.SLIPPERY_SKUMBAG_ID);
    expect(offers()).toBe(false);
    kit.near(s, KILLABOSS, DRYADS, 1);
    expect(offers()).toBe(true);
    kit.use(s, KILLABOSS, KB.SLIPPERY_SKUMBAG_ID, undefined, [2]);
    expect(s.stack).toHaveLength(0);
    s.units[KILLABOSS]!.abilitiesUsed = [];
    kit.use(s, KILLABOSS, KB.SLIPPERY_SKUMBAG_ID, undefined, [3]);
    expect(place(s)).toMatchObject({ reason: 'retreat', allowance: 5, noRetreatDamage: true });
  });

  it('Egomaniak: Ward (4+) beside your Infantry, which takes a damage point for each ward', () => {
    const s = kit.fresh([SLITTABOSS, GUTRIPPAZ, KILLABOSS, DRYADS]);
    placeUnit(scenario, s, DRYADS, 50, 40);
    placeUnit(scenario, s, GUTRIPPAZ, 40, 30);
    kit.near(s, SLITTABOSS, KILLABOSS, 1);
    // A Hero is no underling.
    expect(grants(s, SLITTABOSS).ward).toBeUndefined();
    kit.near(s, SLITTABOSS, GUTRIPPAZ, 1);
    expect(grants(s, SLITTABOSS).ward).toBe(4);
    const ctx = kit.ctx(s, [4, 3, 6]);
    inflictMortalDamage(ctx, s.units[SLITTABOSS]!, 3, 'test', { immediate: true });
    EXT.afterAction!(ctx, 0);
    expect(s.units[SLITTABOSS]!.damage).toBe(1);
    // 2 damage points: 1 Gutrippa of 2 Health is slain.
    expect(s.units[GUTRIPPAZ]!.models.filter((m) => !m.alive)).toHaveLength(1);
    expect(notes(ctx.events)).toContain('Egomaniak: 1 damage point on Gutrippaz.');
    expect(readState(s, 0).ego).toBeUndefined();
  });

  it('Backstabba: D3 on a Hero fought by 2 of your units, and 1 more for each other unit', () => {
    const s = kit.fresh([MURKNOB, GUTRIPPAZ, SLITTAZ, DURTHU, DRYADS]);
    placeUnit(scenario, s, DRYADS, 50, 40);
    placeUnit(scenario, s, GUTRIPPAZ, 40, 8);
    placeUnit(scenario, s, SLITTAZ, 10, 40);
    kit.near(s, MURKNOB, DURTHU, 1);
    expect(kit.atEnd(s, MURKNOB, KB.BACKSTABBA_ID)).toBeUndefined();
    const d = s.units[DURTHU]!.models[0]!;
    placeUnit(scenario, s, GUTRIPPAZ, d.x, d.y + 5);
    placeUnit(scenario, s, SLITTAZ, d.x, d.y - 5);
    expect(kit.atEnd(s, MURKNOB, KB.BACKSTABBA_ID)).toEqual([DURTHU]);
    kit.end(s, MURKNOB, KB.BACKSTABBA_ID, DURTHU, [2]);
    expect(notes([])).toEqual([]);
    expect(kit.hurt(s, DURTHU)).toBeGreaterThanOrEqual(1);
  });
});

describe('Kruleboyz artefacts of power (KB3)', () => {
  it('Tattermask: unmodified hit rolls of 1 to 3 fail', () => {
    const s = kit.fresh([GNASH, KILLABOSS]);
    expect(grants(s, GNASH).unmodifiedHitsFailUpTo).toBe(3);
    expect(grants(s, KILLABOSS).unmodifiedHitsFailUpTo).toBeUndefined();
  });

  it('Spell in a Rattle: any Hero casts a spell of the lore on a 9, once per battle', () => {
    const s = kit.fresh([MURKNOB, DRYADS]);
    placeUnit(scenario, s, DRYADS, 50, 40);
    expect(kit.offered(s, MURKNOB)).toContain(KB.SPELL_IN_A_RATTLE_ID);
    kit.near(s, MURKNOB, DRYADS, 10);
    const ctx = kit.use(s, MURKNOB, KB.SPELL_IN_A_RATTLE_ID, undefined, [6, 6, 1]);
    expect(kit.question(s)?.options.map((o) => o.label)).toEqual([
      'Choking Mist',
      'Da Black Pit',
      "Mork's Kunnin'",
    ]);
    kit.answer(ctx, BLACK_PIT_ID);
    expect(kit.question(s)?.options.map((o) => o.id)).toEqual([DRYADS]);
    kit.answer(ctx, DRYADS);
    expect(notes(ctx.events)).toContain(
      'Spell in a Rattle: Murknob with Belcha-banna casts Da Black Pit on a 9.',
    );
    expect(kit.hurt(s, DRYADS)).toBeGreaterThan(0);
    // Da Black Pit is Unlimited, so the army can still cast it.
    expect(s.players[0].spellsAttempted ?? []).not.toContain(BLACK_PIT_ID);
    expect(kit.offered(s, MURKNOB)).not.toContain(KB.SPELL_IN_A_RATTLE_ID);
  });

  it('Woggly Bogstikk: a roll over the Control of an enemy within 12" is mortal damage', () => {
    const s = kit.fresh([SLITTABOSS, DRYADS]);
    kit.near(s, SLITTABOSS, DRYADS, 11);
    expect(kit.offers(s, SLITTABOSS, KB.WOGGLY_BOGSTIKK_ID)).toEqual([DRYADS]);
    kit.use(s, SLITTABOSS, KB.WOGGLY_BOGSTIKK_ID, DRYADS, [1]);
    expect(kit.hurt(s, DRYADS)).toBe(0);
    s.units[SLITTABOSS]!.abilitiesUsed = [];
    kit.use(s, SLITTABOSS, KB.WOGGLY_BOGSTIKK_ID, DRYADS, [4, 1, 1, 1, 1]);
    expect(kit.hurt(s, DRYADS)).toBeGreaterThan(0);
  });

  it('Swamp Staff: a Wizard is a better one, and any other Hero can unbind', () => {
    const s = kit.fresh([SHAMAN, GNASH, KILLABOSS, ALARIELLE], 'hero', 1);
    placeUnit(scenario, s, ALARIELLE, 30, 22);
    expect(remainingPowerLevel(scenario, s.units[SHAMAN]!)).toBe(2);
    expect(remainingPowerLevel(scenario, s.units[GNASH]!)).toBe(0);
    const can = eligibleUnbinders(scenario, s, s.units[ALARIELLE]!).map((u) => u.id);
    expect(can.sort()).toEqual([SHAMAN, GNASH]);
  });

  it("Mork's Eye Pebble: Ward (5+) near the bearer, as a reaction to attacks, once per battle", () => {
    const s = kit.fresh([KILLABOSS, GUTRIPPAZ, BREAKA, DURTHU], 'combat', 1);
    placeUnit(scenario, s, BREAKA, 50, 40);
    placeUnit(scenario, s, GUTRIPPAZ, 20, 26);
    kit.near(s, KILLABOSS, DURTHU, 1);
    const offers = () => EXT.enemyAttackOptions!(scenario, s, s.units[DURTHU]!, 'fight');
    expect(offers()).toMatchObject([{ abilityId: KB.EYE_PEBBLE_ID, unit: KILLABOSS }]);
    const action: Action = { t: 'ability', unit: KILLABOSS, abilityId: KB.EYE_PEBBLE_ID };
    expect(EXT.useAbility!(kit.ctx(s), action)).toBe(true);
    expect([KILLABOSS, GUTRIPPAZ, BREAKA].map((id) => grants(s, id).ward)).toEqual([
      5,
      5,
      undefined,
    ]);
    expect(offers()).toEqual([]);
  });

  it('Eye-biter Ash: -1 to hit and to wound for an enemy in combat, once per battle', () => {
    const s = kit.fresh([GNASH, DURTHU], 'combat');
    kit.near(s, GNASH, DURTHU, 1);
    kit.use(s, GNASH, KB.EYE_BITER_ASH_ID, DURTHU);
    expect(kit.mods(s, DURTHU, GNASH)).toEqual(
      expect.arrayContaining(['hit:Eye-biter Ash=-1', 'wound:Eye-biter Ash=-1']),
    );
    s.players[0].usedOncePerTurn = [];
    expect(kit.targetsOf(s, GNASH, KB.EYE_BITER_ASH_ID)).toEqual([]);
  });
});

describe('Kruleboyz monstrous traits (KB3)', () => {
  it('Sly \'Un: set up again more than 9" from enemy units, once per battle', () => {
    const s = kit.fresh([BREAKA, DRYADS]);
    kit.near(s, BREAKA, DRYADS, 1);
    kit.end(s, BREAKA, KB.SLY_UN_ID, BREAKA);
    expect(place(s)).toMatchObject({ unit: BREAKA, reason: 'relocate', minEnemyGap: 9 });
    s.stack = [];
    expect(kit.atEnd(s, BREAKA, KB.SLY_UN_ID)).toBeUndefined();
  });

  it("Quick 'Un: half the fury level, rounding up, to run and charge rolls", () => {
    const s = kit.fresh([SNATCHA, BREAKA]);
    s.players[0].furyLevel = 5;
    expect(grants(s, SNATCHA)).toMatchObject({ runRollModifier: 3, chargeRollModifier: 3 });
    expect(grants(s, BREAKA).runRollModifier ?? 0).toBe(0);
    s.players[0].furyLevel = 0;
    expect(grants(s, SNATCHA).chargeRollModifier).toBe(0);
  });

  it("Spittin' 'Un: Caustic Saliva, with an attack for each fury level", () => {
    const s = kit.fresh([VULCHA, DRYADS], 'shooting');
    s.players[0].furyLevel = 4;
    kit.near(s, VULCHA, DRYADS, 11);
    const saliva = weapon(s, VULCHA, 'Caustic Saliva');
    expect(saliva).toMatchObject({ range: 12, hit: 4, wound: 3, rend: 2 });
    expect(saliva.attacks).toEqual({ n: 0, sides: 0, plus: 4 });
    const [shot] = weaponTargets(scenario, s, s.units[VULCHA]!, 'shoot');
    expect(shot).toMatchObject({ weaponName: 'Caustic Saliva', targets: [{ unit: DRYADS }] });
    expect(shot!.targets[0]!.expectedDamage).toBeGreaterThan(0);
  });
});
