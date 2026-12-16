import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import type { ArmyList } from '../../data/lists.js';
import {
  castingBonusOf,
  controlScoreCap,
  effectsOnUnit,
  getAbility,
  rampagePrevented,
  spellRelay,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { magicOptionsForUnit, remainingPowerLevel } from '../../engine/abilities/magic.js';
import {
  startOfCombatAbilities,
  endOfMovementAbilities,
  endOfPhaseAbilities,
} from '../../engine/anyPhase.js';
import { usedWeapon, weaponMods } from '../../engine/combat.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { modelFootprint, profileOf, unitWhollyWithin } from '../../engine/query.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { Action, GameEvent, PackChoiceFrame, UnitState } from '../../engine/types.js';
import { footprintOuterRadius } from '../../geom/index.js';
import {
  ARCANE_CONTORTIONS_ID,
  BATTLEBROTH_ID,
  BIG_NAME_ID,
  BRAWLERGUTS_ID,
  CONDUITS_ID,
  FILL_THE_POT_ID,
  GREAT_CAULDRON_ID,
  MORE_MEAT_ID,
  OGOR_MAWTRIBES_EXTENSION as EXT,
  OGOR_MAWTRIBES_NPC,
  THROW_EM_IN_ID,
  TORRENT_OF_FLAME_ID,
  TROGG_GUTS_ID,
  VESSEL_ID,
  bigNameEffectId,
  brawlerTargets,
  cauldronFilled,
  greatMawpotOf,
  mawpotFull,
  vesselTargets,
} from './ogorMawtribes.js';
import {
  OGOR_GUTBUSTERS_TEST,
  SYLVANETH_TEST,
  gutSetup,
} from './ogorMawtribesGutbusters.fixtures.js';

const OM6B_IDS = [
  BIG_NAME_ID,
  BRAWLERGUTS_ID,
  TROGG_GUTS_ID,
  MORE_MEAT_ID,
  FILL_THE_POT_ID,
  GREAT_CAULDRON_ID,
  TORRENT_OF_FLAME_ID,
  BATTLEBROTH_ID,
  VESSEL_ID,
  THROW_EM_IN_ID,
  ARCANE_CONTORTIONS_ID,
  CONDUITS_ID,
];

describe('Ogor Mawtribes OM6b abilities match the data', () => {
  it('registers each Gutbuster hero ability with its BSData id and name', () => {
    const faction = FACTIONS['ogor-mawtribes']!;
    const names = new Map<string, string>();
    for (const ws of faction.warscrolls) for (const a of ws.abilities) names.set(a.id, a.name);
    expect(OM6B_IDS).toHaveLength(12);
    for (const id of OM6B_IDS) {
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });
});

describe('Ogor Mawtribes Gutbuster heroes (OM6b)', () => {
  it(`Big Name (${BIG_NAME_ID}): asked in round 1; each effect holds against enemies in combat with the Tyrant`, () => {
    const { scenario, fresh, ctxOf, named, foe, gapFor, only, answer } = gutSetup();
    const s = fresh();
    s.round = 1;
    const tyrant = named(s, 'Tyrant');
    const durthu = foe(s, 'Spirit of Durthu');
    const dryads = foe(s, 'Dryads');
    const heralds = foe(s, "Kurnoth's Heralds");
    only(s, [tyrant, durthu, dryads, heralds]);
    placeUnit(scenario, s, tyrant.id, 30, 30);
    placeUnit(scenario, s, durthu.id, 30 + gapFor(tyrant, durthu), 30);
    placeUnit(scenario, s, dryads.id, 30, 30 - gapFor(tyrant, dryads) - 1);
    placeUnit(scenario, s, heralds.id, 30 - gapFor(tyrant, heralds), 30);
    // Undo the answer given as the game started.
    s.effects = [];
    const st = s.players[0].ext!['ogor-mawtribes'] as { once?: string[] };
    st.once = (st.once ?? []).filter((k) => !k.startsWith(BIG_NAME_ID));
    const ctx = ctxOf(s);
    EXT.startOfRound!(ctx, 0);
    const frame = s.stack.at(-1) as PackChoiceFrame;
    expect(frame.options.map((o) => o.id)).toEqual(['neck', 'steed', 'giant']);
    answer(ctx, 'ogorBigName', ['giant']);
    // One Tyrant: no further question, and none in a later round.
    expect(s.stack).toEqual([]);
    EXT.startOfRound!(ctx, 0);
    expect(s.stack).toEqual([]);
    s.phase = 'combat';
    // Giant-wrestler: the Spirit of Durthu cannot use Groundshaker (a Rampage ability).
    expect(rampagePrevented(scenario, s, durthu)).toBe(true);
    expect(startOfCombatAbilities(scenario, s, 1).some((o) => o.ability === 'groundshaker')).toBe(
      false,
    );
    s.effects = [];
    expect(startOfCombatAbilities(scenario, s, 1).some((o) => o.ability === 'groundshaker')).toBe(
      true,
    );
    // Neck-wringer: Dryads (Infantry, Health 1) in combat have control score 0.
    const add = (pick: 'neck' | 'steed') =>
      (s.effects = [
        {
          id: bigNameEffectId(pick),
          name: 'Big Name',
          sourceUnit: tyrant.id,
          targetUnit: tyrant.id,
          owner: 0,
          expires: 'battle',
        },
      ]);
    add('neck');
    expect(controlScoreCap(s, dryads, scenario)).toBe(0);
    expect(controlScoreCap(s, heralds, scenario)).toBe(Infinity);
    // Steed-eater: Kurnoth's Heralds (Cavalry) in combat cannot retreat.
    add('steed');
    expect(unitGrants(scenario, s, heralds).cannotRetreat).toBe(true);
    expect(unitGrants(scenario, s, dryads).cannotRetreat).toBeUndefined();
    placeUnit(scenario, s, heralds.id, 5, 5);
    expect(unitGrants(scenario, s, heralds).cannotRetreat).toBeUndefined();
  });

  it(`Brawlerguts (${BRAWLERGUTS_ID}): picked as the Tyrant fights, the Ironguts fight next with +1 to hit`, () => {
    const { scenario, engine, fresh, named, foe, gapFor, only } = gutSetup();
    const s = fresh();
    s.phase = 'combat';
    const tyrant = named(s, 'Tyrant');
    const ironguts = named(s, 'Ironguts');
    const dryads = foe(s, 'Dryads');
    only(s, [tyrant, ironguts, dryads]);
    placeUnit(scenario, s, tyrant.id, 30, 30);
    placeUnit(scenario, s, ironguts.id, 34, 30);
    placeUnit(scenario, s, dryads.id, 32, 30 - gapFor(tyrant, dryads));
    expect(brawlerTargets(scenario, s, tyrant).map((u) => u.id)).toEqual([ironguts.id]);
    let state = engine.apply(s, { t: 'fight', unit: tyrant.id }).state;
    const top = state.stack.at(-1) as PackChoiceFrame;
    expect(top).toMatchObject({ t: 'packChoice', key: 'ogorBrawlerguts', defaults: [ironguts.id] });
    // Play on with the default answers until the Ironguts have been picked to fight.
    for (let i = 0; i < 30 && !state.units[ironguts.id]!.fought; i++) {
      state = engine.apply(state, engine.defaultAction(state)).state;
    }
    expect(state.units[ironguts.id]!.fought).toBe(true);
    expect(state.stack.some((f) => f.t === 'targets' && f.unit === ironguts.id)).toBe(true);
    expect(effectsOnUnit(state, ironguts.id).some((e) => e.name === 'Brawlerguts')).toBe(true);
    const w = profileOf(scenario, ironguts).weapons[0]!;
    expect(weaponMods(scenario, state, ironguts, dryads, w, 'fight').hit).toBe(1);
  });

  it(`Trogg-Guts (${TROGG_GUTS_ID}): Ward (6+), or (5+) for Mawseekers, on a 3+; also in the enemy movement phase`, () => {
    const { scenario, engine, fresh, named, only, option } = gutSetup();
    const s = fresh();
    s.phase = 'movement';
    const butcher = named(s, 'Butcher');
    const maneaters = named(s, 'Maneaters');
    const cleavers = named(s, 'Cleavers');
    only(s, [butcher, maneaters, cleavers]);
    placeUnit(scenario, s, butcher.id, 30, 30);
    placeUnit(scenario, s, maneaters.id, 30, 22);
    placeUnit(scenario, s, cleavers.id, 30, 38);
    const opt = option(s, butcher, TROGG_GUTS_ID);
    expect(opt?.t === 'ability' && opt.targets).toEqual(
      expect.arrayContaining([maneaters.id, cleavers.id]),
    );
    for (const [target, ward] of [
      [maneaters, 6],
      [cleavers, 5],
    ] as const) {
      for (let seed = 1; seed < 40; seed++) {
        const t = editable(s);
        t.rng = seed;
        const r = engine.apply(t, {
          t: 'ability',
          unit: butcher.id,
          abilityId: TROGG_GUTS_ID,
          target: target.id,
        });
        const roll = r.events.find((e) => e.t === 'roll')!;
        if (roll.t !== 'roll' || roll.dice[0]! < 3) continue;
        expect(unitGrants(scenario, r.state, r.state.units[target.id]!).ward).toBe(ward);
        // Once per turn (army).
        expect(option(r.state, butcher, TROGG_GUTS_ID)).toBeUndefined();
        break;
      }
    }
    // The enemy movement phase: offered once the opponent has finished it.
    const e = editable(s);
    e.active = 1;
    const offered = endOfMovementAbilities(scenario, e, 0);
    expect(offered).toEqual([
      expect.objectContaining({ ability: 'pack', abilityId: TROGG_GUTS_ID, unit: butcher.id }),
    ]);
  });

  it(`More Meat for the Pot... (${MORE_MEAT_ID}): +1 power level once an enemy it damaged in combat is destroyed`, () => {
    const { scenario, fresh, ctxOf, named, foe, only } = gutSetup();
    const s = fresh();
    s.phase = 'combat';
    const butcher = named(s, 'Butcher');
    const dryads = foe(s, 'Dryads');
    only(s, [butcher, dryads]);
    const ctx = ctxOf(s);
    expect(remainingPowerLevel(scenario, butcher)).toBe(1);
    ctx.events.push({
      t: 'attacks',
      attacker: butcher.id,
      target: dryads.id,
      weapon: "Butcher's Tools",
      mode: 'fight',
      attacks: 4,
      hits: 2,
      crits: 0,
      wounds: 2,
      unsaved: 2,
      mortal: 0,
      damage: 6,
      warded: 0,
      dice: { hit: [], wound: [], save: [], ward: [] },
    } as GameEvent);
    EXT.afterAction!(ctx, 0);
    // Not destroyed yet: nothing.
    EXT.turnEndChoices!(ctx, 0);
    expect(s.units[butcher.id]!.powerLevelBonus).toBeUndefined();
    s.units[dryads.id]!.status = 'destroyed';
    EXT.turnEndChoices!(ctx, 0);
    expect(s.units[butcher.id]!.powerLevelBonus).toBe(1);
    expect(remainingPowerLevel(scenario, s.units[butcher.id]!)).toBe(2);
    // Once per battle.
    EXT.turnEndChoices!(ctx, 0);
    expect(s.units[butcher.id]!.powerLevelBonus).toBe(1);
  });

  it(`Fill the Pot (${FILL_THE_POT_ID}): the cauldron fills when an enemy unit that was in combat with it is destroyed`, () => {
    const { scenario, fresh, ctxOf, named, foe, gapFor, only } = gutSetup();
    const s = fresh();
    s.phase = 'combat';
    const master = named(s, 'Slaughtermaster');
    const dryads = foe(s, 'Dryads');
    only(s, [master, dryads]);
    placeUnit(scenario, s, master.id, 30, 30);
    placeUnit(scenario, s, dryads.id, 30, 30 - gapFor(master, dryads) - 1);
    const ctx = ctxOf(s);
    EXT.startOfPhase!(ctx, 0);
    expect(cauldronFilled(s, master)).toBe(false);
    s.units[dryads.id]!.status = 'destroyed';
    for (const m of s.units[dryads.id]!.models) m.alive = false;
    EXT.afterAction!(ctx, 0);
    expect(cauldronFilled(s, master)).toBe(true);
  });

  it(`Great Cauldron (${GREAT_CAULDRON_ID}): empties the cauldron for Bloodgruel or Spinemarrow on a Mawseekers unit`, () => {
    const { scenario, engine, fresh, ctxOf, named, only, answer, option } = gutSetup();
    const s = fresh();
    const master = named(s, 'Slaughtermaster');
    const cleavers = named(s, 'Cleavers');
    only(s, [master, cleavers]);
    placeUnit(scenario, s, master.id, 30, 30);
    placeUnit(scenario, s, cleavers.id, 30, 22);
    expect(option(s, master, GREAT_CAULDRON_ID)).toBeUndefined();
    (s.players[0].ext!['ogor-mawtribes'] as { cauldrons?: string[] }).cauldrons = [master.id];
    expect(option(s, master, GREAT_CAULDRON_ID)).toMatchObject({
      targets: expect.arrayContaining([master.id, cleavers.id]),
    });
    const r = editable(
      engine.apply(s, {
        t: 'ability',
        unit: master.id,
        abilityId: GREAT_CAULDRON_ID,
        target: cleavers.id,
      }).state,
    );
    expect(cauldronFilled(r, master)).toBe(false);
    answer(ctxOf(r), 'ogorGreatCauldron', ['spinemarrow']);
    const w = profileOf(scenario, cleavers).weapons[0]!;
    expect(usedWeapon(scenario, r, r.units[cleavers.id]!, w).attacks.plus).toBe(w.attacks.plus + 1);
    expect(option(r, master, GREAT_CAULDRON_ID)).toBeUndefined();
    // Bloodgruel, in the opponent's hero phase.
    const e = editable(s);
    e.active = 1;
    const offered = endOfPhaseAbilities(scenario, e, 0);
    expect(offered.some((o) => o.abilityId === GREAT_CAULDRON_ID)).toBe(true);
    const ctx = ctxOf(e);
    EXT.useAbility!(ctx, {
      t: 'ability',
      unit: master.id,
      abilityId: GREAT_CAULDRON_ID,
      target: cleavers.id,
    });
    answer(ctx, 'ogorGreatCauldron', ['bloodgruel']);
    expect(unitGrants(scenario, e, e.units[cleavers.id]!).ward).toBe(5);
  });

  it(`Torrent of Flame (${TORRENT_OF_FLAME_ID}): +1 Damage for Fire Breath against Infantry`, () => {
    const { scenario, fresh, named, foe } = gutSetup();
    const s = fresh();
    const firebelly = named(s, 'Firebelly');
    const breath = profileOf(scenario, firebelly).weapons.find((w) => w.name === 'Fire Breath')!;
    const hammer = profileOf(scenario, firebelly).weapons.find((w) => w.name === 'Basalt Hammer')!;
    expect(weaponMods(scenario, s, firebelly, foe(s, 'Dryads'), breath, 'shoot').damage).toBe(1);
    expect(
      weaponMods(scenario, s, firebelly, foe(s, 'Treelord Ancient'), breath, 'shoot').damage,
    ).toBe(0);
    expect(weaponMods(scenario, s, firebelly, foe(s, 'Dryads'), hammer, 'fight').damage).toBe(0);
  });

  it(`Battlebroth (${BATTLEBROTH_ID}): a full Great Mawpot heals D3 each friendly unit wholly within 18", then is empty`, () => {
    const { scenario, engine, fresh, named, only, option } = gutSetup();
    const s = fresh();
    const ironguts = named(s, 'Ironguts');
    const tyrant = named(s, 'Tyrant');
    only(s, [ironguts, tyrant]);
    const pot = greatMawpotOf(scenario, s, 0)!;
    expect(pot).toBeDefined();
    const c = pot.models[0]!;
    placeUnit(scenario, s, ironguts.id, c.x, c.y + 8);
    placeUnit(scenario, s, tyrant.id, c.x, c.y > 30 ? 2 : 58);
    s.units[ironguts.id]!.damage = 5;
    s.units[tyrant.id]!.damage = 3;
    expect(mawpotFull(s, 0)).toBe(true);
    const r = engine.apply(s, { t: 'ability', unit: pot.id, abilityId: BATTLEBROTH_ID });
    const healed = 5 - r.state.units[ironguts.id]!.damage;
    expect(healed).toBeGreaterThanOrEqual(1);
    expect(healed).toBeLessThanOrEqual(3);
    expect(r.state.units[tyrant.id]!.damage).toBe(3);
    expect(mawpotFull(r.state, 0)).toBe(false);
    expect(option(r.state, r.state.units[pot.id]!, BATTLEBROTH_ID)).toBeUndefined();
  });

  it(`Vessel of the Gulping God (${VESSEL_ID}): +1 to casting rolls for an Ogor Wizard wholly within 3" of the full Mawpot`, () => {
    const { scenario, engine, fresh, named, only, option } = gutSetup();
    const s = fresh();
    const butcher = named(s, 'Butcher');
    only(s, [butcher]);
    const pot = greatMawpotOf(scenario, s, 0)!;
    const c = pot.models[0]!;
    // Wholly within 3" of the Mawpot: step in from 3" away until the Butcher fits.
    const r0 = footprintOuterRadius(modelFootprint(scenario, pot, 0));
    for (let d = r0 + 3; d > 0; d -= 0.1) {
      placeUnit(scenario, s, butcher.id, c.x, c.y + (c.y > 30 ? -1 : 1) * d);
      if (vesselTargets(scenario, s, pot).length > 0) break;
    }
    expect(option(s, pot, VESSEL_ID)).toMatchObject({ targets: [butcher.id] });
    const r = engine.apply(s, {
      t: 'ability',
      unit: pot.id,
      abilityId: VESSEL_ID,
      target: butcher.id,
    });
    expect(castingBonusOf(scenario, r.state, r.state.units[butcher.id]!)).toBe(1);
    // Empty: not offered.
    const e = editable(s);
    (e.players[0].ext!['ogor-mawtribes'] as { mawpotEmpty?: boolean }).mawpotEmpty = true;
    expect(option(e, pot, VESSEL_ID)).toBeUndefined();
  });

  it(`Throw 'Em In (${THROW_EM_IN_ID}): an enemy model slain within 12" fills the empty Great Mawpot`, () => {
    const { scenario, fresh, ctxOf, foe, only } = gutSetup();
    const s = fresh();
    const dryads = foe(s, 'Dryads');
    const durthu = foe(s, 'Spirit of Durthu');
    only(s, [dryads, durthu]);
    const pot = greatMawpotOf(scenario, s, 0)!;
    const c = pot.models[0]!;
    placeUnit(scenario, s, dryads.id, c.x + 8, c.y);
    placeUnit(scenario, s, durthu.id, c.x > 30 ? 3 : 57, c.y > 30 ? 3 : 41);
    (s.players[0].ext!['ogor-mawtribes'] as { mawpotEmpty?: boolean }).mawpotEmpty = true;
    const slain = (unit: UnitState): GameEvent => ({
      t: 'damage',
      unit: unit.id,
      amount: 1,
      slain: 1,
      destroyed: false,
      source: 'test',
    });
    const far = ctxOf(s, [slain(durthu)]);
    EXT.afterAction!(far, 0);
    expect(mawpotFull(s, 0)).toBe(false);
    EXT.afterAction!(ctxOf(s, [slain(dryads)]), 0);
    expect(mawpotFull(s, 0)).toBe(true);
  });

  it(`Arcane Contortions (${ARCANE_CONTORTIONS_ID}): -1 casting for enemies within 12", +1 for Mawseekers Wizards wholly within 12"`, () => {
    const { scenario, fresh, ctxOf, named, foe, only } = gutSetup();
    const s = fresh();
    const seers = named(s, 'Gutseers');
    const butcher = named(s, 'Butcher');
    const firebelly = named(s, 'Firebelly');
    const treelord = foe(s, 'Treelord Ancient');
    const priest = foe(s, 'Warsong Revenant');
    only(s, [seers, butcher, firebelly, treelord, priest]);
    placeUnit(scenario, s, seers.id, 30, 30);
    placeUnit(scenario, s, butcher.id, 30, 24);
    placeUnit(scenario, s, firebelly.id, 24, 30);
    placeUnit(scenario, s, treelord.id, 40, 30);
    placeUnit(scenario, s, priest.id, 58, 50);
    EXT.afterAction!(ctxOf(s), 0);
    expect(castingBonusOf(scenario, s, treelord)).toBe(-1);
    expect(castingBonusOf(scenario, s, priest)).toBe(0);
    expect(castingBonusOf(scenario, s, butcher)).toBe(1);
    // Not Mawseekers: no bonus.
    expect(castingBonusOf(scenario, s, firebelly)).toBe(0);
    placeUnit(scenario, s, treelord.id, 58, 10);
    EXT.afterAction!(ctxOf(s), 0);
    expect(castingBonusOf(scenario, s, treelord)).toBe(0);
  });

  it(`Conduits of Gut Magic (${CONDUITS_ID}): the Wizard's next spell is measured from the Gutseers`, () => {
    const withRedd: ArmyList = {
      ...OGOR_GUTBUSTERS_TEST,
      units: [
        ...OGOR_GUTBUSTERS_TEST.units,
        { name: 'Redd the Maw, High Slaughtermaster', regiment: 1 },
      ],
    };
    const scenario = createScenario([withRedd, SYLVANETH_TEST]);
    const engine = createEngine(scenario);
    const s = editable(startGame(engine, 1));
    s.stack = [];
    s.active = 0;
    s.phase = 'hero';
    s.round = 2;
    const mine = (name: string) =>
      Object.values(s.units).find((u) => u.owner === 0 && u.name === name)!;
    const seers = mine('Gutseers');
    const redd = mine('Redd the Maw, High Slaughtermaster');
    const cleavers = mine('Cleavers');
    const treelord = Object.values(s.units).find(
      (u) => u.owner === 1 && u.name === 'Treelord Ancient',
    )!;
    keepOnly(s, [seers.id, redd.id, cleavers.id, treelord.id]);
    placeUnit(scenario, s, redd.id, 8, 30);
    placeUnit(scenario, s, seers.id, 16, 30);
    placeUnit(scenario, s, cleavers.id, 25, 30);
    placeUnit(scenario, s, treelord.id, 50, 30);
    expect(unitWhollyWithin(scenario, seers, redd, 12)).toBe(true);
    expect(unitWhollyWithin(scenario, seers, cleavers, 12)).toBe(true);
    expect(unitWhollyWithin(scenario, redd, cleavers, 12)).toBe(false);
    const mawOpens = 'fe8a-8a18-cf2a-b806';
    const targets = (st: GameState) => {
      const o = magicOptionsForUnit(scenario, st, st.units[redd.id]!).find(
        (x) => x.t === 'ability' && x.abilityId === mawOpens,
      );
      return o?.t === 'ability' ? o.targets : [];
    };
    expect(targets(s)).not.toContain(cleavers.id);
    const opt = engine
      .unitOptions(s, seers.id)
      .find((o) => o.t === 'ability' && o.abilityId === CONDUITS_ID);
    expect(opt).toMatchObject({ targets: [redd.id] });
    // The NPC uses it: the Gutseers are nearer the enemy.
    expect(OGOR_MAWTRIBES_NPC.chooseAction(engine, s, 0)).toMatchObject({
      abilityId: CONDUITS_ID,
      target: redd.id,
    });
    const r = engine.apply(s, {
      t: 'ability',
      unit: seers.id,
      abilityId: CONDUITS_ID,
      target: redd.id,
    }).state;
    expect(spellRelay(r, r.units[redd.id]!)?.id).toBe(seers.id);
    expect(targets(r)).toContain(cleavers.id);
    // Declaring the spell uses it up.
    const cast = engine.apply(r, {
      t: 'ability',
      unit: redd.id,
      abilityId: mawOpens,
      target: cleavers.id,
    } as Action).state;
    expect(spellRelay(cast, cast.units[redd.id]!)).toBeNull();
  });
});
