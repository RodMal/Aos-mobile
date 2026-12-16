import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import {
  controlScoreBonusOf,
  controlScoreCap,
  getAbility,
  isSpellDamageSource,
  pileInPrevented,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { remainingPowerLevel } from '../../engine/abilities/magic.js';
import type { Ctx } from '../../engine/ctx.js';
import { inflictMortalDamage } from '../../engine/damage.js';
import { unitOptions } from '../../engine/decisions.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import {
  aliveCount,
  currentPlacement,
  profileOf,
  shiftPlacement,
  unitDistance,
} from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { pathBlockedModels } from '../../engine/terrain.js';
import { applyUntil, editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { Action, GameEvent, PackChoiceFrame, UnitId } from '../../engine/types.js';
import { attackModifiers } from '../core/modifiers.js';
import { resolveEruptionOfFury } from '../core/fury.js';
import {
  BLADES_OF_KHORNE_EXTENSION as EXT,
  BLADES_OF_KHORNE_NPC,
  BLOOD_MARKED_ID,
  CEASELESS_VIOLENCE_ID,
  CRUSHING_ONSLAUGHT_ID,
  DRAWN_TO_SLAUGHTER_ID,
  FLESH_HOUNDS_BEAST_ID,
  GRIND_THEIR_BONES_ID,
  GRUESOME_BOMBARDMENT_ID,
  HERALD_OF_TRAMPLING_DEATH_ID,
  HUNTERS_OF_MYSTICS_ID,
  KHORNE_PACK_ID,
  OFFERING_OF_BLOOD_ID,
  SLAUGHTEROUS_CHARGE_SKULLMASTER_ID,
  THE_BLOOD_MUST_FLOW_ID,
} from './bladesOfKhorne.js';

/** Every BK6c unit on one list (the test list need not be legal; the sims' lists are). */
const LIST: ArmyList = {
  id: 'bk6c-test',
  title: 'BK6c test',
  faction: 'blades-of-khorne',
  formation: 'Murderhost',
  prayerLore: 'Blood Blessings of Khorne',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Bloodmaster, Herald of Khorne', regiment: 0, general: true },
    { name: 'Bloodletters', regiment: 0 },
    { name: 'Skullmaster, Herald of Khorne', regiment: 1 },
    { name: 'Bloodcrushers', regiment: 1 },
    { name: 'Herald of Khorne on Blood Throne', regiment: 2 },
    { name: 'Bloodletters (Scourge of Aqshy)', regiment: 2 },
    { name: 'Flesh Hounds', regiment: 2 },
    { name: 'Skull Cannon', regiment: 2 },
  ],
};

const MASTER = '0:0';
const LETTERS = '0:1';
const SKULLMASTER = '0:2';
const CRUSHERS = '0:3';
const THRONE = '0:4';
const SCOURGE = '0:5';
const HOUNDS = '0:6';
const CANNON = '0:7';
const DRYCHA = '1:3';
const WARSONG = '1:5';
const DRYADS = '1:6';

