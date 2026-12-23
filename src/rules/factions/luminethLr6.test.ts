import { describe, expect, it } from 'vitest';
import {
  abilityWeapon,
  effectiveWard,
  getAbility,
  hasEffectiveKeyword,
  saveOf,
  strikeOrder,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { weaponCarriers } from '../../engine/combat.js';
import { wizardLevelOf } from '../../engine/abilities/magic.js';
import { profileOf } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameState } from '../../engine/types.js';
import { luminethKit, registersWarscrolls } from './lumineth.fixtures.js';
import { LUMINETH_EXTENSION as EXT, readState, type Rune, stateOf } from './luminethCore.js';
import * as LR from './luminethUnits.js';

const units = [
  { name: 'Vanari Lord Regent', regiment: 0, general: true },
  { name: 'Hurakan Windchargers', regiment: 0 },
  { name: 'Hurakan Spirit of the Wind', regiment: 0 },
  { name: "Thyrielle's Zephyrites", regiment: 0 },
  { name: 'Alarith Stoneguard', regiment: 1 },
  { name: 'Alarith Spirit of the Mountain', regiment: 1 },
  { name: 'Ydrilan Riverblades', regiment: 1 },
  { name: 'Vanari Auralan Sentinels', regiment: 1 },
  { name: 'Vanari Dawnriders', regiment: 2 },
  { name: "Myari's Purifiers", regiment: 2 },
  { name: 'Vanari Starshard Ballista', regiment: 2 },
  { name: 'Vanari Bladelords', regiment: 2 },
  { name: 'Vanari Auralan Wardens', regiment: 3 },
  { name: 'Scinari Cathallar', regiment: 3 },
];
const kit = luminethKit(units);
const { scenario } = kit;
const [REGENT, RIDERS, SPIRIT, ZEPHYRITES, STONEGUARD, MOUNTAIN, RIVERBLADES] = [
  '0:0',
  '0:1',
  '0:2',
  '0:3',
  '0:4',
  '0:5',
  '0:6',
] as const;
const [SENTINELS, DAWNRIDERS, PURIFIERS, BALLISTA, BLADELORDS, WARDENS, CATHALLAR] = [
  '0:7',
  '0:8',
  '0:9',
  '0:10',
  '0:11',
  '0:12',
  '0:13',
] as const;
const [DURTHU, DRYADS] = ['1:2', '1:6'] as const;

type Place = Extract<Frame, { t: 'place' }>;
const place = (s: GameState) => s.stack[s.stack.length - 1] as Place;
const put = (s: GameState, id: string, x: number, y: number) => placeUnit(scenario, s, id, x, y);
const depictAll = (s: GameState, ...runes: Rune[]) => {
  stateOf(s, 0).scripture = runes;
};
const weapon = (s: GameState, id: string, name: string) =>
  abilityWeapon(
    scenario,
    s,
    s.units[id]!,
    profileOf(scenario, s.units[id]!).weapons.find((w) => w.name === name)!,
  );
/** The place where every shooting ability of player 0 is offered. */
const shooting = (s: GameState, id: string, ability: string) =>
  EXT.unitOptions!(scenario, s, s.units[id]!, kit.main(s)).flatMap((o) =>
    o.t === 'ability' && o.abilityId === ability ? [o.targets] : [],
  )[0];

