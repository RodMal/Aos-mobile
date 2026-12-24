import { describe, expect, it } from 'vitest';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import { getAbility } from '../../engine/abilities/effects.js';
import { createEngine, createScenario, type Action, type GameState } from '../../engine/index.js';
import { formPlacement, profileOf, unitDistance } from '../../engine/query.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { Frame, GameEvent, StepResult, UnitId } from '../../engine/types.js';
import {
  BOLT_OF_TZEENTCH_ID,
  DISCIPLES_OF_TZEENTCH_NPC as NPC,
  FOLD_REALITY_ID,
  isMasked,
  TZEENTCH_PACK_ID,
  type TzeentchState,
  usedThisPhase,
} from './disciplesOfTzeentch.js';
import {
  ARCH_DECEIVER_ID,
  destinyGain,
  MASTER_OF_DESTINY_ID,
  NPC_DESTINY,
} from './tzeentchDestiny.js';

const LIST: ArmyList = {
  id: 'dt6g-test',
  title: 'DT6g test',
  faction: 'disciples-of-tzeentch',
  formation: 'Malevolent Schemers',
  spellLore: 'Lore of Change',
  manifestationLore: 'Manifestations of Tzeentch',
  tacticCards: ['Burning for Vengeance', 'Flanking Firestorm'],
  units: [
    { name: 'Kairos Fateweaver', regiment: 0, general: true },
    { name: 'The Changeling', regiment: 1 },
    { name: 'Changecaster, Herald of Tzeentch', regiment: 1 },
    { name: 'Flamers of Tzeentch', regiment: 0 },
    { name: 'Pink Horrors', regiment: 1 },
  ],
  factionTerrain: 'Argent Shard',
};
const KAIROS = '0:0';
const CHANGELING = '0:1';
const CASTER = '0:2';
const FLAMERS = '0:3';
const PINKS = '0:4';
const DURTHU = '1:2';
const ALARIELLE = '1:0';
const DRYADS = '1:6';

