import { describe, expect, it } from 'vitest';
import {
  abilityWeapon,
  chargeDiceCount,
  controlScoreCap,
  critOnOf,
  effectiveWard,
  strikeOrder,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { aliveCount, profileOf } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameState } from '../../engine/types.js';
import { khazaliteKit, registersWarscrolls } from './khazaliteHolds.fixtures.js';
import {
  BLASTED_AND_DAZED_ID,
  giveMark,
  KHAZALITE_HOLDS_EXTENSION as EXT,
  OATHKEEPER_RUNES_ID,
  SHIELD_MAIDENS_ID,
  STONEBREAKER_RUNES_ID,
  THRUNDOK_HAIL_ID,
  WARRIORS_OF_THE_HEARTH_ID,
} from './khazaliteHolds.js';

const kit = khazaliteKit([
  { name: 'Runewright', regiment: 0, general: true },
  { name: 'Clanshields', regiment: 0 },
  { name: 'Valayan Guardians with Runic Halberds', regiment: 0 },
  { name: 'Valayan Guardians with Rune Axes and Shields', regiment: 0 },
  { name: 'Clangunners with Thrundok Rifles', regiment: 1 },
  { name: 'Clangunners with Thrundrin Shotcannons', regiment: 1 },
  { name: 'Stonebreaker Mortar', regiment: 1 },
  { name: 'Oathkeeper Cannon', regiment: 1 },
  { name: 'Gholems of Gazul', regiment: 1 },
]);
const { scenario, engine } = kit;
const SHIELDS = '0:1';
const HALBERDS = '0:2';
const AXES = '0:3';
const RIFLES = '0:4';
const SHOTCANNONS = '0:5';
const MORTAR = '0:6';
const CANNON = '0:7';
const GHOLEMS = '0:8';
const DRYCHA = '1:3';
const DRYADS = '1:6';

const mark = (s: GameState, id: string) => giveMark(kit.ctx(s), s.units[id]!, 'test');
const ranged = (s: GameState, id: string) =>
  abilityWeapon(
    scenario,
    s,
    s.units[id]!,
    profileOf(scenario, s.units[id]!).weapons.find((w) => w.kind === 'ranged')!,
  );
/** `attacker` has damaged `target` by shooting this turn. */
const shot = (s: GameState, attacker: string, target: string) =>
  EXT.afterAction!(kit.ctx(s, [], [kit.attacks(attacker, target, 'shoot')]), 0);

