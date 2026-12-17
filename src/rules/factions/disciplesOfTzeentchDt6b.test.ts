import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import {
  abilityAttackModifiers,
  abilityShruggedOff,
  abilityWeapon,
  effectsOnUnit,
  getAbility,
  unitGrants,
  wardsSaved,
} from '../../engine/abilities/effects.js';
import { remainingPowerLevel } from '../../engine/abilities/magic.js';
import type { Ctx } from '../../engine/ctx.js';
import { destroyUnit } from '../../engine/damage.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { formPlacement, inCombat, profileOf, unitDistance } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type {
  Frame,
  GameEvent,
  PackChoiceFrame,
  Placement,
  StepResult,
  UnitId,
} from '../../engine/types.js';
import { attackModifiers, type AttackSituation } from '../core/modifiers.js';
import {
  ALL_TOO_PREDICTABLE_ID,
  ARCANE_ABSORPTION_ID,
  ARMOUR_BANE_CURSE_ID,
  AVIAN_SWIFTNESS_ID,
  BRIMSTONE_HORROR_ID,
  CHOSEN_BY_THE_STONE_ID,
  DESTINED_QUARRY_ID,
  DISCIPLES_OF_TZEENTCH_EXTENSION as EXT,
  FATES_CONVERGE_ID,
  GUIDED_BY_THE_FUTURE_ID,
  IDOLARC_ID,
  IMBUED_WITH_ARCANE_FIRE_ID,
  LORD_OF_FATE_ID,
  SILVER_MONOLITHS_ID,
  SOUL_DEEP_DEVOTION_ID,
  SOULBOUND_SHIELD_ID,
  SPELLMASTER_DISC_ID,
  SPELLMASTER_ID,
  THAUMATURGIC_HUNGER_ID,
  TZEENTCH_PACK_ID,
  VICIOUS_PROTECTORS_ID,
  WIT_OF_BEASTS_ID,
  WRATH_OF_THE_THAUMATURGE_ID,
  brimstoneOn,
  fatePoints,
  idolarcAt,
  type TzeentchState,
} from './disciplesOfTzeentch.js';
import { moveOf } from './seraphon.js';

/** Every DT6b and DT6c unit on one list (the test list need not be legal; the sims' lists are). */
const LIST: ArmyList = {
  id: 'dt6b-test',
  title: 'DT6b test',
  faction: 'disciples-of-tzeentch',
  formation: 'Malevolent Schemers',
  manifestationLore: 'Manifestations of Tzeentch',
  tacticCards: ['Burning for Vengeance', 'Flanking Firestorm'],
  units: [
    { name: 'Magister', regiment: 0, general: true },
    { name: 'Magister on Disc of Tzeentch', regiment: 0 },
    { name: 'Fatemaster on Disc of Tzeentch', regiment: 0 },
    { name: 'Tzaangor Shaman', regiment: 1 },
    { name: 'Ogroid Thaumaturge', regiment: 1 },
    { name: 'Ogroid Thaumaturge (Scourge of Aqshy)', regiment: 2 },
    { name: 'Tzaangor Enlightened', regiment: 1 },
    { name: 'Tzaangor Enlightened on Foot', regiment: 0 },
    { name: 'Tzaangor Skyfires', regiment: 1 },
    { name: 'Jade Obelisk', regiment: 2 },
    { name: 'Eyes of the Nine', regiment: 2 },
    { name: 'Tzaangors', regiment: 0 },
    { name: 'Curseling, Eye of Tzeentch', regiment: 3 },
  ],
  factionTerrain: 'Argent Shard',
};

const MAGISTER = '0:0';
const DISC = '0:1';
const FATEMASTER = '0:2';
const SHAMAN = '0:3';
const THAUM = '0:4';
const SCOURGE = '0:5';
const ENLIGHTENED = '0:6';
const FOOT = '0:7';
const SKYFIRES = '0:8';
const OBELISK = '0:9';
const EYES = '0:10';
const TZAANGORS = '0:11';
const CURSELING = '0:12';
const SHARD = '0:terrain';
// Sylvaneth.
const DURTHU = '1:2';
const WARSONG = '1:5';
const DRYADS = '1:6';
const SYL_TERRAIN = '1:terrain';

const scenario = createScenario([LIST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

/** Player 0's `phase` in round 2 with only `ids` (and both armies' terrain) left. */
function fresh(ids: UnitId[], phase: GameState['phase'] = 'hero', fate = 0): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, [...ids, SHARD, SYL_TERRAIN]);
  s.stack = [];
  s.active = 0;
  s.turnIndex = 0;
  s.round = 2;
  s.phase = phase;
  for (const p of s.players) {
    p.cp = 4;
    p.rageDice = 0;
    p.usedOncePerTurn = [];
    p.usedOncePerBattle = [];
    p.spellsAttempted = [];
    p.vp = 0;
  }
  s.players[0].ext![TZEENTCH_PACK_ID] = { fate, deployAsked: true };
  for (const u of Object.values(s.units)) {
    if (u.status === 'reserve' && ids.includes(u.id)) {
      u.status = 'battlefield';
      u.inAmbush = false;
    }
    u.moved = null;
    u.charged = false;
    u.chargeDeclared = false;
    u.shot = false;
    u.fought = false;
    u.abilitiesUsed = [];
    u.castsUsed = 0;
    u.setUpThisTurn = false;
    u.commandUsed = null;
  }
  s.effects = [];
  for (const o of s.objectives) o.controller = null;
  // Keep the units away from each other (and the Sylvaneth terrain) until a test places them.
  ids.forEach((id, i) => placeUnit(scenario, s, id, 8 + 9 * (i % 6), 8 + 14 * Math.floor(i / 6)));
  return s;
}