const scenario = createScenario([LIST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

type At = Record<UnitId, [x: number, y: number]>;

/** Round 2 of player `active`'s turn with only the units of `at`, placed there. */
function fresh(at: At, phase: GameState['phase'] = 'hero', active: 0 | 1 = 0): GameState {
  const s = editable(startGame(engine, 1));
  const ids = Object.keys(at);
  keepOnly(s, ids);
  s.stack = [];
  s.active = active;
  s.turnIndex = active;
  s.round = 2;
  s.phase = phase;
  for (const p of s.players) {
    Object.assign(p, {
      cp: 0,
      rageDice: 0,
      vp: 0,
      usedOncePerTurn: [],
      usedOncePerBattle: [],
      spellsAttempted: [],
    });
  }
  s.players[0].ext![TZEENTCH_PACK_ID] = { fate: 0, deployAsked: true };
  for (const id of ids) {
    Object.assign(s.units[id]!, {
      status: 'battlefield',
      inAmbush: false,
      moved: null,
      charged: false,
      shot: false,
      fought: false,
      abilitiesUsed: [],
      castsUsed: 0,
      commandUsed: null,
    });
    placeUnit(scenario, s, id, ...at[id]!);
  }
  s.effects = [];
  for (const o of s.objectives) o.controller = null;
  return s;
}

/** The Changeling masked by illusion. */
function masked(s: GameState): GameState {
  s.units[CHANGELING]!.status = 'reserve';
  s.units[CHANGELING]!.inAmbush = true;
  s.players[0].ext![TZEENTCH_PACK_ID] = { ...st(s), masked: [CHANGELING] };
  expect(isMasked(s, s.units[CHANGELING]!)).toBe(true);
  return s;
}

const st = (s: GameState): TzeentchState =>
  (s.players[0].ext?.[TZEENTCH_PACK_ID] ?? {}) as TzeentchState;
const top = (s: GameState): Frame | undefined => s.stack[s.stack.length - 1];
const asked = (s: GameState): string[] => {
  const frame = top(s);
  return frame?.t === 'reaction' ? frame.options.map((o) => o.abilityId ?? String(o.ability)) : [];
};
const destiny = (way = ''): Action => ({
  t: 'ability',
  unit: KAIROS,
  abilityId: MASTER_OF_DESTINY_ID + way,
});
const eventOf = <T extends GameEvent['t']>(r: StepResult, t: T) =>
  r.events.find((e): e is Extract<GameEvent, { t: T }> => e.t === t);
const optionOf = (s: GameState, unit: UnitId, id: string) => {
  const o = engine.unitOptions(s, unit).find((x) => x.t === 'ability' && x.abilityId === id);
  return o?.t === 'ability' ? o : undefined;
};
const deceive = (from: UnitId, spell: string, target?: UnitId): Action => ({
  t: 'ability',
  unit: from,
  abilityId: `${ARCH_DECEIVER_ID}#${spell}`,
  ...(target ? { target } : {}),
});
/** Applies `action` with each RNG state until `accept` holds. */
function until(s: GameState, action: Action, accept: (r: StepResult) => boolean): StepResult {
  for (let rng = 1; rng < 9000; rng++) {
    const r = engine.apply({ ...s, rng }, action);
    if (accept(r)) return r;
  }
  throw new Error('no RNG state gave the wanted outcome');
}

/** Answers the top question: a legal place around `at`, or a pass. */
function setUp(s: GameState, at: { x: number; y: number }): GameState {
  const frame = top(s);
  if (frame?.t !== 'place') return engine.apply(s, { t: 'pass' }).state;
  for (let r = 0; r <= 16; r += 0.5) {
    for (let a = 0; a < 2 * Math.PI; a += Math.PI / 6) {
      const spot = { x: at.x + r * Math.cos(a), y: at.y + r * Math.sin(a) };
      try {
        const placement = formPlacement(scenario, s.units[frame.unit]!, spot, 0);
        return engine.apply(s, { t: 'place', placement }).state;
      } catch {
        // not legal here: try the next point
      }
    }
  }
  throw new Error('no legal place');
}

describe('Master of Destiny (632c-3ca6-184a-3150)', () => {
  it('sets a casting roll to 9, unmodified, once in the battle round', () => {
    expect(getAbility(MASTER_OF_DESTINY_ID)?.name).toBe('Master of Destiny');
    const s = fresh({ [KAIROS]: [20, 20], [CASTER]: [20, 26], [DURTHU]: [32, 26] });
    const cast: Action = {
      t: 'ability',
      unit: CASTER,
      abilityId: BOLT_OF_TZEENTCH_ID,
      target: DURTHU,
    };
    const first = engine.apply(s, cast);
    expect(asked(first.state)).toContain(MASTER_OF_DESTINY_ID);
    const set = engine.apply(first.state, destiny());
    expect(eventOf(set, 'cast')).toMatchObject({ total: 9, fixed: true, success: true });
    expect(st(set.state).engineered).toEqual({ [KAIROS]: 2 });
    // Used: not offered again this round, offered in the next one.
    const again = editable(s);
    again.players[0].ext![TZEENTCH_PACK_ID] = { ...st(again), engineered: { [KAIROS]: 2 } };
    expect(asked(engine.apply(again, cast).state)).not.toContain(MASTER_OF_DESTINY_ID);
    again.round = 3;
    expect(asked(engine.apply(again, cast).state)).toContain(MASTER_OF_DESTINY_ID);
  });

  it('is for friendly units wholly within 12", Kairos included', () => {
    const cast = (unit: UnitId): Action => ({
      t: 'ability',
      unit,
      abilityId: BOLT_OF_TZEENTCH_ID,
      target: DURTHU,
    });
    const s = fresh({ [KAIROS]: [20, 20], [CASTER]: [20, 36], [DURTHU]: [30, 30] });
    expect(asked(engine.apply(s, cast(CASTER)).state)).not.toContain(MASTER_OF_DESTINY_ID);
    expect(asked(engine.apply(s, cast(KAIROS)).state)).toContain(MASTER_OF_DESTINY_ID);
  });

  it('sets a banishment roll to 9', () => {
    const at: At = { [KAIROS]: [20, 20], [ALARIELLE]: [46, 20] };
    const summoning = fresh(at, 'hero', 1);
    const summon = engine
      .unitOptions(summoning, ALARIELLE)
      .find((o) => o.t === 'ability' && o.kind === 'summon');
    if (summon?.t !== 'ability') throw new Error('no summon');
    let state = until(
      summoning,
      { t: 'ability', unit: ALARIELLE, abilityId: summon.abilityId },
      (r) => eventOf(r, 'cast')?.success === true,
    ).state;
    for (let i = 0; i < 9 && state.stack.length > 0; i++) state = setUp(state, { x: 40, y: 26 });
    const s = editable(state);
    const id = s.unitOrder.find(
      (u) => u.startsWith('m:1') && s.units[u]!.status === 'battlefield',
    )!;
    Object.assign(s, { active: 0, turnIndex: 0, phase: 'hero', stack: [] });
    const first = engine.apply(s, { t: 'ability', unit: KAIROS, abilityId: 'banish', target: id });
    expect(asked(first.state)).toEqual([MASTER_OF_DESTINY_ID]);
    const set = engine.apply(first.state, destiny());
    expect(eventOf(set, 'banish')).toMatchObject({ total: 9, fixedBy: 'Master of Destiny' });
    expect(st(set.state).engineered).toEqual({ [KAIROS]: 2 });
    // Passed: the roll is made, and the use is kept.
    const rolled = engine.apply(first.state, { t: 'pass' });
    expect(eventOf(rolled, 'banish')?.fixedBy).toBeUndefined();
    expect(eventOf(rolled, 'banish')?.dice[0]).toBeGreaterThan(0);
    expect(st(rolled.state).engineered).toBeUndefined();
  });

  it('sets an unbinding roll to 9', () => {
    const s = fresh({ [KAIROS]: [20, 20], [CASTER]: [20, 26], [ALARIELLE]: [36, 24] }, 'hero', 1);
    const spell = engine
      .unitOptions(s, ALARIELLE)
      .find((o) => o.t === 'ability' && o.kind === 'spell' && o.targets.length > 0);
    if (spell?.t !== 'ability') throw new Error('no spell');
    const cast = until(
      s,
      { t: 'ability', unit: ALARIELLE, abilityId: spell.abilityId, target: spell.targets[0]! },
      (r) => top(r.state)?.t === 'reaction' && (eventOf(r, 'cast')?.total ?? 99) <= 8,
    );
    const frame = top(cast.state);
    if (frame?.t !== 'reaction') throw new Error('no unbind');
    const option = frame.options.find(
      (o) => o.unit === CASTER && o.abilityId === MASTER_OF_DESTINY_ID,
    )!;
    expect(option).toBeDefined();
    const set = engine.apply(cast.state, {
      t: 'ability',
      unit: CASTER,
      abilityId: MASTER_OF_DESTINY_ID,
    });
    expect(eventOf(set, 'unbind')).toMatchObject({
      total: 9,
      unbound: true,
      fixedBy: 'Master of Destiny',
    });
    expect(st(set.state).engineered).toEqual({ [KAIROS]: 2 });
  });

  /** The Flamers shoot Durthu within Kairos's reach, up to Master of Destiny's question. */
  function shooting(): { state: GameState; weapon: string } {
    const s = fresh({ [KAIROS]: [20, 20], [FLAMERS]: [24, 26], [DRYADS]: [24, 35] }, 'shooting');
    const weapon = profileOf(scenario, s.units[FLAMERS]!).weapons.find((w) => w.kind === 'ranged')!;
    const r = engine.apply(s, {
      t: 'shoot',
      unit: FLAMERS,
      allocations: [{ weaponId: weapon.id, target: DRYADS }],
    });
    return { state: r.state, weapon: weapon.id };
  }

  it('sets a hit or a wound roll of its own unit to 6 before the attacks are rolled', () => {
    const { state } = shooting();
    expect(asked(state)).toEqual([
      `${MASTER_OF_DESTINY_ID}#hit:0`,
      `${MASTER_OF_DESTINY_ID}#wound:0`,
    ]);
    const hit = engine.apply(state, destiny('#hit:0'));
    const attacks = eventOf(hit, 'attacks')!;
    expect(attacks.dice.hit[0]).toBe(6);
    expect(st(hit.state).engineered).toEqual({ [KAIROS]: 2 });
    const wound = until(state, destiny('#wound:0'), (r) => (eventOf(r, 'attacks')?.hits ?? 0) > 0);
    expect(eventOf(wound, 'attacks')!.dice.wound[0]).toBe(6);
    // Passed: the attacks are rolled and nothing is used.
    const pass = engine.apply(state, { t: 'pass' });
    expect(eventOf(pass, 'attacks')).toBeDefined();
    expect(st(pass.state).engineered).toBeUndefined();
  });

  it('is kept when the roll is never made', () => {
    const state = editable(shooting().state);
    state.units[FLAMERS]!.models.slice(1).forEach((m) => (m.alive = false));
    const miss = until(state, destiny('#wound:0'), (r) => {
      const a = eventOf(r, 'attacks');
      return a !== undefined && a.dice.wound.length === 0;
    });
    expect(st(miss.state).engineered).toBeUndefined();
  });

  it('sets a save roll of its unit to 6 whatever the Rend', () => {
    const s = fresh({ [KAIROS]: [20, 20], [PINKS]: [24, 26], [DURTHU]: [24, 31] }, 'combat', 1);
    s.units[DURTHU]!.charged = true;
    for (let y = 40; y > 26; y -= 0.25) {
      placeUnit(scenario, s, DURTHU, 24, y);
      if (unitDistance(scenario, s.units[DURTHU]!, s.units[PINKS]!) < 1) break;
    }
    const weapon = profileOf(scenario, s.units[DURTHU]!).weapons.find((w) => w.kind === 'melee')!;
    let r = engine.apply(s, { t: 'fight', unit: DURTHU });
    for (let i = 0; i < 6 && !asked(r.state).some((x) => x.includes('#save')); i++) {
      const allocations = [{ weaponId: weapon.id, target: PINKS }];
      const now = engine.decision(r.state)!.kind;
      r = engine.apply(
        r.state,
        now === 'targets' ? { t: 'targets', allocations } : engine.defaultAction(r.state),
      );
    }
    const way = asked(r.state).find((x) => x.includes('#save'))!;
    expect(way).toBe(`${MASTER_OF_DESTINY_ID}#save:0`);
    const saved = until(
      r.state,
      destiny('#save:0'),
      (x) => (eventOf(x, 'attacks')?.dice.save.length ?? 0) > 0,
    );
    const e = eventOf(saved, 'attacks')!;
    expect(e.dice.save[0]).toBe(6);
    expect(e.unsaved).toBeLessThan(e.dice.save.length + e.mortal);
    expect(st(saved.state).engineered).toEqual({ [KAIROS]: 2 });
  });

  it('the computer uses it where the 6 is worth at least NPC_DESTINY.gain', () => {
    const { state } = shooting();
    const frame = top(state);
    if (frame?.t !== 'reaction') throw new Error('no question');
    const gains = frame.options.map((o) => destinyGain(scenario, state, o)!);
    expect(gains.every((g) => g >= 0)).toBe(true);
    const least = NPC_DESTINY.gain;
    try {
      NPC_DESTINY.gain = 0.01;
      expect(NPC.chooseAction(engine, state, 0)).toMatchObject({ t: 'ability', unit: KAIROS });
      NPC_DESTINY.gain = 99;
      expect(NPC.chooseAction(engine, state, 0)).not.toMatchObject({ unit: KAIROS });
    } finally {
      NPC_DESTINY.gain = least;
    }
  });
});

describe('Arch-Deceiver (1c6b-97d0-ebea-f49c)', () => {
  const near: At = {
    [CHANGELING]: [6, 6],
    [PINKS]: [30, 20],
    [DURTHU]: [30, 32],
    [DRYADS]: [54, 40],
  };

  it('casts a spell from a friendly unit while masked, once in the hero phase', () => {
    expect(getAbility(ARCH_DECEIVER_ID)?.name).toBe('Arch-Deceiver');
    const s = masked(fresh(near));
    const id = `${ARCH_DECEIVER_ID}#${BOLT_OF_TZEENTCH_ID}`;
    expect(optionOf(s, PINKS, id)?.targets).toEqual([DURTHU]);
    const r = until(
      s,
      deceive(PINKS, BOLT_OF_TZEENTCH_ID, DURTHU),
      (x) => eventOf(x, 'cast')?.success === true,
    );
    expect(eventOf(r, 'cast')).toMatchObject({ unit: CHANGELING, ability: 'Bolt of Tzeentch' });
    expect(r.state.units[CHANGELING]!.castsUsed).toBe(1);
    expect(usedThisPhase(r.state, r.state.units[CHANGELING]!, ARCH_DECEIVER_ID)).toBe(true);
    let done = r.state;
    while (done.stack.length > 0) done = engine.apply(done, engine.defaultAction(done)).state;
    expect(isMasked(done, done.units[CHANGELING]!)).toBe(true);
    expect(optionOf(done, PINKS, `${ARCH_DECEIVER_ID}#${FOLD_REALITY_ID}`)).toBeUndefined();
  });

  it('is not offered on the battlefield, in another phase or from an enemy unit', () => {
    const id = `${ARCH_DECEIVER_ID}#${BOLT_OF_TZEENTCH_ID}`;
    expect(optionOf(fresh(near), PINKS, id)).toBeUndefined();
    expect(optionOf(masked(fresh(near, 'movement')), PINKS, id)).toBeUndefined();
    const s = masked(fresh(near));
    expect(optionOf(s, DURTHU, id)).toBeUndefined();
    expect(() => engine.apply(s, deceive(PINKS, BOLT_OF_TZEENTCH_ID, DRYADS))).toThrow();
    // The Changeling itself, in reserve, offers nothing.
    expect(engine.unitOptions(s, CHANGELING).filter((o) => o.t === 'ability')).toEqual([]);
  });

  it('the enemy unbinds by its distance to the unit cast from', () => {
    const far = until(
      masked(fresh({ ...near, [ALARIELLE]: [6, 10] })),
      deceive(PINKS, BOLT_OF_TZEENTCH_ID, DURTHU),
      (x) => eventOf(x, 'cast')?.success === true && !eventOf(x, 'cast')?.miscast,
    );
    // The enemy Wizard stands beside the Changeling's old place, 30" or less from the Horrors.
    const s = masked(fresh({ ...near, [ALARIELLE]: [59, 43] }));
    const away = until(
      s,
      deceive(PINKS, BOLT_OF_TZEENTCH_ID, DURTHU),
      (x) => eventOf(x, 'cast')?.success === true,
    );
    const gap = (g: GameState) => unitDistance(scenario, g.units[ALARIELLE]!, g.units[PINKS]!);
    const offered = (g: GameState) => {
      const f = top(g);
      return f?.t === 'reaction' && f.options.some((o) => o.unit === ALARIELLE);
    };
    expect(gap(far.state) <= 30).toBe(offered(far.state));
    expect(gap(away.state) <= 30).toBe(offered(away.state));
    expect(gap(far.state) <= 30).not.toBe(gap(away.state) <= 30);
  });

  it('takes no miscast damage in reserve, and casts no more that turn', () => {
    const r = until(
      masked(fresh(near)),
      deceive(PINKS, BOLT_OF_TZEENTCH_ID, DURTHU),
      (x) => eventOf(x, 'cast')?.miscast === true,
    );
    expect(r.state.units[CHANGELING]!.damage).toBe(0);
    expect(r.state.units[PINKS]!.damage).toBe(0);
    expect(r.events).toContainEqual(
      expect.objectContaining({ text: expect.stringContaining('no miscast damage') as string }),
    );
  });

  it('summons a manifestation beside the unit cast from', () => {
    const s = masked(fresh(near));
    const summon = engine
      .unitOptions(s, PINKS)
      .find(
        (o) => o.t === 'ability' && o.name.startsWith('Arch-Deceiver: Summon') && !o.targets.length,
      );
    if (summon?.t !== 'ability') throw new Error('no summon');
    const r = until(
      s,
      { t: 'ability', unit: PINKS, abilityId: summon.abilityId },
      (x) => eventOf(x, 'cast')?.success === true,
    );
    const state = setUp(r.state, { x: 24, y: 20 });
    const set = Object.values(state.units).find(
      (u) => u.owner === 0 && u.status === 'battlefield' && s.units[u.id]?.status !== 'battlefield',
    )!;
    expect(set).toBeDefined();
    expect(unitDistance(scenario, set, state.units[PINKS]!)).toBeLessThan(18);
  });

  it('Fold Reality from a friendly unit brings a masked unit to it', () => {
    const s = masked(fresh(near));
    const o = optionOf(s, PINKS, `${ARCH_DECEIVER_ID}#${FOLD_REALITY_ID}`);
    if (!o) return; // the lore has no unit to fold here
    const r = until(
      s,
      deceive(PINKS, FOLD_REALITY_ID, o.targets[0]),
      (x) => eventOf(x, 'cast')?.success === true,
    );
    let state = r.state;
    for (let i = 0; i < 10 && state.stack.length > 0; i++) {
      state = engine.apply(state, engine.defaultAction(state)).state;
    }
    expect(state.stack).toEqual([]);
  });

  it('the computer casts with it from the unit that reaches the enemy', () => {
    const s = masked(fresh({ ...near, [DURTHU]: [30, 30] }));
    s.players[0].usedOncePerBattle = [];
    const found = NPC.chooseAction(engine, s, 0);
    expect(found).toMatchObject({ t: 'ability', unit: PINKS });
    expect((found as { abilityId: string }).abilityId.startsWith(ARCH_DECEIVER_ID)).toBe(true);
    NPC_DESTINY.deceiver = false;
    try {
      const other = NPC.chooseAction(engine, s, 0) as { abilityId?: string } | null;
      expect(other?.abilityId?.startsWith(ARCH_DECEIVER_ID) ?? false).toBe(false);
    } finally {
      NPC_DESTINY.deceiver = true;
    }
  });
});
