import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import { getAbility } from '../../engine/abilities/effects.js';
import { remainingPowerLevel } from '../../engine/abilities/magic.js';
import { destroyUnit } from '../../engine/damage.js';
import { unitDistance } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import { controlScores } from '../core/objectives.js';
import * as IJ from './ironjawz.js';
import { charged, jawzKit, looks, notes } from './ironjawz.fixtures.js';
import { chargeRollOf, IRONJAWZ_EXTENSION as EXT, readState } from './ironjawzCore.js';

const units = [
  {
    name: 'Megaboss',
    regiment: 0,
    general: true,
    enhancements: ['Mega Bossy', 'Horn of Shattatusk'],
  },
  {
    name: 'Ardboy Big Boss',
    regiment: 0,
    enhancements: ['An Eye for da Fight', 'Weird Skullz'],
  },
  { name: 'Weirdnob Shaman', regiment: 0, enhancements: ['Armour of Gork'] },
  { name: 'Warchanter', regiment: 1, enhancements: ['Trophy Skulls'] },
  {
    name: 'Tuskboss on Maw-grunta',
    regiment: 1,
    enhancements: ['Hulking Brute', 'Amberbone Whetstone', "Angry 'Un"],
  },
  {
    name: 'Megaboss on Maw-krusha',
    regiment: 2,
    enhancements: ['Chimeric Mantle', "Big 'Un"],
  },
  { name: "Maw-grunta with Hakkin' Krew", regiment: 2, enhancements: ["Fast 'Un"] },
  { name: 'Ardboyz', regiment: 3 },
  { name: 'Brutes', regiment: 3 },
  { name: 'Gore-gruntas', regiment: 3 },
];
const kitOf = (formation: string) => jawzKit(units, { formation });
const kit = kitOf('Ironjawz Brawl');
const { scenario } = kit;
const { place, grants, weapon, beside } = looks(kit);
const [BOSS, BIG, SHAMAN, CHANTER, TUSK, KRUSHA, KREW, ARDBOYZ, BRUTES, GRUNTAS] = units.map(
  (_, i) => `0:${i}`,
) as [string, string, string, string, string, string, string, string, string, string];
const TOWER = '0:terrain';
const [ALARIELLE, DURTHU, DRYADS] = ['1:0', '1:2', '1:6'] as const;
const TUSKS = "Maw-grunta's Tusks";

describe('Ironjawz battle traits (IJ4)', () => {
  it('registers every trait, formation, enhancement and Tower ability under its BSData id', () => {
    const f = FACTIONS['ironjawz'];
    const all = [
      ...f.battleTraits,
      ...f.battleFormations.flatMap((x) => x.abilities),
      ...f.enhancements.flatMap((g) => g.options.map((e) => e.ability)),
      ...f.warscrolls.find((w) => w.name === 'Bossrokk Tower')!.abilities,
    ];
    expect(all).toHaveLength(22);
    for (const a of all)
      expect([a.name, getAbility(a.id)?.name, getAbility(a.id)?.bsdata]).toEqual([
        a.name,
        a.name,
        true,
      ]);
  });

  it('Ironjawz Waaagh!: +1 to charge and +1 Attacks wholly within 18", each Hero once a battle', () => {
    const s = kit.fresh([BOSS, BIG, BRUTES, TUSK, DRYADS], 'charge');
    beside(s, BIG, BRUTES);
    placeUnit(scenario, s, TUSK, 26, 22);
    placeUnit(scenario, s, BOSS, 55, 40);
    kit.use(s, BIG, IJ.WAAAGH_ID);
    for (const [id, bonus] of [
      [BRUTES, 1],
      [TUSK, 1],
      [BOSS, 0],
    ] as const) {
      expect(grants(s, id).chargeRollModifier).toBe(bonus);
      const w = weapon(s, id);
      expect(w.now.attacks.plus - w.printed.attacks.plus).toBe(bonus);
    }
    // Companion weapons ignore it, and the ability is once per turn.
    const tusks = weapon(s, TUSK, TUSKS);
    expect(tusks.now).toEqual(tusks.printed);
    expect(kit.offered(s, BOSS)).not.toContain(IJ.WAAAGH_ID);
    s.players[0].usedOncePerTurn = [];
    expect(kit.offered(s, BOSS)).toContain(IJ.WAAAGH_ID);
    expect(kit.offered(s, BIG)).not.toContain(IJ.WAAAGH_ID);
  });

  it('Horn of Shattatusk: a Waaagh! on its bearer gives Companion weapons +1 Attacks too', () => {
    const s = kit.fresh([BOSS, TUSK, DRYADS], 'charge');
    beside(s, BOSS, TUSK);
    kit.use(s, BOSS, IJ.WAAAGH_ID);
    const { printed, now } = weapon(s, TUSK, TUSKS);
    expect(now.attacks.plus - printed.attacks.plus).toBe(1);
  });

  it('Mighty Destroyers: a 3" move in any hero phase, in combat only to stay in it', () => {
    const s = kit.fresh([BRUTES, ARDBOYZ, DRYADS], 'hero');
    placeUnit(scenario, s, DRYADS, 50, 22);
    placeUnit(scenario, s, ARDBOYZ, 20, 35);
    s.units[ARDBOYZ]!.setUpThisTurn = true;
    expect(kit.offered(s, BRUTES)).toContain(IJ.MIGHTY_DESTROYERS_ID);
    expect(kit.offered(s, ARDBOYZ)).not.toContain(IJ.MIGHTY_DESTROYERS_ID);
    kit.use(s, BRUTES, IJ.MIGHTY_DESTROYERS_ID);
    expect(place(s)).toMatchObject({ allowance: 3, throughCombat: true, extraMove: true });
    expect(place(s).endInCombat).toBeUndefined();

    const theirs = kit.fresh([BRUTES, DRYADS], 'hero', 1);
    kit.near(theirs, BRUTES, DRYADS, 1);
    const [option] = EXT.endOfPhaseOptions!(scenario, theirs, 0);
    expect(option).toMatchObject({ abilityId: IJ.MIGHTY_DESTROYERS_ID, unit: BRUTES });
    kit.use(theirs, BRUTES, IJ.MIGHTY_DESTROYERS_ID);
    expect(place(theirs).endInCombat).toBe(true);
  });
});

