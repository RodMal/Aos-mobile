import { describe, expect, it } from 'vitest';
import {
  CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS as COS_LIST,
  SERAPHON_SUNCLAW_STARHOST,
} from '../../data/lists.js';
import {
  addEffect,
  controlScoreBonusOf,
  healingPrevented,
} from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { hasKeyword, profileOf } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, UnitState } from '../../engine/types.js';
import { attackModifiers } from '../core/modifiers.js';
import {
  answerFieldSurgery,
  askFieldSurgery,
  COORDINATE_ATTACKS_ID,
  FIELD_SURGERY_ID,
  FREEGUILD_ADJUTANTS_ID,
  SEIZE_THE_SOULS_ID,
  UNDER_ORDERS_ID,
} from './citiesOfSigmar.js';

function setup() {
  const scenario = createScenario([COS_LIST, SERAPHON_SUNCLAW_STARHOST]);
  const engine = createEngine(scenario);
  const fresh = (seed = 1): GameState => {
    const s = editable(startGame(engine, seed));
    s.effects = (s.effects ?? []).filter((e) => e.id !== UNDER_ORDERS_ID);
    return s;
  };
  const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
    scenario,
    s,
    events,
    rng: new RngCursor(s.rng),
  });
  const named = (s: GameState, name: string) =>
    Object.values(s.units).find((u) => u.owner === 0 && u.name.startsWith(name))!;
  const enemyOf = (s: GameState) =>
    Object.values(s.units).find(
      (u) => u.owner === 1 && u.status === 'battlefield' && hasKeyword(scenario, u, 'INFANTRY'),
    )!;
  const order = (s: GameState, u: UnitState) =>
    addEffect(s, {
      id: UNDER_ORDERS_ID,
      name: 'Under orders',
      sourceUnit: u.id,
      targetUnit: u.id,
      owner: u.owner,
      expires: 'battle',
    });
  const mainPhase = (s: GameState, phase: GameState['phase']) => {
    s.phase = phase;
    s.active = 0;
    s.stack = [];
  };
  const offered = (s: GameState, u: UnitState, id: string) =>
    engine.unitOptions(s, u.id).find((o) => o.t === 'ability' && o.abilityId === id);
  return { scenario, engine, fresh, ctxOf, named, enemyOf, order, mainPhase, offered };
}

