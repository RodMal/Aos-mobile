import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import {
  abilityWeapon,
  getAbility,
  pileInPrevented,
  unitGrants,
  weaponAgainst,
} from '../../engine/abilities/effects.js';
import { manifestationUnitId, remainingPowerLevel } from '../../engine/abilities/magic.js';
import { chargeReaches } from '../../engine/commands.js';
import type { Ctx } from '../../engine/ctx.js';
import { destroyUnit } from '../../engine/damage.js';
import { canRedeploy, moveOptions } from '../../engine/eligibility.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { profileOf, unitDistance } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import {
  applyUntil,
  editable,
  keepOnly,
  placeUnit,
  startGame,
  weapon,
} from '../../engine/test-helpers.js';
import type { GameEvent, PackChoiceFrame, UnitId } from '../../engine/types.js';
import { checkList } from '../army/legality.js';
import { attackModifiers, sumModifiers } from '../core/modifiers.js';
import {
  ASCEND_THE_ALTAR_ID,
  BLADES_OF_KHORNE_EXTENSION as EXT,
  BLADES_OF_KHORNE_NPC,
  BLOOD_DRENCHED_ID,
  BLOOD_FOR_THE_BLOOD_GOD_ID,
  BLOOD_TITHE_COSTS,
  CLEAVE_WIDE_ID,
  DESCEND_THE_ALTAR_ID,
  DIVINE_SCORN_ID,
  GLORIOUS_COMBAT_ID,
  HATRED_OF_SORCERY_ID,
  KHORNE_PACK_ID,
  MURDER_THE_MYSTIC_ID,
  MURDERLUST_ID,
  PUNISH_THE_PACIFIST_ID,
  REVEL_IN_BATTLE_ID,
  SKULLS_FOR_THE_SKULL_THRONE_ID,
  SLAUGHTER_TRIUMPHANT_ID,
  WORDS_OF_HATE_ID,
  bloodTithe,
  invokerOf,
  npcTithePick,
  unlocked,
  type KhorneState,
} from './bladesOfKhorne.js';

/** A legal 2000-point Blades of Khorne list with the Skull Altar (no Regiment of Renown). */
const LIST: ArmyList = {
  id: 'bk4-test',
  title: 'BK4 test',
  faction: 'blades-of-khorne',
  formation: 'Murderhost',
  prayerLore: 'Blood Blessings of Khorne',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: 'Wrath of Khorne Bloodthirster', regiment: 0, general: true },
    { name: 'Bloodletters', regiment: 0 },
    { name: 'Bloodletters', regiment: 0 },
    { name: 'Khorgorath', regiment: 0 },
    { name: 'Slaughterpriest', regiment: 1 },
    { name: 'Blood Warriors', regiment: 1 },
    { name: 'Blood Warriors', regiment: 1 },
    { name: 'Bloodreavers', regiment: 1 },
    { name: 'Mighty Lord of Khorne', regiment: 2 },
    { name: 'Mighty Skullcrushers', regiment: 2 },
    { name: 'Wrathmongers', regiment: 2 },
    { name: 'Bloodreavers', regiment: 2 },
  ],
  factionTerrain: 'Skull Altar',
};

const THIRSTER = '0:0';
const LETTERS = '0:1';
const KHORGORATH = '0:3';
const PRIEST = '0:4';
const WARRIORS = '0:5';
const REAVERS = '0:7';
const ALTAR = '0:terrain';
const ALARIELLE = '1:0';
const DRYCHA = '1:3';
const DRYADS = '1:6';
const SUMMON_PENDULUM = '678b-96e1-66bb-1de8';
const WS_PENDULUM = 'fcb6-ae80-2e58-aadb';
const PENDULUM = manifestationUnitId(1, WS_PENDULUM);

const scenario = createScenario([LIST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

/** Player 0's hero phase with only `ids` on the battlefield (and nothing waiting). */
function fresh(ids?: UnitId[], seed = 1): GameState {
  const s = editable(startGame(engine, seed));
  // The Skull Altar stays on the battlefield.
  if (ids) keepOnly(s, [...ids, ALTAR]);
  s.stack = [];
  s.active = 0;
  s.phase = 'hero';
  for (const p of s.players) {
    p.rageDice = 0;
    p.cp = 4;
    // Murderlust costs nothing, so the start of the game may already have unlocked it: start clean.
    p.usedOncePerTurn = [];
    if (p.ext?.[KHORNE_PACK_ID]) p.ext[KHORNE_PACK_ID] = { tithe: 0 };
  }
  s.effects = (s.effects ?? []).filter((e) => e.id !== BLOOD_DRENCHED_ID);
  return s;
}

const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
  scenario,
  s,
  events,
  rng: new RngCursor(s.rng),
});

