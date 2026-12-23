import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import { effectsOnUnit, getAbility, unitGrants } from '../../engine/abilities/effects.js';
import { eligibleUnbinders } from '../../engine/abilities/magic.js';
import { usedWeapon } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { reserveDeployDef } from '../../engine/reserve.js';
import { formPlacement, profileOf, unitDistance, unitsWithin } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { Action, GameEvent, PackChoiceFrame, UnitId } from '../../engine/types.js';
import {
  ASCENDED_WARLORD_ID,
  BESTIAL_LEAP_ID,
  BLADES_OF_KHORNE_EXTENSION as EXT,
  BLADES_OF_KHORNE_NPC,
  BORNE_ON_WINGS_OF_BLOOD_ID,
  BRASS_COLLAR_OF_KHORNE_ID,
  DRAWN_BY_BLOOD_ID,
  FIRST_OF_THE_PACK_ID,
  FLESH_HOUNDS_BEAST_ID,
  GAZE_OF_KHORNE_ID,
  HEROES_BANE_ID,
  KHORNE_PACK_ID,
  LOATHE_THE_ARCANE_ID,
  MASTER_OF_THE_GORETIDE_ID,
  MURDEROUS_PARAGON_ID,
  PREY_OF_THE_BLOOD_GOD_ID,
  quarryOf,
  REALITY_SPLITTING_AXE_ASCENDED_ID,
  REALITY_SPLITTING_AXE_ID,
  RED_ANGEL_OF_SLAUGHTER_ID,
  RETINUE_OF_BLOOD_ID,
  soaringUnits,
  STALK_THE_PREY_ID,
  THE_ETERNAL_DUEL_ID,
  THE_SLAUGHTERBORN_ID,
} from './bladesOfKhorne.js';

/** Every named character of BK6e on one list (the test list need not be legal). */
const LIST: ArmyList = {
  id: 'bk6e-test',
  title: 'BK6e test',
  faction: 'blades-of-khorne',
  formation: 'Murderhost',
  prayerLore: 'Blood Blessings of Khorne',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Karanak', regiment: 0, general: true },
    { name: 'Flesh Hounds', regiment: 0 },
    { name: 'Skulltaker', regiment: 1 },
    { name: 'Valkia the Bloody', regiment: 2 },
    { name: 'Skarr Bloodwrath', regiment: 3 },
    { name: 'Wrathmongers', regiment: 3 },
    { name: 'Khorgos Khul', regiment: 4 },
    { name: 'Blood Warriors', regiment: 4 },
    { name: 'Khul Ascended', regiment: 5 },
    { name: 'Scyla Anfingrimm', regiment: 6 },
  ],
};

const KARANAK = '0:0';
const HOUNDS = '0:1';
const SKULLTAKER = '0:2';
const VALKIA = '0:3';
const SKARR = '0:4';
const WRATHMONGERS = '0:5';
const KHORGOS = '0:6';
const WARRIORS = '0:7';
const ASCENDED = '0:8';
const SCYLA = '0:9';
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

const main = (s: GameState) => ({ kind: 'main' as const, player: s.active, phase: s.phase });

const optionOf = (s: GameState, unit: UnitId, abilityId: string) =>
  EXT.unitOptions!(scenario, s, s.units[unit]!, main(s)).find(
    (o) => o.t === 'ability' && o.abilityId === abilityId,
  );

const windowOption = (s: GameState, abilityId: string, player: 0 | 1 = 0) =>
  EXT.startOfCombatOptions!(scenario, s, player).find((o) => o.abilityId === abilityId);

const packChoice = (s: GameState, title: string): PackChoiceFrame | undefined =>
  s.stack.find((f): f is PackChoiceFrame => f.t === 'packChoice' && f.title === title);

/** Takes the pack question `title` off the stack and answers it with `ids`. */
function answer(ctx: Ctx, title: string, ids: string[]): void {
  const frame = packChoice(ctx.s, title)!;
  ctx.s.stack = ctx.s.stack.filter((f) => f !== frame);
  EXT.onChoice!(ctx, frame, ids);
}

