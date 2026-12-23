import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import {
  controlScoreBonusOf,
  critOnOf,
  getAbility,
  unitGrants,
} from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import {
  aliveCount,
  modelFootprint,
  profileOf,
  unitDistance,
  unitFootprints,
} from '../../engine/query.js';
import { footprintGap } from '../../geom/index.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, PackChoiceFrame, UnitId } from '../../engine/types.js';
import { attackModifiers } from '../core/modifiers.js';
import { controlScores } from '../core/objectives.js';
import {
  BLADES_OF_KHORNE_EXTENSION as EXT,
  BLADES_OF_KHORNE_NPC,
  BLOOD_FOR_THE_BLOOD_GOD_REAVERS_ID,
  BLOODFURY_ID,
  bloodfuryTargets,
  CRIMSON_HAZE_ID,
  FEAST_UPON_THEIR_BONES_ID,
  HORRIFIC_PREDATORS_ID,
  KHORNE_PACK_ID,
  NO_RESPITE_ID,
  ONLY_THE_WORTHY_ID,
  SLAUGHTEROUS_CHARGE_SKULLCRUSHERS_ID,
  TRIAL_OF_SKULLS_ID,
} from './bladesOfKhorne.js';

/** Every BK6b unit on one list (the test list need not be legal; the sims' lists are). */
const LIST: ArmyList = {
  id: 'bk6b-test',
  title: 'BK6b test',
  faction: 'blades-of-khorne',
  formation: 'Murderhost',
  prayerLore: 'Blood Blessings of Khorne',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Mighty Lord of Khorne', regiment: 0, general: true },
    { name: 'Bloodreavers', regiment: 0 },
    { name: 'Blood Warriors', regiment: 0 },
    { name: 'Blood Warriors (Scourge of Aqshy)', regiment: 0, reinforced: true },
    { name: 'Skullreapers', regiment: 0 },
    { name: 'Wrathmongers', regiment: 0 },
    { name: 'Khorgorath', regiment: 0 },
    { name: 'Mighty Skullcrushers', regiment: 0 },
  ],
};

const REAVERS = '0:1';
const WARRIORS = '0:2';
const WORTHY = '0:3';
const REAPERS = '0:4';
const WRATH = '0:5';
const KHORGORATH = '0:6';
const CRUSHERS = '0:7';
const DRYCHA = '1:3';
const DRYADS = '1:6';

