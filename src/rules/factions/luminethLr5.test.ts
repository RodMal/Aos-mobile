import { describe, expect, it } from 'vitest';
import {
  abilitiesOf,
  abilityWeapon,
  critOnOf,
  effectiveWard,
  forcedFightTarget,
  getAbility,
  strikeOrder,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { knownSpellAndSummonIds, remainingPowerLevel } from '../../engine/abilities/magic.js';
import { useCommandOn } from '../../engine/commands.js';
import { canRally } from '../../engine/eligibility.js';
import { profileOf } from '../../engine/query.js';
import { unitWithinTerrain } from '../../engine/terrain.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameState } from '../../engine/types.js';
import {
  canUseEruptionOfFury,
  ERUPTION_OF_FURY_ID,
  maxEruptionDice,
  resolveEruptionOfFury,
  spendRageToNegateDamage,
} from '../core/fury.js';
import { luminethKit, notes, registersWarscrolls } from './lumineth.fixtures.js';
import { FOCUSED_EROSION_ID, OVERWHELMING_HEAT_ID } from './luminethLores.js';
import {
  depictions,
  LUMINETH_EXTENSION as EXT,
  lentRune,
  readState,
  type Rune,
  runesFor,
  stateOf,
} from './luminethCore.js';
import * as LR from './luminethHeroes.js';

const units = [
  { name: 'Lyrior Uthralle, Warden of Ymetrica', regiment: 0, general: true },
  { name: 'Vanari Bannerblade', regiment: 0 },
  { name: 'Vanari Lord Regent on Lightcourser', regiment: 0 },
  { name: 'Vanari Lord Regent', regiment: 0 },
  { name: 'Scinari Loreseeker', regiment: 1 },
  { name: 'Scinari Loreseeker (Scourge of Aqshy)', regiment: 1 },
  { name: 'Scinari Calligrave', regiment: 1 },
  { name: 'Hurakan Windmage', regiment: 1 },
  { name: 'Sevireth, Lord of the Seventh Wind', regiment: 2 },
  { name: 'Scinari Cathallar', regiment: 2 },
  { name: 'Alarith Stonemage', regiment: 2 },
  { name: 'Alarith Stonemage (Scourge of Aqshy)', regiment: 2 },
  { name: 'Ellania and Ellathor, Eclipsian Warsages', regiment: 3 },
  { name: 'Archmage Teclis and Celennar, Spirit of Hysh', regiment: 3 },
  { name: 'Scinari Enlightener', regiment: 3 },
  { name: 'The Light of Eltharion', regiment: 3 },
  { name: 'Avalenor, the Stoneheart King', regiment: 4 },
  { name: 'Vanari Auralan Wardens', regiment: 4 },
  { name: 'Alarith Stoneguard', regiment: 4 },
  { name: 'Hurakan Windchargers', regiment: 4 },
];
const kit = luminethKit(units);
const { scenario, engine } = kit;
const id = (name: string): string => `0:${units.findIndex((u) => u.name.startsWith(name))}`;
const LYRIOR = id('Lyrior');
const BANNER = id('Vanari Bannerblade');
const COURSER = id('Vanari Lord Regent on');
const REGENT = '0:3';
const SEEKER = id('Scinari Loreseeker');
const SCOURGE = id('Scinari Loreseeker (');
const CALLIGRAVE = id('Scinari Calligrave');
const WINDMAGE = id('Hurakan Windmage');
const SEV = id('Sevireth');
const CATHALLAR = id('Scinari Cathallar');
const STONEMAGE = id('Alarith Stonemage');
const FURIOUS = id('Alarith Stonemage (');
const TWINS = id('Ellania');
const TECLIS = id('Archmage');
const ENLIGHTENER = id('Scinari Enlightener');
const ELTHARION = id('The Light');
const AVALENOR = id('Avalenor');
const WARDENS = id('Vanari Auralan');
const STONEGUARD = id('Alarith Stoneguard');
const RIDERS = id('Hurakan Windchargers');
const [ALARIELLE, DURTHU, DRYADS] = ['1:0', '1:2', '1:6'] as const;

type Place = Extract<Frame, { t: 'place' }>;
const place = (s: GameState) => s.stack[s.stack.length - 1] as Place;
const put = (s: GameState, unit: string, x: number, y: number) =>
  placeUnit(scenario, s, unit, x, y);
const grants = (s: GameState, unit: string) => unitGrants(scenario, s, s.units[unit]!);
const weapon = (s: GameState, unit: string, name: string) =>
  abilityWeapon(
    scenario,
    s,
    s.units[unit]!,
    profileOf(scenario, s.units[unit]!).weapons.find((w) => w.name === name)!,
  );
/** Puts the first two units side by side, and the third far from both. */
const beside = (s: GameState, a: string, b: string, far?: string) => {
  put(s, a, 20, 22);
  put(s, b, 20, 27);
  if (far) put(s, far, 52, 38);
};
/** Runs the start of a round and answers its questions up to the one titled `title`. */
const upTo = (s: GameState, title: string) => {
  const ctx = kit.ctx(s);
  EXT.startOfRound!(ctx, 0);
  for (let q = kit.question(s); q; q = kit.question(s)) {
    if (q.title === title) return { ctx, q };
    kit.answer(ctx, ...(q.min > 0 ? q.defaults! : []));
  }
  throw new Error(`${title} was not asked`);
};
const startTurn = (s: GameState) => {
  s.active = 0;
  EXT.startOfTurn!(kit.ctx(s), 0);
};

describe('Lumineth Heroes (LR5)', () => {
  registersWarscrolls(
    units.map((u) => u.name).filter((n) => !/Wardens|Stoneguard|Windchargers/.test(n)),
    'lumineth-realm-lords',
  );

  it('Focused Fury: Strike-first, and +2 to the casting roll in combat', () => {
    const s = kit.fresh([LYRIOR, DRYADS]);
    const bonus = () =>
      getAbility(LR.FOCUSED_FURY_ID)!.castingRollBonus!(s.units[LYRIOR]!, scenario, s);
    kit.near(s, LYRIOR, DRYADS, 10);
    expect(bonus()).toBe(0);
    kit.near(s, LYRIOR, DRYADS, 1);
    expect(bonus()).toBe(2);
    kit.cast(s, LYRIOR, LR.FOCUSED_FURY_ID);
    expect(strikeOrder(scenario, s, s.units[LYRIOR]!)).toBe('strikeFirst');
  });

  it.each([
    ['Champion of the Lord Phoenix', LYRIOR, WARDENS, STONEGUARD, 'strength'],
    ['Call of the Winds', SEV, RIDERS, WARDENS, 'wind'],
    ['Call of the Mountains', AVALENOR, STONEGUARD, WARDENS, 'mountain'],
  ] as const)('%s: one more instance of its rune for its units nearby', (...row) => {
    const [, hero, unit, other, rune] = row;
    const s = kit.fresh([hero, unit, other]);
    beside(s, hero, unit);
    put(s, other, 26, 22);
    stateOf(s, 0).scripture = [rune];
    const counts = () => [unit, other].map((u) => runesFor(scenario, s, s.units[u]!, rune));
    expect(counts()).toEqual([2, 1]);
    expect(lentRune(scenario, s, s.units[unit]!, rune)).toBe(true);
    put(s, unit, 52, 38);
    expect(counts()).toEqual([1, 1]);
    // The battle scripture itself has only the one.
    expect(depictions(s, 0, rune)).toBe(1);
  });

  it('World Banner: units wholly within 12" can Rally in combat', () => {
    const s = kit.fresh([BANNER, WARDENS, DRYADS]);
    kit.near(s, WARDENS, DRYADS, 1);
    s.units[WARDENS]!.models[9]!.alive = false;
    put(s, BANNER, 52, 38);
    expect(canRally(scenario, s, s.units[WARDENS]!)).toBe(false);
    put(s, BANNER, 20, 28);
    expect(canRally(scenario, s, s.units[WARDENS]!)).toBe(true);
  });

  it('Lead the Charge: charge re-rolls wholly within 6"', () => {
    const s = kit.fresh([COURSER, LYRIOR, WARDENS]);
    beside(s, COURSER, LYRIOR, WARDENS);
    expect([grants(s, LYRIOR).chargeReroll, grants(s, WARDENS).chargeReroll]).toEqual([
      'Lead the Charge',
      undefined,
    ]);
  });

  it('Purest Aetherquartz: +1 to hit and -1 to be hit for the turn, once per battle', () => {
    const s = kit.fresh([COURSER, DRYADS]);
    kit.use(s, COURSER, LR.PUREST_AETHERQUARTZ_ID);
    expect(kit.mods(s, COURSER, DRYADS)).toContain('hit:Purest Aetherquartz=1');
    expect(kit.mods(s, DRYADS, COURSER)).toContain('hit:Purest Aetherquartz=-1');
    s.players[0].usedOncePerTurn = [];
    s.units[COURSER]!.abilitiesUsed = [];
    expect(kit.offered(s, COURSER)).not.toContain(LR.PUREST_AETHERQUARTZ_ID);
  });

  it('Shining Example: 3 more rally rolls wholly within 12"', () => {
    const s = kit.fresh([REGENT, WARDENS, STONEGUARD]);
    beside(s, REGENT, WARDENS, STONEGUARD);
    expect([grants(s, WARDENS).extraRallyRolls, grants(s, STONEGUARD).extraRallyRolls]).toEqual([
      3,
      undefined,
    ]);
  });

  it('Wall of Blades: a dice for each of the Wardens near the target, mortal damage on 5+', () => {
    const s = kit.fresh([REGENT, WARDENS, DRYADS], 'combat');
    kit.near(s, WARDENS, DRYADS, 0.5);
    put(s, REGENT, 20, 28);
    expect(kit.targetsOf(s, REGENT, LR.WALL_OF_BLADES_ID)).toEqual([DRYADS]);
    const ctx = kit.use(s, REGENT, LR.WALL_OF_BLADES_ID, DRYADS, [5, 6, 4]);
    const roll = ctx.events.find((e) => e.t === 'roll')!;
    const dice = roll.t === 'roll' ? roll.dice : [];
    expect(dice.slice(0, 3)).toEqual([5, 6, 4]);
    expect(kit.hurt(s, DRYADS)).toBe(dice.filter((d) => d >= 5).length);
    put(s, REGENT, 52, 38);
    s.players[0].usedOncePerTurn = [];
    expect(kit.targetsOf(s, REGENT, LR.WALL_OF_BLADES_ID)).toEqual([]);
  });

  it('Arcane Discovery: +1 to casting rolls for every unit within 3" of a terrain feature', () => {
    const s = kit.fresh([SEEKER, CATHALLAR, ALARIELLE], 'movement');
    const t = scenario.battlefield.terrain[0]!;
    put(s, SEEKER, t.centre[0], t.centre[1]);
    put(s, ALARIELLE, t.centre[0], t.centre[1]);
    const ctx = kit.use(s, SEEKER, LR.ARCANE_DISCOVERY_ID);
    if (kit.question(s)) kit.answer(ctx, t.id);
    expect(grants(s, SEEKER).castingRollBonus).toBe(1);
    expect(grants(s, ALARIELLE).castingRollBonus).toBe(1);
    expect(s.effects!.at(-1)).toMatchObject({ expires: 'battle', data: { terrain: t.id } });
    put(s, CATHALLAR, 30, 22);
    const near = scenario.battlefield.terrain.find((x) => x.id === t.id)!;
    expect(unitWithinTerrain(scenario, s.units[CATHALLAR]!, near, 3)).toBe(false);
    expect(grants(s, CATHALLAR).castingRollBonus).toBeUndefined();
  });

  it('Independent Operative: set up again more than 9" from enemies after deployment', () => {
    const s = kit.fresh([SEEKER, DRYADS]);
    s.round = 1;
    delete stateOf(s, 0).deployed;
    const { ctx, q } = upTo(s, 'Independent Operative');
    expect(q).toMatchObject({ min: 0, max: 1 });
    kit.answer(ctx, SEEKER);
    expect(place(s)).toMatchObject({ unit: SEEKER, reason: 'relocate', minEnemyGap: 9 });
  });

  it('Arcane Nullification: the target’s artefact, or its combat weapon abilities, go off', () => {
    const s = kit.fresh([SCOURGE, ALARIELLE, DURTHU]);
    put(s, SCOURGE, 20, 22);
    put(s, DURTHU, 28, 22);
    put(s, ALARIELLE, 20, 32);
    expect(targetsNow(s, SCOURGE, LR.ARCANE_NULLIFICATION_ID)).toContain(DURTHU);
    const bearer = s.unitOrder.find((u) => {
      const own = scenario.armies[1].units[s.units[u]!.armyIndex]?.enhancements ?? [];
      return u.startsWith('1:') && own.some((e) => /artefact/i.test(e.group));
    });
    // No artefact: weapon abilities, Companion apart, on a 3+.
    const plain = [DURTHU, ALARIELLE].find((u) => u !== bearer)!;
    const t = structuredClone(s);
    kit.use(t, SCOURGE, LR.ARCANE_NULLIFICATION_ID, plain, [2]);
    expect(t.effects!.some((e) => e.targetUnit === plain)).toBe(false);
    const u = structuredClone(s);
    kit.use(u, SCOURGE, LR.ARCANE_NULLIFICATION_ID, plain, [3]);
    for (const w of profileOf(scenario, u.units[plain]!).weapons.filter((x) => x.kind === 'melee'))
      expect(
        abilityWeapon(scenario, u, u.units[plain]!, w).abilities.every((a) => a.t === 'companion'),
      ).toBe(true);
    // An artefact of power: it has no effect until the start of your next turn.
    if (!bearer) throw new Error('the Sylvaneth list has no artefact');
    put(s, bearer, 28, 22);
    s.units[bearer]!.status = 'battlefield';
    const before = abilitiesOf(scenario, s.units[bearer]!).length;
    kit.use(s, SCOURGE, LR.ARCANE_NULLIFICATION_ID, bearer, [3]);
    expect(abilitiesOf(scenario, s.units[bearer]!)).toHaveLength(before - 1);
    startTurn(s);
    expect(abilitiesOf(scenario, s.units[bearer]!)).toHaveLength(before);
  });

  it('Leashed Fury: its Eruption of Fury is free of the limit and counts 1 rage dice as 3', () => {
    const s = kit.fresh([SCOURGE, DRYADS], 'combat');
    kit.near(s, SCOURGE, DRYADS, 1);
    Object.assign(s.players[0], { furyLevel: 4, rageDice: 2 });
    s.players[1].furyLevel = 2;
    s.players[0].furyUsedThisTurn = [ERUPTION_OF_FURY_ID];
    expect(canUseEruptionOfFury(scenario, s, s.units[SCOURGE]!)).toBe(false);
    kit.end(s, SCOURGE, LR.LEASHED_FURY_ID, SCOURGE);
    expect(s.players[1].furyLevel).toBe(3);
    expect(canUseEruptionOfFury(scenario, s, s.units[SCOURGE]!)).toBe(true);
    expect(maxEruptionDice(scenario, s, s.units[SCOURGE]!)).toBe(1);
    const melee = profileOf(scenario, s.units[SCOURGE]!).weapons.find((w) => w.kind === 'melee')!;
    const hits = [2, 2, 2];
    const res = resolveEruptionOfFury(
      kit.ctx(s, hits),
      s.units[SCOURGE]!,
      s.units[DRYADS]!,
      melee,
      1,
    );
    expect(res.rageDiceSpent).toBe(3);
    expect(s.players[0].rageDice).toBe(1);
  });

  it('Realmscribe: once per battle, a rune on the scripture becomes one of the other three', () => {
    const s = kit.fresh([CALLIGRAVE, WARDENS]);
    s.round = 2;
    stateOf(s, 0).scripture = ['strength', 'wind'];
    const { ctx, q } = upTo(s, 'Realmscribe');
    expect(q.options.map((o) => o.id)).toEqual(['strength', 'wind']);
    kit.answer(ctx, 'strength');
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual(['mountain', 'river', 'wind']);
    kit.answer(ctx, 'wind');
    expect(readState(s, 0).scripture).toEqual(['wind', 'wind']);
    expect(kit.question(s)).toMatchObject({ title: 'Depict Rune' });
    expect(kit.question(s)!.prompt).toContain('Wind ×2');
    s.stack = [];
    expect(() => upTo(s, 'Realmscribe')).toThrow('not asked');
  });

  it('Windleap: up to 3 Hurakan units run and still shoot and charge', () => {
    const s = kit.fresh([WINDMAGE, RIDERS, WARDENS], 'movement');
    beside(s, WINDMAGE, RIDERS);
    put(s, WARDENS, 26, 22);
    const ctx = kit.use(s, WINDMAGE, LR.WINDLEAP_ID);
    expect(
      kit
        .question(s)!
        .options.map((o) => o.id)
        .sort(),
    ).toEqual([RIDERS, WINDMAGE].sort());
    kit.answer(ctx, RIDERS);
    expect(grants(s, RIDERS)).toMatchObject({ runAndShoot: true, runAndCharge: true });
    expect(grants(s, WINDMAGE).runAndShoot).toBeUndefined();
  });

  it('Transporting Vortex: a unit not in combat is set up again more than 9" from enemies', () => {
    const s = kit.fresh([WINDMAGE, WARDENS, STONEGUARD, DRYADS]);
    kit.near(s, STONEGUARD, DRYADS, 1);
    put(s, WINDMAGE, 20, 26);
    put(s, WARDENS, 20, 31);
    expect(kit.offers(s, WINDMAGE, LR.TRANSPORTING_VORTEX_ID)!.sort()).toEqual(
      [WARDENS, WINDMAGE].sort(),
    );
    kit.cast(s, WINDMAGE, LR.TRANSPORTING_VORTEX_ID, WARDENS);
    expect(place(s)).toMatchObject({ unit: WARDENS, reason: 'relocate', minEnemyGap: 9 });
  });

  it('Searing Desert Winds: D3 mortal damage on a 2+ and -1 to wound, on up to 3 units', () => {
    const s = kit.fresh([SEV, DURTHU, DRYADS], 'combat');
    put(s, SEV, 20, 22);
    put(s, DURTHU, 25, 22);
    put(s, DRYADS, 20, 27);
    const ctx = kit.ctx(s, [3, 1]);
    // Under the scripted dice of one context: the use, then the answer.
    EXT.useAbility!(ctx, { t: 'ability', unit: SEV, abilityId: LR.SEARING_WINDS_ID });
    expect(kit.question(s)).toMatchObject({ min: 1 });
    kit.answer(ctx, DURTHU, DRYADS);
    expect([kit.hurt(s, DURTHU), kit.hurt(s, DRYADS)]).toEqual([3, 0]);
    expect(kit.mods(s, DURTHU, SEV)).toContain('wound:Searing Desert Winds=-1');
    expect(kit.mods(s, DRYADS, SEV)).not.toContain('wound:Searing Desert Winds=-1');
  });

  it('Spirit of the Wind (Sevireth): D6" with 2" for each Rune of the Wind and for itself', () => {
    const s = kit.fresh([SEV], 'shooting');
    stateOf(s, 0).scripture = ['wind'];
    s.units[SEV]!.shot = true;
    kit.use(s, SEV, LR.SEVIRETH_WIND_ID, undefined, [4]);
    // Call of the Winds covers Sevireth too.
    expect(place(s)).toMatchObject({ allowance: 8, endCombatOnlyWith: [] });
  });

  it('Darkness of the Soul: no commands until your next turn, on a 3+', () => {
    const s = kit.fresh([CATHALLAR, DRYADS]);
    kit.near(s, CATHALLAR, DRYADS, 17);
    const t = structuredClone(s);
    kit.use(t, CATHALLAR, LR.DARKNESS_OF_THE_SOUL_ID, DRYADS, [2]);
    expect(grants(t, DRYADS).cannotUseCommands).toBeUndefined();
    kit.use(s, CATHALLAR, LR.DARKNESS_OF_THE_SOUL_ID, DRYADS, [3]);
    expect(grants(s, DRYADS).cannotUseCommands).toBe(true);
    expect(s.effects!.at(-1)!.expires).toBe('startOfNextTurn');
  });

  it('Elemental Endurance: Fight Through the Pain works on a 2+ near a Rune target', () => {
    const s = kit.fresh([FURIOUS, WARDENS]);
    beside(s, FURIOUS, WARDENS);
    s.players[0].rageDice = 1;
    const negated = () =>
      spendRageToNegateDamage(kit.ctx(structuredClone(s), [2]), 0, 1, 1, s.units[WARDENS]!)
        .damageNegated;
    expect(negated()).toBe(0);
    stateOf(s, 0).depicted = { round: s.round, rune: 'river', targets: [FURIOUS] };
    const now = structuredClone(s);
    expect(
      spendRageToNegateDamage(kit.ctx(now, [2]), 0, 1, 1, now.units[WARDENS]!).damageNegated,
    ).toBe(1);
  });

  it('Earth’s Grip: the target’s moves have no effect until it rolls 7+ with its fury', () => {
    const s = kit.fresh([FURIOUS, DURTHU, DRYADS]);
    put(s, FURIOUS, 20, 22);
    put(s, DURTHU, 34, 22);
    put(s, DRYADS, 34, 30);
    expect(kit.offers(s, FURIOUS, LR.EARTHS_GRIP_ID)).toEqual([DURTHU]);
    kit.cast(s, FURIOUS, LR.EARTHS_GRIP_ID, DURTHU);
    s.active = 1;
    s.phase = 'movement';
    s.players[1].furyLevel = 3;
    const move = (dice: number[]) => {
      s.stack = [{ t: 'place', unit: DURTHU, reason: 'normal', allowance: 5, dice: [] }];
      return kit.after(s, [], dice);
    };
    expect(notes(move([3]).events).join()).toContain('no effect');
    expect([s.stack.length, s.units[DURTHU]!.moved]).toEqual([0, 'normal']);
    move([4]);
    expect(s.stack).toHaveLength(1);
    expect(s.effects!.some((e) => e.id === LR.EARTHS_GRIP_ID)).toBe(false);
  });

  it('Strength of Stone: +1 Rend and no pile-in for Stoneguard near the Stonemage', () => {
    const s = kit.fresh([STONEMAGE, STONEGUARD, WARDENS, DRYADS], 'combat');
    beside(s, STONEMAGE, STONEGUARD);
    put(s, WARDENS, 26, 22);
    expect(kit.targetsOf(s, STONEMAGE, LR.STRENGTH_OF_STONE_ID)).toEqual([STONEGUARD]);
    kit.use(s, STONEMAGE, LR.STRENGTH_OF_STONE_ID, STONEGUARD);
    expect(weapon(s, STONEGUARD, 'Stoneguard Hammers').rend).toBe(2);
    expect(getAbility(LR.STRENGTH_OF_STONE_ID)!.effectPreventsPileIn).toBe(true);
  });

  it('Raise the Earth: D6 mortal damage after the move of a unit that contested the objective', () => {
    const s = kit.fresh([STONEMAGE, DRYADS, DURTHU]);
    const o = scenario.battlefield.objectives[0]!;
    put(s, STONEMAGE, o.x + 10, o.y);
    put(s, DRYADS, o.x, o.y);
    put(s, DURTHU, o.x, o.y + 12);
    for (const x of s.objectives) x.controller = x.id === o.id ? 1 : 0;
    const ctx = kit.cast(s, STONEMAGE, LR.RAISE_THE_EARTH_ID);
    if (kit.question(s)) kit.answer(ctx, o.id);
    const moves = (unit: string) => {
      s.stack = [{ t: 'place', unit, reason: 'normal', allowance: 5, dice: [] }];
      kit.after(s, []);
      s.stack = [];
      const eff = s.effects!.find((e) => e.id === LR.RAISE_THE_EARTH_ID)!;
      getAbility(eff.id)!.onTrigger!(eff, kit.ctx(s, [4]), { unit: s.units[unit]! });
    };
    moves(DURTHU);
    expect(kit.hurt(s, DURTHU)).toBe(0);
    moves(DRYADS);
    expect(kit.hurt(s, DRYADS)).toBe(4);
  });

  it('Total Eclipse: the first enemy command near it costs 1 more, or has no effect', () => {
    const s = kit.fresh([TWINS, DURTHU, DRYADS], 'combat');
    put(s, TWINS, 20, 22);
    put(s, DURTHU, 30, 22);
    put(s, DRYADS, 30, 30);
    kit.cast(s, TWINS, LR.TOTAL_ECLIPSE_ID);
    const t = structuredClone(s);
    s.players[1].cp = 3;
    expect(useCommandOn(kit.ctx(s), 'allOutDefence', s.units[DURTHU]!)).toBe(true);
    expect(s.players[1].cp).toBe(1);
    s.players[1].commandsUsed = [];
    expect(useCommandOn(kit.ctx(s), 'allOutDefence', s.units[DRYADS]!)).toBe(true);
    expect(s.players[1].cp).toBe(0);
    t.players[1].cp = 1;
    expect(useCommandOn(kit.ctx(t), 'allOutDefence', t.units[DURTHU]!)).toBe(false);
    expect(t.players[1].cp).toBe(0);
  });

  it('Equal Prodigies: +1 power level and Ward (4+), or the round number to Altairi', () => {
    const s = kit.fresh([TWINS]);
    s.round = 3;
    const t = structuredClone(s);
    let ctx = kit.use(s, TWINS, LR.EQUAL_PRODIGIES_ID);
    kit.answer(ctx, 'ellania');
    expect(effectiveWard(scenario, s, s.units[TWINS]!)).toBe(4);
    expect(remainingPowerLevel(scenario, s.units[TWINS]!)).toBe(2);
    startTurn(s);
    expect(remainingPowerLevel(scenario, s.units[TWINS]!)).toBe(1);
    ctx = kit.use(t, TWINS, LR.EQUAL_PRODIGIES_ID);
    kit.answer(ctx, 'ellathor');
    const printed = profileOf(scenario, t.units[TWINS]!).weapons.find((w) => w.name === 'Altairi')!;
    expect(weapon(t, TWINS, 'Altairi').damage.plus).toBe(printed.damage.plus + 3);
    expect(effectiveWard(scenario, t, t.units[TWINS]!)).toBe(5);
  });

  it('Sudden Translocation: after slaying models in combat, heal D6 and set up again', () => {
    const s = kit.fresh([TWINS, DRYADS], 'combat');
    kit.near(s, TWINS, DRYADS, 1);
    s.units[TWINS]!.damage = 5;
    expect(kit.atEnd(s, TWINS, LR.SUDDEN_TRANSLOCATION_ID)).toBeUndefined();
    const { name } = s.units[TWINS]!;
    kit.after(s, [
      {
        t: 'damage',
        unit: DRYADS,
        amount: 2,
        slain: 1,
        destroyed: false,
        source: `${name} (fight)`,
      },
    ]);
    expect(kit.atEnd(s, TWINS, LR.SUDDEN_TRANSLOCATION_ID)).toEqual([]);
    kit.end(s, TWINS, LR.SUDDEN_TRANSLOCATION_ID, TWINS, [4]);
    expect(s.units[TWINS]!.damage).toBe(1);
    expect(place(s)).toMatchObject({ unit: TWINS, reason: 'relocate', minEnemyGap: 9 });
  });

  it('Battle Damaged: fewer Attacks at 10 damage points for Celennar and Avalenor', () => {
    const s = kit.fresh([TECLIS, AVALENOR]);
    const attacks = () => [
      weapon(s, TECLIS, "Celennar's Moonbright Talons").attacks.plus,
      weapon(s, AVALENOR, 'Firestealer Hammers').attacks.plus,
    ];
    // Avalenor has 1 more from its own Call of the Mountains and Landslide.
    expect(attacks()).toEqual([5, 7]);
    s.units[TECLIS]!.damage = 10;
    s.units[AVALENOR]!.damage = 10;
    expect(attacks()).toEqual([3, 5]);
  });

  it('Aura of Celennar: +1 to cast and banish near Teclis, who knows every spell', () => {
    const s = kit.fresh([TECLIS, WINDMAGE, CATHALLAR, WARDENS]);
    beside(s, TECLIS, WINDMAGE, CATHALLAR);
    put(s, WARDENS, 26, 22);
    expect(grants(s, WINDMAGE)).toMatchObject({ castingRollBonus: 1, banishBonus: 1 });
    expect(grants(s, CATHALLAR).castingRollBonus).toBeUndefined();
    expect(grants(s, WARDENS).castingRollBonus).toBeUndefined();
    const known = knownSpellAndSummonIds(scenario, s.units[TECLIS]!, s);
    for (const spell of [
      OVERWHELMING_HEAT_ID,
      FOCUSED_EROSION_ID,
      LR.TRANSPORTING_VORTEX_ID,
      LR.LIGHT_OF_TRUTH_ID,
    ])
      expect(known).toContain(spell);
    // Not that of a Wizard who is gone.
    expect(known).not.toContain(LR.CLARITY_OF_THOUGHT_ID);
  });

  it('Archmage: a casting value of 12 for the next spell, or -1 power level for an enemy', () => {
    const s = kit.fresh([TECLIS, ALARIELLE]);
    kit.near(s, TECLIS, ALARIELLE, 10);
    s.units[ALARIELLE]!.castsUsed = 9;
    const t = structuredClone(s);
    kit.answer(kit.use(s, TECLIS, LR.ARCHMAGE_ID), 'supreme');
    const r = engine.apply(s, {
      t: 'ability',
      unit: TECLIS,
      abilityId: LR.LIGHT_OF_TRUTH_ID,
      targets: [ALARIELLE],
    });
    expect(r.events.find((e) => e.t === 'cast')).toMatchObject({
      total: 12,
      fixed: true,
      fixedBy: 'Magical Supremacy',
      success: true,
    });
    expect(r.state.effects!.some((e) => e.name === 'Magical Supremacy')).toBe(false);
    t.units[ALARIELLE]!.castsUsed = 0;
    const level = remainingPowerLevel(scenario, t.units[ALARIELLE]!);
    kit.answer(kit.use(t, TECLIS, LR.ARCHMAGE_ID), ALARIELLE);
    expect(remainingPowerLevel(scenario, t.units[ALARIELLE]!)).toBe(level - 1);
    startTurn(t);
    expect(remainingPowerLevel(scenario, t.units[ALARIELLE]!)).toBe(level);
  });

  it('Discs of the Aelementiri: an extra rune once per battle, from the second round', () => {
    const s = kit.fresh([TECLIS]);
    s.round = 1;
    stateOf(s, 0).deployed = true;
    expect(() => upTo(s, 'Discs of the Aelementiri')).toThrow('not asked');
    s.round = 2;
    const { ctx } = upTo(s, 'Discs of the Aelementiri');
    const runes = [...(readState(s, 0).scripture ?? [])] as Rune[];
    kit.answer(ctx, 'river');
    expect(readState(s, 0).scripture).toEqual([...runes, 'river']);
    expect(kit.question(s)!.prompt).toContain('River');
    s.stack = [];
    expect(() => upTo(s, 'Discs of the Aelementiri')).toThrow('not asked');
  });

  it('The Light of Truth: D3 mortal damage on each unit picked within 18"', () => {
    const s = kit.fresh([TECLIS, ALARIELLE, DURTHU, DRYADS]);
    put(s, TECLIS, 20, 22);
    put(s, DURTHU, 32, 22);
    put(s, DRYADS, 20, 34);
    put(s, ALARIELLE, 56, 40);
    expect(kit.offers(s, TECLIS, LR.LIGHT_OF_TRUTH_ID)!.sort()).toEqual([DURTHU, DRYADS].sort());
    kit.cast(s, TECLIS, LR.LIGHT_OF_TRUTH_ID, [DURTHU, DRYADS], [2, 3]);
    expect([kit.hurt(s, DURTHU), kit.hurt(s, DRYADS)]).toEqual([2, 3]);
  });

  it('Rune of Enthlai: on a 4+ an Unlimited spell is cast again with the same roll', () => {
    const s = kit.fresh([ENLIGHTENER, WARDENS, STONEGUARD]);
    beside(s, ENLIGHTENER, WARDENS);
    put(s, STONEGUARD, 26, 22);
    const { offer, use } = getAbility(LR.RUNE_OF_ENTHLAI_ID)!.rollReaction!;
    const me = s.units[ENLIGHTENER]!;
    const can = (spell: string) => offer(scenario, s, me, me, spell);
    expect([can(LR.CLARITY_OF_THOUGHT_ID), can(LR.LIGHT_OF_TRUTH_ID)]).toEqual([true, false]);
    use(kit.ctx(s), me, me, undefined, LR.CLARITY_OF_THOUGHT_ID);
    expect(can(LR.CLARITY_OF_THOUGHT_ID)).toBe(false);
    const t = structuredClone(s);
    EXT.onSpellCast!(kit.ctx(t, [3]), 0, t.units[ENLIGHTENER]!, LR.CLARITY_OF_THOUGHT_ID, 9);
    kit.after(t, []);
    expect(kit.question(t)).toBeUndefined();
    EXT.onSpellCast!(kit.ctx(s, [4]), 0, me, LR.CLARITY_OF_THOUGHT_ID, 9);
    kit.cast(s, ENLIGHTENER, LR.CLARITY_OF_THOUGHT_ID, WARDENS);
    const ctx = kit.after(s, []);
    expect(kit.question(s)).toMatchObject({ title: 'Rune of Enthlai', min: 0 });
    // A unit without the spell is suggested first.
    expect(kit.question(s)!.defaults).not.toContain(WARDENS);
    kit.answer(ctx, STONEGUARD);
    const clear = s.effects!.filter((e) => e.id === LR.CLARITY_OF_THOUGHT_ID);
    expect(clear.map((e) => e.targetUnit)).toEqual([WARDENS, STONEGUARD]);
  });

  it('Clarity of Thought: no critical hits against an Infantry unit', () => {
    const s = kit.fresh([ENLIGHTENER, WARDENS, RIDERS, DRYADS]);
    beside(s, ENLIGHTENER, WARDENS, DRYADS);
    put(s, RIDERS, 26, 22);
    expect(kit.offers(s, ENLIGHTENER, LR.CLARITY_OF_THOUGHT_ID)).not.toContain(RIDERS);
    kit.cast(s, ENLIGHTENER, LR.CLARITY_OF_THOUGHT_ID, WARDENS);
    const crits = (target: string) =>
      critOnOf(scenario, s, {
        attacker: s.units[DRYADS]!,
        target: s.units[target]!,
        weapon: profileOf(scenario, s.units[DRYADS]!).weapons[0]!,
        mode: 'fight',
      });
    // 7: no unmodified roll is a critical hit.
    expect([crits(WARDENS), crits(ENLIGHTENER)]).toEqual([7, 6]);
  });

  it('Supreme Swordmaster: negative modifiers to hit and wound rolls are ignored', () => {
    const s = kit.fresh([ELTHARION]);
    expect(grants(s, ELTHARION)).toMatchObject({
      ignoreNegativeCombatHitWound: true,
      ignoreNegativeShootingHitWound: true,
    });
  });

  it('Valorous Intervention: for a command point, set up beside a friend in combat, charged', () => {
    const s = kit.fresh([ELTHARION, WARDENS, DRYADS], 'combat');
    kit.near(s, WARDENS, DRYADS, 1);
    put(s, ELTHARION, 52, 38);
    s.players[0].cp = 1;
    expect(kit.targetsOf(s, ELTHARION, LR.VALOROUS_INTERVENTION_ID)).toEqual([WARDENS]);
    kit.use(s, ELTHARION, LR.VALOROUS_INTERVENTION_ID, WARDENS);
    expect(s.players[0].cp).toBe(0);
    expect(place(s).relocate).toMatchObject({ kind: 'wrath', target: WARDENS, enemyReach: 1 });
    const { x, y } = s.units[WARDENS]!.models[0]!;
    expect(kit.wrong(s, x - 4, y - 4).join()).toMatch(/within 1"|combat/);
    // Never when it is in combat itself.
    s.stack = [];
    s.players[0].cp = 1;
    s.players[0].commandsUsed = [];
    s.units[ELTHARION]!.commandUsed = null;
    s.units[ELTHARION]!.abilitiesUsed = [];
    kit.near(s, ELTHARION, DRYADS, 1);
    expect(kit.targetsOf(s, ELTHARION, LR.VALOROUS_INTERVENTION_ID)).toEqual([]);
  });

  it('Unbreakable Bulwark: on a 3+ the target’s attacks must target Avalenor', () => {
    const s = kit.fresh([AVALENOR, WARDENS, DRYADS], 'combat');
    kit.near(s, AVALENOR, DRYADS, 1);
    const t = structuredClone(s);
    t.units[AVALENOR]!.charged = true;
    expect(kit.targetsOf(t, AVALENOR, LR.UNBREAKABLE_BULWARK_ID)).toEqual([]);
    kit.use(s, AVALENOR, LR.UNBREAKABLE_BULWARK_ID, DRYADS, [3]);
    expect(forcedFightTarget(scenario, s, s.units[DRYADS]!)).toBe(AVALENOR);
  });

  it('With the Force of a Landslide: +1 Attacks for each Rune of the Mountain, its own included', () => {
    const s = kit.fresh([AVALENOR]);
    const attacks = () => weapon(s, AVALENOR, 'Firestealer Hammers').attacks.plus;
    // Avalenor's own Call of the Mountains counts for its warscroll.
    const own = attacks();
    stateOf(s, 0).scripture = ['mountain', 'mountain'];
    expect(attacks()).toBe(own + 2);
  });
});

/** The targets of an ability of player 0's own phase. */
function targetsNow(s: GameState, unit: string, ability: string): string[] {
  return EXT.unitOptions!(scenario, s, s.units[unit]!, kit.main(s)).flatMap((o) =>
    o.t === 'ability' && o.abilityId === ability ? o.targets : [],
  );
}
