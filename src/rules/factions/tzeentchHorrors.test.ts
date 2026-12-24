import { describe, expect, it } from 'vitest';
import { SYLVANETH_LORDS_OF_THE_CLAN, type ArmyList } from '../../data/lists.js';
import { getAbility } from '../../engine/abilities/effects.js';
import { addModel, countModels, slainModels, startingSize } from '../../engine/addedModels.js';
import { rally } from '../../engine/commands.js';
import type { Ctx } from '../../engine/ctx.js';
import { allocateDamage, casualtyOrder, returnPosition } from '../../engine/damage.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { aliveCount, profileOf, unitDistance, unitFootprints } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, PackChoiceFrame, UnitId } from '../../engine/types.js';
import {
  DISCIPLES_OF_TZEENTCH_EXTENSION as EXT,
  SUMMON_DAEMONS_ID,
  TZEENTCH_PACK_ID,
  type TzeentchState,
} from './disciplesOfTzeentch.js';
import {
  DEMISE_KEY,
  IMMOLATION_ID,
  LUNATIC_DEMISE_ID,
  SPLIT_AGAIN_ID,
  splitAgain,
  VENGEANCE_KEY,
} from './tzeentchHorrors.js';

const LIST: ArmyList = {
  id: 'dt6f-test',
  title: 'DT6f test',
  faction: 'disciples-of-tzeentch',
  formation: 'Malevolent Schemers',
  spellLore: 'Lore of Fate',
  manifestationLore: 'Manifestations of Tzeentch',
  tacticCards: ['Burning for Vengeance', 'Flanking Firestorm'],
  units: [
    { name: 'Lord of Change', regiment: 0, general: true },
    { name: 'Pink Horrors', regiment: 0 },
    { name: 'Blue Horrors and Brimstone Horrors', regiment: 0 },
    { name: 'Blue Horrors and Brimstone Horrors', regiment: 0, reinforced: true },
  ],
  factionTerrain: 'Argent Shard',
};
const LORD = '0:0';
const PINKS = '0:1';
const BLUES = '0:2';
const HORDE = '0:3';
const DURTHU = '1:2';
const DRYADS = '1:6';

const scenario = createScenario([LIST, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

/** Round 2, player 0's `phase`, with only `ids` left, spread out. */
function fresh(ids: UnitId[], phase: GameState['phase'] = 'hero'): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, ids);
  s.stack = [];
  s.active = 0;
  s.turnIndex = 0;
  s.round = 2;
  s.phase = phase;
  for (const p of s.players) Object.assign(p, { cp: 4, rageDice: 0, vp: 0 });
  s.players[0].ext![TZEENTCH_PACK_ID] = { fate: 0, deployAsked: true };
  s.effects = [];
  for (const o of s.objectives) o.controller = null;
  ids.forEach((id, i) =>
    placeUnit(scenario, s, id, 10 + 14 * (i % 4), 12 + 16 * Math.floor(i / 4)),
  );
  return s;
}
const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
  scenario,
  s,
  events,
  rng: new RngCursor(s.rng),
});
const slay = (s: GameState, id: UnitId, ...models: number[]): void => {
  for (const i of models) s.units[id]!.models[i]!.alive = false;
};
const range = (n: number, from = 0): number[] => Array.from({ length: n }, (_, i) => from + i);
/** A state in which the next dice of `ctxOf(s)` satisfy `ok` (the seed is searched for). */
function seeded(s: GameState, dice: number, ok: (d: number[]) => boolean): void {
  for (let seed = 1; seed < 100000; seed++) {
    const rng = new RngCursor(seed);
    if (ok(range(dice).map(() => rng.int(1, 6)))) {
      s.rng = seed;
      return;
    }
  }
  throw new Error('no such dice');
}
const st = (s: GameState): TzeentchState =>
  (s.players[0].ext?.[TZEENTCH_PACK_ID] ?? {}) as TzeentchState;
const top = (s: GameState) => s.stack[s.stack.length - 1];

