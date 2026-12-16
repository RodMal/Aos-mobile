import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import { addEffect, getAbility, pileInTarget, unitGrants } from '../../engine/abilities/effects.js';
import { usedWeapon } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { profileOf, unitDistance } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, UnitId } from '../../engine/types.js';
import { attackModifiers } from '../core/modifiers.js';
import {
  BECKON_THE_HUNT_ID,
  BLADES_OF_KHORNE_EXTENSION as EXT,
  BLADES_OF_KHORNE_NPC,
  BLOOD_DRENCHED_ID,
  CEASELESS_VIOLENCE_ID,
  COMMANDER_OF_TYRANTS_ID,
  ENSNARING_LASH_ID,
  FURY_BATTLE_DAMAGED_ID,
  INESCAPABLE_WRATH_ID,
  KHORNE_PACK_ID,
  OUTRAGEOUS_CARNAGE_ID,
  RAGE_BATTLE_DAMAGED_ID,
  raging,
  ROAR_OF_TOTAL_RAGE_ID,
  SHATTERING_CHARGE_ID,
  SKARBRANDS_RAGE_ID,
  VENGEANCE_OF_KHORNE_ID,
  WRATH_BATTLE_DAMAGED_ID,
  WRATHFUL_DOMINANCE_ID,
} from './bladesOfKhorne.js';

/** Every Bloodthirster on one list (the test list need not be legal; the sims' lists are). */
const LIST: ArmyList = {
  id: 'bk6d-test',
  title: 'BK6d test',
  faction: 'blades-of-khorne',
  formation: 'Murderhost',
  prayerLore: 'Blood Blessings of Khorne',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Wrath of Khorne Bloodthirster', regiment: 0, general: true },
    { name: 'Bloodletters', regiment: 0 },
    { name: 'Bloodthirster of Unfettered Fury', regiment: 1 },
    { name: 'Flesh Hounds', regiment: 1 },
    { name: 'Bloodthirster of Insensate Rage', regiment: 2 },
    { name: 'Skarbrand', regiment: 3 },
  ],
};

const WRATH = '0:0';
const LETTERS = '0:1';
const FURY = '0:2';
const HOUNDS = '0:3';
const INSENSATE = '0:4';
const SKARBRAND = '0:5';
const ALARIELLE = '1:0';
const DURTHU = '1:2';
const DRYADS = '1:6';

const scenario = createScenario([LIST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

/** `player`'s `phase` with only `ids` on the battlefield (and nothing waiting). */
function fresh(ids: UnitId[], phase: GameState['phase'] = 'hero', seed = 1): GameState {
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
}

const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
  scenario,
  s,
  events,
  rng: new RngCursor(s.rng),
});

/** Sets `b` up `gap` inches or a little less from `a`, along the x axis. */
function placeNear(s: GameState, a: UnitId, b: UnitId, gap: number, x = 20, y = 22): void {
  placeUnit(scenario, s, a, x, y);
  for (let dx = 30; dx > 0; dx -= 0.1) {
    placeUnit(scenario, s, b, x + dx, y);
    if (unitDistance(scenario, s.units[a]!, s.units[b]!) <= gap) return;
  }
}

const rollOf = (events: GameEvent[], prefix: string): number[] => {
  const e = events.find((x) => x.t === 'roll' && x.label.startsWith(prefix));
  return e?.t === 'roll' ? [...e.dice] : [];
};

/** The mortal damage `source` dealt to `unit` (none of the targets here has a ward). */
const dealt = (events: GameEvent[], unit: UnitId, source: string): number =>
  events.reduce(
    (n, e) => (e.t === 'damage' && e.unit === unit && e.source === source ? n + e.amount : n),
    0,
  );

const weaponNamed = (id: UnitId, name: string) =>
  profileOf(scenario, { ...startGame(engine, 1).units[id]! }).weapons.find((w) => w.name === name)!;

const sourcesOf = (s: GameState, attacker: UnitId, target: UnitId) =>
  attackModifiers(scenario, s, {
    attacker: s.units[attacker]!,
    target: s.units[target]!,
    weapon: profileOf(scenario, s.units[attacker]!).weapons.find((w) => w.kind === 'melee')!,
    mode: 'fight',
  }).map((m) => `${m.stat}:${m.source}`);

