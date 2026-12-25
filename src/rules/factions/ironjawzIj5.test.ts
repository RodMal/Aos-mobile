import { describe, expect, it } from 'vitest';
import { wardsIgnored } from '../../engine/abilities/effects.js';
import { remainingPowerLevel } from '../../engine/abilities/magic.js';
import { modelWeaponsOf } from '../../engine/modelWeapons.js';
import { profileOf } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { GameEvent, GameState } from '../../engine/types.js';
import { MIGHTY_DESTROYERS_ID, SECOND_TARGET, VOICE_OF_GORK_ID, WAAAGH_ID } from './ironjawz.js';
import { jawzKit, looks, registersWarscrolls } from './ironjawz.fixtures.js';
import { IRONJAWZ_EXTENSION as EXT, momentumOf, stateOf, tokensOf } from './ironjawzCore.js';
import * as IH from './ironjawzHeroes.js';

const HEROES = [
  'Ardboy Big Boss',
  'Gordrakk, the Fist of Gork',
  'Megaboss',
  'Megaboss (Scourge of Aqshy)',
  'Megaboss on Maw-krusha',
  'Tuskboss on Maw-grunta',
  'Warchanter',
  'Weirdnob Shaman',
  'Zoggrok Anvilsmasha',
];
const OTHERS = ['Ardboyz', 'Brutes', 'Maw-grunta Gougers', 'Brute Ragerz'];
const NAMES = [...HEROES, ...OTHERS];
const kit = jawzKit(
  NAMES.map((name, i) => ({ name, regiment: 0, ...(i === 0 ? { general: true } : {}) })),
);
const { scenario } = kit;
const { place, grants, weapon, beside, declareFight, endFight, killed } = looks(kit);
const [BIG, GORDRAKK, BOSS, SOA, KRUSHA, TUSK, CHANTER, SHAMAN, ZOGGROK] = NAMES.map(
  (_, i) => `0:${i}`,
) as [string, string, string, string, string, string, string, string, string];
const [ARDBOYZ, BRUTES, GOUGERS, RAGERZ] = ['0:9', '0:10', '0:11', '0:12'] as const;
const [ALARIELLE, DURTHU, DRYADS] = ['1:0', '1:2', '1:6'] as const;
const more = (s: GameState, id: string, name?: string) => {
  const { printed, now } = weapon(s, id, name);
  return now.attacks.plus - printed.attacks.plus;
};
/** An attack on `target` with these save rolls, or by `attacker` with these hits. */
const attack = (
  attacker: string,
  target: string,
  extra: Partial<Extract<GameEvent, { t: 'attacks' }>>,
) => ({ ...(kit.attacks(attacker, target) as Extract<GameEvent, { t: 'attacks' }>), ...extra });

