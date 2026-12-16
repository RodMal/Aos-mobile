import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import {
  effectiveWard,
  effectsOnUnit,
  getAbility,
  saveCannotFail,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { rollAttackSequence } from '../../engine/attack.js';
import type { Ctx } from '../../engine/ctx.js';
import { destroyUnit } from '../../engine/damage.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { aliveCount, inCombat, profileOf, unitDistance } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame, weapon } from '../../engine/test-helpers.js';
import type { GameEvent, UnitId } from '../../engine/types.js';
import { resolveEruptionOfFury } from '../core/fury.js';
import { attackModifiers } from '../core/modifiers.js';
import {
  ARGATH_ID,
  BLADE_LIMBS_ID,
  BLADES_OF_KHORNE_EXTENSION as EXT,
  BLADES_OF_KHORNE_NPC,
  BRASS_FLESH_ID,
  BUTCHERS_BLADE_ID,
  BUTCHERS_OF_NATIONS_ID,
  COLLAR_OF_CONTEMPT_ID,
  EAGER_KILLERS_ID,
  FRENZIED_TASKMASTER_ID,
  KHORNE_PACK_ID,
  MAGICAL_SCORN_ID,
  OBLITERATING_CHARGE_ID,
  SCORPION_TAILS_ID,
  SKULL_COLLECTOR_ID,
  TIRELESS_CONQUERORS_ID,
  dealtThisTurn,
} from './bladesOfKhorne.js';

/** Every BK5 enhancement on one list (the test list need not be legal; the sims' lists are). */
const listFor = (formation: string): ArmyList => ({
  id: 'bk5-test',
  title: 'BK5 test',
  faction: 'blades-of-khorne',
  formation,
  prayerLore: 'Blood Blessings of Khorne',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Wrath of Khorne Bloodthirster', regiment: 0, general: true },
    { name: 'Bloodletters', regiment: 0 },
    {
      name: 'Mighty Lord of Khorne',
      regiment: 1,
      enhancements: ['Skull Collector', "Butcher's Blade"],
    },
    { name: 'Blood Warriors', regiment: 1, enhancements: ['Brass Flesh'] },
    { name: 'Bloodreavers', regiment: 1, enhancements: ['Blade-Limbs'] },
    {
      name: 'Skullgrinder',
      regiment: 2,
      enhancements: ['Frenzied Taskmaster', 'Collar of Contempt'],
    },
    {
      name: 'Lord of Khorne on Juggernaut',
      regiment: 3,
      enhancements: ["Ar'gath, the King of Blades", 'Magical Scorn'],
    },
    { name: 'Mighty Skullcrushers', regiment: 3, enhancements: ['Scorpion Tails'] },
  ],
});

const THIRSTER = '0:0';
const LETTERS = '0:1';
const LORD = '0:2';
const WARRIORS = '0:3';
const REAVERS = '0:4';
const GRINDER = '0:5';
const JUGGER = '0:6';
const CRUSHERS = '0:7';
const ALARIELLE = '1:0';
const DRYCHA = '1:3';
const WARSONG = '1:5';
const DRYADS = '1:6';

function setup(formation: string) {
  const scenario = createScenario([listFor(formation), SYLVANETH_LORDS_OF_THE_CLAN]);
  const engine = createEngine(scenario);
  /** Player 0's `phase` with only `ids` on the battlefield (and nothing waiting). */
  const fresh = (ids: UnitId[], phase: GameState['phase'] = 'hero', seed = 1): GameState => {
    const s = editable(startGame(engine, seed));
    keepOnly(s, ids);
    s.stack = [];
    s.active = 0;
    s.turnIndex = 0;
    s.phase = phase;
    for (const p of s.players) {
      p.rageDice = 0;
      p.cp = 4;
      p.usedOncePerTurn = [];
      p.usedOncePerBattle = [];
      if (p.ext?.[KHORNE_PACK_ID]) p.ext[KHORNE_PACK_ID] = { tithe: 0 };
    }
    for (const u of Object.values(s.units)) {
      u.fought = false;
      u.charged = false;
      u.abilitiesUsed = [];
    }
    s.effects = [];
    for (const o of s.objectives) o.controller = null;
    return s;
  };
  const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
    scenario,
    s,
    events,
    rng: new RngCursor(s.rng),
  });
  /** Sets `b` up `gap` inches or a little less from `a`, along the x axis. */
  const placeNear = (s: GameState, a: UnitId, b: UnitId, gap: number, x = 20, y = 22) => {
    placeUnit(scenario, s, a, x, y);
    for (let dx = 30; dx > 0; dx -= 0.1) {
      placeUnit(scenario, s, b, x + dx, y);
      if (unitDistance(scenario, s.units[a]!, s.units[b]!) <= gap) return;
    }
  };
  return { scenario, engine, fresh, ctxOf, placeNear };
}

