import { describe, expect, it } from 'vitest';
import {
  abilityWeapon,
  controlScoreBonusOf,
  effectiveWard,
  getAbility,
  ignoreFirstDamageDefinitions,
  rampagePrevented,
  saveRollRetaliation,
  slainRetaliationDice,
  strikeOrder,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { weaponCarriers } from '../../engine/combat.js';
import { destroyUnit } from '../../engine/damage.js';
import { aliveCount, profileOf } from '../../engine/query.js';
import { isUnitVisible } from '../../engine/terrain.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameEvent, GameState } from '../../engine/types.js';
import { khazaliteKit, registersWarscrolls } from './khazaliteHolds.fixtures.js';
import {
  BATTLE_FURY_ID,
  CALAMITOUS_CRASH_ID,
  DROTHMASTER_AT_HEART_ID,
  DROTHMASTERS_ID,
  FIERY_DISPOSITION_ID,
  FJULS_RETINUE_ID,
  FURY_OF_GRIMNIR_ID,
  giveMark,
  grudgeMarks,
  ICHOR_ID,
  KHAZALITE_HOLDS_EXTENSION as EXT,
  LASHING_TAIL_ID,
  MASTER_OF_RUNES_ID,
  MASTERFLAME_ID,
  MOLTEN_ROCKBOLTS_ID,
  PACKDROTH_ID,
  RAGING_INFERNO_ID,
  RELENTLESS_WRATH_ID,
  RUNIC_EMPOWERMENT_ID,
  SEEING_RED_ID,
  SMOKE_AND_ASH_ID,
  WARRIOR_KINGS_ID,
} from './khazaliteHolds.js';

const kit = khazaliteKit([
  { name: 'Auric Runefather on Magmadroth', regiment: 0, general: true },
  { name: 'Vulkite Berzerkers with Bladed Slingshields', regiment: 0 },
  { name: 'Vulkite Berzerkers with Fyresteel Weapons', regiment: 0 },
  { name: 'Hearthguard Berzerkers', regiment: 0 },
  { name: 'Auric Hearthguard', regiment: 0 },
  { name: 'Vulkyn Flameseekers', regiment: 0, reinforced: true },
  { name: 'Vulkyn Flameseekers (Scourge of Aqshy)', regiment: 0 },
  { name: 'Grimhold Exile', regiment: 0 },
  { name: 'The Chosen Axes', regiment: 0 },
  { name: 'Auric Flamekeeper', regiment: 1 },
  { name: 'Auric Runeson', regiment: 1 },
  { name: 'Auric Runefather', regiment: 1 },
  { name: 'Auric Runemaster', regiment: 1 },
  { name: 'Battlesmith', regiment: 1 },
  { name: 'Doomseeker', regiment: 1 },
  { name: 'Grimwrath Berzerker', regiment: 1 },
  { name: 'Ormyr and Ashtongue', regiment: 1 },
  { name: 'Auric Runesmiter on Magmadroth', regiment: 2 },
  { name: 'Auric Runeson on Magmadroth', regiment: 2 },
  { name: 'Auric Runeson on Magmadroth (Scourge of Aqshy)', regiment: 2 },
  { name: 'Clanshields', regiment: 2 },
]);
const { scenario } = kit;
const FATHER_DROTH = '0:0';
const SLINGSHIELDS = '0:1';
const FYRESTEEL = '0:2';
const BERZERKERS = '0:3';
const HEARTHGUARD = '0:4';
const SEEKERS = '0:5';
const SEEKERS_SOA = '0:6';
const EXILE = '0:7';
const AXES = '0:8';
const KEEPER = '0:9';
const RUNESON = '0:10';
const FATHER = '0:11';
const MASTER = '0:12';
const SMITH = '0:13';
const DOOMSEEKER = '0:14';
const GRIMWRATH = '0:15';
const ORMYR = '0:16';
const SMITER_DROTH = '0:17';
const SON_DROTH = '0:18';
const SON_DROTH_SOA = '0:19';
const SHIELDS = '0:20';
const DRYCHA = '1:3';
const DRYADS = '1:6';

const mark = (s: GameState, id: string) => giveMark(kit.ctx(s), s.units[id]!, 'test');
const marks = (s: GameState, id: string) => grudgeMarks(scenario, s, s.units[id]!);
const grants = (s: GameState, id: string) => unitGrants(scenario, s, s.units[id]!);
const ward = (s: GameState, id: string) => effectiveWard(scenario, s, s.units[id]!);
const weapons = (s: GameState, id: string) => profileOf(scenario, s.units[id]!).weapons;
const isCompanion = (w: { abilities: readonly { t: string }[] }) =>
  w.abilities.some((a) => a.t === 'companion');
/** `[own, companion]`: how a characteristic of the first melee weapon of each kind has changed. */
const change = (s: GameState, id: string, stat: 'attacks' | 'damage') =>
  [false, true].map((companion) => {
    const w = weapons(s, id).find((x) => x.kind === 'melee' && isCompanion(x) === companion);
    if (!w) return undefined;
    return abilityWeapon(scenario, s, s.units[id]!, w)[stat].plus - w[stat].plus;
  });
const place = (s: GameState, id: string, x: number, y: number) => placeUnit(scenario, s, id, x, y);
const top = (s: GameState) => s.stack[s.stack.length - 1];
/** The first battle round begins: only the question titled `title` is left waiting. */
const firstRound = (s: GameState, title: string) => {
  s.round = 1;
  const ctx = kit.ctx(s);
  EXT.startOfRound!(ctx, 0);
  s.stack = s.stack.filter((f) => f.t === 'packChoice' && f.title === title);
  return ctx;
};
const destroyed = (s: GameState, id: string) => {
  const ctx = kit.ctx(s);
  destroyUnit(ctx, s.units[id]!, 'test');
  if (!ctx.events.some((e) => e.t === 'damage' && e.destroyed)) {
    ctx.events.push({
      t: 'damage',
      unit: id,
      amount: 5,
      slain: 1,
      destroyed: true,
      source: 'test',
    });
  }
  EXT.afterAction!(ctx, 0);
};

describe('Khazalite Holds Grimmdron infantry and the Grimhold Exile (KH6c)', () => {
  registersWarscrolls([
    'Vulkite Berzerkers with Bladed Slingshields',
    'Vulkite Berzerkers with Fyresteel Weapons',
    'Hearthguard Berzerkers',
    'Auric Hearthguard',
    'Vulkyn Flameseekers',
    'Vulkyn Flameseekers (Scourge of Aqshy)',
    'Grimhold Exile',
    'Gotrek Gurnisson',
    'The Chosen Axes',
  ]);

  it('gives each model of a mixed unit its own weapons', () => {
    const s = kit.fresh([ORMYR, AXES, SEEKERS, SEEKERS_SOA]);
    const carriers = (id: string) =>
      weapons(s, id).map((w) => [...weaponCarriers(scenario, s.units[id]!, w)!]);
    expect(carriers(ORMYR)).toEqual([[0], [1]]);
    expect(carriers(AXES)).toEqual([[1], [0], [2], [3]]);
    expect(carriers(SEEKERS_SOA)).toEqual([[0], [1], [2, 3, 4, 5, 6, 7, 8]]);
    // Reinforced: two Runefathers, then two Kyndledroths, then the others.
    expect(carriers(SEEKERS).map((c) => c.length)).toEqual([2, 2, 14]);
    expect(carriers(SEEKERS)[1]).toEqual([2, 3]);
  });

  it('Berserk Fury: a dice for each slain model, 6+ (5+ with grudge marks); 5+ for the Chosen Axes', () => {
    const s = kit.fresh([SLINGSHIELDS, AXES]);
    const dice = (id: string) => slainRetaliationDice(scenario, s, s.units[id]!);
    expect(dice(SLINGSHIELDS)).toEqual([{ dice: 1, on: 6, source: 'Berserk Fury' }]);
    mark(s, SLINGSHIELDS);
    expect(dice(SLINGSHIELDS)).toEqual([{ dice: 1, on: 5, source: 'Berserk Fury' }]);
    expect(dice(AXES)).toEqual([{ dice: 1, on: 5, source: 'Berserk Fury' }]);
  });

  it("Fjul's Retinue: ignores the first damage point each phase while Fjul-Grimnir lives", () => {
    const s = kit.fresh([AXES, SHIELDS]);
    const def = ignoreFirstDamageDefinitions().find((d) => d.id === FJULS_RETINUE_ID)!;
    const ignores = (id: string) => def.ignoresFirstDamage!(scenario, s, s.units[id]!);
    expect([ignores(AXES), ignores(SHIELDS)]).toEqual([true, false]);
    s.units[AXES]!.models[0]!.alive = false;
    expect(ignores(AXES)).toBe(false);
  });

  it('Whirlwind of Destruction: +1 Attacks with any grudge marks', () => {
    const s = kit.fresh([FYRESTEEL]);
    expect(change(s, FYRESTEEL, 'attacks')[0]).toBe(0);
    mark(s, FYRESTEEL);
    expect(change(s, FYRESTEEL, 'attacks')[0]).toBe(1);
  });

  it('Duty unto Death: Ward (5+) for the unit and a Grimmdron Infantry Hero in its combat range', () => {
    const s = kit.fresh([BERZERKERS, RUNESON, SHIELDS]);
    kit.near(s, BERZERKERS, RUNESON, 1);
    place(s, SHIELDS, 20, 26);
    expect([ward(s, BERZERKERS), ward(s, RUNESON), ward(s, SHIELDS)]).toEqual([5, 5, undefined]);
    kit.near(s, BERZERKERS, RUNESON, 4);
    expect([ward(s, BERZERKERS), ward(s, RUNESON)]).toEqual([6, 6]);
  });

  it('Fury of Grimnir and Relentless Wrath: D6" in the enemy movement phase, no further away', () => {
    for (const [id, ability] of [
      [BERZERKERS, FURY_OF_GRIMNIR_ID],
      [EXILE, RELENTLESS_WRATH_ID],
    ] as const) {
      const s = kit.fresh([id, DRYADS, DRYCHA], 'movement', 1);
      kit.near(s, id, DRYADS, 6);
      place(s, DRYCHA, 60, 40);
      const offered = () =>
        EXT.endOfMovementOptions!(scenario, s, 0).some((o) => o.abilityId === ability);
      expect(offered()).toBe(false);
      mark(s, id);
      expect(offered()).toBe(true);
      kit.use(s, id, ability, undefined, [5]);
      const frame = top(s) as Extract<Frame, { t: 'place' }>;
      expect(frame).toMatchObject({ reason: 'normal', allowance: 5, extraMove: true });
      expect(frame.noFurtherFrom?.unit).toBe(DRYADS);
      expect(frame.noFurtherFrom?.gap).toBeLessThanOrEqual(6);
      // Never from combat.
      s.players[0].usedOncePerTurn = [];
      s.stack = [];
      kit.near(s, id, DRYADS, 1);
      expect(offered()).toBe(false);
    }
  });

  it('Focused Ire: +1 to hit for shooting with any grudge marks', () => {
    const s = kit.fresh([HEARTHGUARD, DRYADS], 'shooting');
    const mod = 'hit:Focused Ire=1';
    expect(kit.mods(s, HEARTHGUARD, DRYADS, 'shoot')).not.toContain(mod);
    mark(s, HEARTHGUARD);
    expect(kit.mods(s, HEARTHGUARD, DRYADS, 'shoot')).toContain(mod);
    expect(kit.mods(s, HEARTHGUARD, DRYADS)).not.toContain(mod);
  });

  it('Molten Rockbolts: -1 to hit for a unit it shot, until your next turn', () => {
    const s = kit.fresh([HEARTHGUARD, DRYADS], 'shooting');
    expect(kit.offered(s, HEARTHGUARD)).not.toContain(MOLTEN_ROCKBOLTS_ID);
    EXT.afterAction!(kit.ctx(s, [], [kit.attacks(HEARTHGUARD, DRYADS, 'shoot')]), 0);
    kit.use(s, HEARTHGUARD, MOLTEN_ROCKBOLTS_ID, DRYADS);
    expect(kit.mods(s, DRYADS, HEARTHGUARD)).toContain('hit:Molten Rockbolts=-1');
  });

  it('Blunt Their Horns and Fangs!: -2 Attacks to Companion weapons and no Rampage for Monsters', () => {
    // A Khazalite Holds foe: a Magmadroth has Companion weapons and Rampage abilities.
    const s = kit.fresh([SEEKERS, SON_DROTH]);
    s.units[SON_DROTH]!.owner = 1;
    kit.near(s, SEEKERS, SON_DROTH, 1);
    const state = () => [
      change(s, SON_DROTH, 'attacks'),
      rampagePrevented(scenario, s, s.units[SON_DROTH]!),
    ];
    expect(state()).toEqual([[0, 0], false]);
    mark(s, SEEKERS);
    expect(state()).toEqual([[0, -2], true]);
    kit.near(s, SEEKERS, SON_DROTH, 5);
    expect(state()).toEqual([[0, 0], false]);
  });

  it('Drothmasters: on a 3+, -2 Damage to an enemy Monster’s Companion melee weapons', () => {
    const s = kit.fresh([SEEKERS, DRYCHA, DRYADS], 'combat');
    kit.near(s, SEEKERS, DRYCHA, 1);
    expect(kit.targetsOf(s, SEEKERS, DROTHMASTERS_ID)).toEqual([DRYCHA]);
    kit.use(s, SEEKERS, DROTHMASTERS_ID, DRYCHA, [3]);
    const eff = s.effects!.find((e) => e.id === DROTHMASTERS_ID)!;
    const mods = (companion: boolean) =>
      getAbility(DROTHMASTERS_ID)!.effectModifiers!(
        eff,
        {
          attacker: s.units[DRYCHA]!,
          target: s.units[SEEKERS]!,
          mode: 'fight',
          weapon: {
            ...weapons(s, DRYCHA).find((w) => w.kind === 'melee')!,
            abilities: companion ? [{ t: 'companion' }] : [],
          },
        },
        scenario,
        s,
      );
    expect(mods(false)).toEqual([]);
    expect(mods(true)).toMatchObject([{ stat: 'damage', value: -2 }]);
  });

  it('Fiery Disposition: a rage dice for Move, control score or Attacks equal to your fury level', () => {
    const pick = (effect: string) => {
      const s = kit.fresh([SEEKERS_SOA]);
      expect(kit.offered(s, SEEKERS_SOA)).not.toContain(FIERY_DISPOSITION_ID);
      s.players[0].rageDice = 1;
      s.players[0].furyLevel = 4;
      s.players[1].furyLevel = 2;
      const ctx = kit.use(s, SEEKERS_SOA, FIERY_DISPOSITION_ID);
      kit.answer(ctx, effect);
      expect([s.players[0].rageDice, s.players[1].furyLevel]).toEqual([0, 3]);
      return s;
    };
    expect(grants(pick('move'), SEEKERS_SOA).moveBonus).toBe(4);
    const control = pick('control');
    expect(controlScoreBonusOf(scenario, control, control.units[SEEKERS_SOA]!)).toBe(4);
    expect(change(pick('attacks'), SEEKERS_SOA, 'attacks')).toEqual([0, 4]);
  });

  it('Wrathful Wanderer: may be set up again near an edge as the battle starts, and still move', () => {
    const s = kit.fresh([EXILE, DRYADS]);
    const ctx = firstRound(s, 'Wrathful Wanderer');
    kit.answer(ctx, 'yes');
    expect(top(s)).toMatchObject({
      t: 'place',
      unit: EXILE,
      reason: 'relocate',
      minEnemyGap: 9,
      relocate: { kind: 'edge', reach: 6 },
    });
    s.units[EXILE]!.setUpThisTurn = true;
    s.stack = [];
    const moved: GameEvent = { t: 'moved', unit: EXILE, kind: 'relocate', dice: [], distance: 0 };
    EXT.afterAction!(kit.ctx(s, [], [moved]), 0);
    expect(s.units[EXILE]!.setUpThisTurn).toBe(false);
  });

  it('Alone but Never Outnumbered: Strike-first with no friendly unit within 6"', () => {
    const s = kit.fresh([EXILE, SHIELDS], 'combat');
    kit.near(s, EXILE, SHIELDS, 5);
    expect(strikeOrder(scenario, s, s.units[EXILE]!)).not.toBe('strikeFirst');
    kit.near(s, EXILE, SHIELDS, 7);
    expect(strikeOrder(scenario, s, s.units[EXILE]!)).toBe('strikeFirst');
  });
});

describe('Khazalite Holds Grimmdron heroes on foot (KH6d)', () => {
  registersWarscrolls([
    'Auric Flamekeeper',
    'Auric Runeson',
    'Auric Runefather',
    'Auric Runemaster',
    'Auric Runesmiter',
    'Battlesmith',
    'Doomseeker',
    'Grimwrath Berzerker',
    'Ormyr and Ashtongue',
  ]);

  it('Masterflame Rune: on a 1 or up to the units lost, 1 of 3 effects', () => {
    const light = (die: number, lost: string[], effect?: string, marked = false) => {
      const s = kit.fresh([KEEPER, BERZERKERS, SHIELDS]);
      place(s, KEEPER, 20, 22);
      place(s, BERZERKERS, 20, 26);
      place(s, SHIELDS, 20, 18);
      for (const u of Object.values(s.units)) {
        if (u.status === 'destroyed') u.status = 'reserve';
        if (lost.includes(u.id)) u.status = 'destroyed';
      }
      if (marked) mark(s, KEEPER);
      const ctx = kit.use(s, KEEPER, MASTERFLAME_ID, BERZERKERS, [die]);
      if (effect) kit.answer(ctx, effect);
      else expect(kit.question(s)).toBeUndefined();
      return s;
    };
    light(2, []);
    light(3, [FYRESTEEL, AXES]);
    expect(ward(light(1, [], 'grit'), BERZERKERS)).toBe(5);
    expect(grants(light(2, [FYRESTEEL, AXES], 'resolve'), BERZERKERS).chargeReroll).toBe(
      'Masterflame Rune',
    );
    // Fire-fuelled Anger: 2 lower with any grudge marks.
    expect(change(light(3, [], 'vengeance', true), BERZERKERS, 'damage')[0]).toBe(1);
    light(4, [], undefined, true);
  });

  it('Relight the Fire: destroyed, it gives Grimmdron units within 6" a grudge mark', () => {
    const s = kit.fresh([KEEPER, BERZERKERS, SHIELDS, FYRESTEEL]);
    kit.near(s, KEEPER, BERZERKERS, 5);
    place(s, SHIELDS, 20, 25);
    place(s, FYRESTEEL, 50, 22);
    destroyed(s, KEEPER);
    expect([BERZERKERS, SHIELDS, FYRESTEEL].map((id) => marks(s, id))).toEqual([1, 0, 0]);
  });

  it('Fearless Charge: +1 to charge rolls of Infantry within 12", +2 with any grudge marks', () => {
    const s = kit.fresh([RUNESON, SHIELDS, FATHER_DROTH], 'charge');
    place(s, RUNESON, 20, 22);
    place(s, SHIELDS, 20, 26);
    place(s, FATHER_DROTH, 26, 22);
    const bonus = () => [SHIELDS, FATHER_DROTH].map((id) => grants(s, id).chargeRollModifier);
    expect(bonus()).toEqual([1, 0]);
    mark(s, RUNESON);
    expect(bonus()).toEqual([2, 0]);
  });

  it('Dauntless Assault: Grimmdron Infantry fight straight after the Runeson, every time', () => {
    const s = kit.fresh([RUNESON, BERZERKERS, DRYADS], 'combat');
    place(s, RUNESON, 20, 22);
    place(s, BERZERKERS, 20, 25);
    kit.near(s, RUNESON, DRYADS, 1);
    s.units[RUNESON]!.fought = true;
    s.stack = [{ t: 'targets', unit: RUNESON, mode: 'fight' }];
    const ctx = kit.ctx(s);
    EXT.afterActionChoices!(ctx, 0);
    expect(kit.question(s)?.title).toBe('Dauntless Assault');
    kit.answer(ctx, BERZERKERS);
    expect(s.players[0].usedOncePerTurn).toEqual([]);
    s.stack = [];
    EXT.afterActionChoices!(kit.ctx(s), 0);
    expect(kit.mods(s, BERZERKERS, DRYADS)).toContain('hit:Dauntless Assault=1');
  });

  it('Royal Retinue and Commanding Presence: +1 to hit, and Ward (4+) for the father, then both', () => {
    const s = kit.fresh([FATHER, BERZERKERS, FYRESTEEL, DRYADS]);
    kit.near(s, FATHER, BERZERKERS, 0.5);
    place(s, FYRESTEEL, 50, 22);
    const ctx = firstRound(s, 'Royal Retinue');
    expect(kit.question(s)!.options.map((o) => o.id)).toEqual([`${FATHER}>${BERZERKERS}`]);
    kit.answer(ctx, `${FATHER}>${BERZERKERS}`);
    const now = () => [
      kit.mods(s, BERZERKERS, DRYADS).includes('hit:Royal Retinue=1'),
      ward(s, FATHER),
      ward(s, BERZERKERS) === 4,
    ];
    expect(now()).toEqual([true, 4, false]);
    mark(s, FATHER);
    expect(now()).toEqual([true, 4, true]);
    place(s, BERZERKERS, 50, 30);
    expect(now()).toEqual([false, 6, false]);
  });

  it('High Priest of the Zharrgrim: a 5+ after each answered prayer gives a grudge mark', () => {
    const chant = (answered: boolean, die: number) => {
      const s = kit.fresh([MASTER]);
      const ev: GameEvent = {
        t: 'chant',
        unit: MASTER,
        ability: 'test',
        die: 4,
        total: 4,
        targetValue: 4,
        answered,
        ritualPoints: 0,
      };
      EXT.afterAction!(kit.ctx(s, [die], [ev]), 0);
      return marks(s, MASTER);
    };
    expect([chant(true, 5), chant(true, 4), chant(false, 6)]).toEqual([1, 0, 0]);
  });

  it('Master of the Runes: a grudge mark for +1 to save rolls of Grimmdron Infantry within 12"', () => {
    const s = kit.fresh([MASTER, BERZERKERS, SHIELDS, DRYADS]);
    place(s, MASTER, 20, 22);
    place(s, BERZERKERS, 20, 26);
    place(s, SHIELDS, 20, 18);
    expect(kit.offered(s, MASTER)).not.toContain(MASTER_OF_RUNES_ID);
    mark(s, MASTER);
    kit.use(s, MASTER, MASTER_OF_RUNES_ID);
    expect(marks(s, MASTER)).toBe(0);
    const mod = 'save:Master of the Runes=1';
    expect(kit.mods(s, DRYADS, BERZERKERS)).toContain(mod);
    expect(kit.mods(s, DRYADS, SHIELDS)).not.toContain(mod);
  });

  it('Icon of Grimnir: no negative control score modifiers near it, and +3 with any grudge marks', () => {
    const s = kit.fresh([SMITH, BERZERKERS, SHIELDS]);
    place(s, SMITH, 20, 22);
    place(s, BERZERKERS, 20, 26);
    place(s, SHIELDS, 20, 18);
    const ignores = (id: string) => grants(s, id).ignoreNegativeControlScore === true;
    expect([ignores(BERZERKERS), ignores(SHIELDS)]).toEqual([true, false]);
    const bonus = () => controlScoreBonusOf(scenario, s, s.units[BERZERKERS]!);
    expect(bonus()).toBe(0);
    mark(s, SMITH);
    expect(bonus()).toBe(3);
  });

  it('Bard of the Lodge: 3 more rally rolls for Grimmdron units within 12"', () => {
    const s = kit.fresh([SMITH, BERZERKERS, SHIELDS]);
    place(s, SMITH, 20, 22);
    place(s, BERZERKERS, 20, 26);
    place(s, SHIELDS, 20, 18);
    expect(grants(s, BERZERKERS).extraRallyRolls).toBe(3);
    expect(grants(s, SHIELDS).extraRallyRolls).toBeUndefined();
  });

  it('Runic Power: +1 Damage at 1 damage point, +2 at 2 or more', () => {
    const s = kit.fresh([DOOMSEEKER]);
    const at = (damage: number) => {
      s.units[DOOMSEEKER]!.damage = damage;
      return change(s, DOOMSEEKER, 'damage')[0];
    };
    expect([at(0), at(1), at(2), at(4)]).toEqual([0, 1, 2, 2]);
  });

  it('Oathbound: +1 to hit and wound its quarry, and grudge marks if it falls fighting it', () => {
    const s = kit.fresh([DOOMSEEKER, BERZERKERS, SHIELDS, DRYADS, DRYCHA]);
    kit.near(s, DOOMSEEKER, DRYADS, 1);
    place(s, BERZERKERS, 20, 26);
    place(s, SHIELDS, 20, 18);
    const ctx = firstRound(s, 'Oathbound');
    kit.answer(ctx, DRYADS);
    const mods = (target: string) =>
      kit.mods(s, DOOMSEEKER, target).filter((m) => m.includes('Oathbound'));
    expect(mods(DRYADS)).toEqual(['hit:Oathbound=1', 'wound:Oathbound=1']);
    expect(mods(DRYCHA)).toEqual([]);
    destroyed(s, DOOMSEEKER);
    expect([marks(s, BERZERKERS), marks(s, SHIELDS)]).toEqual([1, 0]);
  });

  it('Grimwrath Oaths: a mark at the end of a turn in which a Grimmdron unit fell within 6"', () => {
    const s = kit.fresh([GRIMWRATH, BERZERKERS, SHIELDS]);
    kit.near(s, GRIMWRATH, BERZERKERS, 5);
    place(s, SHIELDS, 20, 25);
    destroyed(s, SHIELDS);
    // Only the ability's own question: the battle trait asks about the loss too.
    const oaths = (ctx: ReturnType<typeof kit.ctx>) => {
      EXT.turnEndChoices!(ctx, 0);
      s.stack = s.stack.filter((f) => f.t === 'packChoice' && f.title === 'Grimwrath Oaths');
      return s.stack.length;
    };
    expect(oaths(kit.ctx(s))).toBe(0);
    destroyed(s, BERZERKERS);
    const ctx = kit.ctx(s);
    expect(oaths(ctx)).toBe(1);
    kit.answer(ctx, GRIMWRATH);
    expect(marks(s, GRIMWRATH)).toBe(1);
  });

  it('Battle-fury: a grudge mark to fight twice, the second time with Strike-last', () => {
    const s = kit.fresh([GRIMWRATH, DRYADS], 'combat');
    kit.near(s, GRIMWRATH, DRYADS, 1);
    const offered = () =>
      EXT.startOfCombatOptions!(scenario, s, 0).some((o) => o.abilityId === BATTLE_FURY_ID);
    expect(offered()).toBe(false);
    mark(s, GRIMWRATH);
    expect(offered()).toBe(true);
    kit.use(s, GRIMWRATH, BATTLE_FURY_ID);
    expect(marks(s, GRIMWRATH)).toBe(0);
    const fight = () => {
      s.units[GRIMWRATH]!.fought = true;
      s.stack = [{ t: 'targets', unit: GRIMWRATH, mode: 'fight' }];
      EXT.afterActionChoices!(kit.ctx(s), 0);
      s.stack = [];
      EXT.afterActionChoices!(kit.ctx(s), 0);
      return [s.units[GRIMWRATH]!.fought, strikeOrder(scenario, s, s.units[GRIMWRATH]!)];
    };
    expect(fight()).toEqual([false, 'strikeLast']);
    expect(fight()).toEqual([true, 'strikeLast']);
  });

  it('Vulcatrix\'s Fury: +1 Attacks to Companion weapons within 12" with any grudge marks', () => {
    const s = kit.fresh([ORMYR, FATHER_DROTH]);
    place(s, ORMYR, 20, 22);
    place(s, FATHER_DROTH, 26, 22);
    expect(change(s, FATHER_DROTH, 'attacks')).toEqual([0, 0]);
    mark(s, ORMYR);
    expect(change(s, FATHER_DROTH, 'attacks')).toEqual([0, 1]);
    place(s, FATHER_DROTH, 50, 22);
    expect(change(s, FATHER_DROTH, 'attacks')).toEqual([0, 0]);
  });

  it('Drothmaster at Heart: no penalties for Flameseekers, +1 to hit for a Monster’s Companions', () => {
    const s = kit.fresh([ORMYR, SEEKERS, FATHER_DROTH, SHIELDS, DRYADS]);
    place(s, ORMYR, 20, 22);
    place(s, SEEKERS, 20, 26);
    place(s, FATHER_DROTH, 26, 22);
    place(s, SHIELDS, 20, 17);
    const o = EXT.unitOptions!(scenario, s, s.units[ORMYR]!, kit.main(s)).find(
      (x) => x.t === 'ability' && x.abilityId === DROTHMASTER_AT_HEART_ID,
    );
    expect(o?.t === 'ability' && o.targets).toEqual([FATHER_DROTH, SEEKERS]);
    kit.use(s, ORMYR, DROTHMASTER_AT_HEART_ID, SEEKERS);
    expect(grants(s, SEEKERS)).toMatchObject({
      ignoreNegativeCombatHitWound: true,
      ignoreNegativeControlScore: true,
    });
    s.units[ORMYR]!.abilitiesUsed = [];
    kit.use(s, ORMYR, DROTHMASTER_AT_HEART_ID, FATHER_DROTH);
    // Its first ranged weapon is the Companion one, its first melee weapon is not.
    const mod = 'hit:Drothmaster at Heart=1';
    expect(kit.mods(s, FATHER_DROTH, DRYADS, 'shoot')).toContain(mod);
    expect(kit.mods(s, FATHER_DROTH, DRYADS)).not.toContain(mod);
  });

  it('Smoke and Ash: on a 3+, the target sees nothing more than 6" away', () => {
    const s = kit.fresh([ORMYR, SHIELDS, DRYADS, DRYCHA], 'shooting');
    kit.near(s, ORMYR, DRYADS, 5);
    place(s, SHIELDS, 8, 22);
    place(s, DRYCHA, 50, 40);
    const sees = (id: string) => isUnitVisible(scenario, s, s.units[DRYADS]!, s.units[id]!);
    expect([sees(ORMYR), sees(SHIELDS), sees(DRYCHA)]).toEqual([true, true, true]);
    kit.use(s, ORMYR, SMOKE_AND_ASH_ID, DRYADS, [3]);
    expect([sees(ORMYR), sees(SHIELDS), sees(DRYCHA)]).toEqual([true, false, false]);
    // Without Ashtongue it cannot be used.
    s.units[ORMYR]!.abilitiesUsed = [];
    s.units[ORMYR]!.models[1]!.alive = false;
    expect(kit.offered(s, ORMYR)).not.toContain(SMOKE_AND_ASH_ID);
  });
});

describe('Khazalite Holds Magmadroths (KH6e)', () => {
  registersWarscrolls([
    'Auric Runefather on Magmadroth',
    'Auric Runesmiter on Magmadroth',
    'Auric Runeson on Magmadroth',
    'Auric Runeson on Magmadroth (Scourge of Aqshy)',
  ]);
  const DROTHS = [FATHER_DROTH, SMITER_DROTH, SON_DROTH, SON_DROTH_SOA];

  it('Battle Damaged: the claws have 4 Attacks at 10 damage points', () => {
    const s = kit.fresh(DROTHS);
    for (const id of DROTHS) {
      const claws = weapons(s, id).find((w) => /Claws/.test(w.name))!;
      const attacks = () => abilityWeapon(scenario, s, s.units[id]!, claws).attacks.plus;
      expect(attacks()).toBe(6);
      s.units[id]!.damage = 10;
      expect(attacks()).toBe(4);
    }
  });

  it('Volcanic Blood: 1 mortal damage back for each save roll of 1, D3 with the Ichor', () => {
    const s = kit.fresh(DROTHS);
    for (const id of DROTHS) {
      const back = (dice: number[]) =>
        saveRollRetaliation(kit.ctx(s, dice), s.units[id]!, [1, 1, 4, 6]);
      expect(back([])).toEqual([{ amount: 2, source: 'Volcanic Blood' }]);
      getAbility(ICHOR_ID)!.resolve!({
        ctx: kit.ctx(s),
        unit: s.units[SMITER_DROTH]!,
        target: s.units[id]!,
        roll: 3,
      });
      expect(back([3, 2])).toEqual([{ amount: 5, source: 'Volcanic Blood' }]);
    }
  });

  it('Warrior-kings: +1 Attacks for Grimmdron units within 12", Kromdron Infantry too with marks', () => {
    const rally = (marked: boolean) => {
      const s = kit.fresh([FATHER_DROTH, BERZERKERS, SHIELDS], 'combat');
      place(s, FATHER_DROTH, 20, 22);
      place(s, BERZERKERS, 20, 27);
      place(s, SHIELDS, 20, 17);
      if (marked) mark(s, FATHER_DROTH);
      kit.use(s, FATHER_DROTH, WARRIOR_KINGS_ID);
      return [BERZERKERS, SHIELDS].map((id) => change(s, id, 'attacks')[0]);
    };
    expect(rally(false)).toEqual([1, 0]);
    expect(rally(true)).toEqual([1, 1]);
  });

  it('Raging Inferno: on a 3+, -1 to save rolls for an enemy in combat', () => {
    const s = kit.fresh([FATHER_DROTH, DRYADS], 'combat');
    kit.near(s, FATHER_DROTH, DRYADS, 1);
    kit.use(s, FATHER_DROTH, RAGING_INFERNO_ID, DRYADS, [3]);
    expect(kit.mods(s, FATHER_DROTH, DRYADS)).toContain('save:Raging Inferno=-1');
  });

  it('Runic Empowerment: on a 3+, +1 to wound in combat; any unit of the army with grudge marks', () => {
    const s = kit.fresh([SMITER_DROTH, BERZERKERS, SHIELDS, DRYADS]);
    place(s, SMITER_DROTH, 20, 22);
    place(s, BERZERKERS, 20, 27);
    place(s, SHIELDS, 20, 17);
    const targets = () => {
      const o = EXT.unitOptions!(scenario, s, s.units[SMITER_DROTH]!, kit.main(s)).find(
        (x) => x.t === 'ability' && x.abilityId === RUNIC_EMPOWERMENT_ID,
      );
      return o?.t === 'ability' ? o.targets : [];
    };
    expect(targets()).toEqual([SMITER_DROTH, BERZERKERS]);
    mark(s, SMITER_DROTH);
    expect(targets()).toContain(SHIELDS);
    kit.use(s, SMITER_DROTH, RUNIC_EMPOWERMENT_ID, SHIELDS, [3]);
    expect(kit.mods(s, SHIELDS, DRYADS)).toContain('wound:Runic Empowerment=1');
  });

  it('Lashing Tail: 2D6 up to the number of models, D3+3 mortal damage', () => {
    const lash = (a: number, b: number) => {
      const s = kit.fresh([SMITER_DROTH, DRYADS], 'combat');
      kit.near(s, SMITER_DROTH, DRYADS, 1);
      const before = aliveCount(s.units[DRYADS]!);
      expect(before).toBe(10);
      kit.use(s, SMITER_DROTH, LASHING_TAIL_ID, DRYADS, [a, b, 2]);
      return before - aliveCount(s.units[DRYADS]!);
    };
    expect([lash(5, 6), lash(5, 5)]).toEqual([0, 5]);
  });

  it('Calamitous Crash: on a 3+, a dice for each model, 5+ mortal damage', () => {
    const crash = (first: number) => {
      const s = kit.fresh([SON_DROTH, DRYADS], 'combat');
      kit.near(s, SON_DROTH, DRYADS, 1);
      kit.use(s, SON_DROTH, CALAMITOUS_CRASH_ID, DRYADS, [first, 5, 6, 1, 1, 1, 1, 1, 1, 1, 1]);
      return 10 - aliveCount(s.units[DRYADS]!);
    };
    expect([crash(2), crash(3)]).toEqual([0, 2]);
  });

  it('Packdroth: Grimmdron Infantry go along, and cannot charge unless it has grudge marks', () => {
    for (const marked of [false, true]) {
      const s = kit.fresh([SON_DROTH, BERZERKERS, SHIELDS], 'movement');
      place(s, SON_DROTH, 20, 22);
      place(s, BERZERKERS, 20, 26);
      place(s, SHIELDS, 20, 18);
      if (marked) mark(s, SON_DROTH);
      s.stack = [{ t: 'place', unit: SON_DROTH, reason: 'normal', allowance: 10, dice: [] }];
      const ctx = kit.ctx(s);
      EXT.afterActionChoices!(ctx, 0);
      expect(kit.question(s)!.options.map((o) => o.id)).toEqual([BERZERKERS]);
      kit.answer(ctx, BERZERKERS);
      expect(s.players[0].usedOncePerTurn).toContain(PACKDROTH_ID);
      s.stack = [];
      place(s, SON_DROTH, 30, 22);
      const moved: GameEvent = {
        t: 'moved',
        unit: SON_DROTH,
        kind: 'normal',
        dice: [],
        distance: 10,
      };
      EXT.afterAction!(kit.ctx(s, [], [moved]), 0);
      expect(top(s)).toMatchObject({ unit: BERZERKERS, relocate: { kind: 'maw' } });
      s.stack = [];
      s.units[BERZERKERS]!.status = 'battlefield';
      EXT.afterAction!(kit.ctx(s), 0);
      expect(grants(s, BERZERKERS).cannotCharge === true).toBe(!marked);
    }
  });

  it('Fire, Blood and Vengeance: +1 Damage while its Runefather is in combat, damaged or gone', () => {
    const s = kit.fresh([SON_DROTH_SOA, FATHER_DROTH, DRYADS]);
    place(s, SON_DROTH_SOA, 10, 10);
    kit.near(s, FATHER_DROTH, DRYADS, 10);
    const ctx = firstRound(s, 'Fire, Blood and Vengeance');
    kit.answer(ctx, FATHER_DROTH);
    const damage = () => change(s, SON_DROTH_SOA, 'damage');
    expect(damage()).toEqual([0, 0]);
    kit.near(s, FATHER_DROTH, DRYADS, 1);
    expect(damage()).toEqual([1, 1]);
    kit.near(s, FATHER_DROTH, DRYADS, 10);
    s.units[FATHER_DROTH]!.damage = 1;
    expect(damage()).toEqual([1, 1]);
    s.units[FATHER_DROTH]!.status = 'destroyed';
    expect(damage()).toEqual([1, 1]);
  });

  it('Seeing Red: a rage dice for Companion Attacks, healing or Ward (5+)', () => {
    const pick = (effect: string, dice: number[] = []) => {
      const s = kit.fresh([SON_DROTH_SOA], 'combat');
      s.players[0].rageDice = 1;
      s.players[0].furyLevel = 3;
      s.units[SON_DROTH_SOA]!.damage = 5;
      const ctx = kit.use(s, SON_DROTH_SOA, SEEING_RED_ID, undefined, dice);
      kit.answer(ctx, effect);
      expect(s.players[0].rageDice).toBe(0);
      return s;
    };
    expect(change(pick('ire'), SON_DROTH_SOA, 'attacks')).toEqual([0, 1]);
    expect(pick('release', [4, 3, 6]).units[SON_DROTH_SOA]!.damage).toBe(3);
    expect(ward(pick('shield'), SON_DROTH_SOA)).toBe(5);
  });
});