const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
  scenario,
  s,
  events,
  rng: new RngCursor(s.rng),
});

const top = (s: GameState): Frame | undefined => s.stack[s.stack.length - 1];

const st = (s: GameState): TzeentchState =>
  (s.players[0].ext?.[TZEENTCH_PACK_ID] ?? {}) as TzeentchState;

const optionOf = (s: GameState, unit: UnitId, id: string) =>
  engine.unitOptions(s, unit).find((o) => o.t === 'ability' && o.abilityId === id);

/** Sets `b` up `gap` inches (or a little more) from `a`, along the y axis. */
function placeGap(s: GameState, a: UnitId, b: UnitId, gap: number, x = 30, y = 20): void {
  placeUnit(scenario, s, a, x, y);
  for (let d = 0; d < 40; d += 0.25) {
    placeUnit(scenario, s, b, x, y + d);
    if (unitDistance(scenario, s.units[a]!, s.units[b]!) >= gap) return;
  }
}

/** The `place` decision's first legal placement around points near (x, y), else throws. */
function placeSomewhere(s: GameState, around: { x: number; y: number }, radius = 14): StepResult {
  const frame = top(s);
  if (frame?.t !== 'place') throw new Error('no place frame');
  const unit = s.units[frame.unit]!;
  for (let r = 0; r <= radius; r += 0.5) {
    for (let a = 0; a < 360; a += 30) {
      const x = around.x + r * Math.cos((a * Math.PI) / 180);
      const y = around.y + r * Math.sin((a * Math.PI) / 180);
      const placement: Placement = formPlacement(scenario, unit, { x, y }, 0);
      try {
        return engine.apply(s, { t: 'place', placement });
      } catch {
        // not legal here: try the next point
      }
      if (r === 0) break;
    }
  }
  throw new Error('no legal placement found');
}

const weaponOf = (s: GameState, id: UnitId, name?: string, kind: 'melee' | 'ranged' = 'melee') => {
  const unit = s.units[id]!;
  const w = profileOf(scenario, unit).weapons.find(
    (x) =>
      x.kind === kind && (name ? x.name === name : !x.abilities.some((a) => a.t === 'companion')),
  )!;
  return { base: w, now: abilityWeapon(scenario, s, unit, w) };
};

const sit = (
  s: GameState,
  attacker: UnitId,
  target: UnitId,
  mode: 'fight' | 'shoot' = 'fight',
): AttackSituation => ({
  attacker: s.units[attacker]!,
  target: s.units[target]!,
  weapon: profileOf(scenario, s.units[attacker]!).weapons.find(
    (w) => w.kind === (mode === 'fight' ? 'melee' : 'ranged'),
  )!,
  mode,
});

const attacksEvent = (
  attacker: UnitId,
  target: UnitId,
  damage: number,
  mode: 'fight' | 'shoot' = 'fight',
  save: number[] = [],
): GameEvent => ({
  t: 'attacks',
  attacker,
  target,
  weapon: 'test',
  mode,
  attacks: 2,
  hits: 2,
  crits: 0,
  wounds: 2,
  unsaved: damage,
  mortal: 0,
  damage,
  warded: 0,
  dice: { hit: [4, 4], wound: [4, 4], save, ward: [] },
});