describe('Lumineth units (LR6)', () => {
  registersWarscrolls(
    units.map((u) => u.name).filter((n) => !/Regent|Cathallar/.test(n)),
    'lumineth-realm-lords',
  );

  it('Guided by the Winds: +6" for the bows with 2 or more Runes of the Wind', () => {
    const s = kit.fresh([RIDERS]);
    depictAll(s, 'wind');
    expect(weapon(s, RIDERS, 'Windcharger Bow').range).toBe(12);
    depictAll(s, 'wind', 'wind');
    expect(weapon(s, RIDERS, 'Windcharger Bow').range).toBe(18);
  });

  it('Hunters of Majestic Beasts: Damage 3 for the bow against Monsters', () => {
    const s = kit.fresh([SPIRIT, DURTHU, DRYADS], 'shooting');
    const source = 'damage:Hunters of Majestic Beasts=1';
    expect(kit.mods(s, SPIRIT, DURTHU, 'shoot')).toContain(source);
    expect(kit.mods(s, SPIRIT, DRYADS, 'shoot')).not.toContain(source);
  });

  it('Spirit of the Wind: D6" and 2" for each Rune of the Wind once it has shot', () => {
    const s = kit.fresh([SPIRIT, DRYADS], 'shooting');
    kit.near(s, SPIRIT, DRYADS, 8);
    depictAll(s, 'wind', 'river', 'wind');
    expect(kit.offered(s, SPIRIT)).not.toContain(LR.SPIRIT_OF_THE_WIND_ID);
    s.units[SPIRIT]!.shot = true;
    kit.use(s, SPIRIT, LR.SPIRIT_OF_THE_WIND_ID, undefined, [3]);
    expect(place(s)).toMatchObject({ unit: SPIRIT, allowance: 7 });
    const { x, y } = s.units[SPIRIT]!.models[0]!;
    expect(kit.wrong(s, x - 6, y)).toEqual([]);
    expect(kit.wrong(s, x + 6, y).join()).toMatch(/combat/);
  });

  it('Hurricane Winds: Strike-last on a 3+ for a unit its shooting damaged', () => {
    const s = kit.fresh([SPIRIT, DURTHU, DRYADS], 'shooting');
    kit.after(s, [kit.attacks(SPIRIT, DURTHU, 'shoot')]);
    expect(shooting(s, SPIRIT, LR.HURRICANE_WINDS_ID)).toEqual([DURTHU]);
    const t = structuredClone(s);
    kit.use(t, SPIRIT, LR.HURRICANE_WINDS_ID, DURTHU, [2]);
    expect(strikeOrder(scenario, t, t.units[DURTHU]!)).toBe('normal');
    kit.use(s, SPIRIT, LR.HURRICANE_WINDS_ID, DURTHU, [3]);
    expect(strikeOrder(scenario, s, s.units[DURTHU]!)).toBe('strikeLast');
  });

  it('Masters of the Zephyr: Fly while Tzul is with them, Wizard (1) while Thyrielle lives', () => {
    const s = kit.fresh([ZEPHYRITES, DRYADS]);
    const unit = s.units[ZEPHYRITES]!;
    const flies = () => hasEffectiveKeyword(scenario, s, unit, 'FLY');
    expect([flies(), wizardLevelOf(scenario, unit)]).toEqual([true, 1]);
    unit.ext = { 'lumineth-realm-lords': { tzul: DRYADS } };
    expect(flies()).toBe(false);
    // It comes back when the unit it is next to is gone.
    s.units[DRYADS]!.status = 'destroyed';
    expect(flies()).toBe(true);
    unit.models[0]!.alive = false;
    expect(wizardLevelOf(scenario, unit)).toBe(0);
    expect(getAbility(LR.MASTERS_OF_THE_ZEPHYR_ID)!.keepsModel).toBe(0);
  });

  it('One with the Wind: Tzul goes to an Infantry or Cavalry unit passed across', () => {
    const s = kit.fresh([ZEPHYRITES, DURTHU, DRYADS], 'movement');
    s.units[ZEPHYRITES]!.passedAcross = [DURTHU, DRYADS];
    expect(shooting(s, ZEPHYRITES, LR.ONE_WITH_THE_WIND_ID)).toEqual([DRYADS]);
    kit.use(s, ZEPHYRITES, LR.ONE_WITH_THE_WIND_ID, DRYADS);
    expect(LR.tzulAt(s, s.units[ZEPHYRITES]!)?.id).toBe(DRYADS);
    expect(s.effects!.some((e) => e.name === 'Tzul' && e.targetUnit === DRYADS)).toBe(true);
    // A move of an earlier phase does not count.
    EXT.startOfPhase!(kit.ctx(s), 0);
    expect(s.units[ZEPHYRITES]!.passedAcross).toBeUndefined();
  });

  it('The Living Gale: moves the unit Tzul is next to, then the Zephyrites near it', () => {
    const s = kit.fresh([ZEPHYRITES, DRYADS], 'shooting');
    kit.near(s, ZEPHYRITES, DRYADS, 5);
    depictAll(s, 'wind');
    s.units[ZEPHYRITES]!.ext = { 'lumineth-realm-lords': { tzul: DRYADS } };
    expect(shooting(s, ZEPHYRITES, LR.THE_LIVING_GALE_ID)).toEqual([DRYADS]);
    kit.use(s, ZEPHYRITES, LR.THE_LIVING_GALE_ID, DRYADS, [2]);
    expect(LR.tzulAt(s, s.units[ZEPHYRITES]!)).toBeUndefined();
    expect(place(s)).toMatchObject({ unit: DRYADS, allowance: 4, by: 0 });
    // The Lumineth player makes that move.
    expect(kit.engine.decision(s)).toMatchObject({ kind: 'place', player: 0, unit: DRYADS });
    const { x, y } = s.units[DRYADS]!.models[0]!;
    const moved = kit.engine.apply(s, { t: 'place', placement: kit.at(s, DRYADS, x + 0.5, y) });
    expect(place(moved.state)).toMatchObject({ unit: ZEPHYRITES });
    expect(place(moved.state).allowance).toBe(place(moved.state).dice[0]! + 2);
  });

  it('Thyrielle and her archers, and the Purifiers, each have their own weapons', () => {
    const s = kit.fresh([ZEPHYRITES, PURIFIERS]);
    const who = (id: string) =>
      profileOf(scenario, s.units[id]!).weapons.map((w) => [
        w.name,
        ...weaponCarriers(scenario, s.units[id]!, w)!,
      ]);
    expect(who(ZEPHYRITES)).toEqual([
      ['Slipstream Bow', 1],
      ['Zephyrite Weapons', 1],
      ['Slipstream Bow', 2],
      ['Zephyrite Weapons', 2],
      ['Slipstream Bow', 3],
      ['Zephyrite Weapons', 3],
      ['Windblast', 0],
      ['Zephyrite Weapons', 0],
    ]);
    expect(who(PURIFIERS)).toEqual([
      ['Auralan Bow', 1],
      ['Purifier Weapons', 1],
      ['Purifier Weapons', 2],
      ['Purifier Weapons', 3],
      ['Purifier Weapons', 0],
    ]);
  });

  it('Fortitude of the Earth: Save 3+ with 2 or more Runes of the Mountain', () => {
    const s = kit.fresh([STONEGUARD]);
    depictAll(s, 'mountain');
    expect(saveOf(scenario, s, s.units[STONEGUARD]!)).toBe(4);
    depictAll(s, 'mountain', 'mountain');
    expect(saveOf(scenario, s, s.units[STONEGUARD]!)).toBe(3);
  });

  it('Battle Damaged and With the Force of a Landslide: the Worldhammer’s Attacks', () => {
    const s = kit.fresh([MOUNTAIN]);
    const attacks = () => weapon(s, MOUNTAIN, 'Stoneheart Worldhammer').attacks.plus;
    expect(attacks()).toBe(4);
    depictAll(s, 'mountain', 'mountain');
    expect(attacks()).toBe(6);
    s.units[MOUNTAIN]!.damage = 10;
    expect(attacks()).toBe(5);
  });

  it('Rain of Stone: D3 mortal damage on a 2+, with 2 more against a unit that charged', () => {
    const s = kit.fresh([MOUNTAIN, DRYADS], 'combat');
    kit.near(s, MOUNTAIN, DRYADS, 1);
    expect(kit.targetsOf(s, MOUNTAIN, LR.RAIN_OF_STONE_ID)).toEqual([DRYADS]);
    const t = structuredClone(s);
    kit.use(t, MOUNTAIN, LR.RAIN_OF_STONE_ID, DRYADS, [1]);
    expect(kit.hurt(t, DRYADS)).toBe(0);
    s.units[DRYADS]!.charged = true;
    kit.use(s, MOUNTAIN, LR.RAIN_OF_STONE_ID, DRYADS, [1]);
    expect(kit.hurt(s, DRYADS)).toBe(3);
  });

  it('Relentless as the Driving Current: 2D6" from combat to combat through enemy models', () => {
    const s = kit.fresh([RIVERBLADES, DRYADS], 'combat');
    kit.near(s, RIVERBLADES, DRYADS, 6);
    expect(EXT.startOfCombatOptions!(scenario, s, 0)).toEqual([]);
    kit.near(s, RIVERBLADES, DRYADS, 1);
    kit.use(s, RIVERBLADES, LR.RELENTLESS_ID, undefined, [3, 4]);
    expect(place(s)).toMatchObject({ allowance: 7, endInCombat: true });
    const { x, y } = s.units[RIVERBLADES]!.models[0]!;
    expect(kit.wrong(s, x - 6, y).join()).toMatch(/combat/);
    expect(kit.wrong(s, x, y)).toEqual([]);
    // It passes through enemy models in that move only.
    expect(s.effects!.some((e) => e.id === LR.RELENTLESS_ID)).toBe(true);
    s.stack = [];
    kit.after(s, []);
    expect(s.effects!.some((e) => e.id === LR.RELENTLESS_ID)).toBe(false);
  });

  it('Travel the Waterways: by a battlefield edge, or anywhere in a River round', () => {
    const s = kit.fresh([RIVERBLADES, DRYADS], 'movement');
    put(s, RIVERBLADES, 30, 22);
    const t = structuredClone(s);
    kit.use(s, RIVERBLADES, LR.WATERWAYS_ID);
    expect(place(s)).toMatchObject({ minEnemyGap: 9, relocate: { kind: 'edge', reach: 6 } });
    stateOf(t, 0).depicted = { round: t.round, rune: 'river', targets: [] };
    kit.use(t, RIVERBLADES, LR.WATERWAYS_ID);
    expect(place(t)).toMatchObject({ minEnemyGap: 9, relocate: { kind: 'shadowLeap' } });
  });

  it('Lofted Shots: +6" for the bows and -1 to hit with shooting attacks', () => {
    const s = kit.fresh([SENTINELS, DRYADS], 'shooting');
    kit.use(s, SENTINELS, LR.LOFTED_SHOTS_ID);
    expect(weapon(s, SENTINELS, 'Auralan Bow').range).toBe(24);
    expect(kit.mods(s, SENTINELS, DRYADS, 'shoot')).toContain('hit:Lofted Shots=-1');
    expect(kit.mods(s, SENTINELS, DRYADS)).not.toContain('hit:Lofted Shots=-1');
  });

  it('Dawnrider Charge: +1 Rend for the lances in a turn they charged', () => {
    const s = kit.fresh([DAWNRIDERS]);
    const rend = () => weapon(s, DAWNRIDERS, 'Dawnrider Lances and Blades').rend;
    expect(rend()).toBe(1);
    s.units[DAWNRIDERS]!.charged = true;
    expect(rend()).toBe(2);
    expect(weapon(s, DAWNRIDERS, "Stallions' Hooves").rend).toBe(0);
  });

  it('Myari Lightcaller: Wizard (1) and Scinari while she is on the battlefield', () => {
    const s = kit.fresh([PURIFIERS]);
    const unit = s.units[PURIFIERS]!;
    const now = () => [
      wizardLevelOf(scenario, unit),
      hasEffectiveKeyword(scenario, s, unit, 'SCINARI'),
    ];
    expect(now()).toEqual([1, true]);
    unit.models[0]!.alive = false;
    expect(now()).toEqual([0, false]);
  });

  it('Dazzling Light: -1 to hit for enemy units contesting an objective you do not control', () => {
    const s = kit.fresh([PURIFIERS, DRYADS, DURTHU]);
    const o = scenario.battlefield.objectives[0]!;
    put(s, DRYADS, o.x, o.y);
    put(s, DURTHU, 2, 2);
    put(s, PURIFIERS, o.x + 10, o.y);
    for (const x of s.objectives) x.controller = x.id === o.id ? 1 : 0;
    expect(kit.offers(s, PURIFIERS, LR.DAZZLING_LIGHT_ID)).toEqual([]);
    kit.cast(s, PURIFIERS, LR.DAZZLING_LIGHT_ID);
    const hit = 'hit:Dazzling Light=-1';
    expect(kit.mods(s, DRYADS, PURIFIERS)).toContain(hit);
    expect(kit.mods(s, DURTHU, PURIFIERS)).not.toContain(hit);
    s.objectives.forEach((x) => (x.controller = 0));
    expect(kit.offers(s, PURIFIERS, LR.DAZZLING_LIGHT_ID)).toBeUndefined();
  });

  it('Blinding Bolts: -1 to hit for the one unit all its shots targeted, on a 3+', () => {
    const s = kit.fresh([BALLISTA, DURTHU, DRYADS], 'shooting');
    kit.after(s, [kit.attacks(BALLISTA, DURTHU, 'shoot')]);
    expect(shooting(s, BALLISTA, LR.BLINDING_BOLTS_ID)).toEqual([DURTHU]);
    const t = structuredClone(s);
    // A Monster: +1 to the roll.
    kit.use(s, BALLISTA, LR.BLINDING_BOLTS_ID, DURTHU, [2]);
    expect(kit.mods(s, DURTHU, BALLISTA)).toContain('hit:Blinding Bolts=-1');
    kit.after(t, [kit.attacks(BALLISTA, DRYADS, 'shoot')]);
    expect(shooting(t, BALLISTA, LR.BLINDING_BOLTS_ID)).toBeUndefined();
  });

  it('Scryhawks: +6" for the bolts wholly within 12" of Sentinels', () => {
    const s = kit.fresh([BALLISTA, SENTINELS]);
    put(s, SENTINELS, 20, 22);
    put(s, BALLISTA, 20, 27);
    expect(weapon(s, BALLISTA, 'Starshard Bolts').range).toBe(30);
    put(s, BALLISTA, 50, 40);
    expect(weapon(s, BALLISTA, 'Starshard Bolts').range).toBe(24);
  });

  it('Masters of Combat: +1 Rend for each Rune of Strength', () => {
    const s = kit.fresh([BLADELORDS]);
    expect(weapon(s, BLADELORDS, 'Sunmetal Blade').rend).toBe(1);
    depictAll(s, 'strength', 'wind', 'strength');
    expect(weapon(s, BLADELORDS, 'Sunmetal Blade').rend).toBe(3);
  });

  it('Guardians of the Scinari: Ward (5+) for the Bladelords and Scinari Heroes with them', () => {
    const s = kit.fresh([BLADELORDS, CATHALLAR, REGENT]);
    put(s, BLADELORDS, 20, 22);
    put(s, REGENT, 20, 24);
    put(s, CATHALLAR, 40, 22);
    const wards = () =>
      [BLADELORDS, CATHALLAR, REGENT].map((id) => effectiveWard(scenario, s, s.units[id]!));
    expect(wards()).toEqual([undefined, undefined, undefined]);
    put(s, CATHALLAR, 20, 20.5);
    expect(wards()).toEqual([5, 5, undefined]);
  });

  it('Anticipated Strike: Charge (+1 Damage) is ignored unless the Wardens have charged', () => {
    const s = kit.fresh([WARDENS, DAWNRIDERS], 'combat');
    const wardens = s.units[WARDENS]!;
    const riders = s.units[DAWNRIDERS]!;
    const lances = weapon(s, DAWNRIDERS, 'Dawnrider Lances and Blades');
    const damage = () =>
      getAbility(LR.ANTICIPATED_STRIKE_ID)!.defenceModifiers!(
        wardens,
        { attacker: riders, target: wardens, weapon: lances, mode: 'fight' },
        scenario,
        s,
      ).map((m) => [m.stat, m.value]);
    expect(damage()).toEqual([]);
    riders.charged = true;
    expect(damage()).toEqual([['damage', -1]]);
    wardens.charged = true;
    expect(damage()).toEqual([]);
  });

  it('keeps nothing of a turn that is over', () => {
    const s = kit.fresh([BALLISTA, DURTHU], 'shooting');
    kit.after(s, [kit.attacks(BALLISTA, DURTHU, 'shoot')]);
    expect(readState(s, 0).bolts?.at).toEqual({ [BALLISTA]: [DURTHU] });
    s.round += 1;
    expect(shooting(s, BALLISTA, LR.BLINDING_BOLTS_ID)).toBeUndefined();
    expect(unitGrants(scenario, s, s.units[BALLISTA]!).keywords).toEqual([]);
  });
});