describe('Bossrokk Tower (IJ4)', () => {
  const seated = () => {
    const s = kit.fresh([BIG, TUSK, TOWER, DRYADS]);
    placeUnit(scenario, s, TOWER, 20, 22);
    placeUnit(scenario, s, TUSK, 20, 28);
    placeUnit(scenario, s, BIG, 24, 22);
    placeUnit(scenario, s, DRYADS, 36, 22);
    expect(kit.offers(s, TOWER, IJ.UP_WE_GO_ID)).toEqual([BIG]);
    kit.use(s, TOWER, IJ.UP_WE_GO_ID, BIG);
    return s;
  };

  it('Up We Go! and Man da Tower!: an Infantry Hero stands on it and is attacked through it', () => {
    const s = seated();
    expect(IJ.bossOf(s, 0)?.id).toBe(BIG);
    expect(s.units[BIG]!.models[0]).toMatchObject({ x: 20, y: 22 });
    expect(grants(s, BIG)).toMatchObject({
      cannotMove: true,
      cannotCharge: true,
      notTargetableByEnemyAttacks: true,
    });
    expect(kit.offers(s, TOWER, IJ.UP_WE_GO_ID)).toBeUndefined();
  });

  it('Man da Tower!: a destroyed Tower costs the boss D3 wounds and sets it up beside it', () => {
    const s = seated();
    destroyUnit(kit.ctx(s), s.units[TOWER]!, 'test');
    kit.after(s, [], [2]);
    expect(kit.hurt(s, BIG)).toBe(2);
    expect(place(s)).toMatchObject({ unit: BIG, relocate: { kind: 'maw', reach: 3 } });
    expect(kit.wrong(s, 24, 22)).toEqual([]);
    expect(kit.wrong(s, 30, 22)).not.toEqual([]);
    expect(grants(s, BIG).cannotMove).toBeUndefined();
    // Nowhere to stand: it is slain.
    placeUnit(scenario, s, BIG, 45, 22);
    s.stack = [];
    kit.after(s, []);
    expect(s.units[BIG]!.status).toBe('destroyed');
  });

  it('I\'m Off!: the boss gets down within 6", but not in the turn it got up', () => {
    const s = seated();
    s.phase = 'movement';
    expect(kit.offered(s, TOWER)).not.toContain(IJ.IM_OFF_ID);
    s.round = 2;
    kit.use(s, TOWER, IJ.IM_OFF_ID);
    expect(place(s)).toMatchObject({ unit: BIG, relocate: { kind: 'maw', reach: 6 } });
    expect(IJ.bossOf(s, 0)).toBeUndefined();
  });

  it('Aggressively Bossy: 4+, or 3+ with a boss, for one of three effects until your next turn', () => {
    const s = seated();
    placeUnit(scenario, s, DRYADS, 33, 22);
    const before = controlScores(scenario, s);
    const ctx = kit.use(s, TOWER, IJ.AGGRESSIVELY_BOSSY_ID, DRYADS, [3]);
    // Dryads have no magic, so that effect is not offered.
    expect(kit.question(s)!.options).toHaveLength(2);
    const [ours, hold] = kit.question(s)!.options.map((o) => o.id);
    kit.answer(ctx, hold!);
    expect(grants(s, DRYADS).chargeDiceFewer).toBe(1);
    expect(s.effects!.find((e) => e.id === hold)!.expires).toBe('startOfNextTurn');
    expect(
      getAbility(ours!)!.effectControlScoreBonus!(
        { targetUnit: DRYADS } as never,
        s.units[DRYADS]!,
      ),
    ).toBe(-3);
    expect(controlScores(scenario, s)).toEqual(before);

    const alone = kit.fresh([TOWER, ALARIELLE]);
    placeUnit(scenario, alone, TOWER, 20, 22);
    placeUnit(scenario, alone, ALARIELLE, 33, 22);
    kit.use(alone, TOWER, IJ.AGGRESSIVELY_BOSSY_ID, ALARIELLE, [3]);
    expect(kit.question(alone)).toBeUndefined();
    alone.units[TOWER]!.abilitiesUsed = [];
    const c = kit.use(alone, TOWER, IJ.AGGRESSIVELY_BOSSY_ID, ALARIELLE, [4]);
    kit.answer(c, kit.question(alone)!.options.find((o) => /Magic/.test(o.label))!.id);
    expect(grants(alone, ALARIELLE).castingBonus).toBe(-1);
  });
});