describe('Disciples of Tzeentch Arcanite warscrolls (DT6b, DT6c)', () => {
  it('registers each ability with its BSData id and name', () => {
    const faction = FACTIONS['disciples-of-tzeentch']!;
    const names = new Map<string, string>();
    for (const w of faction.warscrolls) for (const a of w.abilities) names.set(a.id, a.name);
    const ids = [
      SPELLMASTER_ID,
      SPELLMASTER_DISC_ID,
      IMBUED_WITH_ARCANE_FIRE_ID,
      FATES_CONVERGE_ID,
      SOULBOUND_SHIELD_ID,
      LORD_OF_FATE_ID,
      AVIAN_SWIFTNESS_ID,
      WIT_OF_BEASTS_ID,
      ARCANE_ABSORPTION_ID,
      THAUMATURGIC_HUNGER_ID,
      SOUL_DEEP_DEVOTION_ID,
      WRATH_OF_THE_THAUMATURGE_ID,
      ALL_TOO_PREDICTABLE_ID,
      VICIOUS_PROTECTORS_ID,
      GUIDED_BY_THE_FUTURE_ID,
      DESTINED_QUARRY_ID,
      SILVER_MONOLITHS_ID,
      IDOLARC_ID,
      CHOSEN_BY_THE_STONE_ID,
      BRIMSTONE_HORROR_ID,
    ];
    expect(new Set(ids).size).toBe(20);
    for (const id of ids) {
      expect(names.has(id)).toBe(true);
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });

  /** Casts Armour-bane Curse with the Curseling on the Dryads, for each RNG state until `accept`. */
  function castCurse(s: GameState, accept: (r: StepResult) => boolean): StepResult {
    for (let rng = 1; rng < 400; rng++) {
      const r = engine.apply(
        { ...s, rng },
        {
          t: 'ability',
          unit: CURSELING,
          abilityId: ARMOUR_BANE_CURSE_ID,
          target: DRYADS,
        },
      );
      if (accept(r)) return r;
    }
    throw new Error('no RNG state gave the wanted outcome');
  }
  const asked = (r: StepResult): boolean => {
    const f = top(r.state);
    return f?.t === 'reaction' && f.trigger.startsWith('ownUnbind:');
  };
  const castOf = (r: StepResult) => {
    const e = r.events.find((x) => x.t === 'cast');
    return e?.t === 'cast' ? e : undefined;
  };

  it('Spellmaster (Magister): 2D6 over the casting roll unbinds your own spell, for a fate point and +1 to cast (I533)', () => {
    const s = fresh([MAGISTER, CURSELING, DRYADS]);
    placeUnit(scenario, s, MAGISTER, 14, 20);
    placeUnit(scenario, s, CURSELING, 30, 20);
    placeUnit(scenario, s, DRYADS, 30, 28);
    const cast = castCurse(s, asked);
    const frame = top(cast.state);
    expect(frame).toMatchObject({ t: 'reaction', player: 0 });
    if (frame?.t === 'reaction') {
      expect(frame.options).toEqual([
        expect.objectContaining({ ability: 'pack', abilityId: SPELLMASTER_ID, unit: MAGISTER }),
      ]);
    }
    const roll = castOf(cast)!.total;
    // Passing: the spell resolves.
    const passed = engine.apply(cast.state, { t: 'pass' }).state;
    expect(passed.effects!.some((e) => e.id === ARMOUR_BANE_CURSE_ID)).toBe(true);
    // Used: an unbind event against the casting roll.
    const outcomes = new Set<boolean>();
    for (let rng = 1; rng < 200 && outcomes.size < 2; rng++) {
      const r = engine.apply(
        { ...cast.state, rng },
        {
          t: 'ability',
          unit: MAGISTER,
          abilityId: SPELLMASTER_ID,
        },
      );
      const ev = r.events.find((e) => e.t === 'unbind');
      if (ev?.t !== 'unbind') throw new Error('no unbind');
      expect(ev).toMatchObject({ unit: MAGISTER, caster: CURSELING, castTotal: roll });
      expect(ev.unbound).toBe(ev.total > roll);
      if (outcomes.has(ev.unbound)) continue;
      outcomes.add(ev.unbound);
      expect(r.state.players[0].usedOncePerTurn).toContain('spellmaster');
      const cursed = r.state.effects!.some((e) => e.id === ARMOUR_BANE_CURSE_ID);
      expect(cursed).toBe(!ev.unbound);
      expect(fatePoints(r.state, 0)).toBe(ev.unbound ? 1 : 0);
      expect(unitGrants(scenario, r.state, r.state.units[MAGISTER]!).castingRollBonus ?? 0).toBe(
        ev.unbound ? 1 : 0,
      );
      // Once per turn for the army: the next spell is not asked about.
      if (ev.unbound) {
        const again = editable(r.state);
        again.players[0].spellsAttempted = [];
        again.units[CURSELING]!.abilitiesUsed = [];
        expect(() => castCurse(again, asked)).toThrow();
      }
    }
    expect(outcomes.size).toBe(2);
    // Out of 30": not asked.
    const far = editable(s);
    placeUnit(scenario, far, MAGISTER, 30, 56);
    expect(() => castCurse(far, asked)).toThrow();
  });

  it('Spellmaster (Magister on Disc): the unbinding roll must exceed the casting value (I533)', () => {
    const s = fresh([DISC, CURSELING, DRYADS]);
    placeUnit(scenario, s, DISC, 14, 20);
    placeUnit(scenario, s, CURSELING, 30, 20);
    placeUnit(scenario, s, DRYADS, 30, 28);
    expect(getAbility(SPELLMASTER_DISC_ID)?.ownUnbind?.against).toBe('value');
    expect(getAbility(SPELLMASTER_ID)?.ownUnbind?.against).toBe('roll');
    const cast = castCurse(s, (r) => asked(r) && castOf(r)!.total > 7);
    const r = engine.apply(cast.state, {
      t: 'ability',
      unit: DISC,
      abilityId: SPELLMASTER_DISC_ID,
    });
    const ev = r.events.find((e) => e.t === 'unbind');
    expect(ev).toMatchObject({ unit: DISC, castTotal: 6 });
    if (ev?.t === 'unbind') expect(ev.unbound).toBe(ev.total > 6);
  });

  it('Imbued with Arcane Fire: 1 CP, Crit (Mortal) on a friendly Arcanite unit until your next turn (I534)', () => {
    const s = fresh([MAGISTER, TZAANGORS, DRYADS], 'combat');
    placeUnit(scenario, s, MAGISTER, 30, 20);
    placeUnit(scenario, s, TZAANGORS, 30, 25);
    placeUnit(scenario, s, DRYADS, 30, 44);
    const offered = EXT.startOfCombatOptions!(scenario, s, 0).find(
      (o) => o.abilityId === IMBUED_WITH_ARCANE_FIRE_ID,
    );
    expect(offered?.unit).toBe(MAGISTER);
    expect(offered?.targets).toEqual(expect.arrayContaining([MAGISTER, TZAANGORS]));
    expect(offered?.targets).not.toContain(DRYADS);
    // In the opponent's combat phase too.
    const theirs = editable(s);
    theirs.active = 1;
    expect(
      EXT.startOfCombatOptions!(scenario, theirs, 0).some(
        (o) => o.abilityId === IMBUED_WITH_ARCANE_FIRE_ID,
      ),
    ).toBe(true);
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, {
      t: 'ability',
      unit: MAGISTER,
      abilityId: IMBUED_WITH_ARCANE_FIRE_ID,
      target: TZAANGORS,
    });
    expect(s.players[0].cp).toBe(3);
    expect(ctx.events).toContainEqual(
      expect.objectContaining({ t: 'command', command: 'imbuedWithArcaneFire', unit: MAGISTER }),
    );
    expect(effectsOnUnit(s, TZAANGORS)).toContainEqual(
      expect.objectContaining({ id: IMBUED_WITH_ARCANE_FIRE_ID, expires: 'startOfNextTurn' }),
    );
    const w = weaponOf(s, TZAANGORS);
    expect(w.now.abilities).toContainEqual({ t: 'critMortal' });
    expect(weaponOf(s, MAGISTER).now.abilities).not.toContainEqual({ t: 'critMortal' });
    // Once per turn for the army.
    expect(
      EXT.startOfCombatOptions!(scenario, s, 0).some(
        (o) => o.abilityId === IMBUED_WITH_ARCANE_FIRE_ID,
      ),
    ).toBe(false);
    // Out of range: not a target.
    const far = fresh([MAGISTER, TZAANGORS, DRYADS], 'combat');
    placeUnit(scenario, far, MAGISTER, 30, 10);
    placeUnit(scenario, far, TZAANGORS, 30, 30);
    const farOption = EXT.startOfCombatOptions!(scenario, far, 0).find(
      (o) => o.abilityId === IMBUED_WITH_ARCANE_FIRE_ID,
    );
    expect(farOption?.targets).toEqual([MAGISTER]);
  });

  it('Fates Converge: with 6 fate points, +1 Attacks to friendly Arcanite melee weapons wholly within 12" (I535)', () => {
    const s = fresh([DISC, SHAMAN, TZAANGORS, DRYADS], 'combat', 6);
    placeUnit(scenario, s, DISC, 30, 10);
    placeUnit(scenario, s, TZAANGORS, 30, 16);
    placeUnit(scenario, s, SHAMAN, 36, 12);
    placeUnit(scenario, s, DRYADS, 30, 44);
    EXT.afterAction!(ctxOf(s), 0);
    const plus = (state: GameState, id: UnitId, name?: string) => {
      const w = weaponOf(state, id, name);
      return w.now.attacks.plus - w.base.attacks.plus;
    };
    expect(plus(s, TZAANGORS)).toBe(1);
    expect(plus(s, DISC)).toBe(1);
    // Not Companion weapons, not ranged weapons, not the enemy.
    expect(plus(s, DISC, "Disc's Teeth and Horns")).toBe(0);
    const staff = weaponOf(s, DISC, 'Tzeentchian Runestaff', 'ranged');
    expect(staff.now.attacks).toEqual(staff.base.attacks);
    expect(plus(s, DRYADS)).toBe(0);
    // A second aura of the same kind adds nothing (I535).
    s.effects!.push({ ...s.effects!.find((e) => e.id === FATES_CONVERGE_ID)!, sourceUnit: SHAMAN });
    expect(plus(s, TZAANGORS)).toBe(1);
    // Fewer than 6 fate points, or out of range: nothing.
    const five = editable(s);
    (five.players[0].ext![TZEENTCH_PACK_ID] as TzeentchState).fate = 5;
    expect(plus(five, TZAANGORS)).toBe(0);
    const far = editable(s);
    far.effects = far.effects!.filter((e) => e.sourceUnit !== SHAMAN);
    placeUnit(scenario, far, TZAANGORS, 30, 30);
    expect(plus(far, TZAANGORS)).toBe(0);
  });

  it('Soulbound Shield: on a 4+, an enemy spell that picked the Fatemaster has no effect on it (I536)', () => {
    const s = fresh([FATEMASTER, DRYADS]);
    const self = s.units[FATEMASTER]!;
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 100 && seen.size < 2; rng++) {
      const ctx: Ctx = { scenario, s, events: [], rng: new RngCursor(rng) };
      const shrugged = abilityShruggedOff(ctx, s.units[DRYADS]!, self, ARMOUR_BANE_CURSE_ID);
      const roll = ctx.events.find((e) => e.t === 'roll');
      expect(roll?.t === 'roll' && roll.label).toBe('Soulbound Shield (4+)');
      expect(shrugged).toBe(roll?.t === 'roll' && roll.dice[0]! >= 4);
      seen.add(shrugged);
    }
    expect(seen.size).toBe(2);
    // Not a friendly spell, nor an ability that is not a spell.
    const ctx = ctxOf(s);
    expect(abilityShruggedOff(ctx, s.units[CURSELING]!, self, ARMOUR_BANE_CURSE_ID)).toBe(false);
    expect(abilityShruggedOff(ctx, s.units[DRYADS]!, self, AVIAN_SWIFTNESS_ID)).toBe(false);
    expect(ctx.events).toEqual([]);
  });

  it('Lord of Fate: +1 to wound for attacks by friendly Arcanite units wholly within 12"', () => {
    const s = fresh([FATEMASTER, TZAANGORS, CURSELING, DRYADS], 'combat');
    placeUnit(scenario, s, FATEMASTER, 30, 10);
    placeUnit(scenario, s, TZAANGORS, 30, 16);
    placeUnit(scenario, s, DRYADS, 30, 44);
    EXT.afterAction!(ctxOf(s), 0);
    const lord = { stat: 'wound', value: 1, source: 'Lord of Fate' };
    expect(abilityAttackModifiers(scenario, s, sit(s, TZAANGORS, DRYADS))).toContainEqual(lord);
    expect(abilityAttackModifiers(scenario, s, sit(s, FATEMASTER, DRYADS))).toContainEqual(lord);
    // Not the enemy, nor a unit out of range.
    expect(abilityAttackModifiers(scenario, s, sit(s, DRYADS, TZAANGORS))).not.toContainEqual(lord);
    placeUnit(scenario, s, TZAANGORS, 30, 30);
    expect(abilityAttackModifiers(scenario, s, sit(s, TZAANGORS, DRYADS))).not.toContainEqual(lord);
  });

  it('Avian Swiftness: on a 3+, a friendly Arcanite unit can charge after running this turn (I537)', () => {
    const s = fresh([SHAMAN, TZAANGORS, DRYADS]);
    placeUnit(scenario, s, SHAMAN, 30, 10);
    placeUnit(scenario, s, TZAANGORS, 30, 16);
    placeUnit(scenario, s, DRYADS, 30, 44);
    const option = optionOf(s, SHAMAN, AVIAN_SWIFTNESS_ID);
    expect(option?.t === 'ability' ? option.targets : []).toEqual(
      expect.arrayContaining([SHAMAN, TZAANGORS]),
    );
    expect(option?.t === 'ability' ? option.targets : []).not.toContain(DRYADS);
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 100 && seen.size < 2; rng++) {
      const r = engine.apply(
        { ...s, rng },
        {
          t: 'ability',
          unit: SHAMAN,
          abilityId: AVIAN_SWIFTNESS_ID,
          target: TZAANGORS,
        },
      );
      const roll = r.events.find((e) => e.t === 'roll');
      const ok = roll?.t === 'roll' && roll.dice[0]! >= 3;
      expect(unitGrants(scenario, r.state, r.state.units[TZAANGORS]!).runAndCharge ?? false).toBe(
        ok,
      );
      expect(effectsOnUnit(r.state, TZAANGORS).some((e) => e.expires === 'turn')).toBe(ok);
      // Once per phase for the Shaman.
      expect(optionOf(r.state, SHAMAN, AVIAN_SWIFTNESS_ID)).toBeUndefined();
      seen.add(ok);
    }
    expect(seen.size).toBe(2);
    // Your hero phase only.
    const movement = editable(s);
    movement.phase = 'movement';
    expect(optionOf(movement, SHAMAN, AVIAN_SWIFTNESS_ID)).toBeUndefined();
  });

  it('Wit of Beasts: an enemy Monster or Cavalry unit within 6" has Companion melee weapons this turn (I538)', () => {
    const s = fresh([SHAMAN, DURTHU, DRYADS], 'combat');
    placeGap(s, SHAMAN, DURTHU, 4);
    placeUnit(scenario, s, DRYADS, 38, 24);
    expect(unitDistance(scenario, s.units[SHAMAN]!, s.units[DRYADS]!)).toBeLessThan(6);
    const offered = EXT.startOfCombatOptions!(scenario, s, 0).find(
      (o) => o.abilityId === WIT_OF_BEASTS_ID,
    );
    expect(offered?.targets).toEqual([DURTHU]);
    EXT.useAbility!(ctxOf(s), {
      t: 'ability',
      unit: SHAMAN,
      abilityId: WIT_OF_BEASTS_ID,
      target: DURTHU,
    });
    expect(s.players[0].usedOncePerTurn).toContain(WIT_OF_BEASTS_ID);
    for (const w of profileOf(scenario, s.units[DURTHU]!).weapons) {
      const now = abilityWeapon(scenario, s, s.units[DURTHU]!, w);
      expect(now.abilities.some((a) => a.t === 'companion')).toBe(w.kind === 'melee');
    }
    expect(
      EXT.startOfCombatOptions!(scenario, s, 0).some((o) => o.abilityId === WIT_OF_BEASTS_ID),
    ).toBe(false);
    // Further than 6": not a target.
    const far = fresh([SHAMAN, DURTHU], 'combat');
    placeGap(far, SHAMAN, DURTHU, 7);
    expect(
      EXT.startOfCombatOptions!(scenario, far, 0).some((o) => o.abilityId === WIT_OF_BEASTS_ID),
    ).toBe(false);
  });

  it('Arcane Absorption: a destroyed enemy Wizard it damaged this turn heals it 7 and adds 1 to its power level (I539)', () => {
    const s = fresh([THAUM, WARSONG, DRYADS], 'combat');
    const thaum = s.units[THAUM]!;
    thaum.damage = 8;
    EXT.afterAction!(
      ctxOf(s, [attacksEvent(THAUM, WARSONG, 2), attacksEvent(THAUM, DRYADS, 2)]),
      0,
    );
    expect(remainingPowerLevel(scenario, thaum)).toBe(1);
    // Nothing while the Wizard is still alive.
    const alive = editable(s);
    EXT.turnEndChoices!(ctxOf(alive), 0);
    expect(alive.units[THAUM]!.damage).toBe(8);
    destroyUnit(ctxOf(s), s.units[WARSONG]!, 'test');
    destroyUnit(ctxOf(s), s.units[DRYADS]!, 'test');
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(thaum.damage).toBe(1);
    expect(thaum.powerLevelBonus).toBe(1);
    expect(remainingPowerLevel(scenario, thaum)).toBe(2);
    // Not twice for the same turn.
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(thaum.powerLevelBonus).toBe(1);
  });

  it('Thaumaturgic Hunger: an enemy spell within 30" lets it move 6" closer to the caster, into combat (I540)', () => {
    const s = fresh([THAUM, WARSONG]);
    s.active = 1;
    s.turnIndex = 1;
    placeUnit(scenario, s, THAUM, 30, 14);
    placeUnit(scenario, s, WARSONG, 30, 34);
    const cast: GameEvent = {
      t: 'cast',
      unit: WARSONG,
      ability: 'A spell',
      dice: [4, 4],
      total: 8,
      targetValue: 6,
      success: true,
      miscast: false,
    };
    const ctx = ctxOf(s, [cast]);
    EXT.afterActionChoices!(ctx, 0);
    const frame = top(s) as PackChoiceFrame;
    expect(frame).toMatchObject({
      t: 'packChoice',
      key: 'thaumaturgic-hunger',
      defaults: ['stay'],
      data: { unit: THAUM, caster: WARSONG },
    });
    s.stack.pop();
    EXT.onChoice!(ctx, frame, ['move']);
    const gap = unitDistance(scenario, s.units[THAUM]!, s.units[WARSONG]!);
    expect(top(s)).toMatchObject({
      t: 'place',
      unit: THAUM,
      reason: 'normal',
      allowance: 6,
      extraMove: true,
      throughCombat: true,
      noFurtherFrom: { unit: WARSONG, gap, closer: true },
    });
    expect(top(s)).not.toHaveProperty('endInCombat');
    const away = formPlacement(scenario, s.units[THAUM]!, { x: 30, y: 12 }, 0);
    expect(() => engine.apply(s, { t: 'place', placement: away })).toThrow(/closer/);
    const moved = placeSomewhere(s, { x: 30, y: 18 }, 2).state;
    expect(unitDistance(scenario, moved.units[THAUM]!, moved.units[WARSONG]!)).toBeLessThan(gap);
    // Once per phase; and not for a caster further than 30".
    EXT.afterActionChoices!(ctxOf(s, [cast]), 0);
    expect(top(s)?.t).toBe('place');
    const far = fresh([THAUM, WARSONG]);
    far.active = 1;
    placeUnit(scenario, far, THAUM, 10, 4);
    placeUnit(scenario, far, WARSONG, 50, 42);
    EXT.afterActionChoices!(ctxOf(far, [cast]), 0);
    expect(far.stack).toEqual([]);
  });

  it('Soul-Deep Devotion: Ward (4+) by a non-Hero Arcanite unit, which takes 1 damage point for each ward saved (I541)', () => {
    const s = fresh([SCOURGE, TZAANGORS, DRYADS]);
    placeGap(s, SCOURGE, TZAANGORS, 1);
    placeUnit(scenario, s, DRYADS, 56, 44);
    expect(unitGrants(scenario, s, s.units[SCOURGE]!).ward).toBe(4);
    const ctx = ctxOf(s);
    wardsSaved(ctx, s.units[SCOURGE]!, 2);
    expect(st(s).devotion).toEqual({ [SCOURGE]: 2 });
    EXT.afterAction!(ctx, 0);
    const hits = ctx.events.filter((e) => e.t === 'damage' && e.source === 'Soul-Deep Devotion');
    expect(hits).toHaveLength(2);
    expect(hits.every((e) => e.t === 'damage' && e.unit === TZAANGORS)).toBe(true);
    expect(st(s).devotion).toBeUndefined();
    // Away from such a unit: its own Ward (6+), and no damage points passed on.
    const far = fresh([SCOURGE, TZAANGORS, MAGISTER]);
    placeGap(far, SCOURGE, MAGISTER, 1);
    expect(unitGrants(scenario, far, far.units[SCOURGE]!).ward ?? 6).toBe(6);
    wardsSaved(ctxOf(far), far.units[SCOURGE]!, 2);
    expect(st(far).devotion).toBeUndefined();
  });

  it('Wrath of the Thaumaturge: set up again within 1" of a friendly Arcanite unit in combat, having charged (I542)', () => {
    const s = fresh([SCOURGE, TZAANGORS, DRYADS], 'charge');
    placeGap(s, TZAANGORS, DRYADS, 0.5, 30, 30);
    placeUnit(scenario, s, SCOURGE, 10, 6);
    expect(inCombat(scenario, s, s.units[TZAANGORS]!)).toBe(true);
    const option = optionOf(s, SCOURGE, WRATH_OF_THE_THAUMATURGE_ID);
    expect(option?.t === 'ability' ? option.targets : []).toEqual([TZAANGORS]);
    const used = engine.apply(s, {
      t: 'ability',
      unit: SCOURGE,
      abilityId: WRATH_OF_THE_THAUMATURGE_ID,
      target: TZAANGORS,
    }).state;
    expect(top(used)).toMatchObject({
      t: 'place',
      unit: SCOURGE,
      reason: 'relocate',
      relocate: { kind: 'wrath', target: TZAANGORS },
    });
    expect(used.players[0].usedOncePerTurn).toContain(WRATH_OF_THE_THAUMATURGE_ID);
    // Not far from the target, nor out of combat.
    expect(() => placeSomewhere(used, { x: 10, y: 6 }, 0)).toThrow();
    const placed = placeSomewhere(used, { x: 34, y: 31 }, 6).state;
    const thaum = placed.units[SCOURGE]!;
    expect(thaum.charged).toBe(true);
    expect(inCombat(scenario, placed, thaum)).toBe(true);
    expect(unitDistance(scenario, thaum, placed.units[TZAANGORS]!)).toBeLessThanOrEqual(1.01);
    // In the enemy's charge phase, once they have finished it.
    const theirs = editable(s);
    theirs.active = 1;
    theirs.turnIndex = 1;
    expect(EXT.endOfPhaseOptions!(scenario, theirs, 0)).toContainEqual(
      expect.objectContaining({ abilityId: WRATH_OF_THE_THAUMATURGE_ID, unit: SCOURGE }),
    );
    // Not after running.
    const ran = editable(s);
    ran.units[SCOURGE]!.moved = 'run';
    expect(optionOf(ran, SCOURGE, WRATH_OF_THE_THAUMATURGE_ID)).toBeUndefined();
  });

  it('All Too Predictable: after a charge, Crit (2 Hits) or +1 Rend for the Spear and Vicious Beak (I543)', () => {
    const s = fresh([ENLIGHTENED, DRYADS], 'combat');
    const spear = 'Tzeentchian Spear and Vicious Beak';
    expect(
      EXT.startOfCombatOptions!(scenario, s, 0).some((o) =>
        o.abilityId?.startsWith(ALL_TOO_PREDICTABLE_ID),
      ),
    ).toBe(false);
    s.units[ENLIGHTENED]!.charged = true;
    const ids = EXT.startOfCombatOptions!(scenario, s, 0).map((o) => o.abilityId);
    expect(ids).toEqual([`${ALL_TOO_PREDICTABLE_ID}#crit`, `${ALL_TOO_PREDICTABLE_ID}#rend`]);
    const rend = editable(s);
    EXT.useAbility!(ctxOf(rend), {
      t: 'ability',
      unit: ENLIGHTENED,
      abilityId: `${ALL_TOO_PREDICTABLE_ID}#rend`,
    });
    const r = weaponOf(rend, ENLIGHTENED, spear);
    expect(r.now.rend).toBe(r.base.rend + 1);
    expect(r.now.abilities).not.toContainEqual({ t: 'crit2Hits' });
    expect(weaponOf(rend, ENLIGHTENED, "Disc's Teeth and Horns").now.rend).toBe(1);
    expect(EXT.startOfCombatOptions!(scenario, rend, 0)).toEqual([]);
    EXT.useAbility!(ctxOf(s), {
      t: 'ability',
      unit: ENLIGHTENED,
      abilityId: `${ALL_TOO_PREDICTABLE_ID}#crit`,
    });
    const c = weaponOf(s, ENLIGHTENED, spear);
    expect(c.now.abilities).toContainEqual({ t: 'crit2Hits' });
    expect(c.now.rend).toBe(c.base.rend);
    expect(effectsOnUnit(s, ENLIGHTENED)[0]).toMatchObject({ expires: 'turn' });
  });

  it('Vicious Protectors: +1 to hit in combat by a friendly Arcanite Hero, -1 to hit that Hero (I544)', () => {
    const s = fresh([FOOT, MAGISTER, DRYADS], 'combat');
    placeGap(s, FOOT, MAGISTER, 1);
    placeUnit(scenario, s, DRYADS, 56, 44);
    const plus = { stat: 'hit', value: 1, source: 'Vicious Protectors' };
    const minus = { stat: 'hit', value: -1, source: 'Vicious Protectors' };
    expect(abilityAttackModifiers(scenario, s, sit(s, FOOT, DRYADS))).toContainEqual(plus);
    expect(abilityAttackModifiers(scenario, s, sit(s, DRYADS, MAGISTER))).toContainEqual(minus);
    // Not the Hero's own attacks, nor attacks on the unit itself, nor shooting.
    expect(abilityAttackModifiers(scenario, s, sit(s, MAGISTER, DRYADS))).not.toContainEqual(plus);
    expect(abilityAttackModifiers(scenario, s, sit(s, DRYADS, FOOT))).not.toContainEqual(minus);
    expect(
      abilityAttackModifiers(scenario, s, sit(s, MAGISTER, DRYADS, 'shoot')),
    ).not.toContainEqual(plus);
    // The Hero further away: nothing.
    placeUnit(scenario, s, MAGISTER, 8, 44);
    expect(abilityAttackModifiers(scenario, s, sit(s, FOOT, DRYADS))).not.toContainEqual(plus);
    expect(abilityAttackModifiers(scenario, s, sit(s, DRYADS, MAGISTER))).not.toContainEqual(minus);
  });

  it('Guided by the Future: negative hit and wound modifiers are ignored for its shooting attacks (I545)', () => {
    const s = fresh([SKYFIRES, MAGISTER, DRYADS], 'shooting');
    placeUnit(scenario, s, DRYADS, 30, 40);
    const negatives = (attacker: UnitId, mode: 'fight' | 'shoot') =>
      attackModifiers(scenario, s, {
        ...sit(s, attacker, DRYADS, mode),
        coveringFire: true,
      }).filter((m) => (m.stat === 'hit' || m.stat === 'wound') && m.value < 0);
    expect(negatives(MAGISTER, 'shoot').length).toBeGreaterThan(0);
    expect(negatives(SKYFIRES, 'shoot')).toEqual([]);
    expect(unitGrants(scenario, s, s.units[SKYFIRES]!).ignoreNegativeShootingHitWound).toBe(true);
  });

  it('Destined Quarry: +1 to hit for friendly Warflock combat attacks on an enemy it damaged this phase (I546)', () => {
    const s = fresh([SKYFIRES, ENLIGHTENED, MAGISTER, DRYADS], 'shooting');
    expect(optionOf(s, SKYFIRES, DESTINED_QUARRY_ID)).toBeUndefined();
    EXT.afterAction!(ctxOf(s, [attacksEvent(SKYFIRES, DRYADS, 2, 'shoot')]), 0);
    const option = optionOf(s, SKYFIRES, DESTINED_QUARRY_ID);
    expect(option?.t === 'ability' ? option.targets : []).toEqual([DRYADS]);
    const used = engine.apply(s, {
      t: 'ability',
      unit: SKYFIRES,
      abilityId: DESTINED_QUARRY_ID,
      target: DRYADS,
    }).state;
    const quarry = { stat: 'hit', value: 1, source: 'Destined Quarry' };
    expect(abilityAttackModifiers(scenario, used, sit(used, ENLIGHTENED, DRYADS))).toContainEqual(
      quarry,
    );
    expect(abilityAttackModifiers(scenario, used, sit(used, SKYFIRES, DRYADS))).toContainEqual(
      quarry,
    );
    // Not shooting attacks, nor a unit that is not Warflock.
    expect(
      abilityAttackModifiers(scenario, used, sit(used, SKYFIRES, DRYADS, 'shoot')),
    ).not.toContainEqual(quarry);
    expect(abilityAttackModifiers(scenario, used, sit(used, MAGISTER, DRYADS))).not.toContainEqual(
      quarry,
    );
    expect(optionOf(used, SKYFIRES, DESTINED_QUARRY_ID)).toBeUndefined();
    // The record is of this phase only.
    const later = editable(s);
    later.phase = 'charge';
    later.phase = 'shooting';
    later.round = 3;
    expect(optionOf(later, SKYFIRES, DESTINED_QUARRY_ID)).toBeUndefined();
  });

  it('Silver Monoliths: -1 to Rend for attacks on it wholly within 12" of a friendly Argent Shard', () => {
    const s = fresh([OBELISK, DRYADS], 'combat');
    const shard = s.units[SHARD]!;
    expect(shard.status).toBe('battlefield');
    const at = shard.models[0]!;
    const rend = { stat: 'rend', value: -1, source: 'Silver Monoliths' };
    placeUnit(scenario, s, OBELISK, at.x, at.y + 6);
    expect(abilityAttackModifiers(scenario, s, sit(s, DRYADS, OBELISK))).toContainEqual(rend);
    placeUnit(scenario, s, OBELISK, at.x > 30 ? 6 : 54, at.y > 22 ? 6 : 40);
    expect(abilityAttackModifiers(scenario, s, sit(s, DRYADS, OBELISK))).not.toContainEqual(rend);
  });

  it('Idolarc: next to its unit, so it slows no enemy until Chosen by the Stone moves it (I547)', () => {
    const s = fresh([OBELISK, DRYADS], 'shooting', 2);
    placeGap(s, OBELISK, DRYADS, 10);
    const move = profileOf(scenario, s.units[DRYADS]!).move;
    expect(idolarcAt(s, s.units[OBELISK]!)).toBeUndefined();
    expect(moveOf(scenario, s, s.units[DRYADS]!)).toBe(move);
  });

  it('Chosen by the Stone: on a 3+ the Idolarc goes next to a visible enemy within 18", -1" Move for each fate point (I547)', () => {
    const s = fresh([OBELISK, DRYADS], 'shooting', 2);
    placeGap(s, OBELISK, DRYADS, 10);
    const option = optionOf(s, OBELISK, CHOSEN_BY_THE_STONE_ID);
    expect(option?.t === 'ability' ? option.targets : []).toEqual([DRYADS]);
    const move = profileOf(scenario, s.units[DRYADS]!).move;
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 100 && seen.size < 2; rng++) {
      const r = engine.apply(
        { ...s, rng },
        {
          t: 'ability',
          unit: OBELISK,
          abilityId: CHOSEN_BY_THE_STONE_ID,
          target: DRYADS,
        },
      );
      const roll = r.events.find((e) => e.t === 'roll');
      const ok = roll?.t === 'roll' && roll.dice[0]! >= 3;
      expect(idolarcAt(r.state, r.state.units[OBELISK]!)?.id).toBe(ok ? DRYADS : undefined);
      expect(moveOf(scenario, r.state, r.state.units[DRYADS]!)).toBe(ok ? move - 2 : move);
      expect(r.state.players[0].usedOncePerTurn).toContain(CHOSEN_BY_THE_STONE_ID);
      expect(optionOf(r.state, OBELISK, CHOSEN_BY_THE_STONE_ID)).toBeUndefined();
      if (ok && !seen.has(true)) {
        // Never below half its unmodified Move.
        const rich = editable(r.state);
        (rich.players[0].ext![TZEENTCH_PACK_ID] as TzeentchState).fate = 9;
        expect(moveOf(scenario, rich, rich.units[DRYADS]!)).toBe(move / 2);
      }
      seen.add(ok);
    }
    expect(seen.size).toBe(2);
    // Further than 18": not a target.
    const far = fresh([OBELISK, DRYADS], 'shooting', 2);
    placeGap(far, OBELISK, DRYADS, 19);
    expect(optionOf(far, OBELISK, CHOSEN_BY_THE_STONE_ID)).toBeUndefined();
  });

  it('Brimstone Horror: placed when the Blue Horror is slain, +1 Damage to the Bolt, removed on a save roll of 1 (I548)', () => {
    const s = fresh([EYES, DRYADS], 'shooting');
    const eyes = s.units[EYES]!;
    // The Blue Horror: the fifth model, the one on a 25mm base.
    const bases = profileOf(scenario, eyes).models.map((m) => JSON.stringify(m.base));
    expect(bases.filter((b) => b === bases[4])).toHaveLength(1);
    const bolt = () => weaponOf(s, EYES, 'Mighty Sorcerous Bolt', 'ranged');
    expect(bolt().now.damage).toEqual(bolt().base.damage);
    // Another model slain: nothing.
    eyes.models[1]!.alive = false;
    const slain: GameEvent = {
      t: 'damage',
      unit: EYES,
      amount: 2,
      slain: 1,
      destroyed: false,
      source: 'test',
    };
    EXT.afterAction!(ctxOf(s, [slain]), 0);
    expect(brimstoneOn(s, eyes)).toBe(false);
    eyes.models[4]!.alive = false;
    EXT.afterAction!(ctxOf(s, [slain]), 0);
    expect(brimstoneOn(s, eyes)).toBe(true);
    expect(bolt().now.damage.plus).toBe(bolt().base.damage.plus + 1);
    // A save roll of 2: it stays; of 1: it goes, for good.
    EXT.afterAction!(ctxOf(s, [attacksEvent(DRYADS, EYES, 1, 'fight', [2, 5])]), 0);
    expect(brimstoneOn(s, eyes)).toBe(true);
    EXT.afterAction!(ctxOf(s, [attacksEvent(DRYADS, EYES, 1, 'fight', [1, 5])]), 0);
    expect(brimstoneOn(s, eyes)).toBe(false);
    expect(bolt().now.damage).toEqual(bolt().base.damage);
    EXT.afterAction!(ctxOf(s, [slain]), 0);
    expect(brimstoneOn(s, eyes)).toBe(false);
  });
});