describe('Split Again (4f6d-2336-aa0a-8434)', () => {
  it('adds a Brimstone Horror for each 3+ rolled for a slain Blue Horror', () => {
    expect(getAbility(SPLIT_AGAIN_ID)?.name).toBe('Split Again');
    const s = fresh([BLUES]);
    const unit = s.units[BLUES]!;
    slay(s, BLUES, 0, 1, 2, 3);
    seeded(s, 4, (d) => d.filter((x) => x >= 3).length === 3);
    const ctx = ctxOf(s);
    splitAgain(ctx, 0);
    expect(ctx.events.find((e) => e.t === 'roll')).toMatchObject({ dice: { length: 4 } });
    expect(countModels(unit, 'started')).toBe(6);
    expect(countModels(unit, 'added')).toBe(3);
    expect(aliveCount(unit)).toBe(9);
    // The added models stand on the board, coherent and clear of each other.
    expect(unitFootprints(scenario, unit)).toHaveLength(9);
    expect(startingSize(unit)).toBe(10);
  });

  it('rolls nothing with no Blue Horror slain, and stops at the starting size', () => {
    const s = fresh([BLUES]);
    const ctx = ctxOf(s);
    splitAgain(ctx, 0);
    expect(ctx.events).toEqual([]);
    slay(s, BLUES, ...range(9));
    for (let i = 0; i < 12; i++) splitAgain(ctx, 0);
    const unit = s.units[BLUES]!;
    expect(countModels(unit, 'added')).toBe(10);
    expect(countModels(unit, 'started')).toBe(1);
    // A slain Brimstone Horror leaves room for another, in its place.
    const places = unit.models.length;
    unit.models[12]!.alive = false;
    for (let i = 0; i < 3; i++) splitAgain(ctx, 0);
    expect(countModels(unit, 'added')).toBe(10);
    expect(unit.models).toHaveLength(places);
  });

  it('is used at the end of any turn, for the unit on the battlefield', () => {
    for (const active of [0, 1] as const) {
      const s = fresh([BLUES, DRYADS], 'end');
      s.active = active;
      slay(s, BLUES, ...range(8));
      seeded(s, 8, (d) => d.every((x) => x >= 3));
      EXT.turnEndChoices!(ctxOf(s), 0);
      expect(countModels(s.units[BLUES]!, 'added')).toBe(8);
    }
    const gone = fresh([BLUES]);
    slay(gone, BLUES, 0);
    gone.units[BLUES]!.status = 'reserve';
    const ctx = ctxOf(gone);
    splitAgain(ctx, 0);
    expect(ctx.events).toEqual([]);
  });

  it('keeps the added models in a played game, and the state is plain JSON', () => {
    const s = fresh([BLUES, DRYADS], 'end');
    slay(s, BLUES, ...range(6));
    let state = JSON.parse(JSON.stringify(s)) as GameState;
    for (let i = 0; i < 40 && !(state.round > 2 && state.phase === 'hero'); i++) {
      state = engine.apply(state, engine.defaultAction(state)).state;
    }
    const unit = state.units[BLUES]!;
    expect(countModels(unit, 'added')).toBeGreaterThan(0);
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
    expect(profileOf(scenario, unit).models.length).toBe(20);
  });

  it('slays Blue Horrors first: they are the ones that come back', () => {
    const s = fresh([BLUES]);
    slay(s, BLUES, 0, 1, 2, 3, 4);
    while (countModels(s.units[BLUES]!, 'added') < 3) splitAgain(ctxOf(s), 0);
    const added = countModels(s.units[BLUES]!, 'added');
    const order = casualtyOrder(scenario, s, s.units[BLUES]!);
    expect(order.slice(-added).every((i) => i >= 10)).toBe(true);
  });
});

describe('Immolation (c224-674c-4a9e-5cf0)', () => {
  it('returns Blue Horrors only', () => {
    expect(getAbility(IMMOLATION_ID)?.name).toBe('Immolation');
    const s = fresh([BLUES]);
    const unit = s.units[BLUES]!;
    slay(s, BLUES, 0, 1);
    for (let i = 0; i < 3; i++) expect(addModel(scenario, s, unit, returnPosition)).toBe(true);
    unit.models[10]!.alive = false;
    unit.models[11]!.alive = false;
    expect(slainModels(unit)).toEqual([0, 1]);
    for (let seed = 1; seed < 30; seed++) {
      const t = editable(s);
      t.rng = seed;
      t.units[BLUES]!.commandUsed = null;
      rally(ctxOf(t), BLUES);
      expect(countModels(t.units[BLUES]!, 'added')).toBe(1);
    }
  });

  it('sets a replacement unit up without Brimstone Horrors, half the starting models', () => {
    const s = fresh([LORD, BLUES], 'movement');
    const unit = s.units[BLUES]!;
    slay(s, BLUES, 0, 1, 2);
    for (let i = 0; i < 3; i++) addModel(scenario, s, unit, returnPosition);
    unit.models.forEach((m) => (m.alive = false));
    unit.status = 'destroyed';
    const next = engine.apply(s, {
      t: 'ability',
      unit: LORD,
      abilityId: SUMMON_DAEMONS_ID,
      target: BLUES,
    }).state;
    const back = next.units[BLUES]!;
    expect(back.models).toHaveLength(10);
    expect(aliveCount(back)).toBe(5);
    expect(back.addedFrom).toBeUndefined();
    expect(back.profileId).toBe(engine.newGame(1).units[BLUES]!.profileId);
    // Its starting size is now 5: Split Again counts from there.
    back.models[0]!.alive = false;
    expect(startingSize(back)).toBe(5);
    expect(slainModels(back)).toHaveLength(1);
  });
});