describe('Ironjawz battle formations (IJ4)', () => {
  it('Spirit of Gork: Ward (6+) for Infantry near a Wizard or Priest', () => {
    const weird = kitOf('Weirdfist');
    const look = looks(weird);
    const s = weird.fresh([CHANTER, BRUTES, GRUNTAS, DRYADS]);
    look.beside(s, CHANTER, BRUTES);
    placeUnit(scenario, s, GRUNTAS, 25, 22);
    expect([BRUTES, CHANTER, GRUNTAS].map((id) => look.grants(s, id).ward)).toEqual([
      6,
      6,
      undefined,
    ]);
    placeUnit(scenario, s, BRUTES, 45, 22);
    expect(look.grants(s, BRUTES).ward).toBeUndefined();
  });

  it('Natural Disaster: +1 Attacks after an unmodified charge roll of 8+, not for Heroes', () => {
    const s = kit.fresh([BOSS, BRUTES, ARDBOYZ, DRYADS], 'charge');
    kit.after(s, [charged(BOSS, [6, 6]), charged(BRUTES, [2, 2, 4]), charged(ARDBOYZ, [3, 4])]);
    expect([BOSS, BRUTES, ARDBOYZ].map((id) => chargeRollOf(s, s.units[id]!))).toEqual([12, 8, 7]);
    const more = (id: string) => {
      const { printed, now } = weapon(s, id);
      return now.attacks.plus - printed.attacks.plus;
    };
    expect([more(BOSS), more(BRUTES), more(ARDBOYZ)]).toEqual([0, 1, 0]);
    s.round = 2;
    expect(more(BRUTES)).toBe(0);
  });

  it('\'Ere We Come: +1" Move for each enemy unit destroyed, 4" at most', () => {
    const stampede = kitOf('Grunta Stampede');
    const look = looks(stampede);
    const s = stampede.fresh([GRUNTAS, KREW, BRUTES, DURTHU, DRYADS]);
    // `fresh` takes the rest of the enemy army off the battlefield: not counted here.
    stampede.after(s, []);
    const before = IJ.enemiesDestroyed(s, 0);
    destroyUnit(stampede.ctx(s), s.units[DRYADS]!, 'test');
    stampede.after(s, []);
    stampede.after(s, []);
    expect(IJ.enemiesDestroyed(s, 0)).toBe(before + 1);
    readState(s, 0).kills = { count: 2, gone: [] };
    expect([GRUNTAS, KREW, BRUTES].map((id) => look.grants(s, id).moveBonus)).toEqual([
      2,
      2,
      undefined,
    ]);
    readState(s, 0).kills = { count: 7, gone: [] };
    expect(look.grants(s, KREW).moveBonus).toBe(4);
  });

  it("Smashin' and Bashin': after the first kill of a turn the next unit to fight has +1 to hit", () => {
    const fist = kitOf('Ironfist');
    const f = looks(fist);
    const s = fist.fresh([BRUTES, ARDBOYZ, GRUNTAS, DURTHU, DRYADS], 'combat');
    f.declareFight(s, BRUTES);
    fist.after(s, [f.killed(s, BRUTES, DRYADS)]);
    f.endFight(s);
    expect(fist.mods(s, BRUTES, DURTHU)).toEqual([]);
    f.declareFight(s, ARDBOYZ);
    expect(fist.mods(s, ARDBOYZ, DURTHU)).toEqual(["hit:Smashin' and Bashin'=1"]);
    // Only the first kill of the turn counts.
    fist.after(s, [f.killed(s, ARDBOYZ, DRYADS)]);
    f.endFight(s);
    f.declareFight(s, GRUNTAS);
    expect(fist.mods(s, GRUNTAS, DURTHU)).toEqual([]);
  });
});

