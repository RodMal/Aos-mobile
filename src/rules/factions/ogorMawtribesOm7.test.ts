/** The Ogor Mawtribes spell lore and prayer lore (OM7): Lore of Gut Magic, Lore of the Everwinter. */
import { describe, expect, it } from 'vitest';
import { LORES } from '../../data/catalog.js';
import { OGOR_MAWTRIBES_LVO_2026, SERAPHON_SUNCLAW_STARHOST } from '../../data/lists.js';
import { getAbility, spellRelay, unitGrants } from '../../engine/abilities/effects.js';
import { magicOptionsForUnit } from '../../engine/abilities/magic.js';
import { weaponMods } from '../../engine/combat.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { profileOf, unitWhollyWithin } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { isUnitVisible } from '../../engine/terrain.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent, UnitState } from '../../engine/types.js';
import {
  OGOR_GUTBUSTERS_TEST,
  SYLVANETH_TEST,
  mortalOn,
} from './ogorMawtribesGutbusters.fixtures.js';
import {
  BLOOD_FEAST_ID,
  CONDUITS_ID,
  FORTIFYING_HOARFROST_ID,
  FREEZING_TAILWINDS_ID,
  OGOR_MAWTRIBES_EXTENSION as EXT,
  PULVERISING_HAILSTORM_ID,
  SHINCRUNCHER_ID,
  TALLOWFLAGE_ID,
} from './ogorMawtribes.js';

const REDD = 'Redd the Maw, High Slaughtermaster';
const HUSKARD = 'Huskard on Thundertusk (Scourge of Aqshy)';
const SPELLS = [BLOOD_FEAST_ID, SHINCRUNCHER_ID, TALLOWFLAGE_ID];
const PRAYERS = [FREEZING_TAILWINDS_ID, PULVERISING_HAILSTORM_ID, FORTIFYING_HOARFROST_ID];

/** The owner's list against the Seraphon list. */
function setup() {
  const scenario = createScenario([OGOR_MAWTRIBES_LVO_2026, SERAPHON_SUNCLAW_STARHOST]);
  const engine = createEngine(scenario);
  const fresh = (seed = 1): GameState => {
    const s = editable(startGame(engine, seed));
    s.stack = [];
    s.active = 0;
    s.phase = 'hero';
    s.round = 2;
    s.players[0].rageDice = 0;
    s.players[1].rageDice = 0;
    return s;
  };
  const ctxOf = (s: GameState, events: GameEvent[] = []): Ctx => ({
    scenario,
    s,
    events,
    rng: new RngCursor(s.rng),
  });
  const named = (s: GameState, name: string) =>
    Object.values(s.units).find((u) => u.owner === 0 && u.name === name)!;
  const foe = (s: GameState, name: string) =>
    Object.values(s.units).find((u) => u.owner === 1 && u.name === name)!;
  /** Runs the spell or prayer's effect, as if cast or chanted with `roll`. */
  const resolve = (
    s: GameState,
    id: string,
    caster: UnitState,
    target: UnitState,
    roll: number,
    secondTarget?: UnitState,
  ) =>
    getAbility(id)!.resolve!({
      ctx: ctxOf(s),
      unit: caster,
      target,
      roll,
      ...(secondTarget ? { secondTarget } : {}),
    });
  return { scenario, engine, fresh, ctxOf, named, foe, resolve };
}

describe('Ogor Mawtribes OM7 lores match the data', () => {
  it('registers each spell and prayer with its BSData id, name and value', () => {
    const lore = (name: string) => LORES.find((l) => l.name === name)!;
    for (const [name, ids, kind] of [
      ['Lore of Gut Magic', SPELLS, 'spell'],
      ['Lore of the Everwinter', PRAYERS, 'prayer'],
    ] as const) {
      const abilities = lore(name).abilities;
      for (const id of ids) {
        const data = abilities.find((a) => a.id === id)!;
        const def = getAbility(id)!;
        expect(def.bsdata).toBe(true);
        expect(def.kind).toBe(kind);
        expect(def.name).toBe(data.name);
        const value = kind === 'spell' ? def.castingValue : def.chantingValue;
        expect(String(value)).toBe(kind === 'spell' ? data.castingValue : data.chantingValue);
        expect(def.unlimited === true).toBe(data.keywords.includes('UNLIMITED'));
      }
    }
  });
});

