import { describe, expect, it } from 'vitest';
import { abilityWeapon, strikeOrder, unitGrants } from '../../engine/abilities/effects.js';
import { wizardLevelOf } from '../../engine/abilities/magic.js';
import { weaponCarriers } from '../../engine/combat.js';
import { casualtyOrder } from '../../engine/damage.js';
import { decision } from '../../engine/decisions.js';
import { aliveCount, profileOf } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { GameEvent, GameState } from '../../engine/types.js';
import { createScenario } from '../../engine/index.js';
import { SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import * as U from './idonethUnits.js';
import { idonethKit } from './idoneth.fixtures.js';
import { IDONETH_EXTENSION as EXT } from './idonethCore.js';
import { registersWarscrolls } from './khazaliteHolds.fixtures.js';

const NAMES = [
  "Elathain's Soulraid",
  'Akhelian Ishlaen Guard',
  'Namarti Thralls',
  'Akhelian Leviadon',
  'Akhelian Allopex',
  'Namarti Reavers (Scourge of Aqshy)',
  "Cyreni's Razors",
  'Akhelian Morrsarr Guard',
  'Namarti Reavers',
];
const kit = idonethKit(
  NAMES.map((name, i) => ({ name, regiment: 0, ...(i === 0 ? { general: true } : {}) })),
);
const { scenario } = kit;
const [SOULRAID, ISHLAEN, THRALLS, LEVIADON, ALLOPEX, HUNTERS, RAZORS, MORRSARR, REAVERS] = [
  '0:0',
  '0:1',
  '0:2',
  '0:3',
  '0:4',
  '0:5',
  '0:6',
  '0:7',
  '0:8',
] as const;
const [ALARIELLE, DURTHU, WARSONG, DRYADS] = ['1:0', '1:2', '1:5', '1:6'] as const;

const grants = (s: GameState, id: string) => unitGrants(scenario, s, s.units[id]!);
const weapon = (s: GameState, id: string, name?: string) => {
  const w = profileOf(scenario, s.units[id]!).weapons.find((x) =>
    name ? x.name === name : x.kind === 'melee',
  )!;
  return { printed: w, now: abilityWeapon(scenario, s, s.units[id]!, w) };
};
const far = (s: GameState, id: string, y = 40) => placeUnit(scenario, s, id, 55, y);
const slay = (s: GameState, id: string, ...models: number[]) => {
  for (const i of models) s.units[id]!.models[i]!.alive = false;
};
const lost = (unit: string, slain: number): GameEvent => ({
  t: 'damage',
  unit,
  amount: 1,
  slain,
  destroyed: false,
  source: 'x',
});

describe('Idoneth units (ID6)', () => {
  registersWarscrolls(NAMES, 'idoneth-deepkin');

  it('the models of the two warbands, and the Allopex, carry the weapons they have', () => {
    const s = kit.fresh([SOULRAID, RAZORS, ALLOPEX]);
    const by = (id: string) =>
      profileOf(scenario, s.units[id]!).weapons.map((w) => [
        ...(weaponCarriers(scenario, s.units[id]!, w) ?? ['all']),
      ]);
    expect(by(SOULRAID)).toEqual([[1], [1], [0], [2], [3], [4]]);
    expect(by(RAZORS)).toEqual([[1], [2], [3], [0]]);
    // Spinefin is the one on a 25mm base, Cephanyr the one on a 40mm base.
    const base = (id: string, i: number) => profileOf(scenario, s.units[id]!).models[i]!.base;
    expect([base(SOULRAID, 2), base(RAZORS, 3)]).toMatchObject([
      { diameterMm: 25 },
      { diameterMm: 40 },
    ]);
    // The harpoon, unless the list says the net launcher.
    expect(by(ALLOPEX)).toEqual([['all'], ['all'], ['all'], []]);
    const net = createScenario([
      {
        ...scenario.armies[0].list,
        units: [{ name: 'Akhelian Allopex', regiment: 0, weapons: { 'Retarius Net Launcher': 1 } }],
      },
      SYLVANETH_LORDS_OF_THE_CLAN,
    ]);
    const unit = { ...s.units[ALLOPEX]!, armyIndex: 0 };
    expect(
      profileOf(net, unit)
        .weapons.filter((w) => w.kind === 'ranged')
        .map((w) => weaponCarriers(net, unit, w)?.size ?? 'all'),
    ).toEqual([0, 'all']);
  });

  it("Elathain's Lurelight: at the end of any turn, D3 slain models return on a 2+", () => {
    const s = kit.fresh([SOULRAID, DRYADS], 'end', 1);
    far(s, DRYADS);
    expect(kit.atEnd(s, SOULRAID, U.ELATHAINS_LURELIGHT_ID)).toBeUndefined();
    slay(s, SOULRAID, 2, 3, 4);
    kit.end(s, SOULRAID, U.ELATHAINS_LURELIGHT_ID, SOULRAID, [2]);
    expect(aliveCount(s.units[SOULRAID]!)).toBe(4);
    s.units[SOULRAID]!.abilitiesUsed = [];
    kit.end(s, SOULRAID, U.ELATHAINS_LURELIGHT_ID, SOULRAID, [1]);
    expect(aliveCount(s.units[SOULRAID]!)).toBe(4);
  });

  it('Soulnet: while Elathain lives, a roll of the Health or more slays an Infantry model', () => {
    const s = kit.fresh([SOULRAID, DRYADS, DURTHU], 'combat');
    kit.near(s, SOULRAID, DRYADS, 1);
    kit.near(s, SOULRAID, DURTHU, 2);
    kit.near(s, SOULRAID, DRYADS, 1);
    expect(kit.targetsOf(s, SOULRAID, U.SOULNET_ID)).toEqual([DRYADS]);
    const { health } = profileOf(scenario, s.units[DRYADS]!);
    const before = aliveCount(s.units[DRYADS]!);
    kit.use(s, SOULRAID, U.SOULNET_ID, DRYADS, [health]);
    expect(aliveCount(s.units[DRYADS]!)).toBe(before - 1);
    s.units[SOULRAID]!.abilitiesUsed = [];
    slay(s, SOULRAID, 0);
    expect(kit.targetsOf(s, SOULRAID, U.SOULNET_ID)).toEqual([]);
  });

  it('Biovoltaic Barrier: on a 3+, -1 Attacks for all weapons of an enemy in combat', () => {
    const s = kit.fresh([ISHLAEN, DRYADS], 'combat');
    kit.near(s, ISHLAEN, DRYADS, 1);
    kit.use(s, ISHLAEN, U.BIOVOLTAIC_BARRIER_ID, DRYADS, [2]);
    expect(weapon(s, DRYADS).now).toEqual(weapon(s, DRYADS).printed);
    s.units[ISHLAEN]!.abilitiesUsed = [];
    kit.use(s, ISHLAEN, U.BIOVOLTAIC_BARRIER_ID, DRYADS, [3]);
    const { printed, now } = weapon(s, DRYADS);
    expect(now.attacks.plus).toBe(Math.max(1, printed.attacks.plus - 1));
  });

  it('Galv-shields: Ward (5+) in a turn the unit charged', () => {
    const s = kit.fresh([ISHLAEN]);
    expect(grants(s, ISHLAEN).ward).toBeUndefined();
    s.units[ISHLAEN]!.charged = true;
    expect(grants(s, ISHLAEN).ward).toBe(5);
  });

  it('Sweeping Blows: -1 to wound for the enemy units the Thralls damaged, this turn', () => {
    const s = kit.fresh([THRALLS, DRYADS, DURTHU], 'combat');
    kit.near(s, THRALLS, DRYADS, 0.5);
    s.players[0].usedOncePerTurn = [];
    s.stack = [{ t: 'targets', unit: THRALLS, mode: 'fight' }];
    EXT.afterActionChoices!(kit.ctx(s), 0);
    s.stack = [];
    kit.after(s, [kit.attacks(THRALLS, DRYADS)]);
    expect(kit.mods(s, DRYADS, THRALLS)).toContain('wound:Sweeping Blows=-1');
    expect(kit.mods(s, DURTHU, THRALLS).join()).not.toContain('Sweeping');
  });

  it('Battle Damaged: 5 Attacks for the Fins and Jaws at 10 or more damage points', () => {
    const s = kit.fresh([LEVIADON]);
    const jaws = "Leviadon's Scythed Fins and Crushing Jaws";
    s.units[LEVIADON]!.damage = 9;
    expect(weapon(s, LEVIADON, jaws).now).toEqual(weapon(s, LEVIADON, jaws).printed);
    s.units[LEVIADON]!.damage = 10;
    expect(weapon(s, LEVIADON, jaws).now.attacks).toEqual({ n: 0, sides: 0, plus: 5 });
  });

  it('Crushing Charge: after a charge, the roll in mortal damage on Infantry on a 3+', () => {
    const s = kit.fresh([LEVIADON, DRYADS, DURTHU], 'charge');
    kit.near(s, LEVIADON, DURTHU, 0.5);
    s.units[LEVIADON]!.charged = true;
    expect(kit.offered(s, LEVIADON)).not.toContain(U.CRUSHING_CHARGE_ID);
    far(s, DURTHU);
    kit.near(s, LEVIADON, DRYADS, 0.5);
    slay(s, DRYADS, ...s.units[DRYADS]!.models.map((_, i) => i).slice(10));
    kit.use(s, LEVIADON, U.CRUSHING_CHARGE_ID, DRYADS, [2]);
    expect(kit.hurt(s, DRYADS)).toBe(0);
    s.players[0].usedOncePerTurn = [];
    kit.use(s, LEVIADON, U.CRUSHING_CHARGE_ID, DRYADS, [4]);
    expect(kit.hurt(s, DRYADS)).toBe(4);
  });

  it('Void Drum: Ward (5+) for units wholly within 6"', () => {
    const s = kit.fresh([LEVIADON, ISHLAEN, REAVERS]);
    kit.near(s, LEVIADON, ISHLAEN, 0.5);
    far(s, REAVERS);
    placeUnit(scenario, s, ISHLAEN, 20, 26);
    expect(grants(s, ISHLAEN).ward).toBe(5);
    expect(grants(s, REAVERS).ward).toBeUndefined();
  });

  it('Bloodthirsty Predators: +1 Attacks for the bite near damaged or bleeding enemies', () => {
    const s = kit.fresh([ALLOPEX, DRYADS, DURTHU]);
    kit.near(s, ALLOPEX, DRYADS, 5.9);
    far(s, DURTHU);
    const plus = () => {
      const w = weapon(s, ALLOPEX, "Allopex's Ferocious Bite");
      return w.now.attacks.plus - w.printed.attacks.plus;
    };
    s.units[DURTHU]!.damage = 3;
    expect(plus()).toBe(0);
    kit.after(s, [lost(DRYADS, 1)]);
    expect(plus()).toBe(1);
    // Models slain in an earlier turn do not count; damage points do.
    s.active = 1;
    expect(plus()).toBe(0);
    s.units[DRYADS]!.damage = 1;
    expect(plus()).toBe(1);
  });

  it('Ensnared: a Monster or Cavalry unit it shot rolls 1 fewer charge dice, on a 3+', () => {
    const s = kit.fresh([ALLOPEX, DURTHU, DRYADS], 'shooting');
    far(s, DRYADS);
    kit.after(s, [kit.attacks(ALLOPEX, DURTHU, 'shoot'), kit.attacks(ALLOPEX, DRYADS, 'shoot')]);
    s.stack = [];
    expect(kit.targetsOf(s, ALLOPEX, U.ENSNARED_ID)).toEqual([DURTHU]);
    kit.use(s, ALLOPEX, U.ENSNARED_ID, DURTHU, [3]);
    expect(grants(s, DURTHU).chargeDiceFewer).toBe(1);
    expect(s.effects!.find((e) => e.id === U.ENSNARED_ID)!.expires).toBe('startOfNextTurn');
  });

  it('Ensnared: no longer offered once its target is destroyed (Twin Tides shoots in between)', () => {
    const s = kit.fresh([ALLOPEX, DURTHU, DRYADS], 'shooting', 1);
    far(s, DRYADS);
    kit.after(s, [kit.attacks(ALLOPEX, DURTHU, 'shoot')]);
    const options = EXT.endOfShootingOptions!(scenario, s, 0);
    s.stack = [{ t: 'endPhase' }, { t: 'reaction', player: 0, options, trigger: 'phase:shooting' }];
    const offered = () => {
      const d = decision(scenario, s);
      return d?.kind === 'reaction' ? d.options.map((o) => o.abilityId) : null;
    };
    expect(offered()).toEqual([U.ENSNARED_ID]);
    s.units[DURTHU]!.status = 'destroyed';
    expect(offered()).toEqual([]);
  });

  it('Merciless Hunters: a target all the arrows were for loses ward or save bonuses', () => {
    const start = (events: (s: GameState) => GameEvent[], dice: number[] = []) => {
      const s = kit.fresh([HUNTERS, REAVERS, ALARIELLE, DRYADS], 'shooting');
      return { s, ctx: kit.after(s, events(s), dice) };
    };
    const shot = (unit: string, target: string) => kit.attacks(unit, target, 'shoot');
    const volley = (target: string, slain: number): GameEvent => ({
      ...(lost(target, slain) as Extract<GameEvent, { t: 'damage' }>),
      source: `${scenario.armies[0].units[5]!.profile.name} (shoot)`,
    });
    expect(kit.question(start(() => [shot(REAVERS, DRYADS)]).s)).toBeUndefined();
    const two = start(() => [shot(HUNTERS, DRYADS), shot(HUNTERS, ALARIELLE)]);
    expect(kit.question(two.s)).toBeUndefined();
    // Models slain: no roll.
    const { s, ctx } = start(() => [shot(HUNTERS, DRYADS), volley(DRYADS, 2)]);
    const [save] = kit.question(s)!.options.slice(-1);
    kit.answer(ctx, save!.id);
    expect(grants(s, DRYADS).ignorePositiveSaveModifiers).toBe(true);
    // None slain: on a 3+.
    for (const die of [2, 3]) {
      const none = start(() => [shot(HUNTERS, DRYADS)], [die]);
      kit.answer(none.ctx, `${U.MERCILESS_HUNTERS_ID}:ward`);
      expect(grants(none.s, DRYADS).wardRollModifier).toBe(die === 3 ? -1 : undefined);
      expect(none.s.players[0].usedOncePerTurn).toContain(U.MERCILESS_HUNTERS_ID);
    }
  });

  it('Phase Ink: while Cephanyr lives, on a 3+ an enemy in combat has Strike-last', () => {
    const s = kit.fresh([RAZORS, WARSONG], 'combat');
    kit.near(s, RAZORS, WARSONG, 1);
    kit.use(s, RAZORS, U.PHASE_INK_ID, WARSONG, [3]);
    expect(strikeOrder(scenario, s, s.units[WARSONG]!)).toBe('strikeLast');
    s.units[RAZORS]!.abilitiesUsed = [];
    slay(s, RAZORS, 3);
    expect(kit.targetsOf(s, RAZORS, U.PHASE_INK_ID)).toEqual([]);
  });

  it('Cyreni of the Abyss: Wizard (1) while Cyreni lives; she and Cephanyr are removed last', () => {
    const s = kit.fresh([RAZORS]);
    const razors = s.units[RAZORS]!;
    expect(wizardLevelOf(scenario, razors)).toBe(1);
    expect(casualtyOrder(scenario, s, razors).slice(0, 2).sort()).toEqual([1, 2]);
    slay(s, RAZORS, 0);
    expect(wizardLevelOf(scenario, razors)).toBe(0);
  });

  it('Biovoltaic Blast: after a charge a dice for each model, on a 3+, or 2+ if outnumbered', () => {
    const s = kit.fresh([MORRSARR, DRYADS, DURTHU], 'charge');
    kit.near(s, MORRSARR, DRYADS, 0.5);
    far(s, DURTHU);
    s.units[MORRSARR]!.charged = true;
    kit.use(s, MORRSARR, U.BIOVOLTAIC_BLAST_ID, DRYADS, [2, 2, 1]);
    expect(kit.hurt(s, DRYADS)).toBe(2);
    s.units[MORRSARR]!.abilitiesUsed = [];
    far(s, DRYADS, 5);
    kit.near(s, MORRSARR, DURTHU, 0.5);
    kit.use(s, MORRSARR, U.BIOVOLTAIC_BLAST_ID, DURTHU, [2, 2, 3]);
    expect(kit.hurt(s, DURTHU)).toBe(1);
  });

  it('Strike On the Move: the Reavers run or retreat and still shoot', () => {
    expect(grants(kit.fresh([REAVERS]), REAVERS)).toMatchObject({
      runAndShoot: true,
      retreatAndShoot: true,
    });
  });
});