describe('Ironjawz enhancements (IJ4)', () => {
  it('Hulking Brute: D3 mortal damage on a 2+ after a charge, D6 after a roll of 8+', () => {
    const s = kit.fresh([TUSK, DURTHU], 'charge');
    kit.near(s, TUSK, DURTHU, 0.5);
    expect(kit.offers(s, TUSK, IJ.HULKING_BRUTE_ID)).toBeUndefined();
    s.units[TUSK]!.charged = true;
    kit.after(s, [charged(TUSK, [3, 4])]);
    kit.use(s, TUSK, IJ.HULKING_BRUTE_ID, DURTHU, [3]);
    expect(kit.hurt(s, DURTHU)).toBe(3);
    s.units[TUSK]!.abilitiesUsed = [];
    kit.after(s, [charged(TUSK, [4, 4])]);
    kit.use(s, TUSK, IJ.HULKING_BRUTE_ID, DURTHU, [6]);
    expect(kit.hurt(s, DURTHU)).toBe(9);
    s.units[TUSK]!.abilitiesUsed = [];
    kit.use(s, TUSK, IJ.HULKING_BRUTE_ID, DURTHU, [1]);
    expect(kit.hurt(s, DURTHU)).toBe(9);
  });

  it('Mega Bossy: +1 to charge rolls within 18" once its bearer has charged', () => {
    const s = kit.fresh([BOSS, BRUTES, DRYADS], 'charge');
    beside(s, BOSS, BRUTES);
    expect(grants(s, BRUTES).chargeRollModifier).toBe(0);
    s.units[BOSS]!.charged = true;
    expect(grants(s, BRUTES).chargeRollModifier).toBe(1);
  });

  it('An Eye for da Fight: a Redeploy near its bearer is at least 4"', () => {
    const s = kit.fresh([BIG, BRUTES, DRYADS], 'movement', 1);
    beside(s, BIG, BRUTES);
    expect(grants(s, BRUTES).redeployMinimum).toBe(4);
    placeUnit(scenario, s, BRUTES, 45, 22);
    expect(grants(s, BRUTES).redeployMinimum).toBeUndefined();
  });

  it('Chimeric Mantle: D3 fewer Attacks for the Companion weapons of an enemy in combat', () => {
    const s = kit.fresh([KRUSHA, ALARIELLE, DRYADS], 'combat');
    const beast = profileWeapon(ALARIELLE);
    kit.near(s, KRUSHA, ALARIELLE, 1);
    kit.use(s, KRUSHA, IJ.CHIMERIC_MANTLE_ID, ALARIELLE, [2]);
    const { printed, now } = weapon(s, ALARIELLE, beast);
    expect(printed.attacks.plus - now.attacks.plus).toBe(2);
    kit.near(s, KRUSHA, ALARIELLE, 8);
    expect(weapon(s, ALARIELLE, beast).now).toEqual(printed);
  });
  const profileWeapon = (id: string): string =>
    Object.values(scenario.profiles)
      .find((p) => p.name === scenario.armies[1].units[Number(id.slice(2))]!.profile.name)!
      .weapons.find((w) => w.kind === 'melee' && w.abilities.some((a) => a.t === 'companion'))!
      .name;

  it('Weird Skullz: 4+ (3+ within 12") for 1 mortal damage and 1 less power level', () => {
    const s = kit.fresh([BIG, ALARIELLE], 'shooting');
    kit.near(s, BIG, ALARIELLE, 15);
    const level = remainingPowerLevel(scenario, s.units[ALARIELLE]!);
    kit.use(s, BIG, IJ.WEIRD_SKULLZ_ID, ALARIELLE, [3]);
    expect(kit.hurt(s, ALARIELLE)).toBe(0);
    kit.near(s, BIG, ALARIELLE, 10);
    s.units[BIG]!.abilitiesUsed = [];
    kit.use(s, BIG, IJ.WEIRD_SKULLZ_ID, ALARIELLE, [3]);
    expect(kit.hurt(s, ALARIELLE)).toBe(1);
    expect(remainingPowerLevel(scenario, s.units[ALARIELLE]!)).toBe(level - 1);
    EXT.startOfTurn!(kit.ctx(s), 0);
    expect(remainingPowerLevel(scenario, s.units[ALARIELLE]!)).toBe(level);
  });

  it('Trophy Skulls and Armour of Gork: +10 control score, and Ward (6+)', () => {
    const s = kit.fresh([CHANTER, SHAMAN, DRYADS]);
    expect(
      getAbility(IJ.TROPHY_SKULLS_ID)!.controlScoreBonus!(s.units[CHANTER]!, scenario, s),
    ).toBe(10);
    const { x, y } = scenario.battlefield.objectives[0]!;
    placeUnit(scenario, s, SHAMAN, 5, 5);
    placeUnit(scenario, s, CHANTER, x, y);
    const [objective] = scenario.battlefield.objectives;
    expect(controlScores(scenario, s).get(objective!.id)![0]).toBe(12);
    expect(grants(s, SHAMAN).ward).toBe(6);
    expect(grants(s, CHANTER).ward).toBeUndefined();
  });

  it('Amberbone Whetstone: +1 Rend for one weapon all battle, picked once armies are set up', () => {
    const s = kit.fresh([TUSK, DRYADS]);
    const ctx = kit.ctx(s);
    EXT.startOfRound!(ctx, 0);
    const labels = kit.question(s)!.options.map((o) => o.label);
    expect(labels).toEqual(['Pig-hacka', 'Kill-choppas']);
    kit.answer(ctx, kit.question(s)!.options[1]!.id);
    const rend = (name: string) =>
      weapon(s, TUSK, name).now.rend - weapon(s, TUSK, name).printed.rend;
    expect([rend('Pig-hacka'), rend('Kill-choppas')]).toEqual([0, 1]);
    expect(notes(ctx.events).join()).toContain('Amberbone Whetstone');
    // Asked once.
    EXT.startOfRound!(ctx, 0);
    expect(kit.question(s)).toBeUndefined();
  });

  it("Big 'Un: +1 Rend for the bearer's Companion weapons", () => {
    const s = kit.fresh([KRUSHA, TUSK, DRYADS]);
    const rend = (id: string, name: string) =>
      weapon(s, id, name).now.rend - weapon(s, id, name).printed.rend;
    expect(rend(KRUSHA, "Maw-krusha's Fists and Tail")).toBe(1);
    expect(rend(KRUSHA, "Maw-krusha's Roar")).toBe(1);
    expect(rend(KRUSHA, 'Boss-choppa or Boss-hacka')).toBe(0);
    expect(rend(TUSK, TUSKS)).toBe(0);
  });

  it("Angry 'Un: a dice for each fury level after a charge, 1 mortal damage on 3+", () => {
    const s = kit.fresh([TUSK, DURTHU], 'charge');
    kit.near(s, TUSK, DURTHU, 0.5);
    s.units[TUSK]!.charged = true;
    s.players[0].furyLevel = 0;
    expect(kit.offers(s, TUSK, IJ.ANGRY_UN_ID)).toBeUndefined();
    s.players[0].furyLevel = 4;
    kit.use(s, TUSK, IJ.ANGRY_UN_ID, DURTHU, [2, 3, 6, 1]);
    expect(kit.hurt(s, DURTHU)).toBe(2);
  });

  it("Fast 'Un: once per battle, a Normal Move in your hero phase", () => {
    const s = kit.fresh([KREW, DRYADS]);
    kit.near(s, KREW, DRYADS, 1);
    expect(kit.offered(s, KREW)).not.toContain(IJ.FAST_UN_ID);
    kit.near(s, KREW, DRYADS, 20);
    expect(unitDistance(scenario, s.units[KREW]!, s.units[DRYADS]!)).toBeGreaterThan(19);
    kit.use(s, KREW, IJ.FAST_UN_ID);
    expect(place(s)).toMatchObject({ reason: 'normal', allowance: 10 });
    s.stack = [];
    s.players[0].usedOncePerTurn = [];
    expect(kit.offered(s, KREW)).not.toContain(IJ.FAST_UN_ID);
  });
});