describe('Ironjawz Heroes (IJ5)', () => {
  registersWarscrolls(HEROES, 'ironjawz');

  it('Iron-fisted Commander: 3 more rally dice for Ardboyz wholly within 12"', () => {
    const s = kit.fresh([BIG, ARDBOYZ, BRUTES, DRYADS]);
    beside(s, BIG, ARDBOYZ);
    placeUnit(scenario, s, BRUTES, 26, 22);
    expect([ARDBOYZ, BRUTES].map((u) => grants(s, u).extraRallyRolls)).toEqual([3, undefined]);
    placeUnit(scenario, s, ARDBOYZ, 45, 22);
    expect(grants(s, ARDBOYZ).extraRallyRolls).toBeUndefined();
  });

  it("Get Bashin'!: +1 to shield bash rolls near him", () => {
    const s = kit.fresh([BIG, ARDBOYZ, DRYADS]);
    beside(s, BIG, ARDBOYZ);
    expect(IH.bashBonus(scenario, s, s.units[ARDBOYZ]!)).toBe(1);
    placeUnit(scenario, s, ARDBOYZ, 45, 22);
    expect(IH.bashBonus(scenario, s, s.units[ARDBOYZ]!)).toBe(0);
  });

  it('Strength From Victory: a token for a turn with a kill, each +1 Attacks, 3 at most', () => {
    for (const id of [GORDRAKK, BOSS, KRUSHA]) {
      const s = kit.fresh([id, DRYADS], 'combat');
      const victory = (destroyed: boolean) => {
        const events = [kit.attacks(id, DRYADS)];
        s.units[DRYADS]!.status = destroyed ? 'destroyed' : 'battlefield';
        EXT.turnEndChoices!(kit.ctx(s, [], events), 0);
      };
      victory(false);
      expect(tokensOf(s, s.units[id]!)).toBe(0);
      for (let turn = 1; turn <= 4; turn++) {
        s.round = turn;
        victory(true);
      }
      expect(tokensOf(s, s.units[id]!)).toBe(3);
      expect(more(s, id)).toBe(3);
    }
    const s = kit.fresh([GORDRAKK, DRYADS]);
    stateOf(s, 0).tokens = { [GORDRAKK]: 2 };
    expect(more(s, GORDRAKK, "Bigteef's Fists and Tail")).toBe(0);
  });

  it('Battle Damaged: fewer Attacks at 10 damage points', () => {
    for (const [id, name, whole, hurt] of [
      [GORDRAKK, "Bigteef's Fists and Tail", 8, 6],
      [KRUSHA, "Maw-krusha's Fists and Tail", 8, 5],
      [TUSK, IH.TUSKS, 5, 3],
    ] as const) {
      const s = kit.fresh([id, DRYADS]);
      s.units[id]!.damage = 9;
      expect(weapon(s, id, name).now.attacks.plus).toBe(whole);
      s.units[id]!.damage = 10;
      expect(weapon(s, id, name).now.attacks.plus).toBe(hurt);
    }
  });

  it("Monster Grapple: on a 3+ half the Attacks of a Monster's Companion weapon", () => {
    const s = kit.fresh([GORDRAKK, ALARIELLE, DRYADS], 'combat');
    kit.near(s, GORDRAKK, ALARIELLE, 1);
    expect(kit.targetsOf(s, GORDRAKK, IH.MONSTER_GRAPPLE_ID)).toEqual([ALARIELLE]);
    const weapons = IH.grappled(scenario, s.units[ALARIELLE]!);
    expect(weapons.every((w) => w.abilities.some((a) => a.t === 'companion'))).toBe(true);
    const ctx = kit.use(s, GORDRAKK, IH.MONSTER_GRAPPLE_ID, ALARIELLE, [3]);
    if (kit.question(s)) kit.answer(ctx, weapons[0]!.id);
    const { printed, now } = weapon(s, ALARIELLE, weapons[0]!.name);
    expect(now.attacks.plus).toBe(Math.ceil(printed.attacks.plus / 2));

    const t = kit.fresh([GORDRAKK, ALARIELLE], 'combat');
    kit.near(t, GORDRAKK, ALARIELLE, 1);
    kit.use(t, GORDRAKK, IH.MONSTER_GRAPPLE_ID, ALARIELLE, [2]);
    expect(weapon(t, ALARIELLE, weapons[0]!.name).now).toEqual(printed);
  });

  it('halves dice Attacks as well as fixed ones, rounding up', () => {
    const w = profileOf(scenario, kit.fresh([BRUTES]).units[BRUTES]!).weapons[0]!;
    const half = (n: number, sides: number, plus: number) =>
      IH.halfAttacks({ ...w, attacks: { n, sides, plus } }).attacks;
    expect(half(0, 0, 5)).toEqual({ n: 0, sides: 0, plus: 3 });
    expect(half(2, 6, 0)).toEqual({ n: 1, sides: 6, plus: 0 });
    expect(half(1, 6, 0)).toEqual({ n: 1, sides: 3, plus: 0 });
  });

  it('Voice of Gork: asked with a Waaagh!, once a battle, +1 to hit within 18"', () => {
    const s = kit.fresh([GORDRAKK, BOSS, BRUTES, DURTHU], 'charge');
    placeUnit(scenario, s, GORDRAKK, 20, 22);
    placeUnit(scenario, s, BRUTES, 20, 30);
    placeUnit(scenario, s, BOSS, 28, 22);
    placeUnit(scenario, s, DURTHU, 55, 22);
    const ctx = kit.use(s, BOSS, WAAAGH_ID);
    expect(kit.question(s)!.title).toBe('Voice of Gork');
    kit.answer(ctx, GORDRAKK);
    expect(kit.mods(s, BRUTES, DURTHU)).toEqual(['hit:Voice of Gork=1']);
    expect(s.effects!.find((e) => e.id === VOICE_OF_GORK_ID)!.expires).toBe('startOfNextTurn');
    s.players[0].usedOncePerTurn = [];
    kit.use(s, GORDRAKK, WAAAGH_ID);
    expect(kit.question(s)).toBeUndefined();
  });

  it('Lead da Brutes: a Brute unit beside him fights next with +1 Attacks', () => {
    const s = kit.fresh([BOSS, BRUTES, ARDBOYZ, DURTHU], 'combat');
    placeUnit(scenario, s, DURTHU, 25, 22);
    kit.near(s, DURTHU, BOSS, 1);
    placeUnit(scenario, s, BRUTES, 25, 26);
    placeUnit(scenario, s, ARDBOYZ, 25, 17);
    const ctx = declareFight(s, BOSS);
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual([BRUTES]);
    kit.answer(ctx, BRUTES);
    expect(more(s, BRUTES)).toBe(0);
    endFight(s);
    expect(place(s)).toMatchObject({ unit: BRUTES, reason: 'pileIn' });
    expect([s.units[BRUTES]!.fought, more(s, BRUTES)]).toEqual([true, 1]);
  });

  it("Get In There And Wallop 'Em!: a second unit moves with Mighty Destroyers, once a round", () => {
    const s = kit.fresh([SOA, BRUTES, ARDBOYZ, DRYADS]);
    beside(s, SOA, BRUTES);
    placeUnit(scenario, s, ARDBOYZ, 45, 40);
    placeUnit(scenario, s, DRYADS, 55, 10);
    expect(kit.offers(s, SOA, IH.GET_IN_THERE_ID)).not.toContain(ARDBOYZ);
    kit.use(s, SOA, IH.GET_IN_THERE_ID, BRUTES);
    expect(s.effects!.some((e) => e.id === SECOND_TARGET && e.targetUnit === BRUTES)).toBe(true);
    const ctx = kit.use(s, ARDBOYZ, MIGHTY_DESTROYERS_ID);
    expect(place(s)).toMatchObject({ unit: ARDBOYZ, allowance: 3 });
    s.stack.pop();
    kit.answer(ctx, BRUTES);
    expect(place(s)).toMatchObject({ unit: BRUTES, allowance: 3 });
    s.stack = [];
    s.players[0].usedOncePerTurn = [];
    s.units[SOA]!.abilitiesUsed = [];
    expect(kit.offered(s, SOA)).not.toContain(IH.GET_IN_THERE_ID);
    s.round = 2;
    expect(kit.offered(s, SOA)).toContain(IH.GET_IN_THERE_ID);
  });

  it("You Ain't Gonna Show Me Up: a rage dice for +1 Damage all battle, again and again", () => {
    const s = kit.fresh([SOA, DRYADS], 'combat');
    s.players[0].rageDice = 2;
    s.players[0].furyLevel = 3;
    s.players[1].furyLevel = 1;
    expect(kit.atEnd(s, SOA, IH.SHOW_ME_UP_ID)).toBeUndefined();
    s.units[SOA]!.fought = true;
    kit.end(s, SOA, IH.SHOW_ME_UP_ID, SOA);
    const damage = () => weapon(s, SOA).now.damage.plus - weapon(s, SOA).printed.damage.plus;
    expect([damage(), s.players[0].rageDice, s.players[1].furyLevel]).toEqual([1, 1, 2]);
    s.players[0].usedOncePerTurn = [];
    kit.end(s, SOA, IH.SHOW_ME_UP_ID, SOA);
    expect(damage()).toBe(2);
  });

  it('Destructive Bulk: a 2D6 move after a charge, and the D3 (doubled on Infantry) on a unit it crossed', () => {
    const s = kit.fresh([KRUSHA, DRYADS, DURTHU], 'combat');
    kit.near(s, KRUSHA, DRYADS, 1);
    expect(EXT.startOfCombatOptions!(scenario, s, 0)).toEqual([]);
    s.units[KRUSHA]!.charged = true;
    s.units[KRUSHA]!.passedAcross = [DURTHU];
    kit.use(s, KRUSHA, IH.DESTRUCTIVE_BULK_ID, undefined, [2, 6, 3]);
    expect(place(s)).toMatchObject({ allowance: 9, throughCombat: true });
    expect(place(s).endInCombat).toBeUndefined();
    s.units[KRUSHA]!.passedAcross = [DURTHU, DRYADS];
    s.stack = [];
    kit.after(s, []);
    expect([kit.hurt(s, DRYADS), kit.hurt(s, DURTHU)]).toEqual([4, 0]);

    const t = kit.fresh([KRUSHA, DRYADS], 'combat');
    t.units[KRUSHA]!.charged = true;
    kit.use(t, KRUSHA, IH.DESTRUCTIVE_BULK_ID, undefined, [1]);
    expect(t.stack).toEqual([]);
  });

  it('Destructive Bulk: with several units crossed the player picks one', () => {
    const s = kit.fresh([KRUSHA, DRYADS, DURTHU], 'combat');
    s.units[KRUSHA]!.charged = true;
    kit.use(s, KRUSHA, IH.DESTRUCTIVE_BULK_ID, undefined, [3, 6, 3]);
    s.units[KRUSHA]!.passedAcross = [DURTHU, DRYADS];
    s.stack = [];
    const ctx = kit.after(s, []);
    kit.answer(ctx, DURTHU);
    expect([kit.hurt(s, DRYADS), kit.hurt(s, DURTHU)]).toEqual([0, 3]);
  });

  it('Head of the Stampede: 1 momentum for each Maw-grunta near it that charged', () => {
    const s = kit.fresh([TUSK, GOUGERS, BRUTES, DRYADS], 'charge');
    beside(s, TUSK, GOUGERS, 20, 18);
    for (const id of [TUSK, GOUGERS, BRUTES]) s.units[id]!.charged = true;
    kit.use(s, TUSK, IH.STAMPEDE_ID);
    expect([TUSK, GOUGERS, BRUTES].map((id) => momentumOf(s, s.units[id]!))).toEqual([1, 1, 0]);
  });

  it('Rhythm of Destruction: D3 ritual points after a turn in which its attacks slew a model', () => {
    const s = kit.fresh([CHANTER, DRYADS], 'combat');
    EXT.turnEndChoices!(kit.ctx(s, [3]), 0);
    expect(s.units[CHANTER]!.ritualPoints ?? 0).toBe(0);
    declareFight(s, CHANTER);
    endFight(s, [killed(s, CHANTER, DRYADS, 1)]);
    EXT.turnEndChoices!(kit.ctx(s, [3]), 0);
    expect(s.units[CHANTER]!.ritualPoints).toBe(3);
  });

  it('Brutal Power: 1 more power level while a unit of 10 models is wholly within 12"', () => {
    const s = kit.fresh([SHAMAN, ARDBOYZ, BRUTES, DRYADS]);
    beside(s, SHAMAN, BRUTES);
    placeUnit(scenario, s, ARDBOYZ, 45, 22);
    kit.after(s, []);
    expect(remainingPowerLevel(scenario, s.units[SHAMAN]!)).toBe(1);
    placeUnit(scenario, s, ARDBOYZ, 24, 22);
    kit.after(s, []);
    kit.after(s, []);
    expect(remainingPowerLevel(scenario, s.units[SHAMAN]!)).toBe(2);
    s.units[ARDBOYZ]!.models[9]!.alive = false;
    kit.after(s, []);
    expect(remainingPowerLevel(scenario, s.units[SHAMAN]!)).toBe(1);
  });

  it('Power of da Great Green God: 4+ with +1 for the tongs, re-rolled while Klonk is there', () => {
    const crits = (s: GameState) => weapon(s, RAGERZ).now.abilities.map((a) => a.t);
    const s = kit.fresh([ZOGGROK, RAGERZ, GOUGERS, DRYADS]);
    beside(s, ZOGGROK, RAGERZ);
    placeUnit(scenario, s, GOUGERS, 27, 22);
    expect(kit.offers(s, ZOGGROK, IH.GREAT_GREEN_GOD_ID)).not.toContain(GOUGERS);
    kit.use(s, ZOGGROK, IH.GREAT_GREEN_GOD_ID, RAGERZ, [2, 2]);
    expect(crits(s)).not.toContain('critMortal');
    s.units[ZOGGROK]!.abilitiesUsed = [];
    kit.use(s, ZOGGROK, IH.GREAT_GREEN_GOD_ID, RAGERZ, [1, 3]);
    expect(crits(s)).toContain('critMortal');
  });

  it('Klonk: gone for good after an unmodified save roll of 1 for Zoggrok', () => {
    const s = kit.fresh([ZOGGROK, RAGERZ, DURTHU]);
    kit.after(s, [
      attack(DURTHU, ZOGGROK, { dice: { hit: [], wound: [], save: [2, 5], ward: [] } }),
    ]);
    expect(IH.hasKlonk(scenario, s, s.units[ZOGGROK]!)).toBe(true);
    kit.after(s, [
      attack(DURTHU, ZOGGROK, { dice: { hit: [], wound: [], save: [4, 1], ward: [] } }),
    ]);
    expect(IH.hasKlonk(scenario, s, s.units[ZOGGROK]!)).toBe(false);
    kit.use(s, ZOGGROK, IH.GREAT_GREEN_GOD_ID, ZOGGROK, [2, 6]);
    expect(weapon(s, ZOGGROK).now.abilities.map((a) => a.t)).not.toContain('critMortal');
  });

  it('Ward-smashing Choppa: no wards against it, and none this battle for a unit it hit', () => {
    const s = kit.fresh([ZOGGROK, ALARIELLE, DURTHU], 'combat');
    const [basha, choppa] = profileOf(scenario, s.units[ZOGGROK]!).weapons;
    const ignores = (w: typeof basha) =>
      wardsIgnored(scenario, s, {
        attacker: s.units[ZOGGROK]!,
        target: s.units[ALARIELLE]!,
        weapon: w!,
        mode: 'fight',
      });
    expect([ignores(basha), ignores(choppa)]).toEqual([false, true]);
    kit.after(s, [attack(ZOGGROK, ALARIELLE, { weapon: 'Ward-smashing Choppa', hits: 0 })]);
    expect(grants(s, ALARIELLE).disableWard).toBeUndefined();
    kit.after(s, [attack(ZOGGROK, ALARIELLE, { weapon: 'Ward-smashing Choppa', hits: 1 })]);
    expect(grants(s, ALARIELLE).disableWard).toBe(true);
    expect(s.effects!.at(-1)!.expires).toBe('battle');
  });

  it('Zoggrok has the Grunta-tongs, or the Choppa in their place when his list says so', () => {
    const carriedBy = (k: typeof kit, id: string) => {
      const unit = k.fresh([id]).units[id]!;
      return profileOf(k.scenario, unit).weapons.flatMap((w) =>
        modelWeaponsOf(IH.ZOGGROK_WARSCROLL)!(k.scenario, unit, w)?.size === 0 ? [] : [w.name],
      );
    };
    expect(carriedBy(kit, ZOGGROK)).toEqual(['Skull-crushing Basha', 'Grunta-tongs']);
    const other = jawzKit([
      { name: 'Zoggrok Anvilsmasha', regiment: 0, weapons: { 'Ward-smashing Choppa': 1 } },
    ]);
    expect(carriedBy(other, '0:0')).toEqual(['Skull-crushing Basha', 'Ward-smashing Choppa']);
  });
});