describe('Lunatic Demise (3d6c-2e8b-dd95-ce35)', () => {
  /** Pink Horrors with `lost` models slain by one action, the models seen before it. */
  function demise(s: GameState, lost: number): Ctx {
    EXT.afterActionChoices!(ctxOf(s), 0);
    const ctx = ctxOf(s);
    allocateDamage(ctx, s.units[PINKS]!, lost * 2, 'test');
    EXT.afterActionChoices!(ctx, 0);
    return ctx;
  }

  it('returns 2 slain Blue Horrors for each slain Pink Horror, with no question to ask', () => {
    expect(getAbility(LUNATIC_DEMISE_ID)?.name).toBe('Lunatic Demise');
    const s = fresh([PINKS, BLUES, HORDE]);
    placeUnit(scenario, s, HORDE, 50, 38);
    slay(s, BLUES, ...range(8));
    slay(s, HORDE, ...range(5));
    demise(s, 3);
    expect(aliveCount(s.units[PINKS]!)).toBe(7);
    expect(aliveCount(s.units[BLUES]!)).toBe(8);
    // More than 12" away: not returned to.
    expect(unitDistance(scenario, s.units[PINKS]!, s.units[HORDE]!)).toBeGreaterThan(12);
    expect(aliveCount(s.units[HORDE]!)).toBe(15);
    expect(s.stack).toEqual([]);
    // Nothing more happens while no other model is slain.
    const again = ctxOf(s);
    EXT.afterActionChoices!(again, 0);
    expect(again.events).toEqual([]);
  });

  it('works for the last model slain, measured from where the unit stood', () => {
    const s = fresh([PINKS, BLUES]);
    placeUnit(scenario, s, BLUES, 18, 12);
    slay(s, BLUES, ...range(9));
    demise(s, 10);
    expect(s.units[PINKS]!.status).toBe('destroyed');
    expect(aliveCount(s.units[BLUES]!)).toBe(10);
  });

  it('rolls for Petty Vengeance on the enemy unit in combat: 1 mortal damage on a 5+', () => {
    const s = fresh([PINKS, DURTHU]);
    placeUnit(scenario, s, PINKS, 30, 20);
    placeUnit(scenario, s, DURTHU, 30, 23);
    expect(unitDistance(scenario, s.units[PINKS]!, s.units[DURTHU]!)).toBeLessThan(3);
    const ctx = demise(s, 4);
    const roll = ctx.events.find((e) => e.t === 'roll' && e.label.startsWith('Petty Vengeance'));
    expect(roll).toMatchObject({ dice: { length: 4 } });
  });

  it('asks how many Split when both can be used, then rolls for the rest', () => {
    const s = fresh([PINKS, BLUES, DURTHU, DRYADS]);
    placeUnit(scenario, s, PINKS, 30, 20);
    placeUnit(scenario, s, DURTHU, 30, 23);
    placeUnit(scenario, s, DRYADS, 30, 15);
    placeUnit(scenario, s, BLUES, 20, 20);
    slay(s, BLUES, 0, 1, 2);
    demise(s, 4);
    const asked = top(s) as PackChoiceFrame;
    expect(asked).toMatchObject({ t: 'packChoice', key: DEMISE_KEY });
    // 3 slain Blue Horrors: at most 2 Split.
    expect(asked.options.map((o) => o.id)).toEqual(['2', '1', '0']);
    expect(asked.defaults).toEqual(['2']);
    const next = engine.apply(s, { t: 'choose', value: '1' }).state;
    expect(aliveCount(next.units[BLUES]!)).toBe(9);
    // 3 left for Petty Vengeance, on one of the two enemy units in combat.
    const second = top(next) as PackChoiceFrame;
    expect(second).toMatchObject({ key: VENGEANCE_KEY, data: { n: 3 } });
    expect(second.options.map((o) => o.id).sort()).toEqual([DURTHU, DRYADS].sort());
    const done = engine.apply(next, { t: 'choose', value: DRYADS });
    expect(done.events.find((e) => e.t === 'roll')).toMatchObject({ dice: { length: 3 } });
    expect(done.state.stack).toEqual([]);
  });

  it('does not return models to a unit that cannot have them returned', () => {
    const s = fresh([PINKS, BLUES]);
    slay(s, BLUES, 0, 1);
    s.units[BLUES]!.maxModels = 8;
    demise(s, 1);
    expect(aliveCount(s.units[BLUES]!)).toBe(8);
    expect(st(s).pinks?.[PINKS]).toHaveLength(9);
  });
});
