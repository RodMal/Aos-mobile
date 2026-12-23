import { describe, expect, it } from 'vitest';
import { getAbility, unitGrants } from '../../engine/abilities/effects.js';
import { declareMove, rollAndPushCharge } from '../../engine/commands.js';
import { destroyUnit } from '../../engine/damage.js';
import { aliveCount, profileOf, unitDistance } from '../../engine/query.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { Frame, GameState, UnitState } from '../../engine/types.js';
import * as L from './idonethLores.js';
import { idonethKit, notes } from './idoneth.fixtures.js';

const kit = idonethKit([
  { name: 'Isharann Tidecaster', regiment: 0, general: true },
  { name: 'Akhelian Leviadon', regiment: 0 },
  { name: 'Isharann Soulrender', regiment: 0 },
]);
const { scenario } = kit;
const [CASTER, LEVIADON, RENDER] = ['0:0', '0:1', '0:2'] as const;
const [DURTHU, DRYADS] = ['1:2', '1:6'] as const;
type Place = Extract<Frame, { t: 'place' }>;
const place = (s: GameState) => s.stack[s.stack.length - 1] as Place;
const grants = (s: GameState, id: string) => unitGrants(scenario, s, s.units[id]!);

describe('Idoneth lores (ID7)', () => {
  it('registers the spells and the manifestations under their BSData ids', () => {
    for (const id of [L.COUNTER_CURRENT_ID, L.PRESSURE_OF_THE_DEEP_ID, L.STEED_OF_TIDES_ID]) {
      expect(getAbility(id)).toMatchObject({ kind: 'spell', bsdata: true });
    }
    for (const id of [L.INCARNATE_WARSCROLL, L.TENDRIL_WARSCROLL]) {
      for (const a of scenario.profiles[id]!.abilities) {
        expect([a.name, getAbility(a.id)?.name]).toEqual([a.name, a.name]);
      }
    }
    // Only Wizards cast them.
    const s = kit.fresh([CASTER, RENDER, DURTHU]);
    kit.near(s, CASTER, DURTHU, 15);
    kit.near(s, CASTER, RENDER, 1);
    expect(kit.offers(s, CASTER, L.COUNTER_CURRENT_ID)).toEqual([DURTHU]);
    expect(kit.offers(s, RENDER, L.COUNTER_CURRENT_ID)).toBeUndefined();
  });

  it('Counter-current: run and charge rolls are halved, rounding up, until your next turn', () => {
    const s = kit.fresh([CASTER, DURTHU]);
    kit.near(s, CASTER, DURTHU, 5);
    kit.cast(s, CASTER, L.COUNTER_CURRENT_ID, DURTHU);
    expect(grants(s, DURTHU).halvesMoveRolls).toBe('Counter-current');
    Object.assign(s, { phase: 'charge', active: 1, round: 2 });
    // 5 + 4 is 5 of the 9: just enough to charge 5"; 4 + 4 is not (4" and 1/2").
    rollAndPushCharge(kit.ctx(s, [5, 4]), s.units[DURTHU]!);
    expect(place(s)).toMatchObject({ reason: 'charge', allowance: 5 });
    s.stack = [];
    rollAndPushCharge(kit.ctx(s, [4, 4]), s.units[DURTHU]!);
    expect(s.stack).toEqual([]);
    placeUnit(scenario, s, DURTHU, 55, 40);
    s.phase = 'movement';
    s.units[DURTHU]!.setUpThisTurn = false;
    const ctx = kit.ctx(s, [5]);
    declareMove(ctx, DURTHU, 'run');
    expect(place(s).allowance).toBe(profileOf(scenario, s.units[DURTHU]!).move + 3);
    expect(notes(ctx.events).join()).toContain('halved to 3');
  });

  it('Pressure of the Deep: a dice for each model, 1 mortal damage on each 5+', () => {
    const s = kit.fresh([CASTER, DRYADS]);
    kit.near(s, CASTER, DRYADS, 5);
    const n = aliveCount(s.units[DRYADS]!);
    const dice = [5, 6, 4, ...Array<number>(n - 3).fill(1)];
    kit.cast(s, CASTER, L.PRESSURE_OF_THE_DEEP_ID, DRYADS, dice);
    expect(kit.hurt(s, DRYADS)).toBe(2);
  });

  it('Steed of Tides: a unit not in combat is set up again anywhere over 9" from enemies', () => {
    const s = kit.fresh([CASTER, LEVIADON, RENDER, DRYADS]);
    placeUnit(scenario, s, LEVIADON, 20, 26);
    kit.near(s, RENDER, DRYADS, 1, 24, 15);
    placeUnit(scenario, s, CASTER, 20, 20);
    expect(kit.offers(s, CASTER, L.STEED_OF_TIDES_ID)!.sort()).toEqual([CASTER, LEVIADON]);
    kit.cast(s, CASTER, L.STEED_OF_TIDES_ID, LEVIADON);
    expect(place(s)).toMatchObject({
      unit: LEVIADON,
      reason: 'relocate',
      minEnemyGap: 9,
      relocate: { kind: 'shadowLeap' },
    });
    expect(kit.wrong(s, 50, 36)).toEqual([]);
    expect(kit.wrong(s, 24, 19)).not.toEqual([]);
    expect(getAbility(L.STEED_OF_TIDES_ID)!.unlimited).toBe(true);
  });

  it('Summon Incarnate of the Deep: wholly within 12", more than 9" from enemies, on an 8', () => {
    expect(getAbility(L.SUMMON_INCARNATE_ID)).toMatchObject({
      kind: 'summon',
      castingValue: 8,
      summonWarscrollId: L.INCARNATE_WARSCROLL,
      summonRange: 12,
      summonMinEnemyGap: 9,
    });
    expect(scenario.profiles[L.INCARNATE_WARSCROLL]!.isManifestation).toBe(true);
  });
});

