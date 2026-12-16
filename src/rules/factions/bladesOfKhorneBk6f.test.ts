import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import { critOnOf, effectsOnUnit, getAbility } from '../../engine/abilities/effects.js';
import { eligibleUnbinders, priestLevelOf } from '../../engine/abilities/magic.js';
import { usedWeapon } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { profileOf, unitDistance } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, PackChoiceFrame, UnitId } from '../../engine/types.js';
import {
  bloodTithe,
  BLADES_OF_KHORNE_EXTENSION as EXT,
  BLADES_OF_KHORNE_NPC,
  DROMM_TROPHIES_ID,
  GARREK_BLOOD_ID,
  GARREK_TROPHIES_ID,
  GATHER_THE_SKULLS_ID,
  hasKannat,
  KHORNATE_HOUND_ID,
  KHORNE_PACK_ID,
  MAGORE_NO_RESPITE_ID,
  PACK_HUNTERS_ID,
  SCENT_OF_BLOOD_ID,
} from './bladesOfKhorne.js';

/** The named warbands on one list (the test list need not be legal). */
const LIST: ArmyList = {
  id: 'bk6f-test',
  title: 'BK6f test',
  faction: 'blades-of-khorne',
  formation: 'Murderhost',
  prayerLore: 'Blood Blessings of Khorne',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Karanak', regiment: 0, general: true },
    { name: 'Claws of Karanak', regiment: 0 },
    { name: 'Flesh Hounds', regiment: 0 },
    { name: "Garrek's Reavers", regiment: 0 },
    { name: "Magore's Fiends", regiment: 0 },
    { name: "Kamandora's Blades", regiment: 0 },
    { name: 'Gorechosen of Dromm', regiment: 0 },
  ],
};

const KARANAK = '0:0';
const CLAWS = '0:1';
const HOUNDS = '0:2';
const GARREK = '0:3';
const MAGORE = '0:4';
const KAMANDORA = '0:5';
const GORECHOSEN = '0:6';
const ALARIELLE = '1:0';
const DURTHU = '1:2';
const WARSONG = '1:5';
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

const packChoice = (s: GameState, title: string): PackChoiceFrame | undefined =>
  s.stack.find((f): f is PackChoiceFrame => f.t === 'packChoice' && f.title === title);

/** Takes the pack question `title` off the stack and answers it with `ids`. */
function answer(ctx: Ctx, title: string, ids: string[]): void {
  const frame = packChoice(ctx.s, title)!;
  ctx.s.stack = ctx.s.stack.filter((f) => f !== frame);
  EXT.onChoice!(ctx, frame, ids);
}