const st = (s: GameState, player: 0 | 1 = 0): KhorneState =>
  (s.players[player].ext?.[KHORNE_PACK_ID] ?? {}) as KhorneState;

function unlock(s: GameState, ...ids: string[]): void {
  const ctx = ctxOf(s);
  for (const id of ids) {
    s.players[0].usedOncePerTurn = [];
    st(s).tithe = BLOOD_TITHE_COSTS[id]!;
    EXT.onChoice!(ctx, skullsFrame(), [id]);
    // Blood-drenched is asked next: leave it unanswered.
    s.stack = s.stack.filter((f) => f.t !== 'packChoice');
  }
  s.players[0].usedOncePerTurn = [];
}

const skullsFrame = (): PackChoiceFrame => ({
  t: 'packChoice',
  packId: KHORNE_PACK_ID,
  player: 0,
  key: 'khorneSkulls',
  title: 'Skulls for the Skull Throne',
  prompt: '',
  options: [],
  min: 0,
  max: 1,
});

/** Pops the top question and answers it with `ids`. */
function answer(ctx: Ctx, key: string, ids: string[]): PackChoiceFrame {
  const frame = ctx.s.stack.pop();
  expect(frame).toMatchObject({ t: 'packChoice', key });
  EXT.onChoice!(ctx, frame as PackChoiceFrame, ids);
  return frame as PackChoiceFrame;
}

/** Sets `b` up `gap` inches or a little less from `a`, along the x axis. */
function placeNear(s: GameState, a: UnitId, b: UnitId, gap: number, x = 20, y = 22): void {
  placeUnit(scenario, s, a, x, y);
  for (let dx = 30; dx > 0; dx -= 0.1) {
    placeUnit(scenario, s, b, x + dx, y);
    if (unitDistance(scenario, s.units[a]!, s.units[b]!) <= gap) return;
  }
}

/** Sylvaneth's Alarielle summons the Aethervoid Pendulum (player 1's hero phase). */
function withPendulum(ids: UnitId[]): GameState {
  const s0 = fresh([...ids, ALARIELLE]);
  placeUnit(scenario, s0, ALARIELLE, 50, 22);
  s0.active = 1;
  s0.turnIndex = 1;
  let s = applyUntil(
    engine,
    s0,
    { t: 'ability', unit: ALARIELLE, abilityId: SUMMON_PENDULUM },
    (r) => r.events.some((e) => e.t === 'cast' && e.success),
  ).state;
  for (let i = 0; i < 12; i++) {
    const d = engine.decision(s);
    if (!d || d.kind === 'main') break;
    s = engine.apply(s, engine.defaultAction(s)).state;
  }
  s = editable(s);
  s.active = 0;
  s.turnIndex = 0;
  s.phase = 'hero';
  s.stack = [];
  s.players[0].usedOncePerTurn = [];
  return s;
}

