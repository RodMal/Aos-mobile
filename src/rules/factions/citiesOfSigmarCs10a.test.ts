import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, type ArmyList } from '../../data/lists.js';
import { controlOf, strikeOrder, unitGrants } from '../../engine/abilities/effects.js';
import { usedWeapon } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { modelFootprint, profileOf } from '../../engine/query.js';
import { footprintOuterRadius } from '../../geom/index.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, UnitState } from '../../engine/types.js';
import { attackModifiers } from '../core/modifiers.js';
import {
  ABYSSAL_HOWL_ID,
  CITIES_OF_SIGMAR_EXTENSION as EXT,
  COMMAND_UNDERLINGS_ID,
  CRUEL_SACRIFICE_ID,
  DARK_SORCERY_TOKENS_ID,
  DREADLORD_DAMAGED_ID,
  GOADED_AND_WHIPPED_ID,
  INDISCRIMINATE_SLAUGHTER_ID,
  LEAD_FROM_THE_FRONT_ID,
  PARALYSING_VENOM_ID,
  SIX_HEADED_STRIKE_ID,
  SORCERESS_DRAGON_DAMAGED_ID,
  TAHLIA_DAMAGED_ID,
  UNDER_ORDERS_ID,
  WORD_OF_PAIN_ID,
  BESTIAL_INSTINCTS_ID,
  COVEN_GUARD_ID,
  IN_FOR_THE_KILL_ID,
  IRON_TIPPED_BOLTS_ID,
  MERCILESS_CONQUERORS_ID,
  PRIZE_SPECIMENS_ID,
  SEVERING_STRIKE_ID,
  SOW_HAVOC_ID,
  cs10aCombatOptions,
  darkSorceryTokens,
} from './citiesOfSigmar.js';

const LIST: ArmyList = {
  id: 'cos-cs10a-test',
  title: 'CS10a test',
  faction: 'cities-of-sigmar',
  formation: 'Thrall Warhost',
  spellLore: 'Spells of the Collegiate Arcane',
  prayerLore: 'Scriptures of Sigmar',
  manifestationLore: 'Forbidden Power',
  tacticCards: ['Burning for Vengeance', 'Blazing Onslaught'],
  units: [
    { name: 'Tahlia Vedra, Lioness of the Parch', regiment: 0, general: true },
    { name: 'Dreadlord on Black Dragon', regiment: 1 },
    { name: 'Sorceress on Black Dragon', regiment: 2 },
    { name: 'Sorceress', regiment: 3 },
    { name: 'War Hydra', regiment: 0 },
    { name: 'Kharibdyss', regiment: 0 },
    { name: 'Dark Riders', regiment: 1 },
    { name: 'Dreadspears', regiment: 2 },
    { name: 'Freeguild Cavaliers', regiment: 0 },
    { name: 'Black Guard', regiment: 3 },
    { name: 'Assassin', regiment: 0 },
    { name: 'Darkshards', regiment: 1 },
    { name: 'Drakespawn Knights', regiment: 1 },
    { name: 'Bleakswords', regiment: 2 },
    { name: 'Executioners', regiment: 2 },
    { name: 'Scourgerunner Chariot', regiment: 3 },
  ],
};

function setup() {
  const scenario = createScenario([LIST, SERAPHON_SUNCLAW_STARHOST]);
  const engine = createEngine(scenario);
  const fresh = (seed = 1): GameState => {
    const s = editable(startGame(engine, seed));
    s.effects = (s.effects ?? []).filter((e) => e.id !== UNDER_ORDERS_ID);
    s.stack = [];
    s.active = 0;
    s.players[0].rageDice = 0;
    s.players[1].rageDice = 0;
    return s;
  };
  const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
    scenario,
    s,
    events,
    rng: new RngCursor(s.rng),
  });
  const named = (s: GameState, name: string) =>
    Object.values(s.units).find((u) => u.owner === 0 && u.name === name)!;
  const foe = (s: GameState) =>
    Object.values(s.units).find(
      (u) =>
        u.owner === 1 && u.status === 'battlefield' && !profileOf(scenario, u).isFactionTerrain,
    )!;
  const rolls = (ctx: Ctx, label: string) =>
    ctx.events.flatMap((e) => (e.t === 'roll' && e.label.startsWith(label) ? e.dice : []));
  /** Puts `unit` in combat with `enemy`, everything else off the table. */
  const fight = (s: GameState, unit: UnitState, enemy: UnitState, keep: UnitState[] = []) => {
    keepOnly(s, [unit.id, enemy.id, ...keep.map((k) => k.id)]);
    placeUnit(scenario, s, unit.id, 20, 20);
    placeUnit(scenario, s, enemy.id, 20, 20 + gapFor(unit, enemy));
    s.phase = 'combat';
  };
  const radius = (u: UnitState) => footprintOuterRadius(modelFootprint(scenario, u, 0));
  const gapFor = (a: UnitState, b: UnitState) => radius(a) + radius(b) + 0.5;
  const use = (s: GameState, unit: UnitState, abilityId: string, extra = {}) => {
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, { t: 'ability', unit: unit.id, abilityId, ...extra });
    return ctx;
  };
  const offered = (s: GameState, unit: UnitState, id: string) =>
    cs10aCombatOptions(scenario, s, unit).filter((o) => o.abilityId === id);
  return { scenario, engine, fresh, ctxOf, named, foe, rolls, fight, use, offered };
}