/** A synthetic combat attack that allocated `damage` damage points. */
const hit = (attacker: UnitId, target: UnitId, damage: number): GameEvent => ({
  t: 'attacks',
  attacker,
  target,
  weapon: 'w',
  mode: 'fight',
  attacks: 1,
  hits: 1,
  crits: 0,
  wounds: 1,
  unsaved: 1,
  mortal: 0,
  damage,
  warded: 0,
  dice: { hit: [4], wound: [4], save: [1], ward: [] },
});

describe('Blades of Khorne formations and enhancements (BK5)', () => {
  it('registers each ability with its BSData id and name', () => {
    const faction = FACTIONS['blades-of-khorne']!;
    const names = new Map<string, string>();
    for (const f of faction.battleFormations ?? []) {
      for (const a of f.abilities) names.set(a.id, a.name);
    }
    for (const e of faction.enhancements ?? []) {
      for (const o of e.options) names.set(o.ability.id, o.ability.name);
    }
    const ids = [
      OBLITERATING_CHARGE_ID,
      BUTCHERS_OF_NATIONS_ID,
      EAGER_KILLERS_ID,
      TIRELESS_CONQUERORS_ID,
      MAGICAL_SCORN_ID,
      SKULL_COLLECTOR_ID,
      FRENZIED_TASKMASTER_ID,
      COLLAR_OF_CONTEMPT_ID,
      BUTCHERS_BLADE_ID,
      ARGATH_ID,
      BRASS_FLESH_ID,
      BLADE_LIMBS_ID,
      SCORPION_TAILS_ID,
    ];
    for (const id of ids) {
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });

  it('Obliterating Charge: +1 to charge rolls for each Cavalry or Monster that charged nearby', () => {
    const { scenario, fresh, placeNear } = setup('Brass Stampede');
    const s = fresh([JUGGER, THIRSTER, REAVERS], 'charge');
    placeNear(s, REAVERS, JUGGER, 2);
    placeUnit(scenario, s, THIRSTER, 20, 12);
    const reavers = s.units[REAVERS]!;
    expect(unitGrants(scenario, s, reavers).chargeRollModifier).toBe(0);
    s.units[JUGGER]!.charged = true;
    expect(unitGrants(scenario, s, reavers).chargeRollModifier).toBe(1);
    s.units[THIRSTER]!.charged = true;
    expect(unitGrants(scenario, s, reavers).chargeRollModifier).toBe(2);
    // Not wholly within 12".
    placeUnit(scenario, s, THIRSTER, 60, 40);
    expect(unitGrants(scenario, s, reavers).chargeRollModifier).toBe(1);
    // Only in the charge phase, and only with the formation.
    s.phase = 'combat';
    expect(unitGrants(scenario, s, reavers).chargeRollModifier).toBe(0);
    const other = setup('Murderhost');
    const s2 = other.fresh([JUGGER, REAVERS], 'charge');
    other.placeNear(s2, REAVERS, JUGGER, 2);
    s2.units[JUGGER]!.charged = true;
    expect(unitGrants(other.scenario, s2, s2.units[REAVERS]!).chargeRollModifier).toBe(0);
  });

  it('Butchers of Nations: a Bloodbound unit fights next once a Daemon has fought (I412)', () => {
    const { scenario, fresh, ctxOf, placeNear } = setup('Khornate Legion');
    const s = fresh([LETTERS, WARRIORS, DRYADS], 'combat');
    placeNear(s, WARRIORS, DRYADS, 0.5);
    placeUnit(scenario, s, LETTERS, 20, 30);
    expect(inCombat(scenario, s, s.units[WARRIORS]!)).toBe(true);
    const ctx = ctxOf(s, [hit(LETTERS, DRYADS, 0)]);
    EXT.afterAction!(ctx, 0);
    const warriors = s.units[WARRIORS]!;
    expect(unitGrants(scenario, s, warriors).keywords).toContain('STRIKE-FIRST');
    expect(s.players[0].usedOncePerTurn).toContain(BUTCHERS_OF_NATIONS_ID);
    // Once the Blood Warriors have fought, they no longer strike first.
    warriors.fought = true;
    EXT.afterAction!(ctxOf(s, [hit(WARRIORS, DRYADS, 1)]), 0);
    expect(unitGrants(scenario, s, warriors).keywords).not.toContain('STRIKE-FIRST');
    // Once per turn.
    warriors.fought = false;
    EXT.afterAction!(ctxOf(s, [hit(LETTERS, DRYADS, 0)]), 0);
    expect(unitGrants(scenario, s, warriors).keywords).not.toContain('STRIKE-FIRST');
  });

  it('Eager Killers: Daemons that fought and are not in combat move D6" at the end of your turn', () => {
    const { scenario, fresh, ctxOf } = setup('Murderhost');
    const s = fresh([LETTERS, THIRSTER, WARRIORS], 'combat');
    placeUnit(scenario, s, LETTERS, 20, 20);
    placeUnit(scenario, s, THIRSTER, 40, 20);
    placeUnit(scenario, s, WARRIORS, 20, 40);
    s.units[LETTERS]!.fought = true;
    s.units[WARRIORS]!.fought = true;
    const ctx = ctxOf(s);
    EXT.turnEndChoices!(ctx, 0);
    const frames = s.stack.filter((f) => f.t === 'place');
    expect(frames).toHaveLength(1);
    const frame = frames[0]!;
    expect(frame).toMatchObject({ unit: LETTERS, reason: 'normal', extraMove: true });
    if (frame.t !== 'place') throw new Error('expected a place frame');
    expect(frame.allowance).toBeGreaterThanOrEqual(1);
    expect(frame.allowance).toBeLessThanOrEqual(6);
    // Not in the opponent's turn.
    s.stack = [];
    s.active = 1;
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(s.stack).toEqual([]);
  });

  it("Tireless Conquerors: +1 to hit against a unit contesting an objective you don't control", () => {
    const { scenario, fresh, placeNear } = setup('Bloodbound Warhorde');
    const s = fresh([WARRIORS, DRYADS], 'combat');
    const obj = scenario.battlefield.objectives[0]!;
    placeNear(s, DRYADS, WARRIORS, 0.5, obj.x, obj.y);
    const sit = {
      attacker: s.units[WARRIORS]!,
      target: s.units[DRYADS]!,
      weapon: profileOf(scenario, s.units[WARRIORS]!).weapons[0]!,
      mode: 'fight' as const,
    };
    const tireless = () =>
      attackModifiers(scenario, s, sit).some((m) => m.source === 'Tireless Conquerors');
    expect(tireless()).toBe(true);
    s.objectives.find((o) => o.id === obj.id)!.controller = 0;
    expect(tireless()).toBe(false);
    s.objectives.find((o) => o.id === obj.id)!.controller = 1;
    expect(tireless()).toBe(true);
    // Not for shooting, and not for a target off the objectives.
    expect(
      attackModifiers(scenario, s, { ...sit, mode: 'shoot' }).some(
        (m) => m.source === 'Tireless Conquerors',
      ),
    ).toBe(false);
    placeUnit(scenario, s, DRYADS, 2, 2);
    expect(tireless()).toBe(false);
  });

  it('Magical Scorn: -1 to casting rolls of Wizards and chanting rolls of enemy Priests within 12"', () => {
    const { scenario, fresh, placeNear } = setup('Murderhost');
    const s = fresh([JUGGER, DRYCHA, WARSONG, DRYADS]);
    placeNear(s, JUGGER, DRYCHA, 10);
    placeUnit(scenario, s, WARSONG, 20, 30);
    placeUnit(scenario, s, DRYADS, 20, 14);
    expect(unitGrants(scenario, s, s.units[DRYCHA]!).castingBonus).toBe(-1);
    expect(unitGrants(scenario, s, s.units[WARSONG]!).castingBonus).toBe(-1);
    expect(unitGrants(scenario, s, s.units[DRYADS]!).castingBonus).toBeUndefined();
    placeUnit(scenario, s, DRYCHA, 60, 22);
    expect(unitGrants(scenario, s, s.units[DRYCHA]!).castingBonus).toBeUndefined();
  });

  it('Skull Collector: +1 Attacks for the rest of the battle once it helped slay a Hero', () => {
    const { scenario, fresh, ctxOf } = setup('Murderhost');
    const s = fresh([LORD, ALARIELLE, WARSONG, DRYADS], 'combat');
    const lord = s.units[LORD]!;
    const axe = profileOf(scenario, lord).weapons.find(
      (w) => !w.abilityText.includes('Companion'),
    )!;
    EXT.afterAction!(ctxOf(s, [hit(LORD, ALARIELLE, 3), hit(LORD, DRYADS, 1)]), 0);
    expect(dealtThisTurn(s, lord)).toEqual([ALARIELLE, DRYADS]);
    // The Hero is not destroyed: no bonus.
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(effectsOnUnit(s, LORD).some((e) => e.id === SKULL_COLLECTOR_ID)).toBe(false);
    destroyUnit(ctxOf(s), s.units[ALARIELLE]!, 'test');
    EXT.turnEndChoices!(ctxOf(s), 0);
    const attacks = () => {
      const eff = effectsOnUnit(s, LORD).find((e) => e.id === SKULL_COLLECTOR_ID)!;
      return getAbility(SKULL_COLLECTOR_ID)!.effectWeaponFor!(eff, lord, axe, scenario, s).attacks
        .plus;
    };
    expect(attacks()).toBe(axe.attacks.plus + 1);
    // Cumulative, and at the end of the opponent's turn too.
    s.active = 1;
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(attacks()).toBe(axe.attacks.plus + 1);
    EXT.afterAction!(ctxOf(s, [hit(LORD, WARSONG, 1)]), 0);
    destroyUnit(ctxOf(s), s.units[WARSONG]!, 'test');
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(attacks()).toBe(axe.attacks.plus + 2);
    // Not the Companion weapon.
    const hound = profileOf(scenario, lord).weapons.find((w) =>
      w.abilityText.includes('Companion'),
    )!;
    const eff = effectsOnUnit(s, LORD).find((e) => e.id === SKULL_COLLECTOR_ID)!;
    expect(
      getAbility(SKULL_COLLECTOR_ID)!.effectWeaponFor!(eff, lord, hound, scenario, s).attacks,
    ).toEqual(hound.attacks);
  });

  it('Frenzied Taskmaster: D6" move; mortal damage equal to the roll if it stays in range (I416)', () => {
    const { scenario, engine, fresh, placeNear } = setup('Murderhost');
    const s0 = fresh([GRINDER, REAVERS, DRYADS], 'movement');
    placeNear(s0, GRINDER, REAVERS, 1);
    placeUnit(scenario, s0, DRYADS, 60, 40);
    const options = engine.unitOptions(s0, GRINDER);
    const option = options.find((o) => o.t === 'ability' && o.abilityId === FRENZIED_TASKMASTER_ID);
    expect(option).toMatchObject({ targets: [REAVERS] });
    const used = engine.apply(s0, {
      t: 'ability',
      unit: GRINDER,
      abilityId: FRENZIED_TASKMASTER_ID,
      target: REAVERS,
    });
    const roll = used.events.find((e) => e.t === 'roll' && e.label === 'Frenzied Taskmaster');
    expect(roll).toBeDefined();
    const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
    expect(engine.decision(used.state)).toMatchObject({ kind: 'place', unit: REAVERS });
    // Used once per phase.
    expect(
      engine
        .unitOptions(used.state, GRINDER)
        .some((o) => o.t === 'ability' && o.abilityId === FRENZIED_TASKMASTER_ID),
    ).toBe(false);
    // Passing: no move, no damage.
    const passed = engine.apply(used.state, { t: 'pass' });
    expect(passed.state.units[REAVERS]!.models.filter((m) => m.alive)).toHaveLength(10);
    // The NPC moves the Bloodreavers out of the Skullgrinder's combat range when it can.
    const npc = BLADES_OF_KHORNE_NPC.chooseAction(engine, used.state, 0);
    expect(npc).not.toBeNull();
    // A move that ends within the Skullgrinder's combat range: mortal damage equal to the roll.
    const reavers = used.state.units[REAVERS]!;
    const placement = {
      unit: REAVERS,
      models: reavers.models.flatMap((m, i) =>
        m.alive ? [{ i, x: m.x + 0.05, y: m.y, rot: m.rot }] : [],
      ),
    };
    const stayed = engine.apply(used.state, { t: 'place', placement });
    expect(aliveCount(stayed.state.units[REAVERS]!)).toBe(10 - die);
  });

  it('Collar of Contempt: unbinds as Wizard (1); D3 mortal damage on the caster of each unbound spell', () => {
    const { scenario, fresh, ctxOf } = setup('Murderhost');
    expect(getAbility(COLLAR_OF_CONTEMPT_ID)?.unbindsAsWizard).toBe(true);
    const s = fresh([GRINDER, DRYCHA]);
    const ctx = ctxOf(s, [
      {
        t: 'unbind',
        unit: GRINDER,
        caster: DRYCHA,
        ability: 'x',
        dice: [6, 6],
        total: 12,
        castTotal: 7,
        unbound: true,
      },
    ]);
    EXT.afterAction!(ctx, 0);
    const roll = ctx.events.find((e) => e.t === 'roll' && e.label.startsWith('Collar of Contempt'));
    expect(roll).toBeDefined();
    expect(s.units[DRYCHA]!.damage).toBe(roll?.t === 'roll' ? roll.dice[0] : -1);
    // A failed unbind does nothing.
    const s2 = fresh([GRINDER, DRYCHA]);
    EXT.afterAction!(
      ctxOf(s2, [
        {
          t: 'unbind',
          unit: GRINDER,
          caster: DRYCHA,
          ability: 'x',
          dice: [1, 1],
          total: 2,
          castTotal: 7,
          unbound: false,
        },
      ]),
      0,
    );
    expect(s2.units[DRYCHA]!.damage).toBe(0);
    expect(scenario).toBeDefined();
  });

  it("Butcher's Blade: D3 for each enemy unit it damaged this turn; 2+: that much mortal damage", () => {
    const { fresh, ctxOf } = setup('Murderhost');
    const s = fresh([LORD, DRYCHA, DRYADS], 'combat');
    EXT.afterAction!(ctxOf(s, [hit(LORD, DRYCHA, 2)]), 0);
    const ctx = ctxOf(s);
    EXT.turnEndChoices!(ctx, 0);
    const roll = ctx.events.find((e) => e.t === 'roll' && e.label.startsWith("Butcher's Blade"));
    expect(roll?.t === 'roll' ? roll.label : '').toContain('Drycha');
    const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
    expect(s.units[DRYCHA]!.damage).toBe(die >= 2 ? die : 0);
    // Only enemy units it damaged.
    expect(ctx.events.some((e) => e.t === 'roll' && e.label.includes('Dryads'))).toBe(false);
    // Not at the end of the opponent's turn.
    s.active = 1;
    const ctx2 = ctxOf(s);
    EXT.turnEndChoices!(ctx2, 0);
    expect(ctx2.events.some((e) => e.t === 'roll' && e.label.startsWith("Butcher's"))).toBe(false);
  });

  it("Ar'gath, the King of Blades: no ward rolls for enemy Heroes in combat with the bearer", () => {
    const { scenario, fresh, placeNear } = setup('Murderhost');
    const s = fresh([JUGGER, WARSONG, DRYADS], 'combat');
    placeNear(s, JUGGER, WARSONG, 0.5);
    placeUnit(scenario, s, DRYADS, 60, 40);
    const warsong = s.units[WARSONG]!;
    expect(unitGrants(scenario, s, warsong).disableWard).toBe(true);
    expect(effectiveWard(scenario, s, warsong)).toBeUndefined();
    placeUnit(scenario, s, WARSONG, 50, 22);
    expect(effectiveWard(scenario, s, warsong)).toBe(6);
  });

  it('Brass Flesh: unmodified save rolls of 5+ cannot fail', () => {
    const { scenario, fresh } = setup('Murderhost');
    const s = fresh([WARRIORS, REAVERS]);
    const def = saveCannotFail({ save: 3, ward: null }, scenario, s, s.units[WARRIORS]!);
    expect(def.saveCannotFailOn).toBe(5);
    expect(saveCannotFail({ save: 6, ward: null }, scenario, s, s.units[REAVERS]!)).toEqual({
      save: 6,
      ward: null,
    });
    // Rend 4 against a 3+ save: only the 5s and 6s are saved.
    const roll = rollAttackSequence(new RngCursor(7), {
      weapon: weapon({ attacks: { n: 0, sides: 0, plus: 60 }, hit: 1, wound: 1, rend: 4 }),
      attacks: 60,
      mods: { hit: 0, wound: 0, save: 0, rend: 0, damage: 0 },
      target: def,
    });
    const saved = roll.dice.save.filter((d) => d >= 5).length;
    expect(saved).toBeGreaterThan(0);
    expect(roll.unsaved).toBe(roll.dice.save.length - saved);
  });

  it('Blade-Limbs: Eruption of Fury 6s inflict 3 mortal damage instead of D3', () => {
    const { scenario, fresh, ctxOf, placeNear } = setup('Murderhost');
    const reaverWeapon = profileOf(scenario, fresh([REAVERS]).units[REAVERS]!).weapons[0]!;
    for (let seed = 1; seed < 200; seed++) {
      const s = fresh([REAVERS, DRYADS], 'combat');
      placeNear(s, REAVERS, DRYADS, 0.5);
      s.players[0].rageDice = 3;
      s.rng = seed;
      const ctx = ctxOf(s);
      const r = resolveEruptionOfFury(ctx, s.units[REAVERS]!, s.units[DRYADS]!, reaverWeapon, 3);
      if (r.opponentFuryGained === 0) continue;
      expect(r.mortalDamageBySixes).toBe(3 * r.opponentFuryGained);
      expect(ctx.events.some((e) => e.t === 'roll' && e.label === 'Eruption of Fury (6s)')).toBe(
        false,
      );
      return;
    }
    throw new Error('no seed rolled a 6');
  });

  it('Scorpion Tails: D3 mortal damage; -1 to wound for a starting size of 1 for the turn', () => {
    const { scenario, fresh, ctxOf, placeNear } = setup('Murderhost');
    const s = fresh([CRUSHERS, DRYCHA, DRYADS], 'combat');
    placeNear(s, CRUSHERS, DRYCHA, 0.5);
    placeUnit(scenario, s, DRYADS, 60, 40);
    const options = EXT.startOfCombatOptions!(scenario, s, 0);
    const option = options.find((o) => o.abilityId === SCORPION_TAILS_ID);
    expect(option).toMatchObject({ unit: CRUSHERS, targets: [DRYCHA] });
    // The NPC uses it.
    s.stack.push({ t: 'reaction', player: 0, options, trigger: 'start:combat', window: true });
    const { engine } = setup('Murderhost');
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0)).toMatchObject({
      abilityId: SCORPION_TAILS_ID,
      target: DRYCHA,
    });
    s.stack = [];
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, {
      t: 'ability',
      unit: CRUSHERS,
      abilityId: SCORPION_TAILS_ID,
      target: DRYCHA,
    });
    const roll = ctx.events.find((e) => e.t === 'roll' && e.label.startsWith('Scorpion Tails'));
    expect(s.units[DRYCHA]!.damage).toBe(roll?.t === 'roll' ? roll.dice[0] : -1);
    const drycha = s.units[DRYCHA]!;
    const mods = attackModifiers(scenario, s, {
      attacker: drycha,
      target: s.units[CRUSHERS]!,
      weapon: profileOf(scenario, drycha).weapons.find((w) => w.kind === 'melee')!,
      mode: 'fight',
    });
    expect(mods).toContainEqual({ stat: 'wound', value: -1, source: 'Scorpion Tails' });
    // Once per phase.
    expect(
      EXT.startOfCombatOptions!(scenario, s, 0).some((o) => o.abilityId === SCORPION_TAILS_ID),
    ).toBe(false);
  });
});
