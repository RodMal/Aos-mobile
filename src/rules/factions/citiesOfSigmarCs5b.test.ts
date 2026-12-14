import { describe, expect, it } from 'vitest';
import {
  CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS as COS_LIST,
  SERAPHON_SUNCLAW_STARHOST,
} from '../../data/lists.js';
import { addEffect, unitGrants } from '../../engine/abilities/effects.js';
import { knownSpellAndSummonIds } from '../../engine/abilities/magic.js';
import { weaponTargets } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { hasKeyword } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, UnitState } from '../../engine/types.js';
import {
  answerProtectiveFocus,
  ATTENDANT_RELIC_ENVOY_ID,
  CITIES_OF_SIGMAR_EXTENSION as EXT,
  formUpPartners,
  LURKING_SPYMASTER_ID,
  PROTECTIVE_FOCUS_ID,
  RELENTLESS_BOMBARDMENT_ID,
  UNDER_ORDERS_ID,
  underOrders,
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
  const all = (s: GameState, name: string) =>
    Object.values(s.units).filter((u) => u.owner === 0 && u.name.startsWith(name));
  const named = (s: GameState, name: string) => all(s, name)[0]!;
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
  return { scenario, engine, fresh, ctxOf, all, named, enemyOf, order, mainPhase, offered };
}