describe('Cities of Sigmar monsters and Darkling Covens (CS10a)', () => {
  it.each([
    [DREADLORD_DAMAGED_ID, 'Dreadlord on Black Dragon', "Black Dragon's Claws", 4],
    [SORCERESS_DRAGON_DAMAGED_ID, 'Sorceress on Black Dragon', "Black Dragon's Claws", 4],
    [TAHLIA_DAMAGED_ID, 'Tahlia Vedra, Lioness of the Parch', "Infernadine's Leonine Jaws", 2],
  ])('Battle Damaged (%s, %s): %s has %i attacks', (_id, unitName, weapon, attacks) => {
    const { fresh, named, scenario } = setup();
    const s = fresh();
    const u = named(s, unitName);
    const w = profileOf(scenario, u).weapons.find((x) => x.name === weapon)!;
    expect(usedWeapon(scenario, s, u, w).attacks).toEqual(w.attacks);
    u.damage = 10;
    expect(usedWeapon(scenario, s, u, w).attacks.plus).toBe(attacks);
  });

  it('Lead from the Front: once per battle, +1 hit and wound in combat for Sigmarite units nearby', () => {
    const { fresh, named, foe, fight, use, offered, scenario } = setup();
    const s = fresh();
    const tahlia = named(s, 'Tahlia Vedra, Lioness of the Parch');
    const cav = named(s, 'Freeguild Cavaliers');
    const enemy = foe(s);
    fight(s, tahlia, enemy, [cav]);
    placeUnit(scenario, s, cav.id, 26, 20);
    expect(offered(s, tahlia, LEAD_FROM_THE_FRONT_ID)).toHaveLength(1);
    use(s, tahlia, LEAD_FROM_THE_FRONT_ID);
    expect(offered(s, tahlia, LEAD_FROM_THE_FRONT_ID)).toHaveLength(0);
    const weapon = profileOf(scenario, cav).weapons[0]!;
    const mods = attackModifiers(scenario, s, {
      attacker: cav,
      target: enemy,
      weapon,
      mode: 'fight',
    })
      .filter((m) => m.source === 'Lead from the Front')
      .map((m) => m.stat);
    expect(mods.sort()).toEqual(['hit', 'wound']);
  });

  it('Paralysing Venom: -1 to wound for the target when the roll is at most its Health', () => {
    const { fresh, named, foe, fight, use, rolls, scenario } = setup();
    for (const seed of [1, 2, 3, 4]) {
      const s = fresh(seed);
      const tahlia = named(s, 'Tahlia Vedra, Lioness of the Parch');
      const enemy = foe(s);
      fight(s, tahlia, enemy);
      const ctx = use(s, tahlia, PARALYSING_VENOM_ID, { target: enemy.id });
      const ok = rolls(ctx, 'Paralysing Venom')[0]! <= profileOf(scenario, enemy).health;
      expect((s.effects ?? []).some((e) => e.id === PARALYSING_VENOM_ID)).toBe(ok);
    }
  });

  it('Indiscriminate Slaughter rolls a D3 for each other unit in combat range', () => {
    const { fresh, named, foe, fight, use, rolls } = setup();
    const s = fresh(3);
    const lord = named(s, 'Dreadlord on Black Dragon');
    const enemy = foe(s);
    fight(s, lord, enemy);
    const ctx = use(s, lord, INDISCRIMINATE_SLAUGHTER_ID);
    const roll = rolls(ctx, 'Indiscriminate Slaughter')[0]!;
    const dmg = ctx.events.filter(
      (e) => e.t === 'damage' && e.source === 'Indiscriminate Slaughter',
    );
    expect(dmg).toHaveLength(roll >= 2 ? 1 : 0);
  });

  it('Word of Pain: on a 3+, -1 to hit and wound for the target', () => {
    const { fresh, named, foe, fight, use, rolls, scenario } = setup();
    const s = fresh(2);
    const sorc = named(s, 'Sorceress');
    const enemy = foe(s);
    fight(s, sorc, enemy);
    const ctx = use(s, sorc, WORD_OF_PAIN_ID, { target: enemy.id });
    const ok = rolls(ctx, 'Word of Pain')[0]! >= 3;
    const weapon = profileOf(scenario, enemy).weapons.find((w) => w.kind === 'melee')!;
    const mods = attackModifiers(scenario, s, {
      attacker: enemy,
      target: sorc,
      weapon,
      mode: 'fight',
    }).filter((m) => m.source === 'Word of Pain');
    expect(mods).toHaveLength(ok ? 2 : 0);
  });

  it('Six-headed Strike: 1 mortal damage for each 3+ on 6 dice', () => {
    const { fresh, named, foe, fight, use, rolls } = setup();
    const s = fresh(5);
    const hydra = named(s, 'War Hydra');
    const enemy = foe(s);
    fight(s, hydra, enemy);
    const ctx = use(s, hydra, SIX_HEADED_STRIKE_ID, { target: enemy.id });
    const hits = rolls(ctx, 'Six-headed Strike').filter((d) => d >= 3).length;
    const warded = rolls(ctx, 'Ward').length > 0;
    const dmg = ctx.events.find((e) => e.t === 'damage' && e.source === 'Six-headed Strike');
    const amount = dmg?.t === 'damage' ? dmg.amount : 0;
    if (warded) expect(amount).toBeLessThanOrEqual(hits);
    else expect(amount).toBe(hits);
    expect(hits).toBeGreaterThan(0);
  });

  it('Goaded and Whipped doubles the Kharibdyss Companion melee attacks', () => {
    const { fresh, named, foe, fight, use, scenario } = setup();
    const s = fresh();
    const kh = named(s, 'Kharibdyss');
    fight(s, kh, foe(s));
    use(s, kh, GOADED_AND_WHIPPED_ID);
    const w = profileOf(scenario, kh).weapons[0]!;
    expect(usedWeapon(scenario, s, kh, w).attacks.plus).toBe(w.attacks.plus * 2);
  });

  it('Cruel Sacrifice: +1 to cast, and a 4+ slays a model of the target', () => {
    const { fresh, named, use, rolls, scenario } = setup();
    const s = fresh(4);
    s.phase = 'hero';
    const sorc = named(s, 'Sorceress');
    const spears = named(s, 'Dreadspears');
    placeUnit(scenario, s, sorc.id, 20, 20);
    placeUnit(scenario, s, spears.id, 23, 20);
    const before = spears.models.filter((m) => m.alive).length;
    const ctx = use(s, sorc, CRUEL_SACRIFICE_ID, { target: spears.id });
    expect(unitGrants(scenario, s, sorc).castingBonus).toBe(1);
    const slain = rolls(ctx, 'Cruel Sacrifice')[0]! >= 4 ? 1 : 0;
    expect(spears.models.filter((m) => m.alive).length).toBe(before - slain);
  });

  it('Command Underlings: +3" Move for up to 3 Aelf Infantry units nearby', () => {
    const { fresh, named, use, scenario } = setup();
    const s = fresh();
    s.phase = 'hero';
    const sorc = named(s, 'Sorceress on Black Dragon');
    const spears = named(s, 'Dreadspears');
    keepOnly(s, [sorc.id, spears.id]);
    placeUnit(scenario, s, sorc.id, 20, 20);
    placeUnit(scenario, s, spears.id, 26, 20);
    use(s, sorc, COMMAND_UNDERLINGS_ID, { targets: [] });
    expect(unitGrants(scenario, s, spears).moveBonus).toBe(3);
  });

  it('Under the Shadow of Black Wings: +1 to charge rolls for Aelf Cavalry nearby', () => {
    const { fresh, named, scenario } = setup();
    const s = fresh();
    const lord = named(s, 'Dreadlord on Black Dragon');
    const riders = named(s, 'Dark Riders');
    placeUnit(scenario, s, lord.id, 20, 20);
    placeUnit(scenario, s, riders.id, 27, 20);
    expect(unitGrants(scenario, s, riders).chargeRollModifier).toBe(1);
  });

  it('End of turn: Impossible To Destroy heals 6, Feed on Life Force and Abyssal Howl hit a foe in combat', () => {
    const { fresh, named, foe, fight, ctxOf, scenario } = setup();
    const s = fresh(6);
    const hydra = named(s, 'War Hydra');
    hydra.damage = 7;
    const sorc = named(s, 'Sorceress on Black Dragon');
    const kh = named(s, 'Kharibdyss');
    const enemy = foe(s);
    fight(s, sorc, enemy, [hydra, kh]);
    placeUnit(scenario, s, hydra.id, 50, 40);
    placeUnit(scenario, s, kh.id, 20 - 5, 20 + 4);
    const ctx = ctxOf(s);
    EXT.turnEndChoices!(ctx, 0);
    expect(hydra.damage).toBe(1);
    const fed = ctx.events.some((e) => e.t === 'roll' && e.label.startsWith('Feed on Life Force'));
    expect(fed).toBe(true);
    const slain = ctx.events.some(
      (e) => e.t === 'damage' && e.source === 'Feed on Life Force' && e.slain > 0,
    );
    expect(darkSorceryTokens(s, sorc)).toBe(slain ? 1 : 0);
    if (slain) {
      expect((s.effects ?? []).some((e) => e.id === DARK_SORCERY_TOKENS_ID)).toBe(true);
      expect(unitGrants(scenario, s, sorc).castingBonus).toBe(1);
    }
    const howled = (s.effects ?? []).some((e) => e.id === ABYSSAL_HOWL_ID);
    if (howled) expect(controlOf(scenario, s, enemy)).toBeLessThanOrEqual(1);
  });

  describe('the rest of the Darkling Covens (CS10b)', () => {
    it('Steel and Sorcery: Ward (5+) for the Black Guard and the Aelf Infantry Hero with it', () => {
      const { fresh, named, scenario } = setup();
      const s = fresh();
      const guard = named(s, 'Black Guard');
      const sorc = named(s, 'Sorceress');
      placeUnit(scenario, s, guard.id, 20, 20);
      placeUnit(scenario, s, sorc.id, 40, 40);
      expect(unitGrants(scenario, s, guard).ward).toBeUndefined();
      const fp = guard.models.find((m) => m.alive)!;
      placeUnit(scenario, s, sorc.id, fp.x, fp.y - 1.6);
      expect(unitGrants(scenario, s, sorc).ward).toBe(5);
      expect(unitGrants(scenario, s, guard).ward).toBe(5);
    });

    it('Hidden Murderer: cannot be targeted beside 5 or more Infantry models, with no enemy near', () => {
      const { fresh, named, scenario } = setup();
      const s = fresh();
      const ass = named(s, 'Assassin');
      const spears = named(s, 'Dreadspears');
      keepOnly(s, [ass.id, spears.id]);
      placeUnit(scenario, s, spears.id, 20, 20);
      placeUnit(scenario, s, ass.id, 20, 26);
      const near = spears.models.some(
        (m) => m.alive && Math.hypot(m.x - ass.models[0]!.x, m.y - ass.models[0]!.y) < 4,
      );
      expect(unitGrants(scenario, s, ass).notTargetableByEnemyAttacks === true).toBe(near);
      placeUnit(scenario, s, ass.id, 50, 40);
      expect(unitGrants(scenario, s, ass).notTargetableByEnemyAttacks).toBeUndefined();
    });

    it('In for the Kill, Coven Guard and Severing Strike depend on whether the unit charged', () => {
      const { fresh, named, foe, fight, use, offered, scenario } = setup();
      const s = fresh();
      const ass = named(s, 'Assassin');
      const enemy = foe(s);
      fight(s, ass, enemy);
      expect(offered(s, ass, IN_FOR_THE_KILL_ID)).toHaveLength(0);
      ass.charged = true;
      use(s, ass, IN_FOR_THE_KILL_ID);
      expect(strikeOrder(scenario, s, ass)).toBe('strikeFirst');

      const s2 = fresh();
      const spears = named(s2, 'Dreadspears');
      fight(s2, spears, foe(s2));
      use(s2, spears, COVEN_GUARD_ID);
      const w = profileOf(scenario, spears).weapons[0]!;
      const mods = attackModifiers(scenario, s2, {
        attacker: spears,
        target: foe(s2),
        weapon: w,
        mode: 'fight',
      }).filter((m) => m.source === 'Coven Guard');
      expect(mods).toHaveLength(1);

      const s3 = fresh();
      const ex = named(s3, 'Executioners');
      fight(s3, ex, foe(s3));
      ex.charged = true;
      use(s3, ex, SEVERING_STRIKE_ID);
      const draich = profileOf(scenario, ex).weapons[0]!;
      expect(usedWeapon(scenario, s3, ex, draich).abilities.some((a) => a.t === 'critMortal')).toBe(
        true,
      );
    });

    it('Bestial Instincts needs a damaged foe in combat this phase; then +1 attack on the Jaws', () => {
      const { fresh, named, foe, fight, use, offered, scenario } = setup();
      const s = fresh();
      const kn = named(s, 'Drakespawn Knights');
      const enemy = foe(s);
      fight(s, kn, enemy);
      expect(offered(s, kn, BESTIAL_INSTINCTS_ID)).toHaveLength(0);
      s.damagedInPhases = { [enemy.id]: ['combat'] };
      use(s, kn, BESTIAL_INSTINCTS_ID);
      const jaws = profileOf(scenario, kn).weapons.find(
        (w) => w.name === "Drakespawn's Ferocious Jaws",
      )!;
      expect(usedWeapon(scenario, s, kn, jaws).attacks.plus).toBe(jaws.attacks.plus + 1);
    });

    it('Merciless Conquerors is offered only while contesting an objective you do not control', () => {
      const { fresh, named, foe, fight, offered, scenario } = setup();
      const s = fresh();
      const bs = named(s, 'Bleakswords');
      fight(s, bs, foe(s));
      for (const o of s.objectives) o.controller = 0;
      expect(offered(s, bs, MERCILESS_CONQUERORS_ID)).toHaveLength(0);
      const obj = s.objectives[0]!;
      const spec = scenario.battlefield.objectives.find((o) => o.id === obj.id)!;
      placeUnit(scenario, s, bs.id, spec.x, spec.y);
      obj.controller = 1;
      expect(offered(s, bs, MERCILESS_CONQUERORS_ID)).toHaveLength(1);
    });

    it('Storm of Iron-tipped Bolts and Prize Specimens are used in your shooting phase', () => {
      const { fresh, named, use, scenario, engine } = setup();
      const s = fresh();
      s.phase = 'shooting';
      const ds = named(s, 'Darkshards');
      expect(
        engine
          .unitOptions(s, ds.id)
          .some((o) => o.t === 'ability' && o.abilityId === IRON_TIPPED_BOLTS_ID),
      ).toBe(true);
      use(s, ds, IRON_TIPPED_BOLTS_ID);
      const xbow = profileOf(scenario, ds).weapons.find((w) => w.kind === 'ranged')!;
      expect(usedWeapon(scenario, s, ds, xbow).attacks.plus).toBe(xbow.attacks.plus + 1);
      const ch = named(s, 'Scourgerunner Chariot');
      use(s, ch, PRIZE_SPECIMENS_ID);
      const monster = Object.values(s.units).find(
        (u) => u.owner === 1 && profileOf(scenario, u).keywords.includes('MONSTER'),
      );
      if (monster) {
        const harpoon = profileOf(scenario, ch).weapons.find((w) => w.kind === 'ranged')!;
        const mods = attackModifiers(scenario, s, {
          attacker: ch,
          target: monster,
          weapon: harpoon,
          mode: 'shoot',
        }).filter((m) => m.source === 'Prize Specimens');
        expect(mods).toHaveLength(2);
      }
    });

    it('Sow Havoc: on a 3+, D3 mortal damage on a foe in combat at the end of the turn', () => {
      const { scenario, fresh, named, foe, fight, ctxOf, rolls } = setup();
      let retreated = 0;
      for (const seed of [9, 1, 2, 3, 4, 5]) {
        const s = fresh(seed);
        const dr = named(s, 'Dark Riders');
        const enemy = foe(s);
        fight(s, dr, enemy);
        const ctx = ctxOf(s);
        EXT.turnEndChoices!(ctx, 0);
        const ok = rolls(ctx, 'Sow Havoc (')[0]! >= 3;
        expect(ctx.events.some((e) => e.t === 'damage' && e.source === 'Sow Havoc')).toBe(ok);
        expect(s.players[0].usedOncePerTurn).toContain(SOW_HAVOC_ID);
        // On a 3+ the Riders are asked whether they Retreat, unharmed (I255).
        const i = s.stack.findIndex((f) => f.t === 'packChoice' && f.key === 'cosSowHavoc');
        expect(i >= 0).toBe(ok && s.units[enemy.id]!.status === 'battlefield');
        if (i >= 0) {
          const [frame] = s.stack.splice(i, 1);
          EXT.onChoice!(ctxOf(s), frame as Extract<typeof frame, { t: 'packChoice' }>, ['retreat']);
          const top = s.stack[s.stack.length - 1];
          expect(top?.t === 'place' && top.reason === 'retreat' && top.unit === dr.id).toBe(true);
          expect(unitGrants(scenario, s, s.units[dr.id]!).noRetreatDamage).toBe(true);
          retreated++;
        }
      }
      expect(retreated).toBeGreaterThan(0);
    });
  });
});