/** The NPC's answer, then the state it leads to. */
function npcStep(s: GameState): { action: Action; state: GameState } {
  const action = BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0)!;
  return { action, state: engine.apply(s, action).state };
}

describe('Blades of Khorne named heroes (BK6e)', () => {
  it('registers each ability with its BSData id and name', () => {
    const names = new Map<string, string>();
    for (const ws of FACTIONS['blades-of-khorne']!.warscrolls) {
      for (const a of ws.abilities) names.set(a.id, a.name);
    }
    const ids = [
      PREY_OF_THE_BLOOD_GOD_ID,
      STALK_THE_PREY_ID,
      FIRST_OF_THE_PACK_ID,
      HEROES_BANE_ID,
      THE_ETERNAL_DUEL_ID,
      DRAWN_BY_BLOOD_ID,
      BORNE_ON_WINGS_OF_BLOOD_ID,
      RED_ANGEL_OF_SLAUGHTER_ID,
      GAZE_OF_KHORNE_ID,
      THE_SLAUGHTERBORN_ID,
      MURDEROUS_PARAGON_ID,
      RETINUE_OF_BLOOD_ID,
      MASTER_OF_THE_GORETIDE_ID,
      REALITY_SPLITTING_AXE_ID,
      LOATHE_THE_ARCANE_ID,
      ASCENDED_WARLORD_ID,
      REALITY_SPLITTING_AXE_ASCENDED_ID,
      BESTIAL_LEAP_ID,
      BRASS_COLLAR_OF_KHORNE_ID,
    ];
    expect(new Set(ids).size).toBe(19);
    for (const id of ids) {
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });

  it('Prey of the Blood God: an enemy Hero, in reserve or not, becomes the quarry, once per turn', () => {
    const s = fresh([KARANAK, ALARIELLE, DURTHU, DRYADS], 'movement');
    s.units[DURTHU]!.status = 'reserve';
    const option = optionOf(s, KARANAK, PREY_OF_THE_BLOOD_GOD_ID);
    // Heroes only (not the Dryads), the one in reserve included.
    expect(option?.t === 'ability' && option.targets).toEqual([ALARIELLE, DURTHU]);
    const next = engine.apply(s, {
      t: 'ability',
      unit: KARANAK,
      abilityId: PREY_OF_THE_BLOOD_GOD_ID,
      target: DURTHU,
    }).state;
    expect(quarryOf(next, next.units[KARANAK]!)?.id).toBe(DURTHU);
    expect(optionOf(next, KARANAK, PREY_OF_THE_BLOOD_GOD_ID)).toBeUndefined();
  });

  it('Stalk the Prey: Karanak, then the Flesh Hounds wholly within 12" of it, set up more than 6" from the quarry (I447)', () => {
    let s = fresh([KARANAK, HOUNDS, ALARIELLE], 'movement');
    placeUnit(scenario, s, KARANAK, 10, 8);
    placeUnit(scenario, s, HOUNDS, 16, 8);
    placeUnit(scenario, s, ALARIELLE, 40, 34);
    expect(optionOf(s, KARANAK, STALK_THE_PREY_ID)).toBeUndefined();
    s = engine.apply(s, {
      t: 'ability',
      unit: KARANAK,
      abilityId: PREY_OF_THE_BLOOD_GOD_ID,
      target: ALARIELLE,
    }).state;
    const option = optionOf(s, KARANAK, STALK_THE_PREY_ID);
    expect(option?.t === 'ability' && option.targets).toEqual([HOUNDS]);
    // The NPC stalks a quarry more than 12" away, with the Flesh Hounds.
    let step = npcStep(s);
    expect(step.action).toMatchObject({ abilityId: STALK_THE_PREY_ID, target: HOUNDS });
    s = step.state;
    expect(engine.decision(s)).toMatchObject({ kind: 'place', unit: KARANAK, reason: 'relocate' });
    step = npcStep(s);
    s = step.state;
    const gap = unitDistance(scenario, s.units[KARANAK]!, s.units[ALARIELLE]!);
    expect(gap).toBeGreaterThan(6);
    expect(gap).toBeLessThan(15);
    // The Flesh Hounds next: not further than 12" from Karanak.
    expect(engine.decision(s)).toMatchObject({ kind: 'place', unit: HOUNDS });
    const far = formPlacement(scenario, s.units[HOUNDS]!, { x: 5, y: 40 }, 0);
    expect(engine.checkPlacement(s, far).length).toBeGreaterThan(0);
  });

  it('First of the Pack: +2 to charge rolls near Flesh Hounds, which then ignore Beast', () => {
    const s = fresh([KARANAK, HOUNDS], 'hero');
    placeUnit(scenario, s, KARANAK, 10, 8);
    placeUnit(scenario, s, HOUNDS, 40, 30);
    const ctx = ctxOf(s);
    EXT.afterAction!(ctx, 0);
    expect(unitGrants(scenario, s, s.units[KARANAK]!).chargeRollModifier ?? 0).toBe(0);
    expect(effectsOnUnit(s, HOUNDS).some((e) => e.id === FLESH_HOUNDS_BEAST_ID)).toBe(true);
    placeUnit(scenario, s, HOUNDS, 14, 8);
    EXT.afterAction!(ctx, 0);
    expect(unitGrants(scenario, s, s.units[KARANAK]!).chargeRollModifier).toBe(2);
    expect(effectsOnUnit(s, HOUNDS).some((e) => e.id === FLESH_HOUNDS_BEAST_ID)).toBe(false);
  });

  it("Heroes' Bane: Strike-first, and all its combat attacks at that enemy Hero, for the turn", () => {
    const s = fresh([SKULLTAKER, DURTHU, DRYADS], 'combat');
    placeNear(s, SKULLTAKER, DURTHU, 0.5);
    placeNear(s, SKULLTAKER, DRYADS, 0.5, 20, 22);
    placeNear(s, SKULLTAKER, DURTHU, 0.5);
    const option = windowOption(s, HEROES_BANE_ID);
    expect(option?.targets).toEqual([DURTHU]);
    const w = editable(s);
    w.stack = [
      {
        t: 'reaction',
        player: 0,
        options: [option!],
        trigger: 'start:combat',
        window: true,
      },
    ];
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, w, 0)).toMatchObject({
      abilityId: HEROES_BANE_ID,
      target: DURTHU,
    });
    EXT.useAbility!(ctxOf(s), {
      t: 'ability',
      unit: SKULLTAKER,
      abilityId: HEROES_BANE_ID,
      target: DURTHU,
    });
    expect(unitGrants(scenario, s, s.units[SKULLTAKER]!).keywords).toContain('STRIKE-FIRST');
    const forced = (s.effects ?? [])
      .map((e) => getAbility(e.id)?.effectForcedFightTarget?.(e, s.units[SKULLTAKER]!, scenario, s))
      .find(Boolean);
    expect(forced).toBe(DURTHU);
    expect(windowOption(s, HEROES_BANE_ID)).toBeUndefined();
  });

  it('The Eternal Duel: healed in full at the end of a turn it slew an enemy Hero it damaged', () => {
    const s = fresh([SKULLTAKER, DRYADS], 'end');
    s.units[SKULLTAKER]!.damage = 4;
    s.players[0].ext![KHORNE_PACK_ID] = {
      tithe: 0,
      dealt: { turn: `${s.round}:0`, by: { [SKULLTAKER]: [DRYADS] } },
    };
    const ctx = ctxOf(s);
    EXT.turnEndChoices!(ctx, 0);
    // The Dryads are not a Hero.
    expect(s.units[SKULLTAKER]!.damage).toBe(4);
    s.players[0].ext![KHORNE_PACK_ID] = {
      tithe: 0,
      dealt: { turn: `${s.round}:0`, by: { [SKULLTAKER]: [DURTHU] } },
    };
    EXT.turnEndChoices!(ctx, 0);
    expect(s.units[SKULLTAKER]!.damage).toBe(0);
  });

  it('Drawn by Blood: at the end of the enemy turn, set up in combat with an enemy Hero that fought (I449)', () => {
    let s = fresh([SKULLTAKER, DURTHU, DRYADS], 'combat');
    s.active = 1;
    placeUnit(scenario, s, SKULLTAKER, 10, 8);
    placeUnit(scenario, s, DURTHU, 40, 30);
    placeUnit(scenario, s, DRYADS, 30, 8);
    s.units[DURTHU]!.fought = true;
    const ctx = ctxOf(s);
    EXT.turnEndChoices!(ctx, 0);
    const frame = packChoice(s, 'Drawn by Blood')!;
    expect(frame.options.map((o) => o.id)).toEqual([DURTHU]);
    // The NPC goes: Skulltaker is not in combat.
    expect(frame.defaults).toEqual([DURTHU]);
    answer(ctx, 'Drawn by Blood', [DURTHU]);
    expect(engine.decision(s)).toMatchObject({ kind: 'place', unit: SKULLTAKER });
    const step = BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0)!;
    expect(step.t).toBe('place');
    s = engine.apply(s, step).state;
    expect(unitsWithin(scenario, s.units[SKULLTAKER]!, s.units[DURTHU]!, 3)).toBe(true);
    expect(unitsWithin(scenario, s.units[SKULLTAKER]!, s.units[DRYADS]!, 3)).toBe(false);
    // Once per battle.
    const again = editable(s);
    again.stack = [];
    EXT.turnEndChoices!(ctxOf(again), 0);
    expect(packChoice(again, 'Drawn by Blood')).toBeUndefined();
  });

  it('Drawn by Blood asks again when the Hero is gone by the time it is answered', () => {
    const s = fresh([SKULLTAKER, DURTHU, DRYADS], 'combat');
    s.active = 1;
    placeUnit(scenario, s, SKULLTAKER, 10, 8);
    placeUnit(scenario, s, DURTHU, 40, 30);
    s.units[DURTHU]!.fought = true;
    s.stack = [];
    EXT.turnEndChoices!(ctxOf(s), 0);
    const waiting = editable(s);
    // Another end-of-turn ability destroys Durthu before this question is answered.
    waiting.units[DURTHU]!.status = 'destroyed';
    const ctx = ctxOf(waiting);
    answer(ctx, 'Drawn by Blood', [DURTHU]);
    expect(packChoice(waiting, 'Drawn by Blood')).toBeUndefined();
    expect(waiting.stack).toEqual([]);
    // It was not used: another Hero that fought can still be picked.
    waiting.units[DURTHU]!.status = 'battlefield';
    EXT.turnEndChoices!(ctx, 0);
    expect(packChoice(waiting, 'Drawn by Blood')!.options.map((o) => o.id)).toEqual([DURTHU]);
  });

  it('Borne on Wings of Blood: set up in reserve soaring above the battlefield', () => {
    const s = fresh([VALKIA, DURTHU], 'hero');
    const def = reserveDeployDef(BORNE_ON_WINGS_OF_BLOOD_ID)!;
    expect(def).toBeDefined();
    s.units[VALKIA]!.status = 'reserve';
    s.units[VALKIA]!.inAmbush = true;
    def.after!(ctxOf(s), s.units[VALKIA]!, []);
    expect(soaringUnits(s, 0).map((u) => u.id)).toEqual([VALKIA]);
  });

  it('The Red Angel of Slaughter: set up more than 9" from the enemy, then mortal damage equal to a 2+ roll', () => {
    let hit = 0;
    for (let seed = 1; seed < 20 && hit < 2; seed++) {
      let s = fresh([VALKIA, DURTHU], 'movement', seed);
      placeUnit(scenario, s, DURTHU, 30, 30);
      s.units[VALKIA]!.status = 'reserve';
      s.units[VALKIA]!.inAmbush = true;
      s.players[0].ext![KHORNE_PACK_ID] = { tithe: 0, soaring: [VALKIA] };
      const ctx = ctxOf(s);
      EXT.startOfPhase!(ctx, 0);
      expect(packChoice(s, 'The Red Angel of Slaughter')?.defaults).toEqual(['yes']);
      answer(ctx, 'The Red Angel of Slaughter', ['yes']);
      expect(engine.decision(s)).toMatchObject({ kind: 'place', unit: VALKIA });
      // Within 9" of Spirit of Durthu: refused.
      const near = formPlacement(scenario, s.units[VALKIA]!, { x: 30, y: 22 }, 0);
      expect(engine.checkPlacement(s, near).length).toBeGreaterThan(0);
      let spot = formPlacement(scenario, s.units[VALKIA]!, { x: 30, y: 10 }, 0);
      for (let y = 10; y < 20; y += 0.25) {
        spot = formPlacement(scenario, s.units[VALKIA]!, { x: 30, y }, 0);
        if (engine.checkPlacement(s, spot).length > 0) break;
      }
      spot = formPlacement(scenario, s.units[VALKIA]!, { x: 30, y: spot.models[0]!.y - 0.3 }, 0);
      s = engine.apply(s, { t: 'place', placement: spot }).state;
      expect(s.units[VALKIA]!.status).toBe('battlefield');
      expect(soaringUnits(s, 0)).toEqual([]);
      const frame = packChoice(s, 'The Red Angel of Slaughter');
      expect(frame?.options.map((o) => o.id)).toEqual([DURTHU]);
      const before = s.units[DURTHU]!.damage;
      const ctx2 = ctxOf(s);
      answer(ctx2, 'The Red Angel of Slaughter', [DURTHU]);
      const roll = rollOf(ctx2.events, 'The Red Angel of Slaughter')[0]!;
      if (roll >= 2) {
        hit++;
        expect(s.units[DURTHU]!.damage - before).toBeGreaterThan(0);
      } else expect(s.units[DURTHU]!.damage).toBe(before);
    }
    expect(hit).toBeGreaterThan(0);
  });

  it('The Gaze of Khorne: 3 more rally rolls wholly within 12", and no Retreat within 12"', () => {
    const s = fresh([VALKIA, WARRIORS, KARANAK], 'hero');
    placeUnit(scenario, s, VALKIA, 20, 10);
    placeUnit(scenario, s, WARRIORS, 26, 10);
    placeUnit(scenario, s, KARANAK, 20, 16);
    const g = unitGrants(scenario, s, s.units[WARRIORS]!);
    expect(g.extraRallyRolls).toBe(3);
    expect(g.cannotRetreat).toBe(true);
    // Valkia herself is within 12" of herself.
    expect(unitGrants(scenario, s, s.units[VALKIA]!).cannotRetreat).toBe(true);
    // Not Bloodbound: Karanak.
    expect(unitGrants(scenario, s, s.units[KARANAK]!).cannotRetreat).toBeUndefined();
    placeUnit(scenario, s, WARRIORS, 50, 30);
    expect(unitGrants(scenario, s, s.units[WARRIORS]!).cannotRetreat).toBeUndefined();
  });

  it('The Slaughterborn: once destroyed, 2D6 in a movement phase, on an 8+ a replacement more than 9" away', () => {
    let back = 0;
    for (let seed = 1; seed < 30 && back < 1; seed++) {
      let s = fresh([DURTHU], 'movement', seed);
      placeUnit(scenario, s, DURTHU, 30, 30);
      const ctx = ctxOf(s);
      EXT.startOfPhase!(ctx, 0);
      expect(packChoice(s, 'The Slaughterborn')?.data?.unit).toBe(SKARR);
      answer(ctx, 'The Slaughterborn', ['yes']);
      const dice = rollOf(ctx.events, 'The Slaughterborn');
      if (dice[0]! + dice[1]! < 8) {
        expect(s.stack.length).toBe(0);
        continue;
      }
      back++;
      expect(engine.decision(s)).toMatchObject({
        kind: 'place',
        unit: SKARR,
        reason: 'replacement',
      });
      const spot = formPlacement(scenario, s.units[SKARR]!, { x: 10, y: 6 }, 0);
      s = engine.apply(s, { t: 'place', placement: spot }).state;
      expect(s.units[SKARR]!.status).toBe('battlefield');
      expect(s.units[SKARR]!.replaced).toBe(true);
      const again = editable(s);
      again.phase = 'movement';
      EXT.startOfPhase!(ctxOf(again), 0);
      expect(packChoice(again, 'The Slaughterborn')).toBeUndefined();
    }
    expect(back).toBe(1);
  });

  it('Murderous Paragon: +1 Attacks for Wrathmongers wholly within 12" while Skarr is in combat', () => {
    const s = fresh([SKARR, WRATHMONGERS, DRYADS], 'hero');
    placeUnit(scenario, s, WRATHMONGERS, 12, 10);
    placeNear(s, SKARR, DRYADS, 0.5, 18, 10);
    const ctx = ctxOf(s);
    EXT.startOfTurn!(ctx, 0);
    const unit = s.units[WRATHMONGERS]!;
    const weapon = profileOf(scenario, unit).weapons.find((w) => w.kind === 'melee')!;
    const base = weapon.attacks.plus;
    expect(usedWeapon(scenario, s, unit, weapon).attacks.plus).toBe(base + 1);
    // Out of combat: nothing.
    placeUnit(scenario, s, DRYADS, 50, 35);
    expect(usedWeapon(scenario, s, unit, weapon).attacks.plus).toBe(base);
  });

  it('Retinue of Blood: once per battle, Charge (+1 Damage) for each Bloodbound Hero within combat range (I451)', () => {
    const s = fresh([KHORGOS, SKARR, VALKIA, DRYADS], 'charge');
    placeUnit(scenario, s, KHORGOS, 20, 10);
    placeNear(s, KHORGOS, SKARR, 1, 20, 10);
    placeUnit(scenario, s, VALKIA, 40, 10);
    placeUnit(scenario, s, DRYADS, 50, 35);
    // The NPC waits until one of them is in combat.
    const option = optionOf(s, KHORGOS, RETINUE_OF_BLOOD_ID);
    expect(option).toBeDefined();
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0)).toBeNull();
    EXT.useAbility!(ctxOf(s), { t: 'ability', unit: KHORGOS, abilityId: RETINUE_OF_BLOOD_ID });
    const charged = (id: UnitId) => {
      const u = s.units[id]!;
      return profileOf(scenario, u)
        .weapons.filter((w) => w.kind === 'melee')
        .map((w) => usedWeapon(scenario, s, u, w).abilities.some((a) => a.t === 'chargeDamage'));
    };
    expect(charged(KHORGOS).every(Boolean)).toBe(true);
    expect(charged(SKARR).every(Boolean)).toBe(true);
    // Valkia, out of Khorgos's combat range, is not a target.
    expect(effectsOnUnit(s, VALKIA)).toEqual([]);
    expect(optionOf(s, KHORGOS, RETINUE_OF_BLOOD_ID)).toBeUndefined();
    // Also at the end of the enemy charge phase, while unused.
    const enemy = fresh([KHORGOS, DRYADS], 'charge');
    enemy.active = 1;
    expect(
      EXT.endOfPhaseOptions!(scenario, enemy, 0).some((o) => o.abilityId === RETINUE_OF_BLOOD_ID),
    ).toBe(true);
  });

  it('Master of the Goretide: 3 blood tithe points, half the destroyed unit back near a battlefield edge', () => {
    let s = fresh([KHORGOS, DURTHU], 'movement');
    placeUnit(scenario, s, KHORGOS, 20, 10);
    placeUnit(scenario, s, DURTHU, 30, 30);
    expect(optionOf(s, KHORGOS, MASTER_OF_THE_GORETIDE_ID)).toBeUndefined();
    s.players[0].ext![KHORNE_PACK_ID] = { tithe: 3 };
    const option = optionOf(s, KHORGOS, MASTER_OF_THE_GORETIDE_ID);
    // Blood Warriors and Wrathmongers (Bloodbound, 3+ models); not the Bloodbound heroes.
    expect(option?.t === 'ability' && option.targets).toEqual([WRATHMONGERS, WARRIORS]);
    const step = npcStep(s);
    expect(step.action).toMatchObject({ abilityId: MASTER_OF_THE_GORETIDE_ID, target: WARRIORS });
    s = step.state;
    expect(s.players[0].ext![KHORNE_PACK_ID]).toMatchObject({ tithe: 0 });
    expect(engine.decision(s)).toMatchObject({
      kind: 'place',
      unit: WARRIORS,
      reason: 'replacement',
    });
    expect(s.units[WARRIORS]!.models.filter((m) => m.alive)).toHaveLength(5);
    // Not wholly within 6" of an edge: refused.
    const middle = formPlacement(scenario, s.units[WARRIORS]!, { x: 20, y: 20 }, 0);
    expect(engine.checkPlacement(s, middle).length).toBeGreaterThan(0);
  });

  it.each([
    [REALITY_SPLITTING_AXE_ID, KHORGOS],
    [REALITY_SPLITTING_AXE_ASCENDED_ID, ASCENDED],
  ])(
    'Reality-Splitting Axe (%s): at the end of the turn, on a 5+ one model of a unit it damaged is slain',
    (_id, unit) => {
      let slain = 0;
      for (let seed = 1; seed < 20; seed++) {
        const s = fresh([unit as UnitId, DRYADS], 'end', seed);
        s.players[0].ext![KHORNE_PACK_ID] = {
          tithe: 0,
          dealt: { turn: `${s.round}:0`, by: { [unit as UnitId]: [DRYADS] } },
        };
        const alive = s.units[DRYADS]!.models.filter((m) => m.alive).length;
        const ctx = ctxOf(s);
        EXT.turnEndChoices!(ctx, 0);
        const roll = rollOf(ctx.events, 'Reality-Splitting Axe')[0]!;
        const now = s.units[DRYADS]!.models.filter((m) => m.alive).length;
        expect(alive - now).toBe(roll >= 5 ? 1 : 0);
        if (roll >= 5) slain++;
      }
      expect(slain).toBeGreaterThan(0);
    },
  );

  it('Loathe the Arcane: after an enemy spell, a 3" move ending closer to the caster, not into combat (I453)', () => {
    let s = fresh([ASCENDED, WARSONG], 'hero');
    s.active = 1;
    placeUnit(scenario, s, ASCENDED, 20, 10);
    placeUnit(scenario, s, WARSONG, 20, 30);
    const cast: GameEvent = {
      t: 'cast',
      unit: WARSONG,
      ability: 'Spell',
      dice: [4, 4],
      total: 8,
      targetValue: 7,
      success: true,
      miscast: false,
    };
    const ctx = ctxOf(s, [cast]);
    EXT.afterActionChoices!(ctx, 0);
    expect(packChoice(s, 'Loathe the Arcane')?.defaults).toEqual(['yes']);
    answer(ctx, 'Loathe the Arcane', ['yes']);
    expect(engine.decision(s)).toMatchObject({ kind: 'place', unit: ASCENDED, reason: 'normal' });
    // Away from the caster: refused.
    const away = formPlacement(scenario, s.units[ASCENDED]!, { x: 20, y: 8 }, 0);
    expect(engine.checkPlacement(s, away).length).toBeGreaterThan(0);
    const before = unitDistance(scenario, s.units[ASCENDED]!, s.units[WARSONG]!);
    s = engine.apply(s, BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0)!).state;
    expect(unitDistance(scenario, s.units[ASCENDED]!, s.units[WARSONG]!)).toBeLessThan(before);
  });

  it('Ascended Warlord: on a 3+, +1 Attacks to the Axe of Khorne per other friendly unit in its combat range and in combat (I454)', () => {
    let used = 0;
    for (let seed = 1; seed < 20; seed++) {
      const s = fresh([ASCENDED, WARRIORS, DRYADS], 'combat', seed);
      placeUnit(scenario, s, WARRIORS, 50, 35);
      placeNear(s, ASCENDED, DRYADS, 0.5, 20, 10);
      expect(windowOption(s, ASCENDED_WARLORD_ID)).toBeUndefined();
      // The Blood Warriors in combat too, within Khul's combat range.
      const dryad = s.units[DRYADS]!.models[0]!;
      for (let y = dryad.y + 1; y < dryad.y + 6; y += 0.1) {
        placeUnit(scenario, s, WARRIORS, dryad.x, y);
        if (unitDistance(scenario, s.units[WARRIORS]!, s.units[DRYADS]!) <= 0.5) break;
      }
      if (!unitsWithin(scenario, s.units[ASCENDED]!, s.units[WARRIORS]!, 3)) continue;
      expect(windowOption(s, ASCENDED_WARLORD_ID)).toBeDefined();
      const ctx = ctxOf(s);
      EXT.useAbility!(ctx, { t: 'ability', unit: ASCENDED, abilityId: ASCENDED_WARLORD_ID });
      const unit = s.units[ASCENDED]!;
      const axe = profileOf(scenario, unit).weapons.find((w) => w.name === 'Axe of Khorne')!;
      const roll = rollOf(ctx.events, 'Ascended Warlord')[0]!;
      expect(usedWeapon(scenario, s, unit, axe).attacks.plus).toBe(
        axe.attacks.plus + (roll >= 3 ? 1 : 0),
      );
      expect(windowOption(s, ASCENDED_WARLORD_ID)).toBeUndefined();
      used++;
    }
    expect(used).toBeGreaterThan(0);
  });

  it('Bestial Leap: after a charge, on a 3+ a 2D6" move as if it had Fly, ending in combat', () => {
    let leapt = 0;
    for (let seed = 1; seed < 20 && leapt < 1; seed++) {
      const s = fresh([SCYLA, DRYADS, DURTHU], 'charge', seed);
      placeNear(s, SCYLA, DRYADS, 0.5, 20, 10);
      placeUnit(scenario, s, DURTHU, 50, 35);
      expect(optionOf(s, SCYLA, BESTIAL_LEAP_ID)).toBeUndefined();
      s.units[SCYLA]!.charged = true;
      const step = npcStep(s);
      expect(step.action).toMatchObject({ abilityId: BESTIAL_LEAP_ID });
      const ctx = ctxOf(s);
      EXT.useAbility!(ctx, { t: 'ability', unit: SCYLA, abilityId: BESTIAL_LEAP_ID });
      if (rollOf(ctx.events, 'Bestial Leap')[0]! < 3) {
        expect(s.stack).toEqual([]);
        continue;
      }
      leapt++;
      const top = s.stack[s.stack.length - 1];
      expect(top).toMatchObject({ t: 'place', unit: SCYLA, endInCombat: true, extraMove: true });
      expect(unitGrants(scenario, s, s.units[SCYLA]!).keywords).toContain('FLY');
    }
    expect(leapt).toBe(1);
  });

  it('Brass Collar of Khorne: unbinds as if it had Wizard (1), once a turn', () => {
    expect(getAbility(BRASS_COLLAR_OF_KHORNE_ID)?.unbindLevel).toBe(1);
    const s = fresh([SCYLA, KARANAK, WARSONG], 'hero');
    s.active = 1;
    placeUnit(scenario, s, SCYLA, 20, 10);
    placeUnit(scenario, s, KARANAK, 26, 10);
    placeUnit(scenario, s, WARSONG, 20, 30);
    const ids = () => eligibleUnbinders(scenario, s, s.units[WARSONG]!).map((u) => u.id);
    // Scyla can unbind; Karanak, no Wizard, cannot.
    expect(ids()).toEqual([SCYLA]);
    s.units[SCYLA]!.castsUsed = 1;
    expect(ids()).toEqual([]);
  });
});