describe('Blades of Khorne battle traits and Skull Altar (BK4)', () => {
  it('registers each ability with its BSData id and name', () => {
    const faction = FACTIONS['blades-of-khorne']!;
    const names = new Map<string, string>();
    for (const t of faction.battleTraits ?? []) names.set(t.id, t.name);
    for (const ws of faction.warscrolls) for (const a of ws.abilities) names.set(a.id, a.name);
    const ids = [
      BLOOD_DRENCHED_ID,
      BLOOD_FOR_THE_BLOOD_GOD_ID,
      SKULLS_FOR_THE_SKULL_THRONE_ID,
      MURDERLUST_ID,
      DIVINE_SCORN_ID,
      PUNISH_THE_PACIFIST_ID,
      MURDER_THE_MYSTIC_ID,
      GLORIOUS_COMBAT_ID,
      REVEL_IN_BATTLE_ID,
      SLAUGHTER_TRIUMPHANT_ID,
      CLEAVE_WIDE_ID,
      WORDS_OF_HATE_ID,
      ASCEND_THE_ALTAR_ID,
      HATRED_OF_SORCERY_ID,
      DESCEND_THE_ALTAR_ID,
    ];
    for (const id of ids) {
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
    // Every Blood Tithe ability has a cost (I401).
    expect(Object.keys(BLOOD_TITHE_COSTS).sort()).toEqual(ids.slice(3, 11).sort());
  });

  it('the test list is a legal 2000-point list with no Regiment of Renown', () => {
    const check = checkList(LIST);
    expect(check.problems).toEqual([]);
    expect(check.points).toBeLessThanOrEqual(2000);
    expect(LIST.units.every((u) => u.regiment >= 0)).toBe(true);
  });

  it('Blood for the Blood God: 1 point for each unit destroyed, friendly or enemy', () => {
    const s = fresh();
    expect(st(s).tithe).toBe(0);
    const ctx = ctxOf(s);
    destroyUnit(ctx, s.units[DRYADS]!, 'test');
    destroyUnit(ctx, s.units[REAVERS]!, 'test');
    EXT.afterAction!(ctx, 0);
    expect(bloodTithe(s, 0)).toBe(2);
    // Faction terrain does not count (I402).
    const ctx2 = ctxOf(s);
    destroyUnit(ctx2, s.units['1:terrain']!, 'test');
    EXT.afterAction!(ctx2, 0);
    expect(bloodTithe(s, 0)).toBe(2);
  });

  it('Skulls for the Skull Throne: start of any turn, spends the points, once per turn', () => {
    const s = fresh();
    st(s).tithe = 3;
    const ctx = ctxOf(s);
    EXT.startOfTurn!(ctx, 0);
    const q = s.stack[s.stack.length - 1] as PackChoiceFrame;
    expect(q.key).toBe('khorneSkulls');
    expect(q.prompt).toContain('3 blood tithe points');
    // Only what 3 points can pay for is offered.
    expect(q.options.map((o) => o.id).sort()).toEqual(
      Object.keys(BLOOD_TITHE_COSTS)
        .filter((id) => BLOOD_TITHE_COSTS[id]! <= 3)
        .sort(),
    );
    expect(q.defaults).toEqual([GLORIOUS_COMBAT_ID]);
    answer(ctx, 'khorneSkulls', [REVEL_IN_BATTLE_ID]);
    expect(unlocked(s, 0, REVEL_IN_BATTLE_ID)).toBe(true);
    expect(bloodTithe(s, 0)).toBe(0);
    // Blood-drenched is asked straight after.
    expect(s.stack[s.stack.length - 1]).toMatchObject({ key: 'khorneDrenched' });
    // In the opponent's turn too, but once per turn.
    s.stack = [];
    st(s).tithe = 5;
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(s.stack).toEqual([]);
    s.players[0].usedOncePerTurn = [];
    s.active = 1;
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(s.stack[s.stack.length - 1]).toMatchObject({ key: 'khorneSkulls', player: 0 });
  });

  it('Blood-drenched: Wild-eyed Brutality, Blood Haze, Weapons of Murder, Bloodlords Supreme', () => {
    const s = fresh();
    st(s).tithe = 1;
    const ctx = ctxOf(s);
    EXT.startOfTurn!(ctx, 0);
    answer(ctx, 'khorneSkulls', [MURDERLUST_ID]);
    const q = s.stack[s.stack.length - 1] as PackChoiceFrame;
    expect(q.key).toBe('khorneDrenched');
    // The NPC drenches its Monster worth the most points.
    expect(q.defaults).toEqual([THIRSTER]);
    answer(ctx, 'khorneDrenched', [WARRIORS]);
    const warriors = s.units[WARRIORS]!;
    expect(unitGrants(scenario, s, warriors).ignorePositiveSaveModifiers).toBe(true);
    const goreweapons = profileOf(scenario, warriors).weapons[0]!;
    expect(goreweapons.abilities.some((a) => a.t === 'bloodHungry')).toBe(true);
    // Bloodbound: Crit (Mortal), and no more Damage.
    const used = abilityWeapon(scenario, s, warriors, goreweapons);
    expect(used.abilities.some((a) => a.t === 'critMortal')).toBe(true);
    expect(used.damage).toEqual(goreweapons.damage);
    // A Monster: +1 Damage; not its Companion weapons.
    s.players[0].usedOncePerTurn = [];
    st(s).tithe = 1;
    EXT.startOfTurn!(ctx, 0);
    answer(ctx, 'khorneSkulls', [DIVINE_SCORN_ID]);
    answer(ctx, 'khorneDrenched', [THIRSTER]);
    const thirster = s.units[THIRSTER]!;
    const axe = profileOf(scenario, thirster).weapons[0]!;
    expect(abilityWeapon(scenario, s, thirster, axe).damage.plus).toBe(axe.damage.plus + 1);
    expect(abilityWeapon(scenario, s, thirster, axe).rend).toBe(axe.rend);
    const pet = { ...axe, abilities: [...axe.abilities, { t: 'companion' as const }] };
    expect(abilityWeapon(scenario, s, thirster, pet).damage.plus).toBe(axe.damage.plus);
    // A non-Monster Daemon: +1 Rend, Companion weapons included.
    s.players[0].usedOncePerTurn = [];
    st(s).tithe = 2;
    EXT.startOfTurn!(ctx, 0);
    answer(ctx, 'khorneSkulls', [PUNISH_THE_PACIFIST_ID]);
    answer(ctx, 'khorneDrenched', [LETTERS]);
    const letters = s.units[LETTERS]!;
    const hellblade = profileOf(scenario, letters).weapons[0]!;
    expect(abilityWeapon(scenario, s, letters, hellblade).rend).toBe(hellblade.rend + 1);
    const companion = {
      ...hellblade,
      abilities: [...hellblade.abilities, { t: 'companion' as const }],
    };
    expect(abilityWeapon(scenario, s, letters, companion).rend).toBe(hellblade.rend + 1);
    // Wild-eyed Brutality: a positive save modifier and a negative Rend are ignored.
    const mods = [
      { stat: 'save' as const, value: 1, source: 'cover' },
      { stat: 'rend' as const, value: -1, source: 'x' },
    ];
    expect(
      sumModifiers(mods, weapon({ rend: 2 }), { ignorePositiveSaveModifiers: true }),
    ).toMatchObject({ save: 0, rend: 0 });
    expect(
      sumModifiers([{ stat: 'save', value: -1, source: 'y' }], weapon(), {
        ignorePositiveSaveModifiers: true,
      }).save,
    ).toBe(-1);
    // A unit is drenched once: it is not offered again.
    s.players[0].usedOncePerTurn = [];
    st(s).tithe = 2;
    EXT.startOfTurn!(ctx, 0);
    answer(ctx, 'khorneSkulls', [MURDER_THE_MYSTIC_ID]);
    const again = s.stack[s.stack.length - 1] as PackChoiceFrame;
    expect(again.options.map((o) => o.id)).not.toContain(WARRIORS);
    expect(again.options.map((o) => o.id)).toContain(KHORGORATH);
    expect(again.options.map((o) => o.id)).not.toContain(ALTAR);
  });

  it('Murderlust: after a charge roll, a dice may replace a charge dice, then D3 mortal damage', () => {
    const s = fresh([WARRIORS, DRYADS]);
    unlock(s, MURDERLUST_ID);
    s.phase = 'charge';
    placeNear(s, WARRIORS, DRYADS, 6);
    const warriors = s.units[WARRIORS]!;
    expect(chargeReaches(scenario, s, warriors, 2)).toBe(false);
    expect(chargeReaches(scenario, s, warriors, 7)).toBe(true);
    warriors.chargeDeclared = true;
    const roll: GameEvent = { t: 'chargeRoll', unit: WARRIORS, dice: [1, 1], success: false };
    const ctx = ctxOf(s, [roll]);
    EXT.afterActionChoices!(ctx, 0);
    const q = s.stack[s.stack.length - 1] as PackChoiceFrame;
    expect(q.key).toBe('khorneMurderlust');
    expect(q.defaults).toEqual(['yes']);
    answer(ctx, 'khorneMurderlust', ['yes']);
    const q2 = s.stack.pop() as PackChoiceFrame;
    expect(q2.key).toBe('khorneMurderlustDie');
    expect(q2.options.map((o) => o.id)).toEqual(['keep', 'd0', 'd1']);
    // Say the dice came up 6: the charge roll is 7 and reaches.
    EXT.onChoice!(ctx, { ...q2, data: { ...q2.data, die: 6 } }, ['d0']);
    const frame = s.stack[s.stack.length - 1];
    expect(frame).toMatchObject({ t: 'place', unit: WARRIORS, reason: 'charge', allowance: 7 });
    expect(st(s).lustPending).toBe(WARRIORS);
    // Not until the charge is resolved.
    EXT.afterAction!(ctxOf(s), 0);
    expect(warriors.damage).toBe(0);
    s.stack.pop();
    const after = ctxOf(s);
    EXT.afterAction!(after, 0);
    expect(after.events.some((e) => e.t === 'roll' && e.label.startsWith('Murderlust on'))).toBe(
      true,
    );
    expect(st(s).lustPending).toBeUndefined();
    // Once per turn (army): the next charge roll is not offered it.
    const next = ctxOf(s, [roll]);
    EXT.afterActionChoices!(next, 0);
    expect(s.stack).toEqual([]);
  });

  it('Divine Scorn: a target slain while it was being asked is left out, and it is still unused', () => {
    const s = fresh([PRIEST, DRYCHA]);
    unlock(s, MURDERLUST_ID, DIVINE_SCORN_ID);
    placeNear(s, PRIEST, DRYCHA, 5);
    const ctx = ctxOf(s);
    EXT.startOfTurn!(ctx, 0);
    // A Place of Power that backfires can slay it before the answer.
    s.units[DRYCHA]!.status = 'destroyed';
    expect(() => answer(ctx, 'khorneDivineScorn', [DRYCHA])).not.toThrow();
    expect(s.units[DRYCHA]!.powerLevelPenalty).toBeUndefined();
  });

  it('Divine Scorn: -1 power level for enemy Wizards within 6" on a 3+, until the next turn', () => {
    let s = fresh([PRIEST, DRYCHA]);
    for (let rng = 1; rng < 200; rng++) {
      s = fresh([PRIEST, DRYCHA]);
      s.rng = rng;
      // Murderlust costs nothing: unlock it too, so Skulls for the Skull Throne is not asked first.
      unlock(s, MURDERLUST_ID, DIVINE_SCORN_ID);
      placeNear(s, PRIEST, DRYCHA, 5);
      const ctx = ctxOf(s);
      EXT.startOfTurn!(ctx, 0);
      const q = s.stack[s.stack.length - 1] as PackChoiceFrame;
      expect(q.key).toBe('khorneDivineScorn');
      expect(q.defaults).toEqual([DRYCHA]);
      answer(ctx, 'khorneDivineScorn', [DRYCHA]);
      if (s.units[DRYCHA]!.powerLevelPenalty) break;
    }
    expect(remainingPowerLevel(scenario, s.units[DRYCHA]!)).toBe(0);
    // Once this turn.
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(s.stack.some((f) => f.t === 'packChoice' && f.key === 'khorneDivineScorn')).toBe(false);
    // The start of the next turn ends it.
    s.players[0].usedOncePerTurn = [];
    s.stack = [];
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(s.units[DRYCHA]!.powerLevelPenalty).toBeUndefined();
    // Out of range, not a target.
    s.stack = [];
    s.players[0].usedOncePerTurn = [];
    placeUnit(scenario, s, DRYCHA, 55, 40);
    EXT.startOfTurn!(ctxOf(s), 0);
    expect(s.stack).toEqual([]);
  });

  it('Punish the Pacifist: your combat phase, 1 mortal damage on units not in combat', () => {
    const s = fresh([THIRSTER, WARRIORS, DRYADS]);
    unlock(s, PUNISH_THE_PACIFIST_ID);
    s.phase = 'combat';
    placeUnit(scenario, s, THIRSTER, 10, 10);
    placeUnit(scenario, s, WARRIORS, 10, 35);
    placeUnit(scenario, s, DRYADS, 50, 22);
    const options = EXT.startOfCombatOptions!(scenario, s, 0);
    // Used by the general (I406).
    expect(options).toMatchObject([{ abilityId: PUNISH_THE_PACIFIST_ID, unit: THIRSTER }]);
    expect(EXT.startOfCombatOptions!(scenario, s, 1)).toEqual([]);
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, { t: 'ability', unit: THIRSTER, abilityId: PUNISH_THE_PACIFIST_ID });
    const die = ctx.events.find((e) => e.t === 'roll' && e.label === 'Punish the Pacifist');
    expect(die?.t === 'roll').toBe(true);
    const hit = new Set(ctx.events.flatMap((e) => (e.t === 'damage' ? [e.unit] : [])));
    expect(hit.has(DRYADS)).toBe(true);
    const friendlyHit = die?.t === 'roll' && die.dice[0]! <= 2;
    expect(hit.has(THIRSTER)).toBe(friendlyHit);
    expect(hit.has(WARRIORS)).toBe(friendlyHit);
    // Once per turn.
    expect(EXT.startOfCombatOptions!(scenario, s, 0)).toEqual([]);
  });

  it('Murder the Mystic: banish up to 4 manifestations, D3 mortal damage around each', () => {
    const base = withPendulum([THIRSTER, DRYADS]);
    expect(base.units[PENDULUM]?.status).toBe('battlefield');
    // Not before it is unlocked.
    const d = { kind: 'main' as const, player: 0 as const, phase: 'hero' as const };
    expect(EXT.unitOptions!(scenario, base, base.units[THIRSTER]!, d)).toEqual([]);
    let s = base;
    let ctx = ctxOf(s);
    for (let rng = 1; rng < 200; rng++) {
      s = editable(base);
      s.rng = rng;
      unlock(s, MURDER_THE_MYSTIC_ID);
      placeUnit(scenario, s, PENDULUM, 40, 22);
      placeNear(s, PENDULUM, DRYADS, 2, 40, 22);
      placeUnit(scenario, s, THIRSTER, 10, 10);
      const opts = EXT.unitOptions!(scenario, s, s.units[THIRSTER]!, d);
      expect(opts).toMatchObject([{ abilityId: MURDER_THE_MYSTIC_ID, maxTargets: 4 }]);
      ctx = ctxOf(s);
      EXT.useAbility!(ctx, {
        t: 'ability',
        unit: THIRSTER,
        abilityId: MURDER_THE_MYSTIC_ID,
        targets: [PENDULUM],
      });
      if (ctx.events.some((e) => e.t === 'banish' && e.banished)) break;
    }
    expect(s.units[PENDULUM]!.status).toBe('destroyed');
    expect(
      ctx.events.some((e) => e.t === 'roll' && e.label === `Murder the Mystic on Dryads`),
    ).toBe(true);
    // Once per turn (army).
    expect(EXT.unitOptions!(scenario, s, s.units[THIRSTER]!, d)).toEqual([]);
  });

  it('Glorious Combat or Naught: -1 to hit for shooting attacks that target your units', () => {
    const s = fresh();
    const sit = {
      attacker: s.units[ALARIELLE]!,
      target: s.units[WARRIORS]!,
      weapon: weapon({ kind: 'ranged', range: 18 }),
      mode: 'shoot' as const,
    };
    const glorious = () =>
      attackModifiers(scenario, s, sit).filter((m) => m.source === 'Glorious Combat or Naught');
    expect(glorious()).toEqual([]);
    unlock(s, GLORIOUS_COMBAT_ID);
    expect(glorious()).toMatchObject([{ stat: 'hit', value: -1 }]);
    expect(
      attackModifiers(scenario, s, { ...sit, mode: 'fight' }).some(
        (m) => m.source === 'Glorious Combat or Naught',
      ),
    ).toBe(false);
  });

  it('Revel in Battle: chargers keep only Companion against your units', () => {
    const s = fresh();
    const sit = {
      attacker: s.units[DRYADS]!,
      target: s.units[WARRIORS]!,
      weapon: weapon({ abilities: [{ t: 'critMortal' }, { t: 'companion' }] }),
      mode: 'fight' as const,
    };
    s.units[DRYADS]!.charged = true;
    expect(weaponAgainst(scenario, s, sit).abilities).toHaveLength(2);
    unlock(s, REVEL_IN_BATTLE_ID);
    expect(weaponAgainst(scenario, s, sit).abilities).toEqual([{ t: 'companion' }]);
    // Not when the attacker did not charge.
    s.units[DRYADS]!.charged = false;
    expect(weaponAgainst(scenario, s, sit).abilities).toHaveLength(2);
  });

  it('Slaughter Triumphant: +1 Attacks for your units that charged', () => {
    const s = fresh();
    unlock(s, SLAUGHTER_TRIUMPHANT_ID);
    const warriors = s.units[WARRIORS]!;
    const goreweapons = profileOf(scenario, warriors).weapons[0]!;
    expect(abilityWeapon(scenario, s, warriors, goreweapons).attacks.plus).toBe(
      goreweapons.attacks.plus,
    );
    warriors.charged = true;
    expect(abilityWeapon(scenario, s, warriors, goreweapons).attacks.plus).toBe(
      goreweapons.attacks.plus + 1,
    );
    // Not Companion weapons (I408), nor enemy units.
    const companion = { ...goreweapons, abilities: [{ t: 'companion' as const }] };
    expect(abilityWeapon(scenario, s, warriors, companion).attacks.plus).toBe(
      goreweapons.attacks.plus,
    );
    s.units[DRYADS]!.charged = true;
    const branches = profileOf(scenario, s.units[DRYADS]!).weapons[0]!;
    expect(abilityWeapon(scenario, s, s.units[DRYADS]!, branches).attacks).toEqual(
      branches.attacks,
    );
  });

  it('Cleave Wide the Grin of Khorne: +1 to hit for your combat attacks', () => {
    const s = fresh();
    const sit = {
      attacker: s.units[WARRIORS]!,
      target: s.units[DRYADS]!,
      weapon: weapon(),
      mode: 'fight' as const,
    };
    const cleave = () =>
      attackModifiers(scenario, s, sit).filter(
        (m) => m.source === 'Cleave Wide the Grin of Khorne',
      );
    expect(cleave()).toEqual([]);
    unlock(s, CLEAVE_WIDE_ID);
    expect(cleave()).toMatchObject([{ stat: 'hit', value: 1 }]);
    // Not the enemy's attacks.
    expect(
      attackModifiers(scenario, s, {
        ...sit,
        attacker: s.units[DRYADS]!,
        target: s.units[WARRIORS]!,
      }).some((m) => m.source === 'Cleave Wide the Grin of Khorne'),
    ).toBe(false);
  });

  it('Ascend the Altar: a Khorne Infantry Priest within 3" becomes the Invoker', () => {
    const s = fresh([PRIEST, WARRIORS]);
    placeNear(s, ALTAR, PRIEST, 2);
    const d = { kind: 'main' as const, player: 0 as const, phase: 'hero' as const };
    const options = EXT.unitOptions!(scenario, s, s.units[ALTAR]!, d);
    expect(options).toMatchObject([{ abilityId: ASCEND_THE_ALTAR_ID, targets: [PRIEST] }]);
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, {
      t: 'ability',
      unit: ALTAR,
      abilityId: ASCEND_THE_ALTAR_ID,
      target: PRIEST,
    });
    expect(invokerOf(s, 0)?.id).toBe(PRIEST);
    expect(EXT.unitOptions!(scenario, s, s.units[ALTAR]!, d)).toEqual([]);
    // Not a Priest further than 3", nor a unit that is no Priest.
    const t = fresh([PRIEST, WARRIORS]);
    placeUnit(scenario, t, ALTAR, 10, 22);
    placeUnit(scenario, t, PRIEST, 30, 22);
    expect(EXT.unitOptions!(scenario, t, t.units[ALTAR]!, d)).toEqual([]);
  });

  it('Words of Hate: +1 chanting, no Move abilities, attacks target the altar instead', () => {
    const s = fresh([PRIEST, DRYADS]);
    placeNear(s, ALTAR, PRIEST, 2);
    placeUnit(scenario, s, DRYADS, 50, 22);
    const priest = s.units[PRIEST]!;
    expect(moveOptions(scenario, s, priest).length).toBeGreaterThan(0);
    EXT.useAbility!(ctxOf(s), {
      t: 'ability',
      unit: ALTAR,
      abilityId: ASCEND_THE_ALTAR_ID,
      target: PRIEST,
    });
    const grants = unitGrants(scenario, s, priest);
    expect(grants.chantingBonus).toBe(1);
    expect(grants.castingBonus).toBeUndefined();
    expect(grants.notTargetableByEnemyAttacks).toBe(true);
    expect(grants.cannotCharge).toBe(true);
    expect(moveOptions(scenario, s, priest)).toEqual([]);
    expect(canRedeploy(scenario, s, priest)).toBe(false);
    expect(pileInPrevented(s, priest)).toBe(true);
  });

  it('Hatred of Sorcery: up to D3 enemy Endless Spells within 18" of the altar, +1 blood tithe', () => {
    const base = withPendulum([PRIEST]);
    let s = base;
    const d = { kind: 'main' as const, player: 0 as const, phase: 'hero' as const };
    for (let rng = 1; rng < 200; rng++) {
      s = editable(base);
      s.rng = rng;
      placeNear(s, ALTAR, PRIEST, 2, 20, 22);
      placeUnit(scenario, s, PENDULUM, 30, 22);
      // No Invoker, no Hatred of Sorcery.
      expect(
        EXT.unitOptions!(scenario, s, s.units[ALTAR]!, d).some(
          (o) => o.t === 'ability' && o.abilityId === HATRED_OF_SORCERY_ID,
        ),
      ).toBe(false);
      EXT.useAbility!(ctxOf(s), {
        t: 'ability',
        unit: ALTAR,
        abilityId: ASCEND_THE_ALTAR_ID,
        target: PRIEST,
      });
      expect(EXT.unitOptions!(scenario, s, s.units[ALTAR]!, d)).toMatchObject([
        { abilityId: HATRED_OF_SORCERY_ID },
      ]);
      const ctx = ctxOf(s);
      EXT.useAbility!(ctx, { t: 'ability', unit: ALTAR, abilityId: HATRED_OF_SORCERY_ID });
      const q = s.stack[s.stack.length - 1] as PackChoiceFrame;
      expect(q).toMatchObject({ key: 'khorneHatred', defaults: [PENDULUM] });
      answer(ctx, 'khorneHatred', [PENDULUM]);
      if (ctx.events.some((e) => e.t === 'banish' && e.banished)) break;
    }
    expect(s.units[PENDULUM]!.status).toBe('destroyed');
    expect(bloodTithe(s, 0)).toBe(1);
    // Once per turn.
    expect(EXT.unitOptions!(scenario, s, s.units[ALTAR]!, d)).toEqual([]);
  });

  it('Descend the Altar: the Invoker is set up wholly within 6" and is no longer an Invoker', () => {
    const s = fresh([PRIEST]);
    placeNear(s, ALTAR, PRIEST, 2);
    EXT.useAbility!(ctxOf(s), {
      t: 'ability',
      unit: ALTAR,
      abilityId: ASCEND_THE_ALTAR_ID,
      target: PRIEST,
    });
    const move = { kind: 'main' as const, player: 0 as const, phase: 'movement' as const };
    s.phase = 'movement';
    // Not in the turn it was placed.
    expect(EXT.unitOptions!(scenario, s, s.units[ALTAR]!, move)).toEqual([]);
    s.round = 2;
    expect(EXT.unitOptions!(scenario, s, s.units[ALTAR]!, move)).toMatchObject([
      { abilityId: DESCEND_THE_ALTAR_ID },
    ]);
    EXT.useAbility!(ctxOf(s), { t: 'ability', unit: ALTAR, abilityId: DESCEND_THE_ALTAR_ID });
    expect(s.stack[s.stack.length - 1]).toMatchObject({
      t: 'place',
      unit: PRIEST,
      reason: 'relocate',
      relocate: { kind: 'maw', target: ALTAR, reach: 6 },
    });
    expect(invokerOf(s, 0)).toBeUndefined();
    expect(unitGrants(scenario, s, s.units[PRIEST]!).cannotMove).toBeUndefined();
  });

  it('the Skull Altar destroyed: D3 mortal damage on the Invoker, set up within 3" or slain', () => {
    const setUp = (gap: number) => {
      const s = fresh([PRIEST]);
      placeNear(s, ALTAR, PRIEST, gap);
      EXT.useAbility!(ctxOf(s), {
        t: 'ability',
        unit: ALTAR,
        abilityId: ASCEND_THE_ALTAR_ID,
        target: PRIEST,
      });
      const ctx = ctxOf(s);
      destroyUnit(ctx, s.units[ALTAR]!, 'test');
      EXT.afterActionChoices!(ctx, 0);
      return { s, ctx };
    };
    const { s, ctx } = setUp(0.5);
    expect(
      ctx.events.some((e) => e.t === 'roll' && e.label.includes('falls from the Skull Altar')),
    ).toBe(true);
    // A Slaughterpriest survives D3 mortal damage.
    expect(s.units[PRIEST]!.status).toBe('battlefield');
    {
      expect(s.stack[s.stack.length - 1]).toMatchObject({
        t: 'place',
        unit: PRIEST,
        relocate: { kind: 'maw', reach: 3 },
      });
      // Passing: it stands wholly within 3" and is not in combat, so it stays.
      s.stack.pop();
      EXT.afterAction!(ctxOf(s), 0);
      expect(s.units[PRIEST]!.status).toBe('battlefield');
      expect(invokerOf(s, 0)).toBeUndefined();
    }
    // Standing too far from where the altar stood, it is slain.
    const far = setUp(2.9);
    expect(far.s.units[PRIEST]!.status).toBe('battlefield');
    {
      far.s.stack.pop();
      EXT.afterAction!(ctxOf(far.s), 0);
      expect(far.s.units[PRIEST]!.status).toBe('destroyed');
    }
  });

  it('the NPC unlocks useful abilities, ascends the altar and punishes the pacifist', () => {
    const s = fresh([PRIEST, THIRSTER, WARRIORS, DRYADS, DRYCHA]);
    expect(npcTithePick(scenario, s, 0, Object.keys(BLOOD_TITHE_COSTS))).toBe(CLEAVE_WIDE_ID);
    expect(npcTithePick(scenario, s, 0, [MURDERLUST_ID, DIVINE_SCORN_ID])).toBe(MURDERLUST_ID);
    placeNear(s, ALTAR, PRIEST, 2);
    placeUnit(scenario, s, THIRSTER, 10, 35);
    placeUnit(scenario, s, WARRIORS, 10, 5);
    placeUnit(scenario, s, DRYADS, 50, 22);
    placeUnit(scenario, s, DRYCHA, 50, 35);
    const ascend = BLADES_OF_KHORNE_NPC.chooseAction(engine, s, 0);
    expect(ascend).toEqual({
      t: 'ability',
      unit: ALTAR,
      abilityId: ASCEND_THE_ALTAR_ID,
      target: PRIEST,
    });
    const next = engine.apply(s, ascend!).state;
    expect(invokerOf(next, 0)?.id).toBe(PRIEST);
    // Punish the Pacifist: 2 enemy units against 3 of its own is worth it.
    const c = editable(next);
    unlock(c, PUNISH_THE_PACIFIST_ID);
    c.phase = 'combat';
    c.stack = [
      {
        t: 'reaction',
        player: 0,
        options: EXT.startOfCombatOptions!(scenario, c, 0),
        trigger: 'start:combat',
        window: true,
      },
    ];
    expect(BLADES_OF_KHORNE_NPC.chooseAction(engine, c, 0)).toEqual({
      t: 'ability',
      unit: THIRSTER,
      abilityId: PUNISH_THE_PACIFIST_ID,
    });
  });
});