describe('Cities of Sigmar list warscrolls (CS5b)', () => {
  it(`Lurking Spymaster (${LURKING_SPYMASTER_ID}): no Form Up, and hidden from attacks next to a Sigmarite Infantry unit of 3+ models`, () => {
    const { fresh, all, named, enemyOf, scenario } = setup();
    const s = fresh();
    const [blade, other] = all(s, 'Freeguild Command Corps Whisperblade');
    const adj = named(s, 'Freeguild Command Corps Adjutants');
    const aux = named(s, 'Freeguild Command Corps Auxiliaries');
    const foe = enemyOf(s);
    keepOnly(s, [blade!.id, other!.id, adj.id, aux.id, foe.id]);
    placeUnit(scenario, s, adj.id, 20, 10);
    placeUnit(scenario, s, blade!.id, 20, 12);
    placeUnit(scenario, s, aux.id, 26, 10);
    placeUnit(scenario, s, other!.id, 40, 30);
    placeUnit(scenario, s, foe.id, 20, 13.6, 180);
    expect(formUpPartners(scenario, s, adj).map((u) => u.id)).not.toContain(blade!.id);
    const targets = (st: GameState, mode: 'fight' | 'shoot') =>
      weaponTargets(scenario, st, st.units[foe.id]!, mode).flatMap((w) =>
        w.targets.map((t) => t.unit),
      );
    expect(unitGrants(scenario, s, s.units[blade!.id]!).notTargetableByEnemyAttacks).toBe(true);
    expect(targets(s, 'fight')).not.toContain(blade!.id);
    // A second Whisperblade within the Adjutants' combat range gives both away.
    const crowded = editable(s);
    placeUnit(scenario, crowded, other!.id, 18, 12);
    expect(
      unitGrants(scenario, crowded, crowded.units[blade!.id]!).notTargetableByEnemyAttacks,
    ).toBeFalsy();
    expect(targets(crowded, 'fight')).toContain(blade!.id);
    // The Auxiliaries have 2 models: not enough cover.
    const thin = editable(s);
    placeUnit(scenario, thin, adj.id, 50, 40);
    placeUnit(scenario, thin, aux.id, 22, 12);
    expect(targets(thin, 'fight')).toContain(blade!.id);
  });

  it(`Relentless Bombardment (${RELENTLESS_BOMBARDMENT_ID}): -2 to charge and run rolls for an enemy the cannon shot, on a 3+ (+1 under orders)`, () => {
    const { engine, fresh, ctxOf, named, enemyOf, order, mainPhase, offered, scenario } = setup();
    let applied = false;
    for (let seed = 1; seed <= 20 && !applied; seed++) {
      const s = fresh(seed);
      const cannon = named(s, 'Ironweld Great Cannon');
      const foe = enemyOf(s);
      keepOnly(s, [cannon.id, foe.id]);
      placeUnit(scenario, s, cannon.id, 20, 10);
      placeUnit(scenario, s, foe.id, 20, 30, 180);
      mainPhase(s, 'shooting');
      expect(offered(s, cannon, RELENTLESS_BOMBARDMENT_ID)).toBeUndefined();
      const shot: GameEvent = {
        t: 'attacks',
        attacker: cannon.id,
        target: foe.id,
        weapon: 'Great Cannon',
        mode: 'shoot',
        attacks: 1,
        hits: 0,
        crits: 0,
        wounds: 0,
        unsaved: 0,
        mortal: 0,
        damage: 0,
        warded: 0,
        dice: { hit: [], wound: [], save: [], ward: [] },
      };
      EXT.afterAction!(ctxOf(s, [shot]), 0);
      expect(offered(s, cannon, RELENTLESS_BOMBARDMENT_ID)?.t).toBe('ability');
      order(s, cannon);
      const r = engine.apply(s, {
        t: 'ability',
        unit: cannon.id,
        abilityId: RELENTLESS_BOMBARDMENT_ID,
        target: foe.id,
      });
      const roll = r.events.find((e) => e.t === 'roll' && e.label === 'Relentless Bombardment');
      const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
      const g = unitGrants(scenario, r.state, r.state.units[foe.id]!);
      if (die + 1 >= 3) {
        expect(g.chargeRollModifier).toBe(-2);
        expect(g.runRollModifier).toBe(-2);
        applied = true;
      } else {
        expect(g.runRollModifier ?? 0).toBe(0);
      }
      expect(
        offered(r.state, r.state.units[cannon.id]!, RELENTLESS_BOMBARDMENT_ID),
      ).toBeUndefined();
    }
    expect(applied).toBe(true);
  });

  it(`Attendant Relic Envoy (${ATTENDANT_RELIC_ENVOY_ID}): the unit next to the Envoy is under orders while the Marshal is`, () => {
    const { engine, fresh, named, order, mainPhase, offered, scenario } = setup();
    const s = fresh();
    const marshal = named(s, 'Freeguild Marshal and Relic Envoy');
    const cav = named(s, 'Freeguild Cavaliers');
    keepOnly(s, [marshal.id, cav.id]);
    placeUnit(scenario, s, marshal.id, 20, 10);
    placeUnit(scenario, s, cav.id, 20, 18);
    mainPhase(s, 'hero');
    expect(offered(s, marshal, ATTENDANT_RELIC_ENVOY_ID)?.t).toBe('ability');
    const r = engine.apply(s, {
      t: 'ability',
      unit: marshal.id,
      abilityId: ATTENDANT_RELIC_ENVOY_ID,
      target: cav.id,
    }).state;
    expect(underOrders(r, r.units[cav.id]!)).toBe(false);
    const ordered = editable(r);
    order(ordered, ordered.units[marshal.id]!);
    expect(underOrders(ordered, ordered.units[cav.id]!)).toBe(true);
    // The token stays put: a unit that moves away from it is no longer under orders.
    const moved = editable(ordered);
    placeUnit(scenario, moved, cav.id, 40, 30);
    expect(underOrders(moved, moved.units[cav.id]!)).toBe(false);
    expect(offered(r, r.units[marshal.id]!, ATTENDANT_RELIC_ENVOY_ID)).toBeUndefined();
  });

  it(`Protective Focus (${PROTECTIVE_FOCUS_ID}): the picked spell's miscast does no damage to the Battlemage`, () => {
    const { fresh, ctxOf, named, scenario } = setup();
    const s = fresh();
    const mage = named(s, 'Battlemage');
    // Asked at the start of the game: the default answer is the first spell it can cast.
    const picked = s.effects?.filter((e) => e.id === PROTECTIVE_FOCUS_ID) ?? [];
    expect(picked).toHaveLength(1);
    const spell = String(picked[0]!.data?.spell);
    expect(knownSpellAndSummonIds(scenario, mage)).toContain(spell);
    expect(unitGrants(scenario, s, s.units[mage.id]!).noMiscastDamageFor).toEqual([spell]);
    expect(() => answerProtectiveFocus(ctxOf(s), 0, mage.id, 'not-a-spell')).toThrow();
  });
});
