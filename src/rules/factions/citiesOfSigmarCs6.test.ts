import { describe, expect, it } from 'vitest';
import {
  CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS as COS_LIST,
  SERAPHON_SUNCLAW_STARHOST,
  type ArmyList,
} from '../../data/lists.js';
import {
  abilitiesOf,
  controlScoreCap,
  getAbility,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { resolveAttacks, usedWeapon } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { hasKeyword, profileOf } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, UnitState } from '../../engine/types.js';
import {
  BENEDICTION_ID,
  CURSE_OF_SCORCHED_METAL_ID,
  HIGH_STARS_LIGHT_ID,
  HOLY_AEGIS_ID,
  PIOUS_VETERAN_ID,
  RECKONING_OF_SINNERS_ID,
  SPEED_OF_THE_COMET_ID,
  UNDER_ORDERS_ID,
} from './citiesOfSigmar.js';

function setup(army: ArmyList = COS_LIST) {
  const scenario = createScenario([army, SERAPHON_SUNCLAW_STARHOST]);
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
  /** Resolves `def` as if cast or chanted with `roll`. */
  const resolve = (
    s: GameState,
    id: string,
    unit: UnitState,
    target?: UnitState,
    roll = 6,
    secondTarget?: UnitState,
  ) => {
    const events: GameEvent[] = [];
    getAbility(id)!.resolve!({
      ctx: ctxOf(s, events),
      unit,
      ...(target ? { target } : {}),
      ...(secondTarget ? { secondTarget } : {}),
      roll,
    });
    return events;
  };
  return { scenario, engine, fresh, ctxOf, named, enemyOf, resolve };
}