describe('Cities of Sigmar list warscrolls (CS5)', () => {
  it(`Coordinate Attacks (${COORDINATE_ATTACKS_ID}): +1 to hit for Sigmarite units under orders against the target`, () => {
    const { engine, fresh, named, enemyOf, order, mainPhase, offered, scenario } = setup();
    const s = fresh();
    const general = named(s, 'Fusil-Major');
    const cav = named(s, 'Freeguild Cavaliers');
    const foe = enemyOf(s);
    keepOnly(s, [general.id, cav.id, foe.id]);
    placeUnit(scenario, s, general.id, 20, 10);
    placeUnit(scenario, s, cav.id, 30, 10);
    placeUnit(scenario, s, foe.id, 20, 30, 180);
    mainPhase(s, 'shooting');
    expect(offered(s, general, COORDINATE_ATTACKS_ID)).toBeDefined();
    const r = engine.apply(s, {
      t: 'ability',
      unit: general.id,
      abilityId: COORDINATE_ATTACKS_ID,
      target: foe.id,
    }).state;
    const weapon = profileOf(scenario, cav).weapons[0]!;
    const hits = (st: GameState) =>
      attackModifiers(scenario, st, {
        attacker: st.units[cav.id]!,
        target: st.units[foe.id]!,
        weapon,
        mode: 'fight',
      }).filter((m) => m.source === 'Coordinate Attacks');
    expect(hits(r)).toEqual([]);
    const ordered = editable(r);
    order(ordered, ordered.units[cav.id]!);
    expect(hits(ordered)).toEqual([{ stat: 'hit', value: 1, source: 'Coordinate Attacks' }]);
    expect(offered(r, r.units[general.id]!, COORDINATE_ATTACKS_ID)).toBeUndefined();
  });

  it(`Freeguild Adjutants (${FREEGUILD_ADJUTANTS_ID}): +5 control score for a unit under orders, on a 3+ out of combat`, () => {
    const { engine, fresh, named, order, mainPhase, offered, scenario } = setup();
    let applied = false;
    let failed = false;
    for (let seed = 1; seed <= 20 && !(applied && failed); seed++) {
      const s = fresh(seed);
      const adj = named(s, 'Freeguild Command Corps Adjutants');
      const cav = named(s, 'Freeguild Cavaliers');
      keepOnly(s, [adj.id, cav.id]);
      placeUnit(scenario, s, adj.id, 20, 10);
      placeUnit(scenario, s, cav.id, 20, 16);
      mainPhase(s, 'hero');
      expect(offered(s, adj, FREEGUILD_ADJUTANTS_ID)).toBeUndefined();
      order(s, cav);
      expect(offered(s, adj, FREEGUILD_ADJUTANTS_ID)?.t).toBe('ability');
      const r = engine.apply(s, {
        t: 'ability',
        unit: adj.id,
        abilityId: FREEGUILD_ADJUTANTS_ID,
        target: cav.id,
      });
      const roll = r.events.find((e) => e.t === 'roll' && e.label === 'Freeguild Adjutants');
      const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
      const bonus = controlScoreBonusOf(scenario, r.state, r.state.units[cav.id]!);
      expect(bonus).toBe(die >= 3 ? 5 : 0);
      if (die >= 3) applied = true;
      else failed = true;
    }
    expect(applied).toBe(true);
  });

  it(`Seize the Souls (${SEIZE_THE_SOULS_ID}): on a 3+ the enemy cannot be healed until your next turn`, () => {
    const { engine, fresh, named, enemyOf, mainPhase, offered, scenario } = setup();
    let checked = false;
    for (let seed = 1; seed <= 20 && !checked; seed++) {
      const s = fresh(seed);
      const aux = named(s, 'Freeguild Command Corps Auxiliaries');
      const foe = enemyOf(s);
      keepOnly(s, [aux.id, foe.id]);
      placeUnit(scenario, s, aux.id, 20, 10);
      placeUnit(scenario, s, foe.id, 20, 24, 180);
      mainPhase(s, 'hero');
      expect(offered(s, aux, SEIZE_THE_SOULS_ID)).toBeDefined();
      const r = engine.apply(s, {
        t: 'ability',
        unit: aux.id,
        abilityId: SEIZE_THE_SOULS_ID,
        target: foe.id,
      });
      const roll = r.events.find((e) => e.t === 'roll' && e.label === 'Seize the Souls');
      const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
      expect(healingPrevented(r.state, r.state.units[foe.id]!)).toBe(die >= 3);
      if (die >= 3) checked = true;
      // Without the Soul Shepherd it is not offered.
      const lost = editable(s);
      lost.units[aux.id]!.models[0]!.alive = false;
      expect(offered(lost, lost.units[aux.id]!, SEIZE_THE_SOULS_ID)).toBeUndefined();
    }
    expect(checked).toBe(true);
  });

  it(`Field Surgery (${FIELD_SURGERY_ID}): at the end of a turn, slain models return on a 3+`, () => {
    const { fresh, ctxOf, named, scenario } = setup();
    let checked = false;
    for (let seed = 1; seed <= 20 && !checked; seed++) {
      const s = fresh(seed);
      const aux = named(s, 'Freeguild Command Corps Auxiliaries');
      const cav = named(s, 'Freeguild Cavaliers');
      keepOnly(s, [aux.id, cav.id]);
      // The Cavaliers stay as deployed, so a returned model has room in their formation.
      placeUnit(scenario, s, aux.id, cav.models[0]!.x + 4, cav.models[0]!.y - 1);
      s.stack = [];
      askFieldSurgery(ctxOf(s), 0);
      expect(s.stack).toEqual([]); // nobody is hurt
      cav.models[cav.models.length - 1]!.alive = false;
      askFieldSurgery(ctxOf(s), 0);
      expect(s.stack.at(-1)).toMatchObject({ t: 'packChoice', key: 'fieldSurgery' });
      s.stack = [];
      const events: GameEvent[] = [];
      answerFieldSurgery(ctxOf(s, events), 0, aux.id, cav.id);
      const roll = events.find((e) => e.t === 'roll' && e.label === 'Field Surgery');
      const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
      expect(cav.models.every((m) => m.alive)).toBe(die >= 3);
      expect(s.players[0].usedOncePerTurn).toContain(FIELD_SURGERY_ID);
      if (die >= 3) checked = true;
    }
    expect(checked).toBe(true);
  });
});
