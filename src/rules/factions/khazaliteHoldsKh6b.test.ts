import { describe, expect, it } from 'vitest';
import {
  abilityWeapon,
  controlScoreCap,
  getAbility,
  strikeOrder,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { profileOf, unitDistance, unitWhollyWithin } from '../../engine/query.js';
import { isGuardedHero } from '../../engine/terrain.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameEvent, GameState } from '../../engine/types.js';
import { khazaliteKit, registersWarscrolls } from './khazaliteHolds.fixtures.js';
import {
  ARMOUR_CRUSHING_ID,
  carryTargets,
  FORGE_A_PATH_ID,
  giveMark,
  grudgeMarks,
  HIGH_COUNCIL_ID,
  KARAK_COUNCIL_ID,
  KHAZALITE_HOLDS_EXTENSION as EXT,
  KROMDRON,
  LAST_OF_HER_CLAN_ID,
  RHYTHMIC_HAMMERING_ID,
  rune,
  SHIELD_STRIKE_ID,
  SHOULDER_ID,
  STEADFAST_ID,
  TECTONIC_IMPACT_ID,
  TIDE_OF_STONE_ID,
} from './khazaliteHolds.js';

const kit = khazaliteKit([
  { name: 'High Kyng Valankrom', regiment: 0, general: true },
  { name: 'Clanshields', regiment: 0 },
  { name: 'Valayan Guardians with Rune Axes and Shields', regiment: 0 },
  { name: 'Thrynn on War Throne', regiment: 1 },
  { name: 'Thrynn', regiment: 2 },
  { name: 'Runewright', regiment: 2 },
  { name: 'Hjulda Drakkblud', regiment: 3 },
  { name: 'Gholems of Gazul', regiment: 3 },
  { name: 'Gholems of Valaya', regiment: 3 },
]);
const { scenario } = kit;
const KYNG = '0:0';
const SHIELDS = '0:1';
const AXES = '0:2';
const THRONE = '0:3';
const THRYNN = '0:4';
const WRIGHT = '0:5';
const HJULDA = '0:6';
const GAZUL = '0:7';
const VALAYA = '0:8';
const DRYCHA = '1:3';
const WARSONG = '1:5';
const DRYADS = '1:6';

const mark = (s: GameState, id: string) => giveMark(kit.ctx(s), s.units[id]!, 'test');
const grants = (s: GameState, id: string) => unitGrants(scenario, s, s.units[id]!);
const weapon = (s: GameState, id: string, name?: string) =>
  abilityWeapon(
    scenario,
    s,
    s.units[id]!,
    profileOf(scenario, s.units[id]!).weapons.find((w) =>
      name ? w.name === name : w.kind === 'melee',
    )!,
  );
const foeHero = Object.values(kit.fresh([]).units).find(
  (u) => u.owner === 1 && profileOf(scenario, u).keywords.includes('HERO'),
)!.id;
const top = (s: GameState) => s.stack[s.stack.length - 1];

describe('Khazalite Holds Kromdron heroes and Gholems (KH6b)', () => {
  registersWarscrolls([
    'High Kyng Valankrom',
    'Thrynn on War Throne',
    'Thrynn',
    'Runewright',
    'Hjulda Drakkblud',
    'Gholems of Gazul',
    'Gholems of Valaya',
  ]);

  it('Battle Damaged: the Armoury of both thrones has 4 Attacks at 10 damage points', () => {
    const s = kit.fresh([KYNG, THRONE]);
    for (const id of [KYNG, THRONE]) {
      const attacks = () => weapon(s, id, "Karak War Council's Armoury").attacks.plus;
      s.units[id]!.damage = 9;
      expect(attacks()).toBe(6);
      s.units[id]!.damage = 10;
      expect(attacks()).toBe(4);
    }
  });

  it('Steadfast Retribution: +1 Attacks for each other marked unit within 6", up to 3', () => {
    const s = kit.fresh([THRYNN, SHIELDS, AXES, WRIGHT, HJULDA, KYNG, DRYADS], 'combat');
    kit.near(s, THRYNN, DRYADS, 0.5);
    placeUnit(scenario, s, WRIGHT, 18, 22);
    placeUnit(scenario, s, HJULDA, 18, 24);
    placeUnit(scenario, s, KYNG, 60, 44);
    placeUnit(scenario, s, SHIELDS, 60, 4);
    placeUnit(scenario, s, AXES, 50, 4);
    // Its own marks do not count.
    mark(s, THRYNN);
    expect(kit.offered(s, THRYNN).concat(kit.targetsOf(s, THRYNN, STEADFAST_ID))).toEqual([]);
    mark(s, WRIGHT);
    mark(s, HJULDA);
    mark(s, SHIELDS);
    kit.use(s, THRYNN, STEADFAST_ID);
    expect(weapon(s, THRYNN).attacks.plus).toBe(7);
  });

  it('Fight Shoulder to Shoulder: the other unit fights straight after, with +1 to hit', () => {
    for (const [first, second] of [
      [THRYNN, SHIELDS],
      [SHIELDS, THRYNN],
    ] as const) {
      const s = kit.fresh([THRYNN, SHIELDS, DRYADS], 'combat');
      kit.near(s, THRYNN, DRYADS, 0.5);
      placeUnit(scenario, s, SHIELDS, 20, 26);
      kit.near(s, THRYNN, SHIELDS, 0.5, 20, 22);
      placeUnit(scenario, s, DRYADS, 20, 18);
      for (let y = 10; y < 22; y += 0.1) {
        placeUnit(scenario, s, DRYADS, 23, y);
        if (unitDistance(scenario, s.units[THRYNN]!, s.units[DRYADS]!) < 1) break;
      }
      s.units[first]!.fought = true;
      s.stack = [{ t: 'targets', unit: first, mode: 'fight' }];
      const ctx = kit.ctx(s);
      EXT.afterActionChoices!(ctx, 0);
      expect(kit.question(s)?.options.map((o) => o.id)).toEqual([second]);
      kit.answer(ctx, second);
      expect(s.players[0].usedOncePerTurn).toContain(SHOULDER_ID);
      // The first unit is done.
      s.stack = [];
      EXT.afterActionChoices!(kit.ctx(s), 0);
      expect(s.units[second]!.fought).toBe(true);
      expect(s.stack.some((f) => f.t === 'targets' && f.unit === second)).toBe(true);
      expect(kit.mods(s, second, DRYADS)).toContain('hit:Fight Shoulder to Shoulder=1');
      expect(kit.mods(s, first, DRYADS)).not.toContain('hit:Fight Shoulder to Shoulder=1');
    }
  });

  it('Grudgement of the Forge: +1 to unbind and banish with any grudge marks', () => {
    const s = kit.fresh([WRIGHT]);
    expect(grants(s, WRIGHT).unbindBonus).toBeUndefined();
    mark(s, WRIGHT);
    expect(grants(s, WRIGHT)).toMatchObject({ unbindBonus: 1, banishBonus: 1 });
  });

  it('Rhythmic Hammering: each roll of the casting value adds 3", and a lower one fails the spell', () => {
    const reached: number[] = [];
    rune('test-rune', 'Test Rune', 6, 12, (_ctx, _caster, range) => void reached.push(range));
    const reaction = getAbility(RHYTHMIC_HAMMERING_ID)!.rollReaction!;
    const cast = (dice: number[], marked = false, hammered = true) => {
      const s = kit.fresh([WRIGHT, DRYADS]);
      if (marked) mark(s, WRIGHT);
      const ctx = kit.ctx(s, dice);
      const unit = s.units[WRIGHT]!;
      if (hammered) expect(reaction.use(ctx, unit, unit, 0)).toBe(0);
      getAbility('test-rune')!.resolve!({ ctx, unit, targets: [], roll: 7 } as never);
      return ctx;
    };
    cast([], false, false);
    expect(reached).toEqual([12]);
    const twice = cast([3, 3, 4, 4]);
    kit.answer(twice, 'again');
    kit.answer(twice, 'stop');
    expect(reached).toEqual([12, 18]);
    // A miss after a hit still loses the spell.
    const greedy = cast([3, 3, 1, 1]);
    kit.answer(greedy, 'again');
    expect([kit.question(greedy.s), reached.length]).toEqual([undefined, 2]);
    // Grudge marks add 1 to the roll.
    expect(kit.question(cast([2, 3]).s)).toBeUndefined();
    expect(kit.question(cast([2, 3], true).s)).toBeDefined();
    // Only for the spells of the two rune lores.
    const s = kit.fresh([WRIGHT]);
    const w = s.units[WRIGHT]!;
    const lore = scenario.armies[0].spellLore!.abilities[0]!.id;
    expect(reaction.offer(scenario, s, w, w, lore)).toBe(true);
    expect(reaction.offer(scenario, s, w, w, 'test-rune')).toBe(false);
  });

  it('Book of Fallen Holds: re-rolls charges near the grudged unit, +3 control once it is gone', () => {
    const s = kit.fresh([HJULDA, SHIELDS, DRYADS, DRYCHA], 'charge');
    kit.near(s, HJULDA, DRYADS, 8);
    placeUnit(scenario, s, SHIELDS, 14, 22);
    s.round = 1;
    const ctx = kit.ctx(s);
    EXT.startOfRound!(ctx, 0);
    const q = s.stack.find((f) => f.t === 'packChoice' && f.title === 'Book of Fallen Holds');
    expect(q).toMatchObject({ min: 1, max: 1 });
    s.stack = [q!];
    kit.answer(ctx, DRYADS);
    expect(grants(s, SHIELDS).chargeReroll).toBe('Book of Fallen Holds');
    const bonus = () => {
      const eff = s.effects!.find((e) => getAbility(e.id)?.effectAuraControlScoreBonus)!;
      return getAbility(eff.id)!.effectAuraControlScoreBonus!(eff, s.units[SHIELDS]!, scenario, s);
    };
    expect(bonus()).toBe(0);
    s.units[DRYADS]!.status = 'destroyed';
    expect(grants(s, SHIELDS).chargeReroll).toBeUndefined();
    expect(bonus()).toBe(3);
  });

  it('Talisman of the Lost Karak: +1 to hit for Infantry within 3" while Hjulda is in combat', () => {
    const s = kit.fresh([HJULDA, SHIELDS, DRYADS], 'combat');
    const mod = 'hit:Talisman of the Lost Karak=1';
    kit.near(s, HJULDA, SHIELDS, 1);
    placeUnit(scenario, s, DRYADS, 60, 4);
    expect(kit.mods(s, SHIELDS, DRYADS)).not.toContain(mod);
    for (let y = 4; y < 22; y += 0.1) {
      placeUnit(scenario, s, DRYADS, 18, y);
      if (unitDistance(scenario, s.units[HJULDA]!, s.units[DRYADS]!) < 1) break;
    }
    expect(kit.mods(s, SHIELDS, DRYADS)).toContain(mod);
    expect(kit.mods(s, HJULDA, DRYADS)).not.toContain(mod);
  });

  it('Last of Her Clan: ignores the first damage point, on a 3+ unless she has a grudge mark', () => {
    const protectedUnits = (marked: boolean, dice: number[]) => {
      const s = kit.fresh([HJULDA, SHIELDS, AXES, WRIGHT]);
      placeUnit(scenario, s, HJULDA, 20, 22);
      placeUnit(scenario, s, SHIELDS, 20, 25);
      placeUnit(scenario, s, AXES, 20, 19);
      placeUnit(scenario, s, WRIGHT, 23, 22);
      if (marked) mark(s, HJULDA);
      const ctx = kit.use(s, HJULDA, LAST_OF_HER_CLAN_ID, undefined, dice);
      // Heroes cannot be picked.
      expect(kit.question(s)!.options.map((o) => o.id)).toEqual([SHIELDS, AXES]);
      kit.answer(ctx, SHIELDS, AXES);
      const hook = getAbility(`${LAST_OF_HER_CLAN_ID}:ward`)!.ignoresFirstDamage!;
      return [HJULDA, SHIELDS, AXES].map((id) => hook(scenario, s, s.units[id]!));
    };
    expect(protectedUnits(true, [])).toEqual([true, true, true]);
    expect(protectedUnits(false, [2, 3, 1])).toEqual([false, true, false]);
  });

  it('Defend the Throne! and the High Throne!: Anti-charge near it, more units with more marks', () => {
    const defend = (throne: string, marks: number) => {
      const s = kit.fresh([throne, SHIELDS, AXES]);
      placeUnit(scenario, s, throne, 20, 22);
      placeUnit(scenario, s, SHIELDS, 24, 22);
      placeUnit(scenario, s, AXES, 16, 22);
      for (let n = 0; n < marks; n++) mark(s, throne);
      const ctx = kit.ctx(s);
      EXT.startOfTurn!(ctx, 0);
      const frame = s.stack.find((f) => f.t === 'packChoice' && f.title.startsWith('Defend'));
      s.stack = [frame!];
      return { s, ctx, max: kit.question(s)!.max };
    };
    const anti = { t: 'anti', keyword: 'CHARGE', rend: 1 };
    const one = defend(THRONE, 0);
    expect(one.max).toBe(1);
    kit.answer(one.ctx, SHIELDS);
    expect(weapon(one.s, SHIELDS).abilities).toContainEqual(anti);
    expect(weapon(one.s, AXES).abilities).not.toContainEqual(anti);
    expect(grudgeMarks(scenario, one.s, one.s.units[SHIELDS]!)).toBe(0);
    placeUnit(scenario, one.s, SHIELDS, 40, 22);
    expect(weapon(one.s, SHIELDS).abilities).not.toContainEqual(anti);
    const kyng = defend(KYNG, 1);
    expect(kyng.max).toBe(2);
    kit.answer(kyng.ctx, SHIELDS, AXES);
    expect(weapon(kyng.s, AXES).abilities).toContainEqual(anti);
    expect(grudgeMarks(scenario, kyng.s, kyng.s.units[SHIELDS]!)).toBe(1);
  });

  it('Karak War Council: passage, accusation or protection until your next turn', () => {
    const pick = (counsel: string, dice: number[] = [], target?: string) => {
      const s = kit.fresh([THRONE, SHIELDS, WARSONG, DRYADS]);
      placeUnit(scenario, s, THRONE, 20, 22);
      placeUnit(scenario, s, SHIELDS, 20, 26);
      kit.near(s, THRONE, WARSONG, 14);
      placeUnit(scenario, s, DRYADS, 60, 4);
      const ctx = kit.use(s, THRONE, KARAK_COUNCIL_ID, undefined, dice);
      kit.answer(ctx, counsel);
      if (target) kit.answer(ctx, target);
      return s;
    };
    expect(grants(pick('passage'), SHIELDS)).toMatchObject({ moveBonus: 2, noRetreatDamage: true });
    const accused = pick('accusation', [], WARSONG);
    // Beside its own infantry the hero is guarded, but not from the duardin infantry.
    const hero = accused.units[WARSONG]!;
    placeUnit(scenario, accused, DRYADS, hero.models[0]!.x + 3, hero.models[0]!.y);
    expect(isGuardedHero(scenario, accused, hero).guarded).toBe(true);
    expect(isGuardedHero(scenario, accused, hero, accused.units[SHIELDS]).guarded).toBe(false);
    expect(isGuardedHero(scenario, accused, hero, accused.units[THRONE]).guarded).toBe(true);
    const against = (s: GameState) => {
      const eff = s.effects!.find((e) => e.name === "Holdseeker's Protection");
      const sit = {
        attacker: s.units[DRYADS]!,
        target: s.units[SHIELDS]!,
        weapon: {
          ...profileOf(scenario, s.units[DRYADS]!).weapons[0]!,
          abilities: [{ t: 'critMortal' as const }, { t: 'companion' as const }],
        },
        mode: 'fight' as const,
      };
      return eff && getAbility(eff.id)!.effectWeaponAgainst!(eff, sit, scenario, s)?.abilities;
    };
    expect(against(pick('protection', [2], SHIELDS))).toBeUndefined();
    expect(against(pick('protection', [3], SHIELDS))).toEqual([{ t: 'companion' }]);
  });

  it("High Kyng's War Council: disruption, denunciation or guidance until your next turn", () => {
    const pick = (counsel: string, target?: string) => {
      const s = kit.fresh([KYNG, WRIGHT, DRYADS]);
      kit.near(s, KYNG, DRYADS, 10);
      placeUnit(scenario, s, WRIGHT, 20, 27);
      const ctx = kit.use(s, KYNG, HIGH_COUNCIL_ID);
      kit.answer(ctx, counsel);
      if (target) kit.answer(ctx, target);
      return s;
    };
    const s = pick('disruption', DRYADS);
    expect(controlScoreCap(s, s.units[DRYADS]!, scenario)).toBe(1);
    expect(grants(pick('denunciation'), WRIGHT)).toMatchObject({
      retreatAndCharge: true,
      noRetreatDamage: true,
    });
    expect(grants(pick('guidance'), WRIGHT)).toMatchObject({ castingBonus: 1, banishBonus: 1 });
  });

  it('Forge a Path: a unit within 6" leaves with the throne and is set up beside it after', () => {
    const s = kit.fresh([THRONE, SHIELDS, DRYADS], 'movement');
    placeUnit(scenario, s, THRONE, 20, 22);
    placeUnit(scenario, s, SHIELDS, 20, 25);
    placeUnit(scenario, s, DRYADS, 60, 4);
    expect(carryTargets(scenario, s, s.units[THRONE]!, KROMDRON).map((u) => u.id)).toEqual([
      SHIELDS,
    ]);
    const move: Frame = {
      t: 'place',
      unit: THRONE,
      reason: 'normal',
      allowance: 10,
      dice: [],
    };
    s.stack = [move];
    const ctx = kit.ctx(s);
    EXT.afterActionChoices!(ctx, 0);
    kit.answer(ctx, SHIELDS);
    expect(s.players[0].usedOncePerTurn).toContain(FORGE_A_PATH_ID);
    expect(s.units[SHIELDS]!.status).toBe('reserve');
    // The throne has moved.
    s.stack = [];
    placeUnit(scenario, s, THRONE, 30, 22);
    const moved: GameEvent = {
      t: 'moved',
      unit: THRONE,
      kind: 'normal',
      dice: [],
      distance: 10,
    };
    EXT.afterAction!(kit.ctx(s, [], [moved]), 0);
    expect(top(s)).toMatchObject({
      t: 'place',
      unit: SHIELDS,
      reason: 'relocate',
      minEnemyGap: 9,
      relocate: { target: THRONE, reach: 6 },
    });
    // Not set up: it goes back where it stood.
    s.stack = [];
    EXT.afterAction!(kit.ctx(s), 0);
    expect(s.units[SHIELDS]!.status).toBe('battlefield');
  });

  it('Forge a Path, played: both the throne and the unit end their move in reach of each other', () => {
    const s = kit.fresh([THRONE, SHIELDS, DRYADS], 'movement');
    placeUnit(scenario, s, THRONE, 20, 22);
    for (let y = 24; y < 30; y += 0.1) {
      placeUnit(scenario, s, SHIELDS, 20, y);
      if (unitDistance(scenario, s.units[THRONE]!, s.units[SHIELDS]!) > 0.3) break;
    }
    placeUnit(scenario, s, DRYADS, 60, 4);
    const shift = (st: GameState, id: string, dx: number): GameState =>
      kit.engine.apply(st, {
        t: 'place',
        placement: {
          unit: id,
          models: st.units[id]!.models.map((m, i) => ({ i, x: m.x + dx, y: m.y, rot: m.rot })),
        },
      }).state;
    let state = kit.engine.apply(s, { t: 'move', unit: THRONE, kind: 'normal' }).state;
    expect(kit.question(state)?.title).toBe('Forge a Path');
    state = kit.engine.apply(state, { t: 'choose', value: SHIELDS }).state;
    expect(kit.engine.decision(state)).toMatchObject({ kind: 'place', unit: THRONE });
    state = shift(state, THRONE, 10);
    expect(kit.engine.decision(state)).toMatchObject({ kind: 'place', unit: SHIELDS });
    state = shift(state, SHIELDS, 10);
    expect(state.units[SHIELDS]!.status).toBe('battlefield');
    expect(unitWhollyWithin(scenario, state.units[THRONE]!, state.units[SHIELDS]!, 6)).toBe(true);
  });

  it('Tectonic Impact: on a 3+, mortal damage equal to the roll within 1" after a charge', () => {
    const hit = (die: number, charged = true) => {
      const s = kit.fresh([THRONE, DRYCHA], 'charge');
      kit.near(s, THRONE, DRYCHA, 0.5);
      s.units[THRONE]!.charged = charged;
      if (!charged)
        return kit.offered(s, THRONE).concat(kit.targetsOf(s, THRONE, TECTONIC_IMPACT_ID));
      kit.use(s, THRONE, TECTONIC_IMPACT_ID, DRYCHA, [die, 1, 1, 1, 1, 1, 1]);
      return s.units[DRYCHA]!.damage;
    };
    expect(hit(2)).toBe(0);
    expect(hit(5)).toBe(5);
    expect(hit(5, false)).toEqual([]);
  });

  it("Stirring the High Kyng's Ire: the opponent accepts (+1 to hit it) or rejects (no commands)", () => {
    const accuse = (answer: string) => {
      const s = kit.fresh([KYNG, SHIELDS, foeHero]);
      kit.near(s, KYNG, foeHero, 12);
      const ctx = kit.ctx(s);
      EXT.startOfRound!(ctx, 0);
      s.stack = s.stack.filter((f) => f.t === 'packChoice' && f.title.startsWith('Stirring'));
      kit.answer(ctx, foeHero);
      expect(kit.question(s)!.player).toBe(1);
      kit.answer(ctx, answer);
      return s;
    };
    const accepted = accuse('accept');
    const mod = "hit:Stirring the High Kyng's Ire=1";
    expect(kit.mods(accepted, SHIELDS, foeHero)).toContain(mod);
    expect(grants(accepted, foeHero).cannotUseCommands).toBeUndefined();
    const rejected = accuse('reject');
    expect(kit.mods(rejected, SHIELDS, foeHero)).not.toContain(mod);
    expect(grants(rejected, foeHero).cannotUseCommands).toBe(true);
    // Once per battle for each hero, and only until the end of the battle round.
    rejected.round += 1;
    EXT.startOfRound!(kit.ctx(rejected), 0);
    expect(rejected.stack.some((f) => f.t === 'packChoice' && f.title.startsWith('Stir'))).toBe(
      false,
    );
    expect(grants(rejected, foeHero).cannotUseCommands).toBeUndefined();
  });

  it('Tide of Stone: moves 2D6" (D6" in the enemy turn), then a dice against a unit it crossed', () => {
    const s = kit.fresh([KYNG, DRYCHA], 'movement');
    kit.near(s, KYNG, DRYCHA, 4);
    kit.use(s, KYNG, TIDE_OF_STONE_ID, undefined, [4, 5]);
    expect(top(s)).toMatchObject({ t: 'place', unit: KYNG, allowance: 9 });
    expect(s.units[KYNG]!.moved).toBe('normal');
    s.stack = [];
    s.units[KYNG]!.passedAcross = [DRYCHA];
    const after = kit.ctx(s, [4, 1, 1, 1, 1]);
    EXT.afterActionChoices!(after, 0);
    kit.answer(after, DRYCHA);
    expect(s.units[DRYCHA]!.damage).toBe(4);
    const foe = kit.fresh([KYNG, DRYCHA], 'movement', 1);
    kit.use(foe, KYNG, TIDE_OF_STONE_ID, undefined, [4]);
    expect(top(foe)).toMatchObject({ allowance: 4 });
    expect(foe.units[KYNG]!.moved).toBeNull();
  });

  it('Runes of Gazul: -1 to ward rolls for its combat damage', () => {
    const s = kit.fresh([GAZUL]);
    expect(grants(s, GAZUL).weaponWardPenalty).toEqual({ 'Gazulite Great Hammer': 1 });
  });

  it('Armour-crushing Swings: the target sidesteps or not, then the roll against its Save', () => {
    const swing = (answer: string, die: number) => {
      const s = kit.fresh([GAZUL, DRYADS], 'combat');
      kit.near(s, GAZUL, DRYADS, 0.5);
      expect(kit.targetsOf(s, GAZUL, ARMOUR_CRUSHING_ID)).toEqual([DRYADS]);
      const ctx = kit.use(s, GAZUL, ARMOUR_CRUSHING_ID, DRYADS, [die]);
      expect(kit.question(s)!.player).toBe(1);
      kit.answer(ctx, answer);
      return [
        kit.mods(s, DRYADS, GAZUL).includes('hit:Armour-crushing Swings (sidestep)=-1'),
        kit.mods(s, GAZUL, DRYADS).includes('save:Armour-crushing Swings=-1'),
      ];
    };
    const save = profileOf(scenario, kit.fresh([DRYADS]).units[DRYADS]!).save;
    expect(swing('stand', save)).toEqual([false, true]);
    expect(swing('stand', save - 1)).toEqual([false, false]);
    expect(swing('sidestep', save)).toEqual([true, false]);
  });

  it('Icons of Valaya: destroyed, it gives other Valayan units a grudge mark', () => {
    const s = kit.fresh([VALAYA, AXES, SHIELDS]);
    s.units[VALAYA]!.status = 'destroyed';
    const gone: GameEvent = {
      t: 'damage',
      unit: VALAYA,
      amount: 15,
      slain: 3,
      destroyed: true,
      source: 'test',
    };
    EXT.afterAction!(kit.ctx(s, [], [gone]), 0);
    const marks = (id: string) => grudgeMarks(scenario, s, s.units[id]!);
    expect([marks(AXES), marks(SHIELDS)]).toEqual([1, 0]);
  });

  it('Shield Strike: on a 3+ after a charge, an enemy within 1" has Strike-last', () => {
    const s = kit.fresh([VALAYA, DRYADS], 'combat');
    kit.near(s, VALAYA, DRYADS, 0.5);
    expect(kit.targetsOf(s, VALAYA, SHIELD_STRIKE_ID)).toEqual([]);
    s.units[VALAYA]!.charged = true;
    expect(kit.targetsOf(s, VALAYA, SHIELD_STRIKE_ID)).toEqual([DRYADS]);
    kit.use(s, VALAYA, SHIELD_STRIKE_ID, DRYADS, [2]);
    expect(strikeOrder(scenario, s, s.units[DRYADS]!)).not.toBe('strikeLast');
    s.players[0].usedOncePerTurn = [];
    kit.use(s, VALAYA, SHIELD_STRIKE_ID, DRYADS, [3]);
    expect(strikeOrder(scenario, s, s.units[DRYADS]!)).toBe('strikeLast');
  });
});