describe('Blades of Khorne named warbands (BK6f)', () => {
  it('registers each ability with its BSData id and name', () => {
    const names = new Map<string, string>();
    for (const ws of FACTIONS['blades-of-khorne']!.warscrolls) {
      for (const a of ws.abilities) names.set(a.id, a.name);
    }
    const ids = [
      GARREK_BLOOD_ID,
      GARREK_TROPHIES_ID,
      MAGORE_NO_RESPITE_ID,
      KHORNATE_HOUND_ID,
      GATHER_THE_SKULLS_ID,
      DROMM_TROPHIES_ID,
      SCENT_OF_BLOOD_ID,
      PACK_HUNTERS_ID,
    ];
    expect(new Set(ids).size).toBe(8);
    for (const id of ids) {
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });

  it("Blood for the Blood God! (Garrek's Reavers): +1 Rend to its melee weapons if it charged", () => {
    const s = fresh([GARREK], 'combat');
    const unit = s.units[GARREK]!;
    const weapon = profileOf(scenario, unit).weapons[0]!;
    expect(usedWeapon(scenario, s, unit, weapon).rend).toBe(weapon.rend);
    unit.charged = true;
    expect(usedWeapon(scenario, s, unit, weapon).rend).toBe(weapon.rend + 1);
  });

  it("Grisly Trophies (Garrek's Reavers): 1 blood tithe point at the end of a turn its attacks slew an enemy model (I458)", () => {
    const s = fresh([GARREK, DRYADS], 'combat');
    const name = s.units[GARREK]!.name;
    const ctx = ctxOf(s, [
      {
        t: 'damage',
        unit: DRYADS,
        amount: 2,
        slain: 1,
        destroyed: false,
        source: `${name} (fight)`,
      },
    ]);
    EXT.afterAction!(ctx, 0);
    // Blood for the Blood God earns nothing here: no unit was destroyed.
    expect(bloodTithe(s, 0)).toBe(0);
    const end = ctxOf(s);
    EXT.turnEndChoices!(end, 0);
    expect(bloodTithe(s, 0)).toBe(1);
    // Not twice.
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(bloodTithe(s, 0)).toBe(1);
  });

  it("No Respite (Magore's Fiends): 2 dice for each model slain by a combat attack, 5+ is 1 mortal damage (I459)", () => {
    const s = fresh([MAGORE, DRYADS], 'combat');
    EXT.startOfTurn!(ctxOf(s), 0);
    const eff = effectsOnUnit(s, MAGORE).find((e) => e.id.startsWith(MAGORE_NO_RESPITE_ID))!;
    expect(eff).toBeDefined();
    expect(getAbility(eff.id)?.effectSlainDice?.(eff, s.units[MAGORE]!, scenario, s)).toBe(2);
    expect(getAbility(eff.id)?.effectSlainDice?.(eff, s.units[DRYADS]!, scenario, s)).toBe(0);
  });

  it("Khornate Hound (Kamandora's Blades): remove the Kannat as it fights, +1 Rend to the Bloodied Weapons for the phase", () => {
    const s = fresh([KAMANDORA, DRYADS], 'combat');
    placeNear(s, KAMANDORA, DRYADS, 0.5);
    expect(hasKannat(s, s.units[KAMANDORA]!)).toBe(true);
    // Just picked to fight: its pile-in and its targets are waiting.
    s.units[KAMANDORA]!.fought = true;
    s.stack = [
      { t: 'targets', unit: KAMANDORA, mode: 'fight' },
      { t: 'place', unit: KAMANDORA, reason: 'pileIn', allowance: 3, dice: [] },
    ];
    const ctx = ctxOf(s);
    EXT.afterActionChoices!(ctx, 0);
    expect(packChoice(s, 'Khornate Hound')?.defaults).toEqual(['yes']);
    answer(ctx, 'Khornate Hound', ['yes']);
    const unit = s.units[KAMANDORA]!;
    const weapon = profileOf(scenario, unit).weapons[0]!;
    expect(weapon.name).toBe('Bloodied Weapons');
    expect(usedWeapon(scenario, s, unit, weapon).rend).toBe(weapon.rend + 1);
    expect(hasKannat(s, unit)).toBe(false);
    expect(effectsOnUnit(s, KAMANDORA)[0]?.expires).toBe('phase');
    // Gone for the rest of the battle: not asked again.
    const { kannatAsked: _asked, ...rest } = s.players[0].ext![KHORNE_PACK_ID] as Record<
      string,
      never
    >;
    s.players[0].ext![KHORNE_PACK_ID] = rest;
    EXT.afterActionChoices!(ctx, 0);
    expect(packChoice(s, 'Khornate Hound')).toBeUndefined();
  });

  it("Gather the Skulls (Kamandora's Blades): at the end of the turn, a D3 above the Health of an enemy unit in combat slays a model and earns 1 point (I460)", () => {
    let slain = 0;
    for (let seed = 1; seed < 20; seed++) {
      const s = fresh([KAMANDORA, DRYADS, DURTHU], 'end', seed);
      placeNear(s, KAMANDORA, DRYADS, 0.5);
      placeUnit(scenario, s, DURTHU, 50, 35);
      const before = s.units[DRYADS]!.models.filter((m) => m.alive).length;
      const ctx = ctxOf(s);
      EXT.turnEndChoices!(ctx, 0);
      const roll = rollOf(ctx.events, 'Gather the Skulls')[0]!;
      const health = profileOf(scenario, s.units[DRYADS]!).health;
      const now = s.units[DRYADS]!.models.filter((m) => m.alive).length;
      expect(before - now).toBe(roll > health ? 1 : 0);
      expect(bloodTithe(s, 0)).toBe(roll > health ? 1 : 0);
      if (roll > health) slain++;
    }
    expect(slain).toBeGreaterThan(0);
    // Spirit of Durthu (Health above 2) is never picked.
    const s = fresh([KAMANDORA, DURTHU], 'end');
    placeNear(s, KAMANDORA, DURTHU, 0.5);
    const ctx = ctxOf(s);
    EXT.turnEndChoices!(ctx, 0);
    expect(rollOf(ctx.events, 'Gather the Skulls')).toEqual([]);
  });

  it('Grisly Trophies (Gorechosen of Dromm): Priest (1) and unbinds as Wizard (1) while Dromm is on the battlefield', () => {
    const s = fresh([GORECHOSEN, WARSONG], 'hero');
    s.active = 1;
    placeUnit(scenario, s, GORECHOSEN, 20, 10);
    placeUnit(scenario, s, WARSONG, 20, 30);
    const unit = s.units[GORECHOSEN]!;
    expect(priestLevelOf(scenario, unit)).toBe(1);
    expect(eligibleUnbinders(scenario, s, s.units[WARSONG]!).map((u) => u.id)).toEqual([
      GORECHOSEN,
    ]);
    // Dromm (the champion) slain.
    const dromm = profileOf(scenario, unit).models.findIndex((m) => m.champion);
    unit.models[dromm]!.alive = false;
    expect(priestLevelOf(scenario, unit)).toBe(0);
    expect(eligibleUnbinders(scenario, s, s.units[WARSONG]!)).toEqual([]);
  });

  it('The Scent of Blood (Claws of Karanak): a Normal Move before the first turn (I461)', () => {
    let s = fresh([CLAWS, ALARIELLE], 'hero');
    s.round = 1;
    placeUnit(scenario, s, CLAWS, 20, 6);
    placeUnit(scenario, s, ALARIELLE, 30, 38);
    const ctx = ctxOf(s);
    EXT.startOfRound!(ctx, 0);
    expect(packChoice(s, 'The Scent of Blood')?.defaults).toEqual(['yes']);
    answer(ctx, 'The Scent of Blood', ['yes']);
    expect(engine.decision(s)).toMatchObject({ kind: 'place', unit: CLAWS, reason: 'normal' });
    const top = s.stack[s.stack.length - 1];
    expect(top?.t === 'place' && top.allowance).toBe(profileOf(scenario, s.units[CLAWS]!).move);
    const before = unitDistance(scenario, s.units[CLAWS]!, s.units[ALARIELLE]!);
    s = engine.apply(
      s,
      BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0) ?? engine.defaultAction(s),
    ).state;
    expect(s.stack.some((f) => f.t === 'place' && f.unit === CLAWS)).toBe(false);
    expect(unitDistance(scenario, s.units[CLAWS]!, s.units[ALARIELLE]!)).toBeLessThanOrEqual(
      before,
    );
    // Once a battle.
    const again = editable(s);
    EXT.startOfRound!(ctxOf(again), 0);
    expect(packChoice(again, 'The Scent of Blood')).toBeUndefined();
  });

  it('Pack Hunters (Claws of Karanak): crits on 5+ in combat wholly within 12" of Flesh Hounds or Karanak', () => {
    const s = fresh([CLAWS, HOUNDS, KARANAK, DRYADS], 'combat');
    placeUnit(scenario, s, CLAWS, 20, 10);
    placeUnit(scenario, s, HOUNDS, 50, 35);
    placeUnit(scenario, s, KARANAK, 5, 35);
    placeUnit(scenario, s, DRYADS, 30, 30);
    const sit = () => ({
      attacker: s.units[CLAWS]!,
      target: s.units[DRYADS]!,
      weapon: profileOf(scenario, s.units[CLAWS]!).weapons[0]!,
      mode: 'fight' as const,
    });
    expect(critOnOf(scenario, s, sit())).toBe(6);
    placeUnit(scenario, s, KARANAK, 22, 16);
    expect(critOnOf(scenario, s, sit())).toBe(5);
    placeUnit(scenario, s, KARANAK, 5, 35);
    placeUnit(scenario, s, HOUNDS, 22, 16);
    expect(critOnOf(scenario, s, sit())).toBe(5);
  });
});