const scenario = createScenario([LIST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

/** Player 0's `phase` with only `ids` on the battlefield (and nothing waiting). */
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

const meleeOf = (s: GameState, id: UnitId) =>
  profileOf(scenario, s.units[id]!).weapons.find((w) => w.kind === 'melee')!;

const sourcesOf = (s: GameState, attacker: UnitId, target: UnitId) =>
  attackModifiers(scenario, s, {
    attacker: s.units[attacker]!,
    target: s.units[target]!,
    weapon: meleeOf(s, attacker),
    mode: 'fight',
  }).map((m) => `${m.stat}:${m.source}`);

describe('Blades of Khorne Bloodbound units (BK6b)', () => {
  it('registers each ability with its BSData id and name', () => {
    const names = new Map<string, string>();
    for (const ws of FACTIONS['blades-of-khorne']!.warscrolls) {
      for (const a of ws.abilities) names.set(a.id, a.name);
    }
    const ids = [
      BLOOD_FOR_THE_BLOOD_GOD_REAVERS_ID,
      NO_RESPITE_ID,
      ONLY_THE_WORTHY_ID,
      TRIAL_OF_SKULLS_ID,
      BLOODFURY_ID,
      CRIMSON_HAZE_ID,
      HORRIFIC_PREDATORS_ID,
      FEAST_UPON_THEIR_BONES_ID,
      SLAUGHTEROUS_CHARGE_SKULLCRUSHERS_ID,
    ];
    for (const id of ids) {
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });

  it('Blood for the Blood God!: +1 Rend to its melee weapons if it charged this turn', () => {
    const s = fresh([REAVERS]);
    const reavers = s.units[REAVERS]!;
    const w = meleeOf(s, REAVERS);
    const rule = getAbility(BLOOD_FOR_THE_BLOOD_GOD_REAVERS_ID)!.weaponFor!;
    expect(rule(reavers, w, scenario, s).rend).toBe(w.rend);
    reavers.charged = true;
    expect(rule(reavers, w, scenario, s).rend).toBe(w.rend + 1);
  });

  it("No Respite: Ward (5+) while contesting an objective you don't control", () => {
    const s = fresh([WARRIORS]);
    const obj = scenario.battlefield.objectives[0]!;
    placeUnit(scenario, s, WARRIORS, obj.x, obj.y);
    expect(unitGrants(scenario, s, s.units[WARRIORS]!).ward).toBe(5);
    s.objectives.find((o) => o.id === obj.id)!.controller = 0;
    expect(unitGrants(scenario, s, s.units[WARRIORS]!).ward).toBeUndefined();
    s.objectives.find((o) => o.id === obj.id)!.controller = 1;
    expect(unitGrants(scenario, s, s.units[WARRIORS]!).ward).toBe(5);
    placeUnit(scenario, s, WARRIORS, 2, 2);
    expect(unitGrants(scenario, s, s.units[WARRIORS]!).ward).toBeUndefined();
  });

  it('Only the Worthy: +1 charge, +1 hit, +1 wound, then double Attacks and crits on 5+ (I423)', () => {
    const s = fresh([WORTHY, DRYADS], 'combat');
    placeNear(s, WORTHY, DRYADS, 0.5);
    const unit = s.units[WORTHY]!;
    expect(unit.models).toHaveLength(20);
    const w = meleeOf(s, WORTHY);
    const rule = getAbility(ONLY_THE_WORTHY_ID)!.weaponFor!;
    const crit = () =>
      critOnOf(scenario, s, { attacker: unit, target: s.units[DRYADS]!, weapon: w, mode: 'fight' });
    const slay = (n: number) => {
      for (let i = 0; i < n; i++) unit.models[19 - i]!.alive = false;
    };
    expect(unitGrants(scenario, s, unit).chargeRollModifier ?? 0).toBe(0);
    slay(1);
    expect(unitGrants(scenario, s, unit).chargeRollModifier).toBe(1);
    expect(sourcesOf(s, WORTHY, DRYADS)).not.toContain('hit:Only the Worthy');
    slay(4);
    expect(sourcesOf(s, WORTHY, DRYADS)).toContain('hit:Only the Worthy');
    expect(sourcesOf(s, WORTHY, DRYADS)).not.toContain('wound:Only the Worthy');
    slay(8);
    expect(sourcesOf(s, WORTHY, DRYADS)).toContain('wound:Only the Worthy');
    expect(rule(unit, w, scenario, s).attacks).toEqual(w.attacks);
    expect(crit()).toBe(6);
    slay(16);
    expect(rule(unit, w, scenario, s).attacks.plus).toBe(w.attacks.plus * 2);
    expect(crit()).toBe(5);
    // A returned model no longer counts as slain.
    unit.models[4]!.alive = true;
    expect(crit()).toBe(6);
  });

  it('Trial of Skulls: +8 control score while in combat', () => {
    const s = fresh([REAPERS, DRYADS], 'combat');
    placeNear(s, REAPERS, DRYADS, 0.5);
    expect(controlScoreBonusOf(scenario, s, s.units[REAPERS]!)).toBe(8);
    placeUnit(scenario, s, DRYADS, 60, 40);
    expect(controlScoreBonusOf(scenario, s, s.units[REAPERS]!)).toBe(0);
  });

  it('Bloodfury: win the roll-off, and a model attacks a unit its owner picks (I426)', () => {
    let won = false;
    let lost = false;
    let asked = false;
    for (let seed = 1; seed < 60 && !(asked && lost); seed++) {
      const s = fresh([WRATH, DRYADS, DRYCHA], 'combat', seed);
      placeNear(s, WRATH, DRYADS, 1);
      // Drycha just below the model Bloodfury picks, within 3" of it.
      const pick = bloodfuryTargets(scenario, s, 0)[0]!;
      const m = s.units[DRYADS]!.models[pick.model]!;
      for (let dy = 12; dy > 0; dy -= 0.1) {
        placeUnit(scenario, s, DRYCHA, m.x, m.y - dy);
        const gap = Math.min(
          ...unitFootprints(scenario, s.units[DRYCHA]!).map((f) =>
            footprintGap(f, modelFootprint(scenario, s.units[DRYADS]!, pick.model)),
          ),
        );
        if (gap <= 2) break;
      }
      s.rng = seed;
      const ctx = ctxOf(s);
      EXT.turnEndChoices!(ctx, 0);
      const dice = rollOf(ctx.events, 'Bloodfury roll-off');
      expect(dice).toHaveLength(2);
      expect(s.players[0].usedOncePerTurn).toContain(BLOODFURY_ID);
      const frame = s.stack.find((f) => f.t === 'packChoice' && f.key === 'khorneBloodfury');
      const roll = ctx.events.filter((e) => e.t === 'roll' && e.label === 'Bloodfury roll-off');
      const last = roll[roll.length - 1];
      const mine = last?.t === 'roll' ? last.dice[0]! : 0;
      const theirs = last?.t === 'roll' ? last.dice[1]! : 0;
      if (mine < theirs) {
        expect(frame).toBeUndefined();
        lost = true;
        continue;
      }
      won = true;
      const visible = frame as PackChoiceFrame | undefined;
      if (!visible) {
        // Only the target's own unit was in range: the attacks were resolved at once.
        expect(ctx.events.some((e) => e.t === 'note' && e.text.startsWith('Bloodfury:'))).toBe(
          true,
        );
        continue;
      }
      asked = true;
      expect(visible.player).toBe(1);
      expect(visible.options.map((o) => o.id)).toContain(DRYADS);
      s.stack = s.stack.filter((f) => f !== visible);
      const before = s.units[DRYADS]!.damage + (10 - aliveCount(s.units[DRYADS]!));
      EXT.onChoice!(ctx, visible, [DRYADS]);
      const note = ctx.events.find((e) => e.t === 'note' && e.text.startsWith('Bloodfury:'));
      expect(note?.t === 'note' ? note.text : '').toContain('Dryads');
      expect(s.units[DRYADS]!.damage + (10 - aliveCount(s.units[DRYADS]!))).toBeGreaterThanOrEqual(
        before,
      );
      // Once per turn.
      const ctx2 = ctxOf(s);
      EXT.turnEndChoices!(ctx2, 0);
      expect(rollOf(ctx2.events, 'Bloodfury')).toEqual([]);
    }
    expect(won && lost && asked).toBe(true);
  });

  it('Bloodfury goes on with the units still in range when the picked one has moved away', () => {
    for (let seed = 1; seed < 60; seed++) {
      const s = fresh([WRATH, DRYADS, DRYCHA], 'combat', seed);
      placeNear(s, WRATH, DRYADS, 1);
      const pick = bloodfuryTargets(scenario, s, 0)[0]!;
      const m = s.units[DRYADS]!.models[pick.model]!;
      placeUnit(scenario, s, DRYCHA, m.x, m.y - 3);
      s.rng = seed;
      const ctx = ctxOf(s);
      EXT.turnEndChoices!(ctx, 0);
      const frame = s.stack.find((f) => f.t === 'packChoice' && f.key === 'khorneBloodfury');
      if (frame?.t !== 'packChoice' || frame.options.length < 2) continue;
      // Another end-of-turn ability takes the other unit away before this question is answered.
      const attacker = String(frame.data?.unit);
      const gone = attacker === DRYADS ? DRYCHA : DRYADS;
      expect(frame.options.map((o) => o.id)).toContain(gone);
      s.units[gone]!.status = 'destroyed';
      s.stack = s.stack.filter((f) => f !== frame);
      const events = ctx.events.length;
      EXT.onChoice!(ctx, frame, [gone]);
      const note = ctx.events
        .slice(events)
        .find((e) => e.t === 'note' && e.text.startsWith('Bloodfury:'));
      const name = s.units[attacker]!.name;
      expect(note?.t === 'note' ? note.text : '').toContain(`attacks ${name}`);
      return;
    }
    throw new Error('no seed asked who Bloodfury hits');
  });

  it('Crimson Haze: +1 Attacks for other Bloodbound units wholly within 12" while it is in combat', () => {
    const s = fresh([WRATH, WARRIORS, DRYADS], 'combat');
    placeNear(s, WRATH, DRYADS, 0.5);
    placeUnit(scenario, s, WARRIORS, 20, 28);
    EXT.startOfTurn!(ctxOf(s), 0);
    const eff = (s.effects ?? []).find((e) => e.id.startsWith(CRIMSON_HAZE_ID))!;
    const rule = getAbility(eff.id)!.effectWeaponFor!;
    const attacks = (id: UnitId) =>
      rule(eff, s.units[id]!, meleeOf(s, id), scenario, s).attacks.plus -
      meleeOf(s, id).attacks.plus;
    expect(attacks(WARRIORS)).toBe(1);
    expect(attacks(WRATH)).toBe(0);
    expect(attacks(DRYADS)).toBe(0);
    placeUnit(scenario, s, DRYADS, 60, 40);
    expect(attacks(WARRIORS)).toBe(0);
  });

  it('Horrific Predators: on a 3+ the target cannot use commands for the rest of the turn', () => {
    let both = 0;
    for (let seed = 1; seed < 40 && both < 3; seed++) {
      const s = fresh([KHORGORATH, DRYADS], 'combat', seed);
      placeNear(s, KHORGORATH, DRYADS, 0.5);
      s.rng = seed;
      const options = EXT.startOfCombatOptions!(scenario, s, 0);
      expect(options.find((o) => o.abilityId === HORRIFIC_PREDATORS_ID)).toMatchObject({
        unit: KHORGORATH,
        targets: [DRYADS],
      });
      // The NPC uses it.
      s.stack.push({ t: 'reaction', player: 0, options, trigger: 'start:combat', window: true });
      expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0)).toMatchObject({
        abilityId: HORRIFIC_PREDATORS_ID,
        target: DRYADS,
      });
      s.stack = [];
      const ctx = ctxOf(s);
      EXT.useAbility!(ctx, {
        t: 'ability',
        unit: KHORGORATH,
        abilityId: HORRIFIC_PREDATORS_ID,
        target: DRYADS,
      });
      const die = rollOf(ctx.events, 'Horrific Predators')[0]!;
      const blocked = unitGrants(scenario, s, s.units[DRYADS]!).cannotUseCommands ?? false;
      expect(blocked).toBe(die >= 3);
      both |= blocked ? 1 : 2;
      expect(
        EXT.startOfCombatOptions!(scenario, s, 0).some(
          (o) => o.abilityId === HORRIFIC_PREDATORS_ID,
        ),
      ).toBe(false);
    }
    expect(both).toBe(3);
  });

  it('Feast Upon Their Bones: -3 control score for enemy non-Monsters in combat with it (I425)', () => {
    const s = fresh([KHORGORATH, DRYADS, DRYCHA], 'combat');
    const obj = scenario.battlefield.objectives[0]!;
    placeNear(s, DRYADS, KHORGORATH, 0.5, obj.x, obj.y);
    placeUnit(scenario, s, DRYCHA, 2, 2);
    const dryads = () => controlScores(scenario, s).get(obj.id)![1];
    const before = dryads();
    expect(before).toBeGreaterThan(0);
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(dryads()).toBe(Math.max(0, before - 3));
    // In the opponent's turn too; a score is never below 0.
    s.effects = [];
    s.active = 1;
    // Keep the two models nearest the Khorgorath (on its right).
    const models = s.units[DRYADS]!.models;
    const keep = models
      .map((m, i) => ({ x: m.x, i }))
      .sort((a, b) => b.x - a.x)
      .slice(0, 2)
      .map((m) => m.i);
    models.forEach((m, i) => (m.alive = keep.includes(i)));
    const few = dryads();
    expect(few).toBeGreaterThan(0);
    expect(few).toBeLessThan(3);
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(dryads()).toBe(0);
    // Not a Monster.
    s.effects = [];
    placeNear(s, DRYCHA, KHORGORATH, 0.5, obj.x, obj.y);
    placeUnit(scenario, s, DRYADS, 2, 2);
    const drycha = dryads();
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(dryads()).toBe(drycha);
  });

  it('Slaughterous Charge (Mighty Skullcrushers): D3 on a unit within 1"; 2+ is that much mortal damage', () => {
    const s = fresh([CRUSHERS, DRYCHA], 'charge');
    placeNear(s, CRUSHERS, DRYCHA, 0.5);
    const hasOption = () =>
      engine
        .unitOptions(s, CRUSHERS)
        .some((o) => o.t === 'ability' && o.abilityId === SLAUGHTEROUS_CHARGE_SKULLCRUSHERS_ID);
    expect(hasOption()).toBe(false);
    s.units[CRUSHERS]!.charged = true;
    expect(hasOption()).toBe(true);
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, {
      t: 'ability',
      unit: CRUSHERS,
      abilityId: SLAUGHTEROUS_CHARGE_SKULLCRUSHERS_ID,
      target: DRYCHA,
    });
    const die = rollOf(ctx.events, 'Slaughterous Charge')[0]!;
    expect(s.units[DRYCHA]!.damage).toBe(die >= 2 ? die : 0);
    expect(hasOption()).toBe(false);
  });
});