const scenario = createScenario([LIST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);
/** Khorne against Khorne: the enemy has Cavalry (the Skullmaster and the Bloodcrushers). */
const mirror = createScenario([LIST, { ...LIST, id: 'bk6c-foe' }]);
const mirrorEngine = createEngine(mirror);

/** `player`'s `phase` with only `ids` on the battlefield (and nothing waiting). */
function fresh(
  ids: UnitId[],
  phase: GameState['phase'] = 'hero',
  seed = 1,
  player: 0 | 1 = 0,
  eng = engine,
): GameState {
  const s = editable(startGame(eng, seed));
  keepOnly(s, ids);
  s.stack = [];
  s.active = player;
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

const ctxOf = (s: GameState, events: GameEvent[] = [], sc = scenario): Ctx => ({
  scenario: sc,
  s,
  events,
  rng: new RngCursor(s.rng),
});

/** Sets `b` up `gap` inches or a little less from `a`, along the x axis. */
function placeNear(
  s: GameState,
  a: UnitId,
  b: UnitId,
  gap: number,
  x = 20,
  y = 22,
  sc = scenario,
): void {
  placeUnit(sc, s, a, x, y);
  for (let dx = 30; dx > 0; dx -= 0.1) {
    placeUnit(sc, s, b, x + dx, y);
    if (unitDistance(sc, s.units[a]!, s.units[b]!) <= gap) return;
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

const notes = (events: GameEvent[]) => events.flatMap((e) => (e.t === 'note' ? [e.text] : []));

const main = (s: GameState) => ({ kind: 'main' as const, player: s.active, phase: s.phase });

describe('Blades of Khorne daemon units and the Skull Cannon (BK6c)', () => {
  it('registers each ability with its BSData id and name', () => {
    const names = new Map<string, string>();
    for (const ws of FACTIONS['blades-of-khorne']!.warscrolls) {
      for (const a of ws.abilities) names.set(a.id, a.name);
    }
    const ids = [
      THE_BLOOD_MUST_FLOW_ID,
      SLAUGHTEROUS_CHARGE_SKULLMASTER_ID,
      HERALD_OF_TRAMPLING_DEATH_ID,
      BLOOD_MARKED_ID,
      OFFERING_OF_BLOOD_ID,
      CEASELESS_VIOLENCE_ID,
      DRAWN_TO_SLAUGHTER_ID,
      CRUSHING_ONSLAUGHT_ID,
      HUNTERS_OF_MYSTICS_ID,
      FLESH_HOUNDS_BEAST_ID,
      GRUESOME_BOMBARDMENT_ID,
      GRIND_THEIR_BONES_ID,
    ];
    for (const id of ids) {
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });

  it('The Blood Must Flow: the Bloodletters fight straight after the Bloodmaster, both +1 to hit (I427)', () => {
    const s = fresh([MASTER, LETTERS, DRYADS], 'combat');
    placeNear(s, MASTER, DRYADS, 0.5);
    // The Bloodletters come down onto the Dryads from below.
    const dx = s.units[DRYADS]!.models[0]!.x;
    for (let y = 2; y < 22; y += 0.1) {
      placeUnit(scenario, s, LETTERS, dx, y);
      if (unitDistance(scenario, s.units[LETTERS]!, s.units[DRYADS]!) <= 0.5) break;
    }
    expect(unitDistance(scenario, s.units[MASTER]!, s.units[LETTERS]!)).toBeLessThanOrEqual(3);
    // The Bloodmaster was just picked to fight: its pile-in and its targets are waiting.
    s.units[MASTER]!.fought = true;
    s.stack = [
      { t: 'targets', unit: MASTER, mode: 'fight' },
      { t: 'place', unit: MASTER, reason: 'pileIn', allowance: 3, dice: [] },
    ];
    const ctx = ctxOf(s);
    EXT.afterActionChoices!(ctx, 0);
    const frame = s.stack.find(
      (f) => f.t === 'packChoice' && f.key === 'khorneBloodMustFlow',
    ) as PackChoiceFrame;
    expect(frame.options.map((o) => o.id)).toEqual([LETTERS]);
    expect(frame.defaults).toEqual([LETTERS]);
    s.stack = s.stack.filter((f) => f !== frame);
    EXT.onChoice!(ctx, frame, [LETTERS]);
    expect(sourcesOf(s, MASTER, DRYADS)).toContain('hit:The Blood Must Flow');
    expect(sourcesOf(s, LETTERS, DRYADS)).toContain('hit:The Blood Must Flow');
    // Asked once: not again while the Bloodmaster's fight goes on.
    EXT.afterActionChoices!(ctx, 0);
    expect(s.stack.some((f) => f.t === 'packChoice')).toBe(false);
    expect(s.units[LETTERS]!.fought).toBe(false);
    // The Bloodmaster's fight is resolved: the Bloodletters fight next.
    s.stack = [];
    EXT.afterActionChoices!(ctx, 0);
    expect(s.units[LETTERS]!.fought).toBe(true);
    expect(s.stack.map((f) => [f.t, 'unit' in f ? f.unit : ''])).toEqual([
      ['targets', LETTERS],
      ['place', LETTERS],
    ]);
  });

  it('Slaughterous Charge (Skullmaster): D3 mortal damage on a 2+ on a unit within 1" after a charge', () => {
    let hit = 0;
    for (let seed = 1; seed < 30 && hit < 2; seed++) {
      const s = fresh([SKULLMASTER, DRYADS], 'charge', seed);
      placeNear(s, SKULLMASTER, DRYADS, 0.5);
      expect(
        unitOptions(scenario, s, SKULLMASTER).some(
          (o) => o.t === 'ability' && o.abilityId === SLAUGHTEROUS_CHARGE_SKULLMASTER_ID,
        ),
      ).toBe(false);
      s.units[SKULLMASTER]!.charged = true;
      const option = EXT.unitOptions!(scenario, s, s.units[SKULLMASTER]!, main(s)).find(
        (o) => o.t === 'ability' && o.abilityId === SLAUGHTEROUS_CHARGE_SKULLMASTER_ID,
      );
      expect(option).toMatchObject({ targets: [DRYADS] });
      const ctx = ctxOf(s);
      const before = s.units[DRYADS]!.damage + (10 - aliveCount(s.units[DRYADS]!));
      EXT.useAbility!(ctx, {
        t: 'ability',
        unit: SKULLMASTER,
        abilityId: SLAUGHTEROUS_CHARGE_SKULLMASTER_ID,
        target: DRYADS,
      });
      const roll = rollOf(ctx.events, 'Slaughterous Charge')[0]!;
      const damage = ctx.events.find((e) => e.t === 'damage' && e.unit === DRYADS);
      expect(damage !== undefined).toBe(roll >= 2);
      if (roll >= 2) hit++;
      expect(s.units[DRYADS]!.damage + (10 - aliveCount(s.units[DRYADS]!))).toBeGreaterThanOrEqual(
        before,
      );
    }
    expect(hit).toBeGreaterThan(0);
  });

  it('Herald of Trampling Death: once per battle, Charge (+1 Damage) for it and the Bloodcrushers (I428)', () => {
    const s = fresh([SKULLMASTER, CRUSHERS, DRYADS], 'charge');
    placeNear(s, SKULLMASTER, CRUSHERS, 0.5);
    placeUnit(scenario, s, DRYADS, 50, 40);
    const option = EXT.unitOptions!(scenario, s, s.units[SKULLMASTER]!, main(s)).find(
      (o) => o.t === 'ability' && o.abilityId === HERALD_OF_TRAMPLING_DEATH_ID,
    );
    expect(option).toMatchObject({ targets: [CRUSHERS] });
    // The NPC waits for a charge.
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0)).toBeNull();
    s.units[CRUSHERS]!.charged = true;
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0)).toMatchObject({
      abilityId: HERALD_OF_TRAMPLING_DEATH_ID,
      target: CRUSHERS,
    });
    EXT.useAbility!(ctxOf(s), {
      t: 'ability',
      unit: SKULLMASTER,
      abilityId: HERALD_OF_TRAMPLING_DEATH_ID,
      target: CRUSHERS,
    });
    const eff = s.effects!.find((e) => e.id === HERALD_OF_TRAMPLING_DEATH_ID)!;
    const rule = getAbility(HERALD_OF_TRAMPLING_DEATH_ID)!.effectWeaponFor!;
    const has = (id: UnitId, i: number) =>
      rule(
        eff,
        s.units[id]!,
        profileOf(scenario, s.units[id]!).weapons[i]!,
        scenario,
        s,
      ).abilities.some((a) => a.t === 'chargeDamage' && a.value === 1);
    expect(has(SKULLMASTER, 0)).toBe(true);
    expect(has(CRUSHERS, 0)).toBe(true);
    // Companion weapons (the Juggernauts' hooves) are left as they are.
    expect(has(CRUSHERS, 1)).toBe(false);
    expect(has(DRYADS, 0)).toBe(false);
    // Once per battle.
    expect(
      EXT.unitOptions!(scenario, s, s.units[SKULLMASTER]!, main(s)).some(
        (o) => o.t === 'ability' && o.abilityId === HERALD_OF_TRAMPLING_DEATH_ID,
      ),
    ).toBe(false);
  });

  it('Blood Marked: Ward (4+) against spells and manifestations, not prayers or attacks', () => {
    const s = fresh([THRONE, DRYADS]);
    expect(unitGrants(scenario, s, s.units[THRONE]!).spellWard).toBe(4);
    const spell = scenario.armies[1].spellLore!.abilities[0]!.name;
    const prayer = scenario.armies[1].prayerLore!.abilities[0]!.name;
    expect(isSpellDamageSource(scenario, spell)).toBe(true);
    expect(isSpellDamageSource(scenario, prayer)).toBe(false);
    const saved = (source: string) => {
      const s2 = editable(s);
      s2.rng = 7;
      const ctx = ctxOf(s2);
      inflictMortalDamage(ctx, s2.units[THRONE]!, 6, source, { immediate: true });
      const dice = rollOf(ctx.events, 'Ward');
      const dmg = ctx.events.find((e) => e.t === 'damage');
      return { dice, taken: dmg?.t === 'damage' ? dmg.amount : -1 };
    };
    const magic = saved(spell);
    expect(magic.taken).toBe(magic.dice.filter((d) => d < 4).length);
    const plain = saved(prayer);
    expect(plain.taken).toBe(plain.dice.filter((d) => d < 6).length);
  });

  it('Offering of Blood: 3 damage points with no wards on a unit within 3", +1 power level to 2 for the turn (I429)', () => {
    const s = fresh([THRONE, LETTERS, DRYADS], 'hero');
    placeNear(s, THRONE, LETTERS, 1);
    placeUnit(scenario, s, DRYADS, 55, 40);
    const throne = s.units[THRONE]!;
    expect(remainingPowerLevel(scenario, throne)).toBe(1);
    const option = EXT.unitOptions!(scenario, s, throne, main(s)).find(
      (o) => o.t === 'ability' && o.abilityId === OFFERING_OF_BLOOD_ID,
    );
    expect(option).toMatchObject({ targets: [LETTERS] });
    // The NPC never spends a unit that would lose models to it.
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0)).toBeNull();
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, {
      t: 'ability',
      unit: THRONE,
      abilityId: OFFERING_OF_BLOOD_ID,
      target: LETTERS,
    });
    // Health 2: 3 damage points slay one Bloodletter and wound another.
    expect(aliveCount(s.units[LETTERS]!)).toBe(9);
    expect(s.units[LETTERS]!.damage).toBe(1);
    expect(rollOf(ctx.events, 'Ward')).toEqual([]);
    expect(remainingPowerLevel(scenario, throne)).toBe(2);
    // Once per turn for the army.
    expect(
      EXT.unitOptions!(scenario, s, throne, main(s)).some(
        (o) => o.t === 'ability' && o.abilityId === OFFERING_OF_BLOOD_ID,
      ),
    ).toBe(false);
    // At the end of the turn the power level goes.
    EXT.turnEndChoices!(ctxOf(s), 0);
    expect(remainingPowerLevel(scenario, throne)).toBe(1);
  });

  it('Ceaseless Violence: a 3" move through combat ranges that must end in combat (I430)', () => {
    const s = fresh([LETTERS, DRYADS], 'combat');
    placeNear(s, LETTERS, DRYADS, 0.5);
    const options = EXT.startOfCombatOptions!(scenario, s, 0);
    expect(options.find((o) => o.abilityId === CEASELESS_VIOLENCE_ID)).toMatchObject({
      unit: LETTERS,
    });
    // The NPC uses it: some of the Bloodletters are not within the Dryads' combat range.
    s.stack.push({ t: 'reaction', player: 0, options, trigger: 'start:combat', window: true });
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0)).toMatchObject({
      abilityId: CEASELESS_VIOLENCE_ID,
      unit: LETTERS,
    });
    s.stack = [];
    EXT.useAbility!(ctxOf(s), { t: 'ability', unit: LETTERS, abilityId: CEASELESS_VIOLENCE_ID });
    expect(s.stack.at(-1)).toMatchObject({
      t: 'place',
      unit: LETTERS,
      allowance: 3,
      throughCombat: true,
      endInCombat: true,
    });
    const letters = s.units[LETTERS]!;
    // Moving 3" away ends out of combat: not allowed.
    const away = shiftPlacement(currentPlacement(letters), -3, 0);
    expect(engine.checkPlacement(s, away).map((v) => v.message)).toContain(
      'This move must end in combat.',
    );
    // The NPC's move is legal.
    const npc = BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0) as Action;
    expect(['place', 'pass']).toContain(npc.t);
    if (npc.t === 'place') expect(engine.checkPlacement(s, npc.placement)).toEqual([]);
    // Once per turn for the army.
    expect(
      EXT.startOfCombatOptions!(scenario, s, 0).some((o) => o.abilityId === CEASELESS_VIOLENCE_ID),
    ).toBe(false);
  });

  it('Drawn to Slaughter: 1 slain model back for an Eruption of Fury within 12", 3 for an engaged enemy\'s (I431)', () => {
    const s = fresh([SCOURGE, DRYADS], 'end');
    placeNear(s, SCOURGE, DRYADS, 0.5);
    const unit = s.units[SCOURGE]!;
    // The back rank is slain.
    const back = [...unit.models.keys()]
      .sort((a, b) => unit.models[a]!.x - unit.models[b]!.x)
      .slice(0, 4);
    for (const i of back) unit.models[i]!.alive = false;
    s.players[1].rageDice = 1;
    const ctx = ctxOf(s);
    resolveEruptionOfFury(ctx, s.units[DRYADS]!, unit, meleeOf(s, DRYADS), 1);
    expect(notes(ctx.events)).toContain(
      `Drawn to Slaughter: 3 slain models return to ${unit.name}.`,
    );
    expect(s.players[0].usedOncePerTurn).toContain(DRAWN_TO_SLAUGHTER_ID);
    // A friendly eruption within 12" (another turn): 1 model.
    const t = fresh([SCOURGE, DRYADS, LETTERS], 'end');
    placeNear(t, SCOURGE, LETTERS, 2);
    placeUnit(scenario, t, DRYADS, 55, 40);
    for (const i of back) t.units[SCOURGE]!.models[i]!.alive = false;
    t.players[0].rageDice = 1;
    const ctx2 = ctxOf(t);
    resolveEruptionOfFury(ctx2, t.units[LETTERS]!, t.units[DRYADS]!, meleeOf(t, LETTERS), 1);
    expect(notes(ctx2.events)).toContain(
      `Drawn to Slaughter: 1 slain model returns to ${t.units[SCOURGE]!.name}.`,
    );
  });

  it('Crushing Onslaught: an unmodified 8+ passes through enemy models, and Cavalry passed through cannot pile in (I432)', () => {
    const s = fresh([CRUSHERS, '1:2', '1:1'], 'charge', 1, 0, mirrorEngine);
    placeUnit(mirror, s, CRUSHERS, 20, 22);
    placeUnit(mirror, s, '1:2', 26, 22);
    placeUnit(mirror, s, '1:1', 60, 40);
    const crushers = s.units[CRUSHERS]!;
    const through = shiftPlacement(currentPlacement(crushers), 12, 0);
    expect(pathBlockedModels(mirror, s, crushers, through).length).toBeGreaterThan(0);
    // A charge roll of 4 and 3: nothing.
    s.stack = [{ t: 'place', unit: CRUSHERS, reason: 'charge', allowance: 7, dice: [4, 3] }];
    EXT.afterAction!(ctxOf(s, [], mirror), 0);
    expect(pathBlockedModels(mirror, s, crushers, through).length).toBeGreaterThan(0);
    // 5 and 3: through enemy models for the rest of the phase.
    s.stack = [{ t: 'place', unit: CRUSHERS, reason: 'charge', allowance: 8, dice: [5, 3] }];
    EXT.afterAction!(ctxOf(s, [], mirror), 0);
    expect(pathBlockedModels(mirror, s, crushers, through)).toEqual([]);
    expect(getAbility(CRUSHING_ONSLAUGHT_ID)?.tracksPassedAcross).toBe(true);
    // The charge passed across the enemy Skullmaster (Cavalry): it cannot pile in this turn.
    s.stack = [];
    crushers.passedAcross = ['1:2'];
    EXT.afterAction!(ctxOf(s, [], mirror), 0);
    expect(pileInPrevented(s, s.units['1:2']!)).toBe(true);
    expect(pileInPrevented(s, s.units['1:1']!)).toBe(false);
  });

  it('Hunters of Mystics: low pairs miscast for enemy Wizards within 12", a chanting 2 fails for Priests', () => {
    const s = fresh([HOUNDS, DRYCHA, WARSONG], 'hero', 1, 1);
    placeNear(s, HOUNDS, DRYCHA, 8);
    placeNear(s, HOUNDS, WARSONG, 8, 20, 30);
    const g = unitGrants(scenario, s, s.units[DRYCHA]!);
    expect(g.miscastOnLowPair).toBe('Hunters of Mystics');
    expect(unitGrants(scenario, s, s.units[WARSONG]!).chantFailsOnTwo?.name).toBe(
      'Hunters of Mystics',
    );
    expect(unitGrants(scenario, s, s.units[HOUNDS]!).miscastOnLowPair).toBeUndefined();
    // A spell cast with a 1 and a 2 is miscast.
    const spell = unitOptions(scenario, s, DRYCHA).find(
      (o) => o.t === 'ability' && o.kind === 'spell',
    );
    expect(spell).toBeDefined();
    if (spell?.t !== 'ability') return;
    const action: Action = {
      t: 'ability',
      unit: DRYCHA,
      abilityId: spell.abilityId,
      ...(spell.targets[0] ? { target: spell.targets[0] } : {}),
    };
    const rng = lowPairRng(s, action);
    const low = engine.apply({ ...s, rng }, action);
    expect(low.events.find((e) => e.t === 'cast')).toMatchObject({ miscast: true, success: false });
    expect(notes(low.events)).toContain(
      `${s.units[DRYCHA]!.name}'s spell is miscast (Hunters of Mystics).`,
    );
    // Out of range, the same roll is no miscast.
    const far = editable(s);
    placeUnit(scenario, far, HOUNDS, 2, 42);
    const plain = engine.apply({ ...far, rng }, action);
    expect(plain.events.find((e) => e.t === 'cast')).toMatchObject({ miscast: false });
    // A chanting roll of 2 fails and bars ritual points for the phase.
    const prayer = unitOptions(scenario, s, WARSONG).find(
      (o) => o.t === 'ability' && o.kind === 'prayer',
    );
    expect(prayer).toBeDefined();
    if (prayer?.t !== 'ability') return;
    const chant: Action = {
      t: 'ability',
      unit: WARSONG,
      abilityId: prayer.abilityId,
      ...(prayer.targets[0] ? { target: prayer.targets[0] } : {}),
    };
    const two = applyUntil(engine, s, chant, (r) =>
      r.events.some((e) => e.t === 'chant' && e.die === 2),
    );
    expect(two.events.find((e) => e.t === 'chant')).toMatchObject({
      answered: false,
      ritualPoints: 0,
    });
    expect(two.state.units[WARSONG]!.ritualPoints ?? 0).toBe(0);
    expect(notes(two.events).some((t) => t.includes('(Hunters of Mystics)'))).toBe(true);
  });

  it('Beast: the Flesh Hounds have a maximum control score of 1', () => {
    const s = fresh([HOUNDS], 'hero');
    expect(controlScoreCap(s, s.units[HOUNDS]!)).toBe(Infinity);
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(controlScoreCap(s, s.units[HOUNDS]!)).toBe(1);
    // Laid once.
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(s.effects!.filter((e) => e.id === FLESH_HOUNDS_BEAST_ID)).toHaveLength(1);
  });

  it('Gruesome Bombardment: -3 control score for an enemy unit its shooting allocated damage to', () => {
    const s = fresh([CANNON, DRYADS, DRYCHA], 'shooting');
    const shot = (target: UnitId, damage: number): GameEvent => ({
      t: 'attacks',
      attacker: CANNON,
      target,
      weapon: 'Burning Skulls',
      mode: 'shoot',
      attacks: 4,
      hits: 2,
      crits: 0,
      wounds: 2,
      unsaved: 1,
      mortal: 0,
      damage,
      warded: 0,
      dice: { hit: [], wound: [], save: [], ward: [] },
    });
    EXT.afterAction!(ctxOf(s, [shot(DRYADS, 2), shot(DRYCHA, 0)]), 0);
    expect(controlScoreBonusOf(scenario, s, s.units[DRYADS]!)).toBe(-3);
    expect(controlScoreBonusOf(scenario, s, s.units[DRYCHA]!)).toBe(0);
    // Not twice.
    EXT.afterAction!(ctxOf(s, [shot(DRYADS, 2)]), 0);
    expect(controlScoreBonusOf(scenario, s, s.units[DRYADS]!)).toBe(-3);
  });

  it('Grind Their Bones, Seize Their Skulls: it shoots once a Fight ability that slew an enemy model is resolved (I433)', () => {
    const fight = (slain: number) => {
      const s = fresh([CANNON, DRYADS], 'combat');
      placeNear(s, CANNON, DRYADS, 0.5);
      const name = s.units[CANNON]!.name;
      const events: GameEvent[] = [
        {
          t: 'attacks',
          attacker: CANNON,
          target: DRYADS,
          weapon: 'Hellblades',
          mode: 'fight',
          attacks: 4,
          hits: 3,
          crits: 0,
          wounds: 2,
          unsaved: 2,
          mortal: 0,
          damage: 2,
          warded: 0,
          dice: { hit: [], wound: [], save: [], ward: [] },
        },
        {
          t: 'damage',
          unit: DRYADS,
          amount: 2,
          slain,
          destroyed: false,
          source: `${name} (fight)`,
        },
      ];
      // Its allocation is still waiting: nothing yet.
      s.stack = [{ t: 'allocate', attacker: CANNON, mode: 'fight', pending: [] }];
      const ctx = ctxOf(s, events);
      EXT.afterAction!(ctx, 0);
      EXT.afterActionChoices!(ctx, 0);
      expect(s.stack.some((f) => f.t === 'targets')).toBe(false);
      s.stack = [];
      const ctx2 = ctxOf(s);
      EXT.afterAction!(ctx2, 0);
      EXT.afterActionChoices!(ctx2, 0);
      return s;
    };
    expect(fight(1).stack.at(-1)).toEqual({ t: 'targets', unit: CANNON, mode: 'shoot' });
    expect(fight(0).stack.some((f) => f.t === 'targets')).toBe(false);
  });
});

/** An RNG state whose casting roll for `action` from `s` is a 1 and a 2. */
function lowPairRng(s: GameState, action: Action): number {
  for (let rng = 1; rng < 2000; rng++) {
    const r = engine.apply({ ...s, rng }, action);
    if (r.events.some((e) => e.t === 'cast' && e.dice[0] + e.dice[1] === 3)) return rng;
  }
  throw new Error('no RNG state gave a 1 and a 2');
}
