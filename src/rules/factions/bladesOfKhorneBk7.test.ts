/** Blades of Khorne prayer lores (BK7): Proclamations of Murder and Blood Blessings of Khorne. */
import { describe, expect, it } from 'vitest';
import { LORES } from '../../data/catalog.js';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import {
  abilityWeapon,
  addEffect,
  effectsOnUnit,
  getAbility,
  slainRetaliationDice,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { magicOptionsForUnit } from '../../engine/abilities/magic.js';
import { weaponMods } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { inflictMortalDamage } from '../../engine/damage.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { aliveCount, profileOf, unitDistance } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, UnitId } from '../../engine/types.js';
import {
  apoplexyUses,
  BLADES_OF_KHORNE_EXTENSION as EXT,
  BLADES_OF_KHORNE_NPC,
  BLOOD_BOIL_ID,
  BLOOD_DRENCHED_ID,
  FETTERS_OF_BLOOD_ID,
  FINAL_ACT_ID,
  GIFT_OF_APOPLEXY_ID,
  KHORNE_PACK_ID,
  STOKE_THE_FLAMES_ID,
  UNCONTROLLABLE_RAGE_ID,
} from './bladesOfKhorne.js';

const PROCLAMATIONS = [STOKE_THE_FLAMES_ID, GIFT_OF_APOPLEXY_ID, FETTERS_OF_BLOOD_ID];
const BLESSINGS = [BLOOD_BOIL_ID, UNCONTROLLABLE_RAGE_ID, FINAL_ACT_ID];

/** A Priest and three units, with `lore` (the test list need not be legal). */
const list = (lore: string): ArmyList => ({
  id: 'bk7-test',
  title: 'BK7 test',
  faction: 'blades-of-khorne',
  formation: 'Murderhost',
  prayerLore: lore,
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Slaughterpriest', regiment: 0, general: true },
    { name: 'Blood Warriors', regiment: 0 },
    { name: 'Bloodletters', regiment: 0 },
    { name: 'Bloodreavers', regiment: 0 },
  ],
});

const PRIEST = '0:0';
const WARRIORS = '0:1';
const LETTERS = '0:2';
const REAVERS = '0:3';
const DURTHU = '1:2';
const WARSONG = '1:5';
const DRYADS = '1:6';

const scenario = createScenario([list('Proclamations of Murder'), SYLVANETH_LORDS_OF_THE_CLAN]);
const blessings = createScenario([list('Blood Blessings of Khorne'), SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

/** Your hero phase with only `ids` on the battlefield. */
function fresh(ids: UnitId[], seed = 1): GameState {
  const s = editable(startGame(engine, seed));
  keepOnly(s, ids);
  s.stack = [];
  s.active = 0;
  s.turnIndex = 0;
  s.phase = 'hero';
  for (const p of s.players) {
    p.rageDice = 0;
    p.cp = 4;
    if (p.ext?.[KHORNE_PACK_ID]) p.ext[KHORNE_PACK_ID] = { tithe: 0 };
  }
  s.effects = [];
  return s;
}

const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
  scenario,
  s,
  events,
  rng: new RngCursor(s.rng),
});

/** Runs the prayer's effect, as if chanted by the Priest with `roll`. */
function resolve(s: GameState, id: string, target: UnitId, roll: number, second?: UnitId): Ctx {
  const ctx = ctxOf(s);
  getAbility(id)!.resolve!({
    ctx,
    unit: s.units[PRIEST]!,
    target: s.units[target]!,
    roll,
    ...(second ? { secondTarget: s.units[second]! } : {}),
  });
  return ctx;
}

/** Sets `b` up `gap` inches or a little less from `a`, along the x axis. */
function placeNear(s: GameState, a: UnitId, b: UnitId, gap: number, x = 20, y = 22): void {
  placeUnit(scenario, s, a, x, y);
  for (let dx = 30; dx > 0; dx -= 0.1) {
    placeUnit(scenario, s, b, x + dx, y);
    if (unitDistance(scenario, s.units[a]!, s.units[b]!) <= gap) return;
  }
}

