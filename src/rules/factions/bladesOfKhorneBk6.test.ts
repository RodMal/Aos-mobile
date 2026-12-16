import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import {
  commandNegated,
  effectsOnUnit,
  getAbility,
  unitGrants,
} from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { aliveCount, inCombat, profileOf, unitDistance } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, PackChoiceFrame, UnitId } from '../../engine/types.js';
import { attackModifiers } from '../core/modifiers.js';
import {
  BLADES_OF_KHORNE_EXTENSION as EXT,
  BLADES_OF_KHORNE_NPC,
  BLOOD_SACRIFICE_ID,
  BONE_CRUSHING_STRIKES_ID,
  BRING_ME_THEIR_SKULL_ID,
  DESECRATING_BLOOD_RUNES_ID,
  ICON_OF_THE_BLOOD_GOD_ID,
  KHORNE_PACK_ID,
  KILLER_OF_KINGS_ID,
  LORD_OF_THE_BLOODBOUND_ID,
  LORD_OF_THE_BRASS_STAMPEDE_ID,
  RAGE_OF_KHORNE_ID,
  SCORN_OF_SORCERY_ID,
  SLAUGHTEROUS_CHARGE_JUGGERNAUT_ID,
  TEMPERED_BY_FURY_ID,
  TROPHIES_ID,
  WHIPPED_TO_FURY_ID,
} from './bladesOfKhorne.js';

/** Every BK6 hero on one list (the test list need not be legal; the sims' lists are). */
const LIST: ArmyList = {
  id: 'bk6-test',
  title: 'BK6 test',
  faction: 'blades-of-khorne',
  formation: 'Murderhost',
  prayerLore: 'Blood Blessings of Khorne',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Mighty Lord of Khorne', regiment: 0, general: true },
    { name: 'Blood Warriors', regiment: 0 },
    { name: 'Skullgrinder', regiment: 1 },
    { name: 'Lord of Khorne on Juggernaut', regiment: 2 },
    { name: 'Mighty Skullcrushers', regiment: 2 },
    { name: 'Slaughterpriest', regiment: 3 },
    { name: 'Bloodsecrator', regiment: 4 },
    { name: 'Bloodstoker', regiment: 5 },
    { name: 'Deathbringer', regiment: 6 },
    { name: 'Realmgore Ritualist', regiment: 7 },
    { name: 'Bloodreavers', regiment: 0 },
  ],
};

const LORD = '0:0';
const WARRIORS = '0:1';
const GRINDER = '0:2';
const JUGGER = '0:3';
const CRUSHERS = '0:4';
const PRIEST = '0:5';
const SECRATOR = '0:6';
const STOKER = '0:7';
const DEATHBRINGER = '0:8';
const RITUALIST = '0:9';
const REAVERS = '0:10';
const ALARIELLE = '1:0';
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

const woundMod = (attacker: UnitId, target: UnitId, s: GameState, source: string) => {
  const a = s.units[attacker]!;
  return attackModifiers(scenario, s, {
    attacker: a,
    target: s.units[target]!,
    weapon: profileOf(scenario, a).weapons.find((w) => w.kind === 'melee')!,
    mode: 'fight',
  }).some((m) => m.stat === 'wound' && m.source === source);
};