describe('the Incarnate of the Deep and its Tendrils (ID7)', () => {
  const start = (phase: GameState['phase'] = 'hero', player: 0 | 1 = 0) => {
    const s = kit.fresh([CASTER, DRYADS, DURTHU], phase, player);
    placeUnit(scenario, s, CASTER, 5, 5);
    placeUnit(scenario, s, DRYADS, 55, 40);
    placeUnit(scenario, s, DURTHU, 55, 5);
    const incarnate = kit.summon(s, L.INCARNATE_WARSCROLL, 25, 22, CASTER);
    s.units[incarnate]!.abilitiesUsed = [];
    return { s, incarnate };
  };
  const again = (s: GameState, id: string) => {
    s.stack = [];
    s.units[id]!.abilitiesUsed = [];
  };

  it('Grasping Tendrils: on a 4+, +1 in your turn, up to 2 Tendrils, or 1 taken up again', () => {
    const { s, incarnate } = start();
    kit.use(s, incarnate, L.GRASPING_TENDRILS_ID, undefined, [2]);
    expect(L.tendrils(s, 0)).toEqual([]);
    again(s, incarnate);
    kit.use(s, incarnate, L.GRASPING_TENDRILS_ID, undefined, [3]);
    const [first] = L.tendrils(s, 0);
    expect(place(s)).toMatchObject({ unit: first!.id, reason: 'summon', allowance: 9 });
    again(s, incarnate);
    const ctx = kit.use(s, incarnate, L.GRASPING_TENDRILS_ID, undefined, [6]);
    kit.answer(ctx);
    expect(L.tendrils(s, 0)).toHaveLength(2);
    // The second stands clear of the first (they share a warscroll).
    const [one, two] = L.tendrils(s, 0) as [UnitState, UnitState];
    expect(unitDistance(scenario, one, two)).toBeGreaterThan(0);
    again(s, incarnate);
    const third = kit.use(s, incarnate, L.GRASPING_TENDRILS_ID, undefined, [6]);
    kit.answer(third);
    expect(s.stack).toEqual([]);
    again(s, incarnate);
    const move = kit.use(s, incarnate, L.GRASPING_TENDRILS_ID, undefined, [6]);
    kit.answer(move, first!.id);
    expect(place(s).unit).toBe(first!.id);
    expect(L.tendrils(s, 0)).toHaveLength(2);
    // No +1 in the enemy turn.
    const enemy = start('hero', 1);
    kit.use(enemy.s, enemy.incarnate, L.GRASPING_TENDRILS_ID, undefined, [3]);
    expect(L.tendrils(enemy.s, 0)).toEqual([]);
  });

  it('Surrender to the Sea: the Tendrils leave with the Incarnate', () => {
    const { s, incarnate } = start();
    const ctx = kit.use(s, incarnate, L.GRASPING_TENDRILS_ID, undefined, [6]);
    expect(L.tendrils(s, 0)).toHaveLength(1);
    destroyUnit(ctx, s.units[incarnate]!, 'test');
    expect(L.tendrils(s, 0)).toEqual([]);
  });

  it('Wild Form: banished, the Incarnate suffers 6 damage points instead', () => {
    const { s, incarnate } = start('hero', 1);
    const priest = s.unitOrder.find((id) => id === '1:5')!;
    const warsong = s.units[priest]!;
    warsong.status = 'battlefield';
    for (const m of warsong.models) m.alive = true;
    kit.near(s, incarnate, priest, 5, 25, 22);
    const option = kit.engine
      .unitOptions(s, priest)
      .find((o) => o.t === 'ability' && o.kind === 'banish');
    expect(option).toBeDefined();
    if (option?.t !== 'ability') return;
    let banished = 0;
    for (let seed = 1; seed < 60 && banished === 0; seed++) {
      const { state, events } = kit.engine.apply(
        { ...s, rng: seed },
        { t: 'ability', unit: priest, abilityId: option.abilityId, target: incarnate },
      );
      if (!notes(events).some((n) => n.includes('Wild Form'))) continue;
      banished++;
      expect(state.units[incarnate]).toMatchObject({ status: 'battlefield', damage: 6 });
    }
    expect(banished).toBe(1);
  });

  it('Watery Clutch and Crushing Coil: an ensnared unit has no commands and is hit more', () => {
    const { s, incarnate } = start('combat');
    s.phase = 'hero';
    kit.use(s, incarnate, L.GRASPING_TENDRILS_ID, undefined, [6]);
    s.stack = [];
    s.phase = 'combat';
    const [tendril] = L.tendrils(s, 0);
    kit.near(s, tendril!.id, DRYADS, 1, 25, 34);
    const { health } = profileOf(scenario, s.units[DRYADS]!);
    kit.use(s, tendril!.id, L.WATERY_CLUTCH_ID, DRYADS, [health]);
    expect(grants(s, DRYADS).cannotUseCommands).toBeUndefined();
    s.players[0].usedOncePerTurn = [];
    kit.use(s, tendril!.id, L.WATERY_CLUTCH_ID, DRYADS, [health + 1]);
    expect(grants(s, DRYADS).cannotUseCommands).toBe(true);
    const coil = 'hit:Crushing Coil=1';
    expect(kit.mods(s, incarnate, DRYADS)).toContain(coil);
    expect(kit.mods(s, incarnate, DURTHU)).not.toContain(coil);
    expect(kit.mods(s, CASTER, DRYADS)).not.toContain(coil);
  });
});