/** The NPC's answer to the start-of-combat window. */
function npcIn(s: GameState) {
  const options = EXT.startOfCombatOptions!(scenario, s, 0);
  const w = editable(s);
  w.stack = [{ t: 'reaction', player: 0, options, trigger: 'start:combat', window: true }];
  return BLADES_OF_KHORNE_NPC.chooseAction(engine, w, 0);
}

const main = (s: GameState) => ({ kind: 'main' as const, player: s.active, phase: s.phase });

const windowOption = (s: GameState, abilityId: string) =>
  EXT.startOfCombatOptions!(scenario, s, 0).find((o) => o.abilityId === abilityId);

/** A fight attacks event of `attacker` against `target` with `crits` critical hits. */
const fightEvent = (attacker: UnitId, target: UnitId, crits: number): GameEvent => ({
  t: 'attacks',
  attacker,
  target,
  weapon: 'Great Axe of Khorne',
  mode: 'fight',
  attacks: 5,
  hits: 4,
  crits,
  wounds: 3,
  unsaved: 2,
  mortal: 0,
  damage: 10,
  warded: 0,
  dice: { hit: [], wound: [], save: [], ward: [] },
});

describe('Blades of Khorne Bloodthirsters (BK6d)', () => {
  it('registers each ability with its BSData id and name', () => {
    const names = new Map<string, string>();
    for (const ws of FACTIONS['blades-of-khorne']!.warscrolls) {
      for (const a of ws.abilities) names.set(a.id, a.name);
    }
    const ids = [
      WRATH_BATTLE_DAMAGED_ID,
      VENGEANCE_OF_KHORNE_ID,
      COMMANDER_OF_TYRANTS_ID,
      WRATHFUL_DOMINANCE_ID,
      FURY_BATTLE_DAMAGED_ID,
      ENSNARING_LASH_ID,
      BECKON_THE_HUNT_ID,
      RAGE_BATTLE_DAMAGED_ID,
      SHATTERING_CHARGE_ID,
      OUTRAGEOUS_CARNAGE_ID,
      SKARBRANDS_RAGE_ID,
      ROAR_OF_TOTAL_RAGE_ID,
      INESCAPABLE_WRATH_ID,
    ];
    expect(new Set(ids).size).toBe(13);
    for (const id of ids) {
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });

  it.each([
    [WRATH_BATTLE_DAMAGED_ID, WRATH, 'Mighty Axe of Khorne and Bloodflail', 4],
    [FURY_BATTLE_DAMAGED_ID, FURY, 'Mighty Axe of Khorne', 4],
    [RAGE_BATTLE_DAMAGED_ID, INSENSATE, 'Great Axe of Khorne', 3],
  ])('Battle Damaged (%s, %s): %s has %i attacks from 10 damage points', (_id, id, name, n) => {
    const s = fresh([id as UnitId]);
    const u = s.units[id as UnitId]!;
    const weapon = weaponNamed(id as UnitId, name as string);
    u.damage = 9;
    expect(usedWeapon(scenario, s, u, weapon).attacks).toEqual(weapon.attacks);
    u.damage = 10;
    expect(usedWeapon(scenario, s, u, weapon).attacks).toEqual({ n: 0, sides: 0, plus: n });
  });

  it('Vengeance of Khorne: 8 dice, 1 mortal damage on an enemy Hero in combat for each 4+, once per turn (I437)', () => {
    const s = fresh([WRATH, DURTHU, DRYADS], 'combat');
    placeNear(s, WRATH, DURTHU, 0.5);
    placeNear(s, WRATH, DRYADS, 0.5, 20, 22);
    placeNear(s, WRATH, DURTHU, 0.5);
    const option = windowOption(s, VENGEANCE_OF_KHORNE_ID);
    // Heroes only: not the Dryads.
    expect(option?.targets).toEqual([DURTHU]);
    expect(npcIn(s)).toMatchObject({ abilityId: VENGEANCE_OF_KHORNE_ID, target: DURTHU });
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, {
      t: 'ability',
      unit: WRATH,
      abilityId: VENGEANCE_OF_KHORNE_ID,
      target: DURTHU,
    });
    const dice = rollOf(ctx.events, 'Vengeance of Khorne');
    expect(dice).toHaveLength(8);
    expect(dealt(ctx.events, DURTHU, 'Vengeance of Khorne')).toBe(
      dice.filter((d) => d >= 4).length,
    );
    expect(windowOption(s, VENGEANCE_OF_KHORNE_ID)).toBeUndefined();
    // A RAMPAGE ability: the Bloodthirster has used its one for the turn.
    expect(s.units[WRATH]!.abilitiesUsed).toContain(VENGEANCE_OF_KHORNE_ID);
  });

  it('Commander of Tyrants: +1 Attacks to the melee weapons of another non-Unique Daemon for the turn (I438)', () => {
    const s = fresh([WRATH, LETTERS, SKARBRAND, DRYADS], 'combat');
    placeNear(s, LETTERS, DRYADS, 0.5);
    placeUnit(scenario, s, WRATH, 20, 34);
    placeUnit(scenario, s, SKARBRAND, 34, 34);
    const option = windowOption(s, COMMANDER_OF_TYRANTS_ID);
    // Not the Bloodthirster itself, nor Skarbrand (Unique).
    expect(option?.targets).toEqual([LETTERS]);
    // The NPC picks a unit in combat that has not fought (Ceaseless Violence used already).
    s.players[0].usedOncePerTurn = [CEASELESS_VIOLENCE_ID];
    expect(npcIn(s)).toMatchObject({ abilityId: COMMANDER_OF_TYRANTS_ID, target: LETTERS });
    s.units[LETTERS]!.fought = true;
    expect(npcIn(s)).toBeNull();
    s.units[LETTERS]!.fought = false;
    const letters = s.units[LETTERS]!;
    const blade = profileOf(scenario, letters).weapons.find((w) => w.kind === 'melee')!;
    const before = usedWeapon(scenario, s, letters, blade).attacks;
    EXT.useAbility!(ctxOf(s), {
      t: 'ability',
      unit: WRATH,
      abilityId: COMMANDER_OF_TYRANTS_ID,
      target: LETTERS,
    });
    expect(usedWeapon(scenario, s, letters, blade).attacks).toEqual({
      ...before,
      plus: before.plus + 1,
    });
    expect(windowOption(s, COMMANDER_OF_TYRANTS_ID)).toBeUndefined();
    expect(s.effects?.find((e) => e.targetUnit === LETTERS)?.expires).toBe('turn');
  });

  it('Wrathful Dominance: +1 to hit for its attacks against enemy Heroes', () => {
    const s = fresh([WRATH, DURTHU, DRYADS], 'combat');
    expect(sourcesOf(s, WRATH, DURTHU)).toContain('hit:Wrathful Dominance');
    expect(sourcesOf(s, WRATH, DRYADS)).not.toContain('hit:Wrathful Dominance');
  });

  it('Ensnaring Lash: an enemy Monster in combat piles in toward the Bloodthirster, -1 to hit and wound against it (I440)', () => {
    const s = fresh([FURY, HOUNDS, DURTHU, DRYADS], 'combat');
    placeNear(s, FURY, DURTHU, 0.5);
    placeUnit(scenario, s, DRYADS, 60, 40);
    placeUnit(scenario, s, HOUNDS, 40, 22);
    const option = windowOption(s, ENSNARING_LASH_ID);
    expect(option?.targets).toEqual([DURTHU]);
    // The NPC lashes the Monster worth the most points.
    expect(npcIn(s)).toMatchObject({ abilityId: ENSNARING_LASH_ID, target: DURTHU });
    EXT.useAbility!(ctxOf(s), {
      t: 'ability',
      unit: FURY,
      abilityId: ENSNARING_LASH_ID,
      target: DURTHU,
    });
    expect(pileInTarget(scenario, s, s.units[DURTHU]!)).toBe(FURY);
    expect(sourcesOf(s, DURTHU, FURY)).toEqual(
      expect.arrayContaining(['hit:Ensnaring Lash', 'wound:Ensnaring Lash']),
    );
    expect(sourcesOf(s, DURTHU, HOUNDS)).not.toContain('hit:Ensnaring Lash');
    expect(s.effects?.find((e) => e.targetUnit === DURTHU)?.expires).toBe('phase');
    expect(s.units[FURY]!.abilitiesUsed).toContain(ENSNARING_LASH_ID);
    expect(windowOption(s, ENSNARING_LASH_ID)).toBeUndefined();
  });

  it('Beckon the Hunt: a non-Unique Daemon rolls 3 charge dice and the lowest is discarded (I441)', () => {
    const s = fresh([FURY, HOUNDS, SKARBRAND, DRYADS], 'movement');
    placeUnit(scenario, s, HOUNDS, 20, 22);
    placeUnit(scenario, s, DRYADS, 30, 22);
    placeUnit(scenario, s, FURY, 20, 40);
    placeUnit(scenario, s, SKARBRAND, 40, 40);
    const option = EXT.unitOptions!(scenario, s, s.units[FURY]!, main(s)).find(
      (o) => o.t === 'ability' && o.abilityId === BECKON_THE_HUNT_ID,
    );
    expect(option).toMatchObject({ targets: [FURY, HOUNDS] });
    // The NPC beckons the unit nearest an enemy, not in combat.
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0)).toEqual({
      t: 'ability',
      unit: FURY,
      abilityId: BECKON_THE_HUNT_ID,
      target: HOUNDS,
    });
    EXT.useAbility!(ctxOf(s), {
      t: 'ability',
      unit: FURY,
      abilityId: BECKON_THE_HUNT_ID,
      target: HOUNDS,
    });
    expect(unitGrants(scenario, s, s.units[HOUNDS]!).chargeDiscardDie).toBe('Beckon the Hunt');
    expect(EXT.unitOptions!(scenario, s, s.units[FURY]!, main(s))).toEqual([]);
    s.phase = 'charge';
    for (let rng = 1; rng < 50; rng++) {
      const r = engine.apply({ ...s, rng }, { t: 'charge', unit: HOUNDS });
      const third = rollOf(r.events, 'Beckon the Hunt');
      expect(third).toHaveLength(1);
      const charge = r.events.find((e) => e.t === 'chargeRoll');
      if (charge?.t !== 'chargeRoll' || !charge.success) continue;
      const all = [...charge.dice, third[0]!].sort((a, b) => b - a);
      const frame = r.state.stack.find((f) => f.t === 'place' && f.reason === 'charge');
      expect(frame?.t === 'place' && [...frame.dice].sort((a, b) => b - a)).toEqual(
        all.slice(0, 2),
      );
      return;
    }
    throw new Error('no charge succeeded');
  });

  it('Shattering Charge: D3 mortal damage on a 2+, and 3 more on Infantry, after a charge (I442)', () => {
    const s = fresh([INSENSATE, DRYADS, DURTHU], 'charge');
    placeNear(s, INSENSATE, DRYADS, 0.5);
    placeUnit(scenario, s, DURTHU, 60, 40);
    const unit = s.units[INSENSATE]!;
    const find = () =>
      EXT.unitOptions!(scenario, s, s.units[INSENSATE]!, main(s)).find(
        (o) => o.t === 'ability' && o.abilityId === SHATTERING_CHARGE_ID,
      );
    expect(find()).toBeUndefined();
    unit.charged = true;
    expect(find()).toMatchObject({ targets: [DRYADS] });
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0)).toMatchObject({
      abilityId: SHATTERING_CHARGE_ID,
      target: DRYADS,
    });
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, {
      t: 'ability',
      unit: INSENSATE,
      abilityId: SHATTERING_CHARGE_ID,
      target: DRYADS,
    });
    const [roll] = rollOf(ctx.events, 'Shattering Charge');
    expect(dealt(ctx.events, DRYADS, 'Shattering Charge')).toBe((roll! >= 2 ? roll! : 0) + 3);
    expect(find()).toBeUndefined();
  });

  it('Outrageous Carnage: D3 mortal damage per critical hit on each enemy unit within 8" once the fight is resolved (I443)', () => {
    const s = fresh([INSENSATE, DRYADS, DURTHU, ALARIELLE], 'combat');
    placeNear(s, INSENSATE, DRYADS, 0.5);
    placeUnit(scenario, s, DURTHU, 20, 30);
    placeUnit(scenario, s, ALARIELLE, 60, 40);
    expect(unitDistance(scenario, s.units[INSENSATE]!, s.units[DURTHU]!)).toBeLessThanOrEqual(8);
    // The fight is not resolved yet: nothing.
    s.stack = [{ t: 'targets', unit: INSENSATE, mode: 'fight' }];
    const first = ctxOf(s, [fightEvent(INSENSATE, DRYADS, 2)]);
    EXT.afterAction!(first, 0);
    expect(rollOf(first.events, 'Outrageous Carnage')).toEqual([]);
    s.stack = [];
    const ctx = ctxOf(s, [fightEvent(INSENSATE, DRYADS, 1)]);
    EXT.afterAction!(ctx, 0);
    const onDryads = rollOf(ctx.events, 'Outrageous Carnage on Dryads');
    const onDurthu = rollOf(ctx.events, `Outrageous Carnage on ${s.units[DURTHU]!.name}`);
    expect(onDryads).toHaveLength(3);
    expect(onDurthu).toHaveLength(3);
    expect(dealt(ctx.events, DURTHU, 'Outrageous Carnage')).toBe(onDurthu.reduce((a, b) => a + b));
    expect(rollOf(ctx.events, `Outrageous Carnage on ${s.units[ALARIELLE]!.name}`)).toEqual([]);
  });

  it("Skarbrand's Rage: Blood-drenched from 10 damage points or when it did not fight last turn (I444)", () => {
    const s = fresh([SKARBRAND, DRYADS], 'combat');
    const sk = s.units[SKARBRAND]!;
    const slaughter = weaponNamed(SKARBRAND, 'Slaughter');
    const carnage = weaponNamed(SKARBRAND, 'Carnage');
    // No turn before: it did not fight.
    expect(raging(scenario, s, sk)).toBe(true);
    expect(unitGrants(scenario, s, sk).ignorePositiveSaveModifiers).toBe(true);
    expect(usedWeapon(scenario, s, sk, slaughter).damage.plus).toBe(slaughter.damage.plus + 1);
    expect(usedWeapon(scenario, s, sk, carnage)).toEqual(carnage);
    // It fought this turn: next turn no rage.
    sk.fought = true;
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(raging(scenario, s, sk)).toBe(false);
    expect(usedWeapon(scenario, s, sk, slaughter).damage).toEqual(slaughter.damage);
    sk.damage = 10;
    expect(raging(scenario, s, sk)).toBe(true);
    // Drenched as well: +1 Damage once.
    addEffect(s, {
      id: BLOOD_DRENCHED_ID,
      name: 'Blood-drenched',
      sourceUnit: SKARBRAND,
      targetUnit: SKARBRAND,
      owner: 0,
      expires: 'battle',
    });
    expect(usedWeapon(scenario, s, sk, slaughter).damage.plus).toBe(slaughter.damage.plus + 1);
    // A turn in which it did not fight: the rage comes back.
    sk.damage = 0;
    sk.fought = false;
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(raging(scenario, s, sk)).toBe(true);
  });

  it('Roar of Total Rage: 3 dice or one per damage point, 1 mortal damage for each 4+ (I445)', () => {
    for (const [damage, n] of [
      [0, 3],
      [6, 6],
    ] as const) {
      const s = fresh([SKARBRAND, DRYADS], 'combat');
      placeNear(s, SKARBRAND, DRYADS, 0.5);
      s.units[SKARBRAND]!.damage = damage;
      expect(windowOption(s, ROAR_OF_TOTAL_RAGE_ID)?.targets).toEqual([DRYADS]);
      expect(npcIn(s)).toMatchObject({ abilityId: ROAR_OF_TOTAL_RAGE_ID, target: DRYADS });
      const ctx = ctxOf(s);
      EXT.useAbility!(ctx, {
        t: 'ability',
        unit: SKARBRAND,
        abilityId: ROAR_OF_TOTAL_RAGE_ID,
        target: DRYADS,
      });
      const dice = rollOf(ctx.events, 'Roar of Total Rage');
      expect(dice).toHaveLength(n);
      expect(dealt(ctx.events, DRYADS, 'Roar of Total Rage')).toBe(
        dice.filter((d) => d >= 4).length,
      );
      expect(windowOption(s, ROAR_OF_TOTAL_RAGE_ID)).toBeUndefined();
    }
  });

  it('Inescapable Wrath: Skarbrand rolls 3 charge dice', () => {
    const s = fresh([SKARBRAND, DRYADS], 'charge');
    placeUnit(scenario, s, SKARBRAND, 20, 22);
    placeUnit(scenario, s, DRYADS, 30, 22);
    expect(unitGrants(scenario, s, s.units[SKARBRAND]!).chargeExtraDie).toBe('Inescapable Wrath');
    for (let rng = 1; rng < 50; rng++) {
      const r = engine.apply({ ...s, rng }, { t: 'charge', unit: SKARBRAND });
      expect(rollOf(r.events, 'Inescapable Wrath')).toHaveLength(1);
      const frame = r.state.stack.find((f) => f.t === 'place' && f.reason === 'charge');
      if (frame?.t !== 'place') continue;
      expect(frame.dice).toHaveLength(3);
      return;
    }
    throw new Error('no charge succeeded');
  });
});