describe('Khazalite Holds Kromdron infantry and artillery (KH6a)', () => {
  registersWarscrolls([
    'Clanshields',
    'Valayan Guardians with Runic Halberds',
    'Valayan Guardians with Rune Axes and Shields',
    'Clangunners with Thrundok Rifles',
    'Clangunners with Thrundrin Shotcannons',
    'Stonebreaker Mortar',
    'Oathkeeper Cannon',
  ]);

  it('Tough as Stone: -1 Rend in combat while the whole unit is on an objective you control', () => {
    const s = kit.fresh([SHIELDS, DRYADS], 'combat');
    const mod = 'rend:Tough as Stone=-1';
    const o = s.objectives[0]!;
    const spec = scenario.battlefield.objectives.find((x) => x.id === o.id)!;
    placeUnit(scenario, s, SHIELDS, spec.x, spec.y);
    expect(kit.mods(s, DRYADS, SHIELDS)).not.toContain(mod);
    o.controller = 0;
    expect(kit.mods(s, DRYADS, SHIELDS)).toContain(mod);
    placeUnit(scenario, s, SHIELDS, spec.x, spec.y + 4);
    expect(kit.mods(s, DRYADS, SHIELDS)).not.toContain(mod);
  });

  it('Remember Their Names: +1 to wound with any grudge marks', () => {
    const s = kit.fresh([SHIELDS, DRYADS], 'combat');
    const mod = 'wound:Remember Their Names=1';
    expect(kit.mods(s, SHIELDS, DRYADS)).not.toContain(mod);
    mark(s, SHIELDS);
    expect(kit.mods(s, SHIELDS, DRYADS)).toContain(mod);
  });

  it('Warriors of the Hearth: a charge across enemy models, then D3 mortal damage on one crossed', () => {
    const s = kit.fresh([HALBERDS, DRYADS, DRYCHA], 'charge');
    kit.near(s, HALBERDS, DRYADS, 4);
    kit.near(s, HALBERDS, DRYCHA, 7.5);
    expect(kit.offered(s, HALBERDS)).toContain(WARRIORS_OF_THE_HEARTH_ID);
    mark(s, HALBERDS);
    const ctx = kit.use(s, HALBERDS, WARRIORS_OF_THE_HEARTH_ID, undefined, [6, 6]);
    expect(unitGrants(scenario, s, s.units[HALBERDS]!).chargeReroll).toBe('Warriors of the Hearth');
    const place = s.stack[s.stack.length - 1] as Extract<Frame, { t: 'place' }>;
    expect([place.reason, place.allowance]).toEqual(['charge', 12]);
    expect(ctx.events.some((e) => e.t === 'chargeRoll' && e.success)).toBe(true);
    // Once the charge is over, with the Dryads passed across.
    s.stack = [];
    s.units[HALBERDS]!.passedAcross = [DRYADS];
    const before = aliveCount(s.units[DRYADS]!);
    const after = kit.ctx(
      s,
      [3],
      [{ t: 'moved', unit: HALBERDS, kind: 'charge', dice: [6, 6], distance: 8 }],
    );
    EXT.afterActionChoices!(after, 0);
    kit.answer(after, DRYADS);
    expect(before - aliveCount(s.units[DRYADS]!)).toBe(3);
    // Once per turn for the army, and never from combat.
    expect(kit.offered(s, HALBERDS)).not.toContain(WARRIORS_OF_THE_HEARTH_ID);
    const t = kit.fresh([HALBERDS, DRYADS], 'charge');
    kit.near(t, HALBERDS, DRYADS, 2);
    expect(kit.offered(t, HALBERDS)).not.toContain(WARRIORS_OF_THE_HEARTH_ID);
  });

  it('Shield Maidens: a dice for each enemy model in combat, 4+ mortal damage on a unit that charged', () => {
    const s = kit.fresh([AXES, DRYADS], 'combat', 1);
    kit.near(s, AXES, DRYADS, 0.5);
    expect(kit.targetsOf(s, AXES, SHIELD_MAIDENS_ID)).toEqual([]);
    s.units[DRYADS]!.charged = true;
    expect(kit.targetsOf(s, AXES, SHIELD_MAIDENS_ID)).toEqual([DRYADS]);
    const before = aliveCount(s.units[DRYADS]!);
    const ctx = kit.use(s, AXES, SHIELD_MAIDENS_ID, DRYADS);
    const roll = ctx.events.find((e) => e.t === 'roll' && e.label === 'Shield Maidens');
    const dice = roll?.t === 'roll' ? roll.dice : [];
    expect(dice.length).toBeGreaterThan(1);
    const mortal = dice.filter((d) => d >= 4).length;
    const dealt = ctx.events.find((e) => e.t === 'damage');
    expect(before - aliveCount(s.units[DRYADS]!)).toBe(dealt?.t === 'damage' ? dealt.slain : 0);
    expect(mortal === 0 || dealt !== undefined).toBe(true);
  });

  it('Protection of Valaya: Ward (5+) near the marked unit for Infantry and War Machines, not Gholems', () => {
    const s = kit.fresh([AXES, SHIELDS, CANNON, GHOLEMS, RIFLES]);
    placeUnit(scenario, s, AXES, 20, 20);
    placeUnit(scenario, s, SHIELDS, 20, 23);
    placeUnit(scenario, s, CANNON, 24, 20);
    placeUnit(scenario, s, GHOLEMS, 15, 20);
    placeUnit(scenario, s, RIFLES, 20, 40);
    const wards = () =>
      [SHIELDS, CANNON, GHOLEMS, RIFLES, AXES].map((id) =>
        effectiveWard(scenario, s, s.units[id]!),
      );
    expect(wards()).toEqual([undefined, undefined, undefined, undefined, 4]);
    mark(s, AXES);
    expect(wards()).toEqual([5, 5, undefined, undefined, 4]);
  });

  it('Thrundok Hail: a unit shot this turn has its Move halved on a 4+ (+2 for a Monster)', () => {
    const s = kit.fresh([RIFLES, DRYCHA, DRYADS], 'shooting');
    expect(kit.offered(s, RIFLES)).not.toContain(THRUNDOK_HAIL_ID);
    shot(s, RIFLES, DRYADS);
    expect(kit.offered(s, RIFLES)).toContain(THRUNDOK_HAIL_ID);
    const bonus = (id: string) => unitGrants(scenario, s, s.units[id]!).moveBonus;
    kit.use(s, RIFLES, THRUNDOK_HAIL_ID, DRYADS, [3]);
    expect(bonus(DRYADS)).toBeUndefined();
    s.players[0].usedOncePerTurn = [];
    shot(s, RIFLES, DRYCHA);
    kit.use(s, RIFLES, THRUNDOK_HAIL_ID, DRYCHA, [2]);
    expect(bonus(DRYCHA)).toBe(-profileOf(scenario, s.units[DRYCHA]!).move / 2);
  });

  it('Settled with a Bullet: +1 to wound for shooting with any grudge marks', () => {
    const s = kit.fresh([RIFLES, DRYADS], 'shooting');
    mark(s, RIFLES);
    expect(kit.mods(s, RIFLES, DRYADS, 'shoot')).toContain('wound:Settled with a Bullet=1');
    expect(kit.mods(s, RIFLES, DRYADS, 'fight')).not.toContain('wound:Settled with a Bullet=1');
  });

  it('Blasted and Dazed: 1 fewer charge dice on a 4+, +1 against a unit that cannot fly', () => {
    const s = kit.fresh([SHOTCANNONS, DRYADS], 'shooting');
    shot(s, SHOTCANNONS, DRYADS);
    expect(chargeDiceCount(scenario, s, s.units[DRYADS]!)).toBe(2);
    kit.use(s, SHOTCANNONS, BLASTED_AND_DAZED_ID, DRYADS, [3]);
    expect(chargeDiceCount(scenario, s, s.units[DRYADS]!)).toBe(1);
  });

  it('Grim Retaliation: +1 Attacks to ranged weapons with any grudge marks', () => {
    const s = kit.fresh([SHOTCANNONS]);
    expect(ranged(s, SHOTCANNONS).attacks.plus).toBe(2);
    mark(s, SHOTCANNONS);
    expect(ranged(s, SHOTCANNONS).attacks.plus).toBe(3);
  });

  it("Artillerist's Revenge: Crit (2 Hits) with any grudge marks, on both engines", () => {
    const s = kit.fresh([MORTAR, CANNON]);
    for (const id of [MORTAR, CANNON]) {
      expect(ranged(s, id).abilities).not.toContainEqual({ t: 'crit2Hits' });
      mark(s, id);
      expect(ranged(s, id).abilities).toContainEqual({ t: 'crit2Hits' });
    }
  });

  it('Stonebreaker Apprentice Runestriker: on a 3+, a rune on a unit it shot', () => {
    const strike = (rune: string, dice: number[]) => {
      const s = kit.fresh([MORTAR, DRYADS, DRYCHA], 'shooting');
      kit.near(s, DRYADS, DRYCHA, 2);
      placeUnit(scenario, s, MORTAR, 4, 40);
      shot(s, MORTAR, DRYADS);
      const ctx = kit.use(s, MORTAR, STONEBREAKER_RUNES_ID, DRYADS, dice);
      if (kit.question(s)) kit.answer(ctx, rune);
      return s;
    };
    const missed = strike('thunder', [2]);
    expect(controlScoreCap(missed, missed.units[DRYADS]!, scenario)).toBe(Infinity);
    const thunder = strike('thunder', [3]);
    expect(controlScoreCap(thunder, thunder.units[DRYADS]!, scenario)).toBe(1);
    const quake = strike('earthshaking', [3]);
    expect(unitGrants(scenario, quake, quake.units[DRYADS]!).cannotRun).toBe(true);
    // Detonation: the target and every enemy unit within 3" of it, each its own D3.
    const boom = strike('detonation', [3, 1, 3, 3, 3]);
    expect(boom.units[DRYCHA]!.damage + (10 - aliveCount(boom.units[DRYADS]!))).toBe(3);
  });

  it('Oathkeeper Apprentice Runestriker: on a 3+, a rune on a unit it shot', () => {
    const strike = (rune: string) => {
      const s = kit.fresh([CANNON, DRYADS, SHIELDS], 'shooting');
      shot(s, CANNON, DRYADS);
      const ctx = kit.use(s, CANNON, OATHKEEPER_RUNES_ID, DRYADS, [3]);
      kit.answer(ctx, rune);
      return s;
    };
    expect(kit.mods(strike('sundering'), DRYADS, SHIELDS)).toContain('rend:Rune of Sundering=-1');
    const burning = strike('burning');
    const sit = (attacker: string, target: string) => ({
      attacker: burning.units[attacker]!,
      target: burning.units[target]!,
      weapon: profileOf(scenario, burning.units[attacker]!).weapons.find(
        (w) => w.kind === 'melee',
      )!,
      mode: 'fight' as const,
    });
    expect(critOnOf(scenario, burning, sit(SHIELDS, DRYADS))).toBe(5);
    expect(critOnOf(scenario, burning, sit(DRYADS, SHIELDS))).toBe(6);
    const shock = strike('shock');
    expect(strikeOrder(scenario, shock, shock.units[DRYADS]!)).toBe('strikeLast');
    expect(engine.scenario).toBe(scenario);
  });
});