describe('Cities of Sigmar spells and prayers (CS6)', () => {
  it(`Curse of Scorched Metal (${CURSE_OF_SCORCHED_METAL_ID}): after its next attacks, 1 mortal damage per unmodified hit roll of 1`, () => {
    const { fresh, ctxOf, named, enemyOf, resolve, scenario } = setup();
    const s0 = fresh();
    const mage = named(s0, 'Battlemage');
    const cav = named(s0, 'Freeguild Cavaliers');
    const foe = enemyOf(s0);
    keepOnly(s0, [mage.id, cav.id, foe.id]);
    placeUnit(scenario, s0, cav.id, 20, 20);
    placeUnit(scenario, s0, foe.id, 20, 24.5, 180);
    placeUnit(scenario, s0, mage.id, 20, 40);
    resolve(s0, CURSE_OF_SCORCHED_METAL_ID, mage, foe);
    const weapon = profileOf(scenario, foe).weapons.find((w) => w.kind === 'melee')!;
    for (let rng = 1; rng < 200; rng++) {
      const s = editable({ ...s0, rng });
      s.stack = [];
      const events: GameEvent[] = [];
      resolveAttacks(ctxOf(s, events), {
        t: 'resolve',
        unit: foe.id,
        mode: 'fight',
        allocations: [{ weaponId: weapon.id, target: cav.id }],
        allOutAttack: false,
        defended: [],
      });
      expect(s.effects?.some((e) => e.id === CURSE_OF_SCORCHED_METAL_ID)).toBe(false);
      const atk = events.find((e) => e.t === 'attacks');
      const ones = atk?.t === 'attacks' ? atk.dice.hit.filter((d) => d === 1).length : 0;
      if (ones === 0) continue;
      expect(
        events.some(
          (e) =>
            e.t === 'note' &&
            e.text === `Curse of Scorched Metal: ${ones} mortal damage on ${foe.name}.`,
        ),
      ).toBe(true);
      return;
    }
    throw new Error('no hit roll of 1');
  });

  it(`High Star's Light (${HIGH_STARS_LIGHT_ID}): +1 Attacks on the target's melee weapons this turn`, () => {
    const { fresh, named, resolve, scenario } = setup();
    const s = fresh();
    const mage = named(s, 'Battlemage');
    const cav = named(s, 'Freeguild Cavaliers');
    const weapon = profileOf(scenario, cav).weapons.find((w) => w.kind === 'melee')!;
    const before = usedWeapon(scenario, s, cav, weapon).attacks.plus;
    resolve(s, HIGH_STARS_LIGHT_ID, mage, cav);
    expect(usedWeapon(scenario, s, s.units[cav.id]!, weapon).attacks.plus).toBe(before + 1);
  });

  it(`Speed of the Twin-tailed Comet (${SPEED_OF_THE_COMET_ID}): +3" Move for nearby non-War Machine units`, () => {
    const { fresh, named, resolve, scenario } = setup();
    const s = fresh();
    const mage = named(s, 'Battlemage');
    const cav = named(s, 'Freeguild Cavaliers');
    const cannon = named(s, 'Ironweld Great Cannon');
    const adj = named(s, 'Freeguild Command Corps Adjutants');
    keepOnly(s, [mage.id, cav.id, cannon.id, adj.id]);
    placeUnit(scenario, s, mage.id, 20, 20);
    placeUnit(scenario, s, cav.id, 26, 20);
    placeUnit(scenario, s, cannon.id, 20, 26);
    placeUnit(scenario, s, adj.id, 50, 40);
    resolve(s, SPEED_OF_THE_COMET_ID, mage);
    const bonus = (u: UnitState) => unitGrants(scenario, s, s.units[u.id]!).moveBonus ?? 0;
    expect([bonus(mage), bonus(cav), bonus(cannon), bonus(adj)]).toEqual([3, 3, 0, 0]);
  });

  it(`Holy Aegis (${HOLY_AEGIS_ID}): the first damage point each phase is ignored, two targets on 7+`, () => {
    const { fresh, named, resolve } = setup();
    const s = fresh();
    const mage = named(s, 'Battlemage');
    const cav = named(s, 'Freeguild Cavaliers');
    const adj = named(s, 'Freeguild Command Corps Adjutants');
    resolve(s, HOLY_AEGIS_ID, mage, cav, 7, adj);
    const on = (u: UnitState) =>
      s.effects?.some(
        (e) => e.id === HOLY_AEGIS_ID && e.targetUnit === u.id && e.data?.ignoreFirstDamage,
      );
    expect([on(cav), on(adj)]).toEqual([true, true]);
  });

  it(`Benediction of the High Heavens (${BENEDICTION_ID}): Heal (D3) the target and the chanter; on 7+ every unit nearby`, () => {
    const { fresh, named, resolve, scenario } = setup();
    const s = fresh();
    const mage = named(s, 'Battlemage');
    const cav = named(s, 'Freeguild Cavaliers');
    const adj = named(s, 'Freeguild Command Corps Adjutants');
    keepOnly(s, [mage.id, cav.id, adj.id]);
    placeUnit(scenario, s, mage.id, 20, 20);
    placeUnit(scenario, s, cav.id, 26, 20);
    placeUnit(scenario, s, adj.id, 20, 26);
    for (const u of [mage, cav, adj]) s.units[u.id]!.damage = 1;
    const low = editable(s);
    resolve(low, BENEDICTION_ID, low.units[mage.id]!, low.units[cav.id]!, 3);
    expect([mage, cav, adj].map((u) => low.units[u.id]!.damage)).toEqual([0, 0, 1]);
    const high = editable(s);
    resolve(high, BENEDICTION_ID, high.units[mage.id]!, high.units[cav.id]!, 7);
    expect([mage, cav, adj].map((u) => high.units[u.id]!.damage)).toEqual([0, 0, 0]);
  });

  it(`Reckoning of Sinners (${RECKONING_OF_SINNERS_ID}): enemies in combat with the target control at most 1`, () => {
    const { fresh, named, enemyOf, resolve, scenario } = setup();
    const s = fresh();
    const mage = named(s, 'Battlemage');
    const cav = named(s, 'Freeguild Cavaliers');
    const foe = enemyOf(s);
    keepOnly(s, [mage.id, cav.id, foe.id]);
    placeUnit(scenario, s, cav.id, 20, 20);
    placeUnit(scenario, s, foe.id, 20, 24.5, 180);
    placeUnit(scenario, s, mage.id, 26, 16);
    expect(controlScoreCap(s, s.units[foe.id]!, scenario)).toBe(Infinity);
    resolve(s, RECKONING_OF_SINNERS_ID, mage, cav, 5);
    expect(controlScoreCap(s, s.units[foe.id]!, scenario)).toBe(1);
    expect(controlScoreCap(s, s.units[cav.id]!, scenario)).toBe(Infinity);
    placeUnit(scenario, s, foe.id, 50, 40, 180);
    expect(controlScoreCap(s, s.units[foe.id]!, scenario)).toBe(Infinity);
  });

  it(`Pious Veteran (${PIOUS_VETERAN_ID}): the bearer is an extra target of a Cities of Sigmar priest's prayers`, () => {
    const army: ArmyList = {
      ...COS_LIST,
      id: 'cos-pious',
      units: [
        ...COS_LIST.units.map((u) =>
          u.name === 'Freeguild Marshal and Relic Envoy' && u.regiment === 2
            ? { ...u, enhancements: ['Pious Veteran'] }
            : u,
        ),
        { name: 'Mallus Forgepriest', regiment: 3 },
      ],
    };
    const { fresh, named, resolve, scenario } = setup(army);
    const s = fresh();
    const priest = named(s, 'Mallus Forgepriest');
    const cav = named(s, 'Freeguild Cavaliers');
    const vet = Object.values(s.units).find(
      (u) => u.owner === 0 && abilitiesOf(scenario, u).some((a) => a.id === PIOUS_VETERAN_ID),
    )!;
    keepOnly(s, [priest.id, cav.id, vet.id]);
    placeUnit(scenario, s, priest.id, 20, 20);
    placeUnit(scenario, s, cav.id, 26, 20);
    placeUnit(scenario, s, vet.id, 20, 26);
    resolve(s, HOLY_AEGIS_ID, priest, cav, 3);
    const on = (u: UnitState) =>
      s.effects?.some((e) => e.id === HOLY_AEGIS_ID && e.targetUnit === u.id) ?? false;
    expect([on(cav), on(vet)]).toEqual([true, true]);
    // Out of reach, it is not picked.
    const far = editable(s);
    far.effects = [];
    placeUnit(scenario, far, vet.id, 50, 40);
    resolve(far, HOLY_AEGIS_ID, far.units[priest.id]!, far.units[cav.id]!, 3);
    expect(far.effects?.some((e) => e.targetUnit === vet.id)).toBe(false);
  });
});