describe('Blades of Khorne Bloodbound heroes (BK6)', () => {
  it('registers each ability with its BSData id and name', () => {
    const names = new Map<string, string>();
    for (const u of FACTIONS['blades-of-khorne']!.warscrolls) {
      for (const a of u.abilities) names.set(a.id, a.name);
    }
    const ids = [
      LORD_OF_THE_BLOODBOUND_ID,
      BRING_ME_THEIR_SKULL_ID,
      LORD_OF_THE_BRASS_STAMPEDE_ID,
      SLAUGHTEROUS_CHARGE_JUGGERNAUT_ID,
      SCORN_OF_SORCERY_ID,
      BLOOD_SACRIFICE_ID,
      ICON_OF_THE_BLOOD_GOD_ID,
      RAGE_OF_KHORNE_ID,
      WHIPPED_TO_FURY_ID,
      BONE_CRUSHING_STRIKES_ID,
      TEMPERED_BY_FURY_ID,
      TROPHIES_ID,
      KILLER_OF_KINGS_ID,
      DESECRATING_BLOOD_RUNES_ID,
    ];
    for (const id of ids) {
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });

  it('Lord of the Bloodbound: +1 to wound for Bloodbound Infantry wholly within 12"', () => {
    const s = fresh([LORD, WARRIORS, JUGGER, DRYADS], 'combat');
    placeNear(s, LORD, WARRIORS, 3);
    placeUnit(scenario, s, JUGGER, 20, 30);
    placeUnit(scenario, s, DRYADS, 60, 40);
    expect(woundMod(WARRIORS, DRYADS, s, 'Lord of the Bloodbound')).toBe(true);
    // Not Cavalry.
    expect(woundMod(JUGGER, DRYADS, s, 'Lord of the Bloodbound')).toBe(false);
    placeUnit(scenario, s, WARRIORS, 60, 22);
    expect(woundMod(WARRIORS, DRYADS, s, 'Lord of the Bloodbound')).toBe(false);
  });

  it("'Bring Me Their Skull!': another Bloodbound Infantry Hero has Strike-first for the turn", () => {
    const s = fresh([LORD, GRINDER, WARRIORS, DRYADS], 'combat');
    placeNear(s, LORD, GRINDER, 3);
    placeUnit(scenario, s, WARRIORS, 20, 30);
    placeUnit(scenario, s, DRYADS, 60, 40);
    const option = EXT.startOfCombatOptions!(scenario, s, 0).find(
      (o) => o.abilityId === BRING_ME_THEIR_SKULL_ID,
    );
    expect(option).toMatchObject({ unit: LORD, targets: [GRINDER] });
    // Not in the opponent's combat phase.
    s.active = 1;
    expect(
      EXT.startOfCombatOptions!(scenario, s, 0).some(
        (o) => o.abilityId === BRING_ME_THEIR_SKULL_ID,
      ),
    ).toBe(false);
    s.active = 0;
    // The NPC uses it on a hero in combat.
    placeNear(s, GRINDER, DRYADS, 0.5, 23, 22);
    const options = EXT.startOfCombatOptions!(scenario, s, 0);
    s.stack.push({ t: 'reaction', player: 0, options, trigger: 'start:combat', window: true });
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0)).toMatchObject({
      abilityId: BRING_ME_THEIR_SKULL_ID,
      target: GRINDER,
    });
    s.stack = [];
    EXT.useAbility!(ctxOf(s), {
      t: 'ability',
      unit: LORD,
      abilityId: BRING_ME_THEIR_SKULL_ID,
      target: GRINDER,
    });
    expect(unitGrants(scenario, s, s.units[GRINDER]!).keywords).toContain('STRIKE-FIRST');
    // Once per turn.
    expect(
      EXT.startOfCombatOptions!(scenario, s, 0).some(
        (o) => o.abilityId === BRING_ME_THEIR_SKULL_ID,
      ),
    ).toBe(false);
  });

  it('Lord of the Brass Stampede: +1 to charge rolls for Khorne Cavalry once it charged (I418)', () => {
    const s = fresh([JUGGER, CRUSHERS, WARRIORS], 'charge');
    placeNear(s, JUGGER, CRUSHERS, 2);
    placeUnit(scenario, s, WARRIORS, 20, 32);
    const crushers = s.units[CRUSHERS]!;
    expect(unitGrants(scenario, s, crushers).chargeRollModifier ?? 0).toBe(0);
    s.units[JUGGER]!.charged = true;
    expect(unitGrants(scenario, s, crushers).chargeRollModifier).toBe(1);
    // Not Infantry.
    expect(unitGrants(scenario, s, s.units[WARRIORS]!).chargeRollModifier ?? 0).toBe(0);
  });

  it('Slaughterous Charge: D3 on a unit within 1" after charging; 2+ is that much mortal damage', () => {
    const s = fresh([JUGGER, DRYCHA], 'charge');
    placeNear(s, JUGGER, DRYCHA, 0.5);
    const hasOption = () =>
      engine
        .unitOptions(s, JUGGER)
        .some((o) => o.t === 'ability' && o.abilityId === SLAUGHTEROUS_CHARGE_JUGGERNAUT_ID);
    expect(hasOption()).toBe(false);
    s.units[JUGGER]!.charged = true;
    expect(hasOption()).toBe(true);
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, {
      t: 'ability',
      unit: JUGGER,
      abilityId: SLAUGHTEROUS_CHARGE_JUGGERNAUT_ID,
      target: DRYCHA,
    });
    const die = rollOf(ctx.events, 'Slaughterous Charge')[0]!;
    expect(s.units[DRYCHA]!.damage).toBe(die >= 2 ? die : 0);
    expect(hasOption()).toBe(false);
    // In the opponent's charge phase too (a counter-charge).
    const s2 = fresh([JUGGER, DRYCHA], 'charge');
    placeNear(s2, JUGGER, DRYCHA, 0.5);
    s2.active = 1;
    s2.units[JUGGER]!.charged = true;
    expect(EXT.endOfPhaseOptions!(scenario, s2, 0)).toContainEqual(
      expect.objectContaining({ abilityId: SLAUGHTEROUS_CHARGE_JUGGERNAUT_ID, targets: [DRYCHA] }),
    );
  });

  it('Scorn of Sorcery: unbinds as if it had Wizard (1)', () => {
    expect(getAbility(SCORN_OF_SORCERY_ID)?.unbindsAsWizard).toBe(true);
  });

  it('Blood Sacrifice: D3 on a unit in combat range; 2+: that much mortal damage and 1 ritual point', () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = fresh([PRIEST, DRYADS], 'hero', seed);
      placeNear(s, PRIEST, DRYADS, 1);
      s.rng = seed;
      const option = engine
        .unitOptions(s, PRIEST)
        .find((o) => o.t === 'ability' && o.abilityId === BLOOD_SACRIFICE_ID);
      expect(option).toMatchObject({ targets: [DRYADS] });
      const ctx = ctxOf(s);
      EXT.useAbility!(ctx, {
        t: 'ability',
        unit: PRIEST,
        abilityId: BLOOD_SACRIFICE_ID,
        target: DRYADS,
      });
      const die = rollOf(ctx.events, 'Blood Sacrifice')[0]!;
      if (die < 2) {
        expect(s.units[PRIEST]!.ritualPoints ?? 0).toBe(0);
        continue;
      }
      expect(s.units[PRIEST]!.ritualPoints).toBe(1);
      expect(aliveCount(s.units[DRYADS]!)).toBe(s.units[DRYADS]!.models.length - die);
      // Once per turn.
      expect(
        engine
          .unitOptions(s, PRIEST)
          .some((o) => o.t === 'ability' && o.abilityId === BLOOD_SACRIFICE_ID),
      ).toBe(false);
      // In the opponent's hero phase too.
      const s2 = fresh([PRIEST, DRYADS]);
      placeNear(s2, PRIEST, DRYADS, 1);
      s2.active = 1;
      expect(EXT.endOfPhaseOptions!(scenario, s2, 0)).toContainEqual(
        expect.objectContaining({ abilityId: BLOOD_SACRIFICE_ID, targets: [DRYADS] }),
      );
      return;
    }
    throw new Error('no seed rolled 2+');
  });

  it('Icon of the Blood God: 3 more rally rolls for Bloodbound units wholly within 12"', () => {
    const s = fresh([SECRATOR, WARRIORS, DRYADS]);
    placeNear(s, SECRATOR, WARRIORS, 3);
    placeUnit(scenario, s, DRYADS, 60, 40);
    expect(unitGrants(scenario, s, s.units[WARRIORS]!).extraRallyRolls).toBe(3);
    expect(unitGrants(scenario, s, s.units[DRYADS]!).extraRallyRolls ?? 0).toBe(0);
    placeUnit(scenario, s, WARRIORS, 60, 22);
    expect(unitGrants(scenario, s, s.units[WARRIORS]!).extraRallyRolls ?? 0).toBe(0);
  });

  it('Rage of Khorne: +1 Attacks to Bloodbound melee weapons for the turn, once per battle', () => {
    const s = fresh([SECRATOR, WARRIORS, DRYADS], 'combat');
    placeUnit(scenario, s, SECRATOR, 20, 22);
    placeUnit(scenario, s, WARRIORS, 40, 22);
    placeUnit(scenario, s, DRYADS, 60, 40);
    const option = EXT.startOfCombatOptions!(scenario, s, 0).find(
      (o) => o.abilityId === RAGE_OF_KHORNE_ID,
    );
    expect(option).toMatchObject({ unit: SECRATOR });
    // The NPC keeps it for a phase with 2 or more Bloodbound units in combat.
    const npcRage = () => {
      const options = EXT.startOfCombatOptions!(scenario, s, 0);
      s.stack = [{ t: 'reaction', player: 0, options, trigger: 'start:combat', window: true }];
      const action = BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0);
      s.stack = [];
      return action?.t === 'ability' && action.abilityId === RAGE_OF_KHORNE_ID;
    };
    expect(npcRage()).toBe(false);
    placeNear(s, DRYADS, SECRATOR, 0.5, 40, 40);
    for (let dx = 30; dx > 0; dx -= 0.1) {
      placeUnit(scenario, s, WARRIORS, 40 - dx, 40);
      if (unitDistance(scenario, s.units[DRYADS]!, s.units[WARRIORS]!) <= 0.5) break;
    }
    expect(inCombat(scenario, s, s.units[WARRIORS]!)).toBe(true);
    expect(inCombat(scenario, s, s.units[SECRATOR]!)).toBe(true);
    expect(npcRage()).toBe(true);
    EXT.useAbility!(ctxOf(s), { t: 'ability', unit: SECRATOR, abilityId: RAGE_OF_KHORNE_ID });
    const eff = (s.effects ?? []).find((e) => e.id === RAGE_OF_KHORNE_ID)!;
    expect(eff.expires).toBe('turn');
    const warriors = s.units[WARRIORS]!;
    const w = profileOf(scenario, warriors).weapons.find((x) => x.kind === 'melee')!;
    const rage = getAbility(RAGE_OF_KHORNE_ID)!.effectWeaponFor!;
    expect(rage(eff, warriors, w, scenario, s).attacks.plus).toBe(w.attacks.plus + 1);
    const dryads = s.units[DRYADS]!;
    const dw = profileOf(scenario, dryads).weapons.find((x) => x.kind === 'melee')!;
    expect(rage(eff, dryads, dw, scenario, s).attacks).toEqual(dw.attacks);
    // Once per battle.
    s.players[0].usedOncePerTurn = [];
    expect(
      EXT.startOfCombatOptions!(scenario, s, 0).some((o) => o.abilityId === RAGE_OF_KHORNE_ID),
    ).toBe(false);
  });

  it('Whipped to Fury: a non-Hero Bloodbound unit in combat range can charge after running', () => {
    const s = fresh([STOKER, WARRIORS, GRINDER, DRYADS], 'movement');
    placeNear(s, STOKER, WARRIORS, 1);
    placeUnit(scenario, s, GRINDER, 20, 25);
    placeUnit(scenario, s, DRYADS, 60, 40);
    const option = engine
      .unitOptions(s, STOKER)
      .find((o) => o.t === 'ability' && o.abilityId === WHIPPED_TO_FURY_ID);
    expect(option).toMatchObject({ targets: [WARRIORS] });
    // The NPC uses it.
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0)).toMatchObject({
      abilityId: WHIPPED_TO_FURY_ID,
      target: WARRIORS,
    });
    const after = engine.apply(s, {
      t: 'ability',
      unit: STOKER,
      abilityId: WHIPPED_TO_FURY_ID,
      target: WARRIORS,
    }).state;
    expect(unitGrants(scenario, after, after.units[WARRIORS]!).runAndCharge).toBe(true);
    expect(
      engine
        .unitOptions(after, STOKER)
        .some((o) => o.t === 'ability' && o.abilityId === WHIPPED_TO_FURY_ID),
    ).toBe(false);
  });

  it("Bone-crushing Strikes: D6 up to the target's Control gives it Strike-last (I419)", () => {
    let both = 0;
    for (let seed = 1; seed < 60 && both < 3; seed++) {
      const s = fresh([GRINDER, DRYADS], 'combat', seed);
      placeNear(s, GRINDER, DRYADS, 0.5);
      s.rng = seed;
      const option = EXT.startOfCombatOptions!(scenario, s, 0).find(
        (o) => o.abilityId === BONE_CRUSHING_STRIKES_ID,
      );
      expect(option).toMatchObject({ unit: GRINDER, targets: [DRYADS] });
      const ctx = ctxOf(s);
      EXT.useAbility!(ctx, {
        t: 'ability',
        unit: GRINDER,
        abilityId: BONE_CRUSHING_STRIKES_ID,
        target: DRYADS,
      });
      const die = rollOf(ctx.events, 'Bone-crushing Strikes')[0]!;
      const control = profileOf(scenario, s.units[DRYADS]!).control;
      const last = unitGrants(scenario, s, s.units[DRYADS]!).keywords?.includes('STRIKE-LAST');
      expect(last ?? false).toBe(die <= control);
      if (die <= control) both |= 1;
      else both |= 2;
    }
    expect(both).toBe(3);
  });

  it('Tempered by Fury: asked at the start of round 1; +1 Rend to the picked weapon (I420)', () => {
    const s = fresh([GRINDER, LORD, DRYADS]);
    placeNear(s, GRINDER, LORD, 3);
    placeUnit(scenario, s, DRYADS, 60, 40);
    s.round = 1;
    const ctx = ctxOf(s);
    EXT.startOfRound!(ctx, 0);
    const frame = s.stack.pop() as PackChoiceFrame;
    expect(frame).toMatchObject({ t: 'packChoice', key: 'khorneTempered' });
    const pick = frame.options[0]!.id;
    expect(pick.startsWith(`${LORD}|`)).toBe(true);
    EXT.onChoice!(ctx, frame, [pick]);
    const eff = effectsOnUnit(s, LORD).find((e) => e.id === TEMPERED_BY_FURY_ID)!;
    expect(eff.expires).toBe('battle');
    const lord = s.units[LORD]!;
    const weaponName = pick.split('|')[1]!;
    const w = profileOf(scenario, lord).weapons.find((x) => x.name === weaponName)!;
    const tempered = getAbility(TEMPERED_BY_FURY_ID)!.effectWeaponFor!;
    expect(tempered(eff, lord, w, scenario, s).rend).toBe(w.rend + 1);
    // Once per battle.
    EXT.startOfRound!(ctxOf(s), 0);
    expect(s.stack).toEqual([]);
  });

  it('Trophies of Glorious Deaths: on a 5+ an enemy command within 8" has no effect', () => {
    const s = fresh([DEATHBRINGER, DRYADS, DRYCHA]);
    placeNear(s, DEATHBRINGER, DRYADS, 5);
    placeUnit(scenario, s, DRYCHA, 60, 40);
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(effectsOnUnit(s, DRYADS).some((e) => e.id.startsWith(TROPHIES_ID))).toBe(true);
    let negated = 0;
    let rolled = 0;
    for (let seed = 1; seed < 40; seed++) {
      s.rng = seed;
      const ctx = ctxOf(s);
      const no = commandNegated(ctx, s.units[DRYADS]!);
      const die = rollOf(ctx.events, 'Trophies of Glorious Deaths')[0]!;
      rolled++;
      expect(no).toBe(die >= 5);
      if (no) negated++;
    }
    expect(negated).toBeGreaterThan(0);
    expect(negated).toBeLessThan(rolled);
    // Out of range: no roll.
    const ctx = ctxOf(s);
    expect(commandNegated(ctx, s.units[DRYCHA]!)).toBe(false);
    expect(rollOf(ctx.events, 'Trophies')).toEqual([]);
  });

  it('Killer of Kings: 2D6 for each enemy in combat; above its Health, 1 model is slain (I421)', () => {
    const s = fresh([DEATHBRINGER, DRYADS, ALARIELLE], 'combat');
    placeNear(s, DEATHBRINGER, DRYADS, 0.5);
    placeUnit(scenario, s, ALARIELLE, 60, 40);
    const before = aliveCount(s.units[DRYADS]!);
    const ctx = ctxOf(s);
    EXT.turnEndChoices!(ctx, 0);
    const dice = rollOf(ctx.events, 'Killer of Kings');
    expect(dice).toHaveLength(2);
    // Dryads have Health 1: 2D6 always exceeds it.
    expect(profileOf(scenario, s.units[DRYADS]!).health).toBe(1);
    expect(aliveCount(s.units[DRYADS]!)).toBe(before - 1);
    expect(rollOf(ctx.events, 'Killer of Kings on Alarielle')).toEqual([]);
    // Once per turn.
    const ctx2 = ctxOf(s);
    EXT.turnEndChoices!(ctx2, 0);
    expect(rollOf(ctx2.events, 'Killer of Kings')).toEqual([]);
  });

  it('Desecrating Blood Runes: +1 to wound for Bloodbound combat attacks wholly within 12"', () => {
    const s = fresh([RITUALIST, WARRIORS, REAVERS, DRYADS], 'movement');
    const obj = scenario.battlefield.objectives[0]!;
    placeUnit(scenario, s, RITUALIST, obj.x, obj.y + 1.5);
    placeUnit(scenario, s, WARRIORS, obj.x + 4, obj.y);
    placeUnit(scenario, s, REAVERS, obj.x + 30, obj.y);
    placeUnit(scenario, s, DRYADS, 2, 2);
    const option = engine
      .unitOptions(s, RITUALIST)
      .find((o) => o.t === 'ability' && o.abilityId === DESECRATING_BLOOD_RUNES_ID);
    expect(option).toBeDefined();
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, { t: 'ability', unit: RITUALIST, abilityId: DESECRATING_BLOOD_RUNES_ID });
    const frame = s.stack.pop() as PackChoiceFrame;
    expect(frame).toMatchObject({ t: 'packChoice', key: 'khorneRunes' });
    expect(frame.defaults?.[0]).toBe(`objective|${obj.id}`);
    EXT.onChoice!(ctx, frame, frame.defaults!);
    s.phase = 'combat';
    expect(woundMod(WARRIORS, DRYADS, s, 'Desecrating Blood Runes')).toBe(true);
    expect(woundMod(REAVERS, DRYADS, s, 'Desecrating Blood Runes')).toBe(false);
    // Once per battle.
    s.phase = 'movement';
    s.players[0].usedOncePerTurn = [];
    expect(
      engine
        .unitOptions(s, RITUALIST)
        .some((o) => o.t === 'ability' && o.abilityId === DESECRATING_BLOOD_RUNES_ID),
    ).toBe(false);
  });
});
