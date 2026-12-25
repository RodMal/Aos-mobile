import { describe, expect, it } from 'vitest';
import { relocatePlacement } from '../../ai/sylvaneth.js';
import { FACTIONS } from '../../data/catalog.js';
import { SERAPHON_SUNCLAW_STARHOST, type ArmyList } from '../../data/lists.js';
import {
  addEffect,
  afterEruptionOfFury,
  clearExpiredEffects,
  commandNegated,
  controlOf,
  effectsOnUnit,
  getAbility,
  pileInPrevented,
  registerAbility,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { usedWeapon } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { healUnit, inflictMortalDamage } from '../../engine/damage.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import {
  currentPlacement,
  inCombat,
  modelFootprint,
  profileOf,
  shiftPlacement,
  unitsWithin,
} from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, PackChoiceFrame, UnitState } from '../../engine/types.js';
import { footprintOuterRadius } from '../../geom/index.js';
import { attackModifiers } from '../core/modifiers.js';
import {
  A_CHOICE_CUT_ID,
  BULL_CHARGE_ID,
  CARVALOX_HIDE_ID,
  DREADED_FAR_AND_WIDE_ID,
  EXTREMELY_OBSTINATE_ID,
  FEAST_OF_BLOODSHED_ID,
  FREEZING_AURA_ID,
  GRUBS_UP_ID,
  GRUMPY_ALPHA_ID,
  HORN_TOSS_ID,
  KEY_TO_THE_LARDER_ID,
  LEAVE_NOT_A_MORSEL_ID,
  MANTLE_OF_ENTRAILS_ID,
  OGOR_MAWTRIBES_EXTENSION as EXT,
  OGOR_MAWTRIBES_NPC,
  OGOR_PACK_ID,
  PROWLING_PREDATORS_ID,
  RUSTY_GRATER_ID,
  SMASH_AND_GRAB_ID,
  THE_CRUSHERGUTS_ID,
  TROPHY_RACK_ID,
  feastTargets,
  grubsTargets,
} from './ogorMawtribes.js';

const listFor = (formation: string): ArmyList => ({
  id: 'om5-test',
  title: 'OM5 test',
  faction: 'ogor-mawtribes',
  formation,
  spellLore: 'Lore of Gut Magic',
  prayerLore: 'Lore of the Everwinter',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    {
      name: 'Butcher',
      regiment: 0,
      general: true,
      enhancements: ['Leave Not a Morsel', 'Key to the Larder'],
    },
    { name: 'Gluttons', regiment: 0 },
    { name: 'Gluttons', regiment: 0 },
    { name: 'Tyrant', regiment: 1, enhancements: ['Dreaded Far and Wide', 'Trophy Rack'] },
    {
      name: 'Huskard on Thundertusk',
      regiment: 2,
      enhancements: ['The Crusherguts', 'Rusty Grater', 'Grumpy Alpha'],
    },
    { name: 'Stonehorn Beastriders', regiment: 2, enhancements: ['Horn Toss'] },
    { name: 'Thundertusk Beastriders', regiment: 2, enhancements: ['Mantle of Entrails'] },
    {
      name: 'Huskard on Stonehorn',
      regiment: 3,
      enhancements: ['A Choice Cut', 'Carvalox Hide', 'Extremely Obstinate'],
    },
  ],
  factionTerrain: 'Mawpit',
});

/** A test effect: -1 to hit and wound and +1 to hit for the target's attacks, -2 to its charges. */
const PENALTY_ID = 'om5-test-penalty';
registerAbility({
  id: PENALTY_ID,
  name: 'Test penalty',
  kind: 'passive',
  effectModifiers: (eff, sit) =>
    sit.attacker.id === eff.targetUnit
      ? [
          { stat: 'hit', value: -1, source: 'Test penalty' },
          { stat: 'wound', value: -1, source: 'Test penalty' },
          { stat: 'rend', value: 1, source: 'Test bonus' },
        ]
      : [],
  effectGrants: (eff, unit) =>
    unit.id === eff.targetUnit ? { chargeRollModifier: -2, chargeDiceFewer: 1 } : {},
});