describe('Blades of Khorne prayer lores (BK7)', () => {
  it('registers each prayer with its BSData id, name, chanting value and keywords', () => {
    for (const [name, ids] of [
      ['Proclamations of Murder', PROCLAMATIONS],
      ['Blood Blessings of Khorne', BLESSINGS],
    ] as const) {
      const abilities = LORES.find((l) => l.name === name)!.abilities;
      for (const id of ids) {
        const data = abilities.find((a) => a.id === id)!;
        const def = getAbility(id)!;
        expect(def.bsdata).toBe(true);
        expect(def.kind).toBe('prayer');
        expect(def.name).toBe(data.name);
        expect(String(def.chantingValue)).toBe(data.chantingValue);
        expect(def.unlimited === true).toBe(data.keywords.includes('UNLIMITED'));
      }
    }
  });

  it("offers the army's prayer lore to its Priest", () => {
    const ids = [PRIEST, WARRIORS, DRYADS];
    const offered = (sc: typeof scenario) => {
      const s = editable(startGame(createEngine(sc), 1));
      keepOnly(s, ids);
      s.stack = [];
      s.active = 0;
      s.phase = 'hero';
      placeUnit(sc, s, PRIEST, 20, 20);
      placeUnit(sc, s, WARRIORS, 26, 20);
      placeUnit(sc, s, DRYADS, 20, 34);
      return magicOptionsForUnit(sc, s, s.units[PRIEST]!).flatMap((o) =>
        o.t === 'ability' ? [o.abilityId] : [],
      );
    };
    expect(offered(scenario)).toEqual(expect.arrayContaining(PROCLAMATIONS));
    expect(offered(scenario)).not.toContain(BLOOD_BOIL_ID);
    expect(offered(blessings)).toEqual(expect.arrayContaining(BLESSINGS));
    expect(offered(blessings)).not.toContain(STOKE_THE_FLAMES_ID);
  });

  it('Stoke the Flames: no Fight Through the Pain in combat with the target; rage dice if it is destroyed (I463)', () => {
    const s = fresh([PRIEST, WARRIORS, DRYADS, DURTHU]);
    placeUnit(scenario, s, PRIEST, 10, 10);
    placeNear(s, WARRIORS, DRYADS, 1);
    placeUnit(scenario, s, DURTHU, 50, 40);
    resolve(s, STOKE_THE_FLAMES_ID, WARRIORS, 6);
    const grants = (id: UnitId) => unitGrants(scenario, s, s.units[id]!).noFightThroughThePain;
    expect(grants(DRYADS)).toBe(true);
    expect(grants(DURTHU)).toBeUndefined();
    expect(grants(WARRIORS)).toBeUndefined();
    // The Dryads' owner has rage dice but is not asked: the damage is allocated at once.
    s.players[1].rageDice = 2;
    const ctx = ctxOf(s);
    inflictMortalDamage(ctx, s.units[DRYADS]!, 1, 'test');
    expect(s.pendingMortal ?? []).toEqual([]);
    expect(aliveCount(s.units[DRYADS]!)).toBe(
      profileOf(scenario, s.units[DRYADS]!).models.length - 1,
    );
    // The target is destroyed: 2 rage dice on a chanting roll of 6+, once.
    s.units[WARRIORS]!.status = 'destroyed';
    EXT.afterAction!(ctx, 0);
    expect(s.players[0].rageDice).toBe(2);
    EXT.afterAction!(ctx, 0);
    expect(s.players[0].rageDice).toBe(2);
    expect(effectsOnUnit(s, WARRIORS)).toEqual([]);
    // Below 6: 1 rage dice.
    const t = fresh([PRIEST, LETTERS]);
    resolve(t, STOKE_THE_FLAMES_ID, LETTERS, 3);
    t.units[LETTERS]!.status = 'destroyed';
    EXT.afterAction!(ctxOf(t), 0);
    expect(t.players[0].rageDice).toBe(1);
  });

  it('Gift of Apoplexy: D3 mortal damage after each ability the target uses that is not a Move or Fight ability, 3 on 8+ (I464)', () => {
    const shoot = (unit: UnitId, mode: 'shoot' | 'fight'): GameEvent => ({
      t: 'attacks',
      attacker: unit,
      target: PRIEST,
      weapon: 'x',
      mode,
      attacks: 1,
      hits: 0,
      crits: 0,
      wounds: 0,
      unsaved: 0,
      mortal: 0,
      damage: 0,
      warded: 0,
      dice: { hit: [], wound: [], save: [], ward: [] },
    });
    const command = (c: 'rally' | 'redeploy' | 'powerThrough'): GameEvent => ({
      t: 'command',
      player: 1,
      command: c,
      unit: WARSONG,
    });
    // Two shooting attack sequences are one Shoot ability; a fight and moves do not count.
    expect(apoplexyUses([shoot(WARSONG, 'shoot'), shoot(WARSONG, 'shoot')], WARSONG)).toBe(1);
    expect(apoplexyUses([shoot(WARSONG, 'fight')], WARSONG)).toBe(0);
    expect(apoplexyUses([command('redeploy'), command('powerThrough')], WARSONG)).toBe(0);
    expect(apoplexyUses([command('rally'), shoot(DRYADS, 'shoot')], WARSONG)).toBe(1);

    const s = fresh([PRIEST, WARSONG, DRYADS]);
    resolve(s, GIFT_OF_APOPLEXY_ID, WARSONG, 9);
    const cast: GameEvent = {
      t: 'cast',
      unit: WARSONG,
      ability: 'x',
      dice: [3, 4],
      total: 7,
      targetValue: 6,
      success: true,
      miscast: false,
    };
    EXT.afterAction!(ctxOf(s, [cast]), 0);
    expect(s.units[WARSONG]!.damage).toBe(3);
    // A unit that is not a target takes nothing.
    EXT.afterAction!(ctxOf(s, [{ ...cast, unit: DRYADS }]), 0);
    expect(s.units[DRYADS]!.damage).toBe(0);
    // Below 8: a D3.
    const t = fresh([PRIEST, WARSONG]);
    resolve(t, GIFT_OF_APOPLEXY_ID, WARSONG, 4);
    const events: GameEvent[] = [cast];
    EXT.afterAction!(ctxOf(t, events), 0);
    const d3 = events.find((e) => e.t === 'roll' && e.label.startsWith('Gift of Apoplexy'));
    expect(d3?.t === 'roll' ? d3.dice[0] : 0).toBe(t.units[WARSONG]!.damage);
  });

  it('Fetters of Blood: no Run or Retreat and no set-up elsewhere; a second target on 8+ (I465)', () => {
    const s = fresh([PRIEST, DRYADS, DURTHU]);
    resolve(s, FETTERS_OF_BLOOD_ID, DRYADS, 7, DURTHU);
    const grants = unitGrants(scenario, s, s.units[DRYADS]!);
    expect(grants.cannotRun).toBe(true);
    expect(grants.cannotRetreat).toBe(true);
    expect(grants.cannotBeSetUpElsewhere).toBe(true);
    expect(effectsOnUnit(s, DURTHU)).toEqual([]);
    resolve(s, FETTERS_OF_BLOOD_ID, DRYADS, 8, DURTHU);
    expect(unitGrants(scenario, s, s.units[DURTHU]!).cannotRun).toBe(true);
    // A set-up elsewhere waiting for a fettered unit is dropped.
    s.stack.push({
      t: 'place',
      unit: DRYADS,
      reason: 'relocate',
      allowance: 0,
      dice: [],
      relocate: { kind: 'shadowcreep' },
    });
    EXT.afterAction!(ctxOf(s), 0);
    expect(s.stack).toEqual([]);
  });

  it('Blood Boil: a dice per model, 5+ is 1 mortal damage; -1 to the target wound rolls on 8+', () => {
    const s = fresh([PRIEST, WARRIORS, DRYADS]);
    const models = aliveCount(s.units[DRYADS]!);
    const ctx = resolve(s, BLOOD_BOIL_ID, DRYADS, 8);
    const roll = ctx.events.find((e) => e.t === 'roll' && e.label === 'Blood Boil');
    const dice = roll?.t === 'roll' ? roll.dice : [];
    expect(dice).toHaveLength(models);
    const hits = dice.filter((d) => d >= 5).length;
    expect(models - aliveCount(s.units[DRYADS]!)).toBe(hits);
    const dryads = s.units[DRYADS]!;
    const claws = profileOf(scenario, dryads).weapons[0]!;
    const warriors = s.units[WARRIORS]!;
    expect(weaponMods(scenario, s, dryads, warriors, claws, 'fight').wound).toBe(-1);
    const t = fresh([PRIEST, WARRIORS, DRYADS]);
    resolve(t, BLOOD_BOIL_ID, DRYADS, 7);
    expect(effectsOnUnit(t, DRYADS)).toEqual([]);
  });

  it('Uncontrollable Rage: Blood-drenched until your next turn, without Wild-eyed Brutality on 8+ (I466)', () => {
    const s = fresh([PRIEST, LETTERS, WARRIORS]);
    const letters = s.units[LETTERS]!;
    const blade = profileOf(scenario, letters).weapons[0]!;
    resolve(s, UNCONTROLLABLE_RAGE_ID, LETTERS, 4);
    expect(unitGrants(scenario, s, letters).ignorePositiveSaveModifiers).toBe(true);
    expect(abilityWeapon(scenario, s, letters, blade).rend).toBe(blade.rend + 1);
    // Twice, or with Blood-drenched, it does not stack.
    resolve(s, UNCONTROLLABLE_RAGE_ID, LETTERS, 5);
    addEffect(s, {
      id: BLOOD_DRENCHED_ID,
      name: 'Blood-drenched',
      sourceUnit: LETTERS,
      targetUnit: LETTERS,
      owner: 0,
      expires: 'battle',
    });
    expect(abilityWeapon(scenario, s, letters, blade).rend).toBe(blade.rend + 1);
    // 8+: Wild-eyed Brutality is ignored, even from Blood-drenched.
    resolve(s, UNCONTROLLABLE_RAGE_ID, LETTERS, 8);
    expect(unitGrants(scenario, s, letters).ignorePositiveSaveModifiers).toBeUndefined();
    expect(abilityWeapon(scenario, s, letters, blade).rend).toBe(blade.rend + 1);
    // A Bloodbound unit: Crit (Mortal) on its Blood-hungry weapons.
    resolve(s, UNCONTROLLABLE_RAGE_ID, WARRIORS, 4);
    const warriors = s.units[WARRIORS]!;
    const goreblade = profileOf(scenario, warriors).weapons[0]!;
    expect(
      abilityWeapon(scenario, s, warriors, goreblade).abilities.some((a) => a.t === 'critMortal'),
    ).toBe(true);
  });

  it('Final Act of Violence: a dice per model slain in combat, 2 on 8+; several do not stack (I467)', () => {
    const s = fresh([PRIEST, REAVERS, DRYADS]);
    const reavers = s.units[REAVERS]!;
    resolve(s, FINAL_ACT_ID, REAVERS, 4);
    expect(slainRetaliationDice(scenario, s, reavers)).toEqual([
      { dice: 1, source: 'Final Act of Violence' },
    ]);
    resolve(s, FINAL_ACT_ID, REAVERS, 8);
    expect(slainRetaliationDice(scenario, s, reavers)).toEqual([
      { dice: 2, source: 'Final Act of Violence' },
    ]);
    expect(slainRetaliationDice(scenario, s, s.units[DRYADS]!)).toEqual([]);
  });

  it('the Priest chants them through the engine', () => {
    const chant = (seed: number): GameState => {
      const s = fresh([PRIEST, WARRIORS, DRYADS], seed);
      placeUnit(scenario, s, PRIEST, 20, 20);
      placeUnit(scenario, s, WARRIORS, 26, 20);
      placeUnit(scenario, s, DRYADS, 20, 34);
      s.units[PRIEST]!.ritualPoints = 10;
      const r = engine.apply(s, {
        t: 'ability',
        unit: PRIEST,
        abilityId: FETTERS_OF_BLOOD_ID,
        target: DRYADS,
      }).state;
      const top = r.stack[r.stack.length - 1];
      return top?.t === 'prayer' ? engine.apply(r, { t: 'choose', value: 'use' }).state : r;
    };
    const answered = [1, 2, 3, 4, 5, 6]
      .map(chant)
      .find((r) => r.units[PRIEST]!.ritualPoints === 0)!;
    expect(effectsOnUnit(answered, DRYADS).map((e) => e.id)).toEqual([FETTERS_OF_BLOOD_ID]);
  });

  it('the NPC fetters an enemy unit in combat, else gives Gift of Apoplexy to a Wizard', () => {
    const s = fresh([PRIEST, WARRIORS, DRYADS, WARSONG]);
    placeUnit(scenario, s, PRIEST, 14, 22);
    placeNear(s, WARRIORS, DRYADS, 1);
    placeUnit(scenario, s, WARSONG, 30, 34);
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0)).toEqual({
      t: 'ability',
      unit: PRIEST,
      abilityId: FETTERS_OF_BLOOD_ID,
      target: DRYADS,
    });
    resolve(s, FETTERS_OF_BLOOD_ID, DRYADS, 4);
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0)).toEqual({
      t: 'ability',
      unit: PRIEST,
      abilityId: GIFT_OF_APOPLEXY_ID,
      target: WARSONG,
    });
  });
});