describe('Ogor Mawtribes lores in the owner list (OM7)', () => {
  it('offers Redd the Lore of Gut Magic and the Huskard the Lore of the Everwinter', () => {
    const { scenario, fresh, named, foe } = setup();
    const s = fresh();
    const redd = named(s, REDD);
    const huskard = named(s, HUSKARD);
    // An enemy unit within 12" of both, for Shincruncher and Pulverising Hailstorm.
    const warriors = foe(s, 'Saurus Warriors');
    placeUnit(scenario, s, redd.id, 20, 20);
    placeUnit(scenario, s, huskard.id, 28, 20);
    placeUnit(scenario, s, warriors.id, 24, 28);
    const offered = (u: UnitState) =>
      magicOptionsForUnit(scenario, s, u).flatMap((o) => (o.t === 'ability' ? [o.abilityId] : []));
    expect(offered(redd)).toEqual(expect.arrayContaining(SPELLS));
    expect(offered(huskard)).toEqual(expect.arrayContaining(PRAYERS));
    expect(offered(redd)).not.toContain(FREEZING_TAILWINDS_ID);
    expect(offered(huskard)).not.toContain(BLOOD_FEAST_ID);
  });

  it(`Conduits of Gut Magic (${CONDUITS_ID}) relays the Lore of Gut Magic from the Gutseers`, () => {
    const scenario = createScenario([OGOR_GUTBUSTERS_TEST, SYLVANETH_TEST]);
    const engine = createEngine(scenario);
    const s = editable(startGame(engine, 1));
    s.stack = [];
    s.active = 0;
    s.phase = 'hero';
    s.round = 2;
    const mine = (name: string) =>
      Object.values(s.units).find((u) => u.owner === 0 && u.name === name)!;
    const seers = mine('Gutseers');
    const butcher = mine('Butcher');
    const cleavers = mine('Cleavers');
    const treelord = Object.values(s.units).find(
      (u) => u.owner === 1 && u.name === 'Treelord Ancient',
    )!;
    keepOnly(s, [seers.id, butcher.id, cleavers.id, treelord.id]);
    placeUnit(scenario, s, butcher.id, 8, 30);
    placeUnit(scenario, s, seers.id, 16, 30);
    placeUnit(scenario, s, cleavers.id, 25, 30);
    placeUnit(scenario, s, treelord.id, 26, 38);
    expect(unitWhollyWithin(scenario, butcher, cleavers, 12)).toBe(false);
    const targets = (st: GameState, id: string) => {
      const o = magicOptionsForUnit(scenario, st, st.units[butcher.id]!).find(
        (x) => x.t === 'ability' && x.abilityId === id,
      );
      return o?.t === 'ability' ? o.targets : [];
    };
    expect(targets(s, BLOOD_FEAST_ID)).not.toContain(cleavers.id);
    expect(targets(s, SHINCRUNCHER_ID)).not.toContain(treelord.id);
    const r = engine.apply(s, {
      t: 'ability',
      unit: seers.id,
      abilityId: CONDUITS_ID,
      target: butcher.id,
    }).state;
    expect(spellRelay(r, r.units[butcher.id]!)?.id).toBe(seers.id);
    expect(targets(r, BLOOD_FEAST_ID)).toContain(cleavers.id);
    expect(targets(r, SHINCRUNCHER_ID)).toContain(treelord.id);
  });

  it(`Blood Feast (${BLOOD_FEAST_ID}): +1 to hit for the target's combat attacks until your next turn`, () => {
    const { scenario, fresh, named, foe, resolve } = setup();
    const s = fresh();
    const redd = named(s, REDD);
    const gluttons = named(s, 'Gluttons');
    const kroak = foe(s, 'Lord Kroak');
    const melee = profileOf(scenario, gluttons).weapons.find((w) => w.kind === 'melee')!;
    const before = weaponMods(scenario, s, gluttons, kroak, melee, 'fight').hit;
    resolve(s, BLOOD_FEAST_ID, redd, gluttons, 7);
    expect(weaponMods(scenario, s, gluttons, kroak, melee, 'fight').hit).toBe(before + 1);
    expect(s.effects?.find((e) => e.id === BLOOD_FEAST_ID)?.expires).toBe('startOfNextTurn');
    // Not for another unit.
    const pack = named(s, 'Gorger Mawpack');
    const claws = profileOf(scenario, pack).weapons.find((w) => w.kind === 'melee')!;
    const packBefore = weaponMods(scenario, fresh(), pack, kroak, claws, 'fight').hit;
    expect(weaponMods(scenario, s, pack, kroak, claws, 'fight').hit).toBe(packBefore);
  });

  it(`Shincruncher (${SHINCRUNCHER_ID}): D3 mortal damage each time the target ends a move or is set up`, () => {
    const { fresh, ctxOf, named, foe, resolve } = setup();
    const s = fresh();
    const redd = named(s, REDD);
    const warriors = foe(s, 'Saurus Warriors');
    const guard = foe(s, 'Saurus Guard');
    resolve(s, SHINCRUNCHER_ID, redd, warriors, 8);
    for (const kind of ['normal', 'charge', 'relocate'] as const) {
      const events: GameEvent[] = [
        { t: 'moved', unit: warriors.id, kind, dice: [], distance: 4 },
        { t: 'moved', unit: guard.id, kind, dice: [], distance: 4 },
      ];
      EXT.afterAction!(ctxOf(s, events), 0);
      const roll = events.find((e) => e.t === 'roll' && e.label.startsWith('Shincruncher'));
      const d3 = roll && roll.t === 'roll' ? roll.dice[0]! : 0;
      expect(d3).toBeGreaterThan(0);
      expect(
        events.filter((e) => e.t === 'roll' && e.label.startsWith('Shincruncher')),
      ).toHaveLength(1);
      expect(mortalOn(s, events.slice(2), warriors.id)).toBeLessThanOrEqual(d3);
      expect(events.some((e) => e.t === 'damage' && e.unit === warriors.id)).toBe(true);
      expect(mortalOn(s, events, guard.id)).toBe(0);
    }
  });

  it(`Tallowflage (${TALLOWFLAGE_ID}): the target is not visible to enemy units more than 12" away`, () => {
    const { scenario, fresh, named, foe, resolve } = setup();
    const s = fresh();
    const redd = named(s, REDD);
    const gluttons = named(s, 'Gluttons');
    const near = foe(s, 'Saurus Warriors');
    const far = foe(s, 'Hunters of Huanchi');
    keepOnly(s, [redd.id, gluttons.id, near.id, far.id]);
    placeUnit(scenario, s, gluttons.id, 10, 22);
    placeUnit(scenario, s, redd.id, 14, 22);
    placeUnit(scenario, s, near.id, 10, 32);
    placeUnit(scenario, s, far.id, 40, 22);
    expect(isUnitVisible(scenario, s, s.units[far.id]!, s.units[gluttons.id]!)).toBe(true);
    resolve(s, TALLOWFLAGE_ID, s.units[redd.id]!, s.units[gluttons.id]!, 7);
    expect(isUnitVisible(scenario, s, s.units[far.id]!, s.units[gluttons.id]!)).toBe(false);
    expect(isUnitVisible(scenario, s, s.units[near.id]!, s.units[gluttons.id]!)).toBe(true);
  });

  it(`Freezing Tailwinds (${FREEZING_TAILWINDS_ID}): +1 to run and charge rolls, +2 on a 6+`, () => {
    const { scenario, fresh, named, resolve } = setup();
    for (const [roll, bonus] of [
      [3, 1],
      [6, 2],
    ] as const) {
      const s = fresh();
      const gluttons = named(s, 'Gluttons');
      resolve(s, FREEZING_TAILWINDS_ID, named(s, HUSKARD), gluttons, roll);
      const g = unitGrants(scenario, s, gluttons);
      expect(g.runRollModifier).toBe(bonus);
      expect(g.chargeRollModifier).toBe(bonus);
    }
  });

  it(`Pulverising Hailstorm (${PULVERISING_HAILSTORM_ID}): 3 mortal damage; on 8+ a second target too`, () => {
    const { fresh, ctxOf, named, foe } = setup();
    const def = getAbility(PULVERISING_HAILSTORM_ID)!;
    expect(def.highChantThreshold).toBe(8);
    const hailOn = (roll: number) => {
      const s = fresh();
      const events: GameEvent[] = [];
      const warriors = foe(s, 'Saurus Warriors');
      const guard = foe(s, 'Saurus Guard');
      def.resolve!({
        ctx: ctxOf(s, events),
        unit: named(s, HUSKARD),
        target: warriors,
        secondTarget: guard,
        roll,
      });
      const hit = (id: string) => events.some((e) => e.t === 'damage' && e.unit === id);
      return [hit(warriors.id), hit(guard.id)];
    };
    expect(hailOn(5)).toEqual([true, false]);
    expect(hailOn(8)).toEqual([true, true]);
  });

  it(`Fortifying Hoarfrost (${FORTIFYING_HOARFROST_ID}): -1 to wound for attacks that target the unit; on 8+ also -1 Rend`, () => {
    const { scenario, fresh, named, foe, resolve } = setup();
    for (const [roll, rend] of [
      [4, 0],
      [8, -1],
    ] as const) {
      const s = fresh();
      const gluttons = named(s, 'Gluttons');
      const kroxigor = foe(s, 'Kroxigor');
      const w = profileOf(scenario, kroxigor).weapons.find((x) => x.kind === 'melee')!;
      const before = weaponMods(scenario, s, kroxigor, gluttons, w, 'fight');
      resolve(s, FORTIFYING_HOARFROST_ID, named(s, HUSKARD), gluttons, roll);
      const after = weaponMods(scenario, s, kroxigor, gluttons, w, 'fight');
      expect(after.wound).toBe(before.wound - 1);
      expect(after.rend).toBe(before.rend + rend);
    }
  });
});