function setup(formation = 'Maw-Cult Fanatics') {
  const scenario = createScenario([listFor(formation), SERAPHON_SUNCLAW_STARHOST]);
  const engine = createEngine(scenario);
  const fresh = (seed = 1): GameState => {
    const s = editable(startGame(engine, seed));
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
  const named = (s: GameState, name: string, nth = 0) =>
    Object.values(s.units).filter((u) => u.owner === 0 && u.name === name)[nth]!;
  const foe = (s: GameState, name: string) =>
    Object.values(s.units).find((u) => u.owner === 1 && u.name === name)!;
  const radius = (u: UnitState) => footprintOuterRadius(modelFootprint(scenario, u, 0));
  const gapFor = (a: UnitState, b: UnitState) => radius(a) + radius(b) + 0.5;
  /** Pops the top question and answers it with `ids`. */
  const answer = (ctx: Ctx, key: string, ids: string[]): PackChoiceFrame => {
    const frame = ctx.s.stack.pop();
    expect(frame).toMatchObject({ t: 'packChoice', key });
    EXT.onChoice!(ctx, frame as PackChoiceFrame, ids);
    return frame as PackChoiceFrame;
  };
  const penalise = (s: GameState, unit: UnitState) =>
    addEffect(s, {
      id: PENALTY_ID,
      name: 'Test penalty',
      sourceUnit: unit.id,
      targetUnit: unit.id,
      owner: 1,
      expires: 'battle',
    });
  const ogorState = (s: GameState) => s.players[0].ext![OGOR_PACK_ID] as Record<string, unknown>;
  return { scenario, engine, fresh, ctxOf, named, foe, gapFor, answer, penalise, ogorState };
}

const hitWound = (mods: { stat: string; value: number }[]) =>
  mods.filter((m) => m.stat === 'hit' || m.stat === 'wound').map((m) => m.value);

const OM5_IDS = [
  FEAST_OF_BLOODSHED_ID,
  SMASH_AND_GRAB_ID,
  PROWLING_PREDATORS_ID,
  GRUBS_UP_ID,
  LEAVE_NOT_A_MORSEL_ID,
  DREADED_FAR_AND_WIDE_ID,
  THE_CRUSHERGUTS_ID,
  A_CHOICE_CUT_ID,
  RUSTY_GRATER_ID,
  KEY_TO_THE_LARDER_ID,
  TROPHY_RACK_ID,
  CARVALOX_HIDE_ID,
  MANTLE_OF_ENTRAILS_ID,
  EXTREMELY_OBSTINATE_ID,
  HORN_TOSS_ID,
  GRUMPY_ALPHA_ID,
];

describe('Ogor Mawtribes OM5 abilities match the data', () => {
  it('registers each formation ability and enhancement with its BSData id and name', () => {
    const faction = FACTIONS['ogor-mawtribes']!;
    const names = new Map<string, string>();
    for (const f of faction.battleFormations ?? []) {
      for (const a of f.abilities) names.set(a.id, a.name);
    }
    for (const table of faction.enhancements ?? []) {
      for (const o of table.options) names.set(o.ability.id, o.ability.name);
    }
    expect(OM5_IDS).toHaveLength(16);
    for (const id of OM5_IDS) {
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });
});

describe('Ogor Mawtribes battle formations (OM5)', () => {
  it(`Feast of Bloodshed (${FEAST_OF_BLOODSHED_ID}): a 3" move through combat ranges per enemy destroyed`, () => {
    const { scenario, engine, fresh, ctxOf, named, foe, gapFor, answer, ogorState } =
      setup('Hunger-Filled Tribe');
    const s = fresh();
    const glut = named(s, 'Gluttons');
    const glut2 = named(s, 'Gluttons', 1);
    const enemy = foe(s, 'Saurus Warriors');
    const dead = foe(s, 'Kroxigor');
    keepOnly(s, [glut.id, glut2.id, enemy.id]);
    placeUnit(scenario, s, glut.id, 30, 20);
    placeUnit(scenario, s, enemy.id, 30, 20 + gapFor(glut, enemy) + 4);
    placeUnit(scenario, s, glut2.id, 50, 40);
    expect(inCombat(scenario, s, glut)).toBe(false);
    // Power Through this turn rules a unit out.
    EXT.afterAction!(
      ctxOf(s, [{ t: 'command', player: 0, command: 'powerThrough', unit: glut2.id }]),
      0,
    );
    expect(ogorState(s).poweredThrough).toEqual([glut2.id]);
    expect(feastTargets(scenario, s, 0).map((u) => u.id)).toEqual([glut.id]);
    // No enemy destroyed: nothing to ask.
    const ctx0 = ctxOf(editable(s));
    EXT.turnEndChoices!(ctx0, 0);
    expect(ctx0.s.stack).toEqual([]);
    s.unitsDestroyedThisTurn = [{ id: dead.id, owner: 1, isHero: false }];
    const ctx = ctxOf(s);
    EXT.turnEndChoices!(ctx, 0);
    expect(ctx.s.stack.at(-1)).toMatchObject({ key: 'ogorFeastPick', max: 1 });
    answer(ctx, 'ogorFeastPick', [glut.id]);
    expect(s.stack.at(-1)).toMatchObject({
      t: 'place',
      unit: glut.id,
      reason: 'normal',
      allowance: 3,
      throughCombat: true,
    });
    // The move can end in combat; an ordinary move could not.
    const move = OGOR_MAWTRIBES_NPC.chooseAction(engine, s, 0);
    expect(move?.t).toBe('place');
    if (move?.t !== 'place') return;
    const plain = editable(s);
    delete (plain.stack.at(-1) as { throughCombat?: true }).throughCombat;
    expect(engine.checkPlacement(plain, move.placement).length).toBeGreaterThan(0);
    const after = engine.apply(s, move).state;
    expect(inCombat(scenario, after, after.units[glut.id]!)).toBe(true);
    expect(after.units[glut.id]!.moved).toBe(s.units[glut.id]!.moved);
    // Once per turn.
    const again = ctxOf(editable(after));
    again.s.stack = [];
    EXT.turnEndChoices!(again, 0);
    expect(again.s.stack.some((f) => f.t === 'packChoice' && f.key.startsWith('ogorFeast'))).toBe(
      false,
    );
  });

  it(`Smash and Grab (${SMASH_AND_GRAB_ID}): units that charged on an unmodified 8+ move 3", staying in combat`, () => {
    const { scenario, engine, fresh, ctxOf, named, foe, gapFor } = setup('Vanguard of the Mawpath');
    const s = fresh();
    const glut = named(s, 'Gluttons');
    const enemy = foe(s, 'Saurus Warriors');
    keepOnly(s, [glut.id, enemy.id]);
    placeUnit(scenario, s, glut.id, 30, 20);
    placeUnit(scenario, s, enemy.id, 30, 20 + gapFor(glut, enemy) + 1);
    s.phase = 'charge';
    s.units[glut.id]!.charged = true;
    const offered = (st: GameState) =>
      engine
        .unitOptions(st, glut.id)
        .some((o) => o.t === 'ability' && o.abilityId === SMASH_AND_GRAB_ID);
    const roll = (dice: [number, number]) =>
      EXT.afterAction!(
        ctxOf(s, [{ t: 'chargeRoll', unit: glut.id, dice, success: true } as GameEvent]),
        0,
      );
    roll([3, 4]);
    expect(offered(s)).toBe(false);
    roll([4, 4]);
    expect(offered(s)).toBe(true);
    const r = engine.apply(s, { t: 'ability', unit: glut.id, abilityId: SMASH_AND_GRAB_ID });
    const top = r.state.stack.at(-1);
    expect(top).toMatchObject({
      t: 'place',
      unit: glut.id,
      allowance: 3,
      throughCombat: true,
      stayInCombatWith: [enemy.id],
    });
    const unit = r.state.units[glut.id]!;
    expect(engine.checkPlacement(r.state, currentPlacement(unit))).toEqual([]);
    const away = shiftPlacement(currentPlacement(unit), 0, -3);
    expect(engine.checkPlacement(r.state, away).map((v) => v.code)).toContain('STILL_IN_COMBAT');
    // Once per turn for the army.
    const after = editable(r.state);
    after.stack = [];
    expect(offered(after)).toBe(false);
  });

  it(`Prowling Predators (${PROWLING_PREDATORS_ID}): -1 to hit Ogor units wholly within 9" of an edge that did not charge`, () => {
    const { scenario, fresh, named, foe } = setup('Hinterland Hunters');
    const s = fresh();
    const glut = named(s, 'Gluttons');
    const enemy = foe(s, 'Saurus Warriors');
    const weapon = profileOf(scenario, enemy).weapons[0]!;
    const mods = () =>
      attackModifiers(scenario, s, { attacker: enemy, target: glut, weapon, mode: 'fight' }).filter(
        (m) => m.source === 'Prowling Predators',
      );
    placeUnit(scenario, s, glut.id, 30, 4);
    expect(mods()).toEqual([{ stat: 'hit', value: -1, source: 'Prowling Predators' }]);
    s.units[glut.id]!.charged = true;
    expect(mods()).toEqual([]);
    s.units[glut.id]!.charged = false;
    placeUnit(scenario, s, glut.id, 30, 22);
    expect(mods()).toEqual([]);
    // Another formation: no modifier.
    const other = setup('Maw-Cult Fanatics');
    const t = other.fresh();
    const g = other.named(t, 'Gluttons');
    const e = other.foe(t, 'Saurus Warriors');
    placeUnit(other.scenario, t, g.id, 30, 4);
    expect(
      attackModifiers(other.scenario, t, { attacker: e, target: g, weapon, mode: 'fight' }).filter(
        (m) => m.source === 'Prowling Predators',
      ),
    ).toEqual([]);
  });

  it(`Grub's Up, Mateys! (${GRUBS_UP_ID}): Heal (D3) each unit that has used Eat 'Em Alive this turn`, () => {
    const { scenario, fresh, ctxOf, named, answer, ogorState } = setup('Maw-Cult Fanatics');
    const s = fresh();
    const glut = named(s, 'Gluttons');
    const glut2 = named(s, 'Gluttons', 1);
    keepOnly(s, [glut.id, glut2.id]);
    s.units[glut.id]!.damage = 3;
    s.units[glut2.id]!.damage = 3;
    const ctx0 = ctxOf(editable(s));
    EXT.turnEndChoices!(ctx0, 0);
    expect(ctx0.s.stack).toEqual([]);
    ogorState(s).ate = [glut.id];
    expect(grubsTargets(scenario, s, 0).map((u) => u.id)).toEqual([glut.id]);
    const ctx = ctxOf(s);
    EXT.turnEndChoices!(ctx, 0);
    answer(ctx, 'ogorGrubsUp', ['yes']);
    const roll = ctx.events.find((e) => e.t === 'roll' && e.label.startsWith("Grub's Up"));
    expect(roll && roll.t === 'roll' && roll.dice.length).toBe(1);
    const healed = roll && roll.t === 'roll' ? roll.dice[0]! : 0;
    expect(s.units[glut.id]!.damage).toBe(3 - healed);
    expect(s.units[glut2.id]!.damage).toBe(3);
    // Once per turn for the army.
    const again = ctxOf(s);
    EXT.turnEndChoices!(again, 0);
    expect(s.stack).toEqual([]);
    // A unit that ate in an earlier turn is not healed again until it eats again.
    s.players[0].usedOncePerTurn = [];
    s.units[glut.id]!.damage = 3;
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(grubsTargets(scenario, s, 0)).toEqual([]);
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(s.stack).toEqual([]);
  });
});

describe('Ogor Mawtribes heroic traits (OM5)', () => {
  it(`Leave Not a Morsel (${LEAVE_NOT_A_MORSEL_ID}): enemy units within 6" and visible cannot be healed`, () => {
    const { scenario, fresh, ctxOf, named, foe, gapFor } = setup();
    const s = fresh();
    const butcher = named(s, 'Butcher');
    const enemy = foe(s, 'Saurus Warriors');
    keepOnly(s, [butcher.id, enemy.id]);
    placeUnit(scenario, s, butcher.id, 30, 20);
    placeUnit(scenario, s, enemy.id, 30, 20 + gapFor(butcher, enemy) + 4);
    s.units[enemy.id]!.damage = 1;
    EXT.afterAction!(ctxOf(s), 0);
    expect(healUnit(ctxOf(s), s.units[enemy.id]!, 1, 'test')).toBe(0);
    placeUnit(scenario, s, enemy.id, 30, 50);
    EXT.afterAction!(ctxOf(s), 0);
    expect(effectsOnUnit(s, enemy.id)).toEqual([]);
    expect(healUnit(ctxOf(s), s.units[enemy.id]!, 1, 'test')).toBe(1);
  });

  it(`Dreaded Far and Wide (${DREADED_FAR_AND_WIDE_ID}): negative hit, wound and charge modifiers are ignored`, () => {
    const { scenario, fresh, named, foe, penalise } = setup();
    const s = fresh();
    const tyrant = named(s, 'Tyrant');
    const glut = named(s, 'Gluttons');
    const enemy = foe(s, 'Saurus Warriors');
    penalise(s, tyrant);
    penalise(s, glut);
    const sit = (attacker: UnitState) => ({
      attacker,
      target: enemy,
      weapon: profileOf(scenario, attacker).weapons.find((w) => w.kind === 'melee')!,
      mode: 'fight' as const,
    });
    expect(hitWound(attackModifiers(scenario, s, sit(tyrant)))).toEqual([]);
    expect(attackModifiers(scenario, s, sit(tyrant)).some((m) => m.source === 'Test bonus')).toBe(
      true,
    );
    expect(hitWound(attackModifiers(scenario, s, sit(glut)))).toEqual([-1, -1]);
    const tg = unitGrants(scenario, s, tyrant);
    expect(tg.chargeRollModifier).toBe(0);
    expect(tg.chargeDiceFewer).toBeUndefined();
    const gg = unitGrants(scenario, s, glut);
    expect(gg.chargeRollModifier).toBe(-2);
    expect(gg.chargeDiceFewer).toBe(1);
  });

  it(`The Crusherguts (${THE_CRUSHERGUTS_ID}): a dice above the target's Health slays a model; no pile-in`, () => {
    const { scenario, engine, fresh, ctxOf, named, foe, gapFor } = setup();
    let checked = false;
    for (let seed = 1; seed <= 8 && !checked; seed++) {
      const s = fresh(seed);
      const tusk = named(s, 'Huskard on Thundertusk');
      const enemy = foe(s, 'Saurus Warriors');
      keepOnly(s, [tusk.id, enemy.id]);
      placeUnit(scenario, s, tusk.id, 30, 20);
      placeUnit(scenario, s, enemy.id, 30, 20 + gapFor(tusk, enemy) + 1);
      s.phase = 'combat';
      // The Huskard's own Freezing Aura (OM6d) is used up, so the window shows The Crusherguts alone.
      s.players[0].usedOncePerTurn = [FREEZING_AURA_ID];
      expect(EXT.startOfCombatOptions!(scenario, s, 0)).toEqual([]);
      s.units[tusk.id]!.charged = true;
      expect(EXT.startOfCombatOptions!(scenario, s, 0)).toEqual([
        expect.objectContaining({ abilityId: THE_CRUSHERGUTS_ID, targets: [enemy.id] }),
      ]);
      const alive = s.units[enemy.id]!.models.filter((m) => m.alive).length;
      const ctx = ctxOf(s);
      EXT.useAbility!(ctx, {
        t: 'ability',
        unit: tusk.id,
        abilityId: THE_CRUSHERGUTS_ID,
        target: enemy.id,
      });
      const roll = ctx.events.find((e) => e.t === 'roll' && e.label === 'The Crusherguts');
      const die = roll && roll.t === 'roll' ? roll.dice[0]! : 0;
      const health = profileOf(scenario, enemy).health;
      expect(EXT.startOfCombatOptions!(scenario, s, 0)).toEqual([]);
      const now = s.units[enemy.id]!.models.filter((m) => m.alive).length;
      if (die <= health) {
        expect(now).toBe(alive);
        expect(pileInPrevented(s, s.units[enemy.id]!)).toBe(false);
        continue;
      }
      expect(now).toBe(alive - 1);
      expect(pileInPrevented(s, s.units[enemy.id]!)).toBe(true);
      // A pile-in of the target must leave every model where it is.
      s.stack.push({ t: 'place', unit: enemy.id, reason: 'pileIn', allowance: 3, dice: [] });
      const unit = s.units[enemy.id]!;
      expect(engine.checkPlacement(s, currentPlacement(unit))).toEqual([]);
      const moved = shiftPlacement(currentPlacement(unit), 0, -0.5);
      expect(engine.checkPlacement(s, moved).map((v) => v.code)).toContain('TOO_FAR');
      checked = true;
    }
    expect(checked).toBe(true);
  });

  it(`A Choice Cut (${A_CHOICE_CUT_ID}): no Run; the first damage point on nearby Ogor Infantry each phase is ignored`, () => {
    const { scenario, fresh, ctxOf, named } = setup();
    const s = fresh();
    const horn = named(s, 'Huskard on Stonehorn');
    const glut = named(s, 'Gluttons');
    const glut2 = named(s, 'Gluttons', 1);
    keepOnly(s, [horn.id, glut.id, glut2.id]);
    placeUnit(scenario, s, horn.id, 30, 30);
    placeUnit(scenario, s, glut.id, 30, 38);
    placeUnit(scenario, s, glut2.id, 30, 60);
    expect(unitGrants(scenario, s, horn).cannotRun).toBe(true);
    const hit = (u: UnitState) =>
      inflictMortalDamage(ctxOf(s), s.units[u.id]!, 2, 'test', { noWard: true, immediate: true });
    hit(glut);
    expect(s.units[glut.id]!.damage).toBe(1);
    hit(glut);
    expect(s.units[glut.id]!.damage).toBe(3);
    hit(glut2);
    expect(s.units[glut2.id]!.damage).toBe(2);
    // A new phase: the first point is ignored again.
    clearExpiredEffects(s, 'phase');
    s.units[glut.id]!.damage = 0;
    hit(glut);
    expect(s.units[glut.id]!.damage).toBe(1);
  });
});

describe('Ogor Mawtribes artefacts of power (OM5)', () => {
  it(`Rusty Grater (${RUSTY_GRATER_ID}): Heal (D3) after Eruption of Fury`, () => {
    const { fresh, ctxOf, named } = setup();
    const s = fresh();
    const tusk = named(s, 'Huskard on Thundertusk');
    const other = named(s, 'Stonehorn Beastriders');
    s.units[tusk.id]!.damage = 4;
    s.units[other.id]!.damage = 4;
    const ctx = ctxOf(s);
    afterEruptionOfFury(ctx, s.units[tusk.id]!);
    afterEruptionOfFury(ctx, s.units[other.id]!);
    const roll = ctx.events.find((e) => e.t === 'roll' && e.label === 'Rusty Grater');
    const healed = roll && roll.t === 'roll' ? roll.dice[0]! : 0;
    expect(healed).toBeGreaterThan(0);
    expect(s.units[tusk.id]!.damage).toBe(4 - healed);
    expect(s.units[other.id]!.damage).toBe(4);
  });

  it(`Key to the Larder (${KEY_TO_THE_LARDER_ID}): picked at deployment; negative hit and wound modifiers ignored for combat attacks`, () => {
    const { scenario, fresh, ctxOf, named, foe, penalise } = setup();
    const s = fresh();
    const butcher = named(s, 'Butcher');
    const eff = (s.effects ?? []).find((e) => e.id === KEY_TO_THE_LARDER_ID)!;
    expect(eff).toMatchObject({ sourceUnit: butcher.id, owner: 0, expires: 'battle' });
    const target = s.units[eff.targetUnit]!;
    expect(profileOf(scenario, target).keywords).toEqual(
      expect.arrayContaining(['OGOR', 'INFANTRY']),
    );
    const enemy = foe(s, 'Saurus Warriors');
    keepOnly(s, [butcher.id, target.id, enemy.id]);
    placeUnit(scenario, s, butcher.id, 30, 30);
    placeUnit(scenario, s, target.id, 30, 38);
    penalise(s, target);
    EXT.afterAction!(ctxOf(s), 0);
    const weapon = profileOf(scenario, target).weapons.find((w) => w.kind === 'melee')!;
    const mods = (mode: 'fight' | 'shoot') =>
      hitWound(attackModifiers(scenario, s, { attacker: target, target: enemy, weapon, mode }));
    expect(mods('fight')).toEqual([]);
    expect(mods('shoot')).toEqual(expect.arrayContaining([-1, -1]));
    placeUnit(scenario, s, target.id, 30, 60);
    EXT.afterAction!(ctxOf(s), 0);
    expect(mods('fight')).toEqual([-1, -1]);
  });

  it(`Trophy Rack (${TROPHY_RACK_ID}): picked at deployment; other Ogor units within 6" get Anti-X (+1 Rend)`, () => {
    const { scenario, fresh, ctxOf, named } = setup();
    const s = fresh();
    const tyrant = named(s, 'Tyrant');
    const glut = named(s, 'Gluttons');
    const eff = (s.effects ?? []).find((e) => e.id === TROPHY_RACK_ID)!;
    expect(eff).toMatchObject({ sourceUnit: tyrant.id, owner: 0, expires: 'battle' });
    expect(['MONSTER', 'WAR MACHINE', 'CAVALRY']).toContain(eff.data?.keyword);
    eff.data = { ...eff.data, keyword: 'MONSTER' };
    keepOnly(s, [tyrant.id, glut.id]);
    placeUnit(scenario, s, tyrant.id, 30, 30);
    placeUnit(scenario, s, glut.id, 30, 33);
    EXT.afterAction!(ctxOf(s), 0);
    const anti = (u: UnitState) =>
      profileOf(scenario, u)
        .weapons.filter((w) => w.kind === 'melee')
        .map((w) => usedWeapon(scenario, s, u, w).abilities.filter((a) => a.t === 'anti'));
    expect(anti(glut)[0]).toEqual([{ t: 'anti', keyword: 'MONSTER', rend: 1 }]);
    expect(
      anti(tyrant)
        .flat()
        .some((a) => a.t === 'anti' && a.keyword === 'MONSTER'),
    ).toBe(false);
    placeUnit(scenario, s, glut.id, 30, 60);
    EXT.afterAction!(ctxOf(s), 0);
    expect(anti(glut)[0]).toEqual([]);
  });

  it(`Carvalox Hide (${CARVALOX_HIDE_ID}): Ward (6+), Ward (4+) against spells, prayers and manifestations`, () => {
    const { scenario, fresh, named } = setup();
    const s = fresh();
    const horn = named(s, 'Huskard on Stonehorn');
    const g = unitGrants(scenario, s, horn);
    expect(g.ward).toBe(6);
    expect(g.magicWard).toBe(4);
    expect(unitGrants(scenario, s, named(s, 'Butcher')).magicWard).toBeUndefined();
  });
});

describe('Ogor Mawtribes monstrous traits (OM5)', () => {
  it(`Mantle of Entrails (${MANTLE_OF_ENTRAILS_ID}): once per battle, the target's commands have no effect on a 3+`, () => {
    const { scenario, engine, fresh, ctxOf, named, foe } = setup();
    const s = fresh();
    const beast = named(s, 'Thundertusk Beastriders');
    const enemy = foe(s, 'Saurus Warriors');
    keepOnly(s, [beast.id, enemy.id]);
    placeUnit(scenario, s, beast.id, 30, 20);
    placeUnit(scenario, s, enemy.id, 30, 30);
    s.phase = 'hero';
    const option = engine
      .unitOptions(s, beast.id)
      .find((o) => o.t === 'ability' && o.abilityId === MANTLE_OF_ENTRAILS_ID);
    expect(option).toMatchObject({ targets: [enemy.id] });
    // Also in the enemy hero phase, once that player has finished it.
    const theirs = editable(s);
    theirs.active = 1;
    expect(EXT.endOfPhaseOptions!(scenario, theirs, 0)).toEqual([
      expect.objectContaining({ abilityId: MANTLE_OF_ENTRAILS_ID, unit: beast.id }),
    ]);
    const r = engine.apply(s, {
      t: 'ability',
      unit: beast.id,
      abilityId: MANTLE_OF_ENTRAILS_ID,
      target: enemy.id,
    });
    expect(effectsOnUnit(r.state, enemy.id)).toEqual([
      expect.objectContaining({ id: MANTLE_OF_ENTRAILS_ID, owner: 0, expires: 'startOfNextTurn' }),
    ]);
    const t = editable(r.state);
    for (let i = 0; i < 6; i++) {
      const ctx = ctxOf(t);
      const negated = commandNegated(ctx, t.units[enemy.id]!);
      const roll = ctx.events.find((e) => e.t === 'roll' && e.label === 'Mantle of Entrails');
      const die = roll && roll.t === 'roll' ? roll.dice[0]! : 0;
      expect(negated).toBe(die >= 3);
      t.rng = ctx.rng.state;
    }
    // Once per battle.
    expect(engine.unitOptions(t, beast.id).some((o) => o.t === 'ability')).toBe(false);
    // It ends at the start of the Ogor player's next turn.
    clearExpiredEffects(t, 'startOfNextTurn', 1);
    expect(effectsOnUnit(t, enemy.id)).toHaveLength(1);
    clearExpiredEffects(t, 'startOfNextTurn', 0);
    expect(effectsOnUnit(t, enemy.id)).toEqual([]);
  });

  it(`Extremely Obstinate (${EXTREMELY_OBSTINATE_ID}): Control 15`, () => {
    const { scenario, fresh, named } = setup();
    const s = fresh();
    expect(controlOf(scenario, s, named(s, 'Huskard on Stonehorn'))).toBe(15);
    expect(controlOf(scenario, s, named(s, 'Stonehorn Beastriders'))).not.toBe(15);
  });

  it(`Horn Toss (${HORN_TOSS_ID}): a 1-model enemy that charged is set up within 1", then D3 mortal on a 2+`, () => {
    const { scenario, engine, fresh, named, foe, gapFor } = setup();
    const s = fresh();
    const horn = named(s, 'Stonehorn Beastriders');
    const enemy = foe(s, 'Skink Starseer');
    keepOnly(s, [horn.id, enemy.id]);
    placeUnit(scenario, s, horn.id, 30, 20);
    placeUnit(scenario, s, enemy.id, 30, 20 + gapFor(horn, enemy) + 1);
    s.phase = 'combat';
    expect(EXT.startOfCombatOptions!(scenario, s, 0)).toEqual([]);
    s.units[enemy.id]!.charged = true;
    expect(EXT.startOfCombatOptions!(scenario, s, 0)).toEqual([
      expect.objectContaining({ abilityId: HORN_TOSS_ID, unit: horn.id, targets: [enemy.id] }),
    ]);
    const r = engine.apply(s, {
      t: 'ability',
      unit: horn.id,
      abilityId: HORN_TOSS_ID,
      target: enemy.id,
    });
    expect(r.state.stack.at(-1)).toMatchObject({
      t: 'place',
      unit: enemy.id,
      reason: 'relocate',
      relocate: { kind: 'lariat', target: horn.id, reach: 1 },
    });
    expect(r.state.stack.at(-2)).toMatchObject({ t: 'packChoice', key: 'ogorHornToss' });
    expect(engine.decision(r.state)).toMatchObject({ kind: 'place', player: 1 });
    // The target's owner sets it up within 1" of the Stonehorn.
    const p = relocatePlacement(engine, r.state, r.state.units[enemy.id]!);
    expect(p).not.toBeNull();
    const placed = engine.apply(r.state, { t: 'place', placement: p! }).state;
    expect(unitsWithin(scenario, placed.units[horn.id]!, placed.units[enemy.id]!, 1)).toBe(true);
    expect(engine.decision(placed)).toMatchObject({ kind: 'packChoice', player: 0 });
    const done = engine.apply(placed, engine.defaultAction(placed));
    const roll = done.events.find((e) => e.t === 'roll' && e.label.startsWith('Horn Toss'));
    const die = roll && roll.t === 'roll' ? roll.dice[0]! : 0;
    expect(die).toBeGreaterThan(0);
    const dealt = done.events.some((e) => e.t === 'damage' && e.source === 'Horn Toss');
    expect(dealt).toBe(die >= 2);
    // Once per turn for the unit.
    const after = editable(done.state);
    after.stack = [];
    expect(EXT.startOfCombatOptions!(scenario, after, 0)).toEqual([]);
  });

  it(`Grumpy Alpha (${GRUMPY_ALPHA_ID}): spend a rage dice; another Ogor Monster moves a dice roll and has charged in combat`, () => {
    const { scenario, engine, fresh, ctxOf, named, foe, gapFor } = setup();
    const s = fresh();
    const tusk = named(s, 'Huskard on Thundertusk');
    const horn = named(s, 'Stonehorn Beastriders');
    const enemy = foe(s, 'Saurus Warriors');
    const enemy2 = foe(s, 'Saurus Guard');
    keepOnly(s, [tusk.id, horn.id, enemy.id, enemy2.id]);
    placeUnit(scenario, s, tusk.id, 30, 20);
    placeUnit(scenario, s, enemy.id, 30, 20 - gapFor(tusk, enemy));
    placeUnit(scenario, s, horn.id, 30, 29);
    // Just out of combat with the Stonehorn: any move toward it ends in combat.
    let y = 29 + gapFor(horn, enemy2);
    do {
      placeUnit(scenario, s, enemy2.id, 30, y);
      y += 0.25;
    } while (unitsWithin(scenario, s.units[horn.id]!, s.units[enemy2.id]!, 3));
    expect(inCombat(scenario, s, s.units[tusk.id]!)).toBe(true);
    expect(inCombat(scenario, s, s.units[horn.id]!)).toBe(false);
    s.phase = 'charge';
    s.active = 1;
    s.players[0].furyLevel = 3;
    s.players[1].furyLevel = 1;
    expect(EXT.endOfPhaseOptions!(scenario, s, 0)).toEqual([]);
    s.players[0].rageDice = 1;
    expect(EXT.endOfPhaseOptions!(scenario, s, 0)).toEqual([
      expect.objectContaining({ abilityId: GRUMPY_ALPHA_ID, unit: tusk.id, targets: [horn.id] }),
    ]);
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, {
      t: 'ability',
      unit: tusk.id,
      abilityId: GRUMPY_ALPHA_ID,
      target: horn.id,
    });
    s.rng = ctx.rng.state;
    expect(s.players[0].rageDice).toBe(0);
    expect(s.players[1].furyLevel).toBe(2);
    const roll = ctx.events.find((e) => e.t === 'roll' && e.label === 'Grumpy Alpha');
    const die = roll && roll.t === 'roll' ? roll.dice[0]! : 0;
    expect(s.stack.at(-1)).toMatchObject({
      t: 'place',
      unit: horn.id,
      reason: 'normal',
      allowance: die,
      throughCombat: true,
    });
    const move = OGOR_MAWTRIBES_NPC.chooseAction(engine, s, 0);
    expect(move?.t).toBe('place');
    const after = engine.apply(s, move!).state;
    expect(inCombat(scenario, after, after.units[horn.id]!)).toBe(true);
    expect(after.units[horn.id]!.charged).toBe(true);
    expect((after.players[0].ext![OGOR_PACK_ID] as { alpha?: string }).alpha).toBeUndefined();
  });
});

describe('Ogor Mawtribes NPC (OM5)', () => {
  it('uses The Crusherguts on the lowest Health and Mantle of Entrails on the costliest enemy', () => {
    const { scenario, engine, fresh, named, foe, gapFor } = setup();
    const s = fresh();
    const tusk = named(s, 'Huskard on Thundertusk');
    const beast = named(s, 'Thundertusk Beastriders');
    const warriors = foe(s, 'Saurus Warriors');
    const krox = foe(s, 'Kroxigor');
    keepOnly(s, [tusk.id, beast.id, warriors.id, krox.id]);
    placeUnit(scenario, s, tusk.id, 30, 20);
    placeUnit(scenario, s, warriors.id, 30, 20 + gapFor(tusk, warriors));
    placeUnit(scenario, s, krox.id, 30 + gapFor(tusk, krox), 20);
    placeUnit(scenario, s, beast.id, 60, 20);
    s.phase = 'combat';
    s.units[tusk.id]!.charged = true;
    s.stack = [
      {
        t: 'reaction',
        player: 0,
        options: EXT.startOfCombatOptions!(scenario, s, 0),
        trigger: 'start:combat',
        window: true,
      },
    ];
    const lowest = [warriors, krox].sort(
      (a, b) => profileOf(scenario, a).health - profileOf(scenario, b).health,
    )[0]!;
    expect(OGOR_MAWTRIBES_NPC.chooseAction(engine, s, 0)).toEqual({
      t: 'ability',
      unit: tusk.id,
      abilityId: THE_CRUSHERGUTS_ID,
      target: lowest.id,
    });
    const h = editable(s);
    h.stack = [];
    h.phase = 'hero';
    placeUnit(scenario, h, beast.id, 30, 32);
    const costliest = [warriors, krox].sort(
      (a, b) => profileOf(scenario, b).points - profileOf(scenario, a).points,
    )[0]!;
    expect(OGOR_MAWTRIBES_NPC.chooseAction(engine, h, 0)).toEqual({
      t: 'ability',
      unit: beast.id,
      abilityId: MANTLE_OF_ENTRAILS_ID,
      target: costliest.id,
    });
  });

  it('keeps Smash and Grab until no unit can still charge', () => {
    const { scenario, engine, fresh, ctxOf, named, foe, gapFor } = setup('Vanguard of the Mawpath');
    const s = fresh();
    const glut = named(s, 'Gluttons');
    const glut2 = named(s, 'Gluttons', 1);
    const enemy = foe(s, 'Saurus Warriors');
    keepOnly(s, [glut.id, glut2.id, enemy.id]);
    placeUnit(scenario, s, glut.id, 30, 20);
    placeUnit(scenario, s, enemy.id, 30, 20 + gapFor(glut, enemy) + 1);
    placeUnit(scenario, s, glut2.id, 30, 32);
    s.phase = 'charge';
    s.units[glut.id]!.charged = true;
    EXT.afterAction!(
      ctxOf(s, [{ t: 'chargeRoll', unit: glut.id, dice: [5, 4], success: true } as GameEvent]),
      0,
    );
    s.players[0].usedOncePerTurn = [BULL_CHARGE_ID];
    expect(engine.unitOptions(s, glut2.id).some((o) => o.t === 'charge')).toBe(true);
    expect(OGOR_MAWTRIBES_NPC.chooseAction(engine, s, 0)).toBeNull();
    s.units[glut2.id]!.chargeDeclared = true;
    s.units[glut2.id]!.charged = true;
    expect(OGOR_MAWTRIBES_NPC.chooseAction(engine, s, 0)).toEqual({
      t: 'ability',
      unit: glut.id,
      abilityId: SMASH_AND_GRAB_ID,
    });
  });
});
