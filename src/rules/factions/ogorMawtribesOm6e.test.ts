/** The Ogor Mawtribes 2026 range and the named characters (OM6e). */
import { describe, expect, it } from 'vitest';
import type { ArmyList } from '../../data/lists.js';
import { FACTIONS } from '../../data/catalog.js';
import {
  getAbility,
  hitRetaliation,
  unitGrants,
  weaponAgainst,
} from '../../engine/abilities/effects.js';
import { endOfMovementAbilities, startOfCombatAbilities } from '../../engine/anyPhase.js';
import { usedWeapon, weaponMods, weaponTargets } from '../../engine/combat.js';
import { rollAndPushCharge, useCommandOn } from '../../engine/commands.js';
import { destroyUnit } from '../../engine/damage.js';
import { profileOf, unitsWithin } from '../../engine/query.js';
import { editable, placeUnit } from '../../engine/test-helpers.js';
import type { GameEvent, GameState, UnitState } from '../../engine/types.js';
import { activeObjectives } from '../core/objectives.js';
import { gutSetup, mortalOn } from './ogorMawtribesGutbusters.fixtures.js';
import {
  AN_OGORS_OGOR_ID,
  A_LIGHT_SNACK_ID,
  AVATAR_OF_DESTRUCTION_ID,
  BEEN_THERE_ATE_THAT_ID,
  BIGGEST_GAME_HUNTER_ID,
  BLACKPOWDERS_BUCCANEERS_ID,
  BUCCANEERS,
  BUSHWAKKAS_TRAP_ID,
  GLUTTHORN_DAMAGED_ID,
  GLUTTHORN_STAMPEDE_ID,
  GNOBLAR_MINIONS_ID,
  HROTHGORNS_MANTRAPPERS_ID,
  HUNTING_BEAST_ID,
  KRAGNOS_DAMAGED_ID,
  MINIONS,
  MORGA_DAMAGED_ID,
  OGOR_MADE_AMMUNITION_ID,
  OGOR_MAWTRIBES_EXTENSION as EXT,
  OI_PAY_ATTENTION_ID,
  PITILESS_WARLORD_ID,
  RAMPAGING_DESTRUCTION_ID,
  RAVENOUS_COUNTER_ATTACK_ID,
  RELENTLESS_PREDATORS_ID,
  SHOCK_AND_GORE_ID,
  THE_END_OF_EMPIRES_ID,
  THE_FIRST_SHOTS_MINE_ID,
  THE_RIGHT_MOTIVATION_ID,
  THE_SHIELD_INVIOLATE_ID,
  THUNDEROUS_DIVERSION_ID,
  TINY_BRAGGARTS_ID,
  THE_MAW_OPENS_ID,
  ateThat,
  braggartEffectId,
  buccaneersLeft,
  eatMeal,
  mealsOf,
  minionsLeft,
  thrafnirLeft,
  trapPlaces,
} from './ogorMawtribes.js';

const KRAGNOS = 'Kragnos, the End of Empires';
const MORGA = 'Morga the Mighty, Overtyrant';
const GLUTTHORN = 'Tyrant on Glutthorn';
const GRELL = 'Grell Firefist';
const GORLOK = 'Gorlok Blackpowder';
const HROTHGORN = 'Hrothgorn Mantrapper';
const BLOODPELT = 'Bloodpelt Hunter';
const CAVALRY = 'Maulbeast Cavalry';
const RAIDERS = 'Maulbeast Raiders';

/** Every OM6e warscroll, with Ogor Mawtribes Infantry (Ironguts, Gnoblars). */
const OGOR_RANGE_TEST: ArmyList = {
  id: 'test-ogor-range',
  title: 'Ogor Mawtribes: 2026 range (test)',
  faction: 'ogor-mawtribes',
  formation: 'Hunger-Filled Tribe',
  spellLore: 'Lore of Gut Magic',
  prayerLore: 'Lore of the Everwinter',
  tacticCards: ['Blazing Onslaught', 'Siege of Ashes'],
  units: [
    { name: MORGA, regiment: 0, general: true },
    { name: 'Ironguts', regiment: 0 },
    { name: 'Gnoblars', regiment: 0 },
    { name: KRAGNOS, regiment: 1 },
    { name: CAVALRY, regiment: 1 },
    { name: GLUTTHORN, regiment: 2 },
    { name: RAIDERS, regiment: 2 },
    { name: GRELL, regiment: 3 },
    { name: GORLOK, regiment: 4 },
    { name: HROTHGORN, regiment: 5 },
    { name: BLOODPELT, regiment: 6 },
  ],
};

/** The 27 OM6e rows of docs/ABILITIES.md. */
const OM6E_IDS = [
  RAVENOUS_COUNTER_ATTACK_ID,
  SHOCK_AND_GORE_ID,
  RELENTLESS_PREDATORS_ID,
  GLUTTHORN_DAMAGED_ID,
  PITILESS_WARLORD_ID,
  GLUTTHORN_STAMPEDE_ID,
  AN_OGORS_OGOR_ID,
  MORGA_DAMAGED_ID,
  A_LIGHT_SNACK_ID,
  BEEN_THERE_ATE_THAT_ID,
  THE_RIGHT_MOTIVATION_ID,
  RAMPAGING_DESTRUCTION_ID,
  THE_END_OF_EMPIRES_ID,
  KRAGNOS_DAMAGED_ID,
  THE_SHIELD_INVIOLATE_ID,
  AVATAR_OF_DESTRUCTION_ID,
  OGOR_MADE_AMMUNITION_ID,
  THUNDEROUS_DIVERSION_ID,
  OI_PAY_ATTENTION_ID,
  BLACKPOWDERS_BUCCANEERS_ID,
  TINY_BRAGGARTS_ID,
  HUNTING_BEAST_ID,
  GNOBLAR_MINIONS_ID,
  BUSHWAKKAS_TRAP_ID,
  HROTHGORNS_MANTRAPPERS_ID,
  BIGGEST_GAME_HUNTER_ID,
  THE_FIRST_SHOTS_MINE_ID,
];

const setup = () => {
  const base = gutSetup(OGOR_RANGE_TEST);
  const { scenario, named, foe, gapFor } = base;
  /** Puts `b` in combat with `a`, `dx` to the side. */
  const nextTo = (s: GameState, a: UnitState, b: UnitState, x = 30, y = 20) => {
    placeUnit(scenario, s, a.id, x, y);
    placeUnit(scenario, s, b.id, x, y + gapFor(a, b));
  };
  return { ...base, nextTo, named, foe };
};

const weaponOf = (scenario: ReturnType<typeof setup>['scenario'], u: UnitState, name: string) =>
  profileOf(scenario, u).weapons.find((w) => w.name.trim() === name)!;

/** The pack options of the start-of-combat window for player 0 with `id`. */
const combatOption = (
  scenario: ReturnType<typeof setup>['scenario'],
  s: GameState,
  unit: UnitState,
  id: string,
) => startOfCombatAbilities(scenario, s, 0).find((o) => o.abilityId === id && o.unit === unit.id);

const use = (
  ctx: Parameters<NonNullable<typeof EXT.useAbility>>[0],
  unit: UnitState,
  abilityId: string,
  target?: UnitState,
) =>
  EXT.useAbility!(ctx, {
    t: 'ability',
    unit: unit.id,
    abilityId,
    ...(target ? { target: target.id } : {}),
  });

const packOf = (s: GameState) =>
  (s.players[0].ext?.['ogor-mawtribes'] ?? {}) as { trapAsked?: string[] };
const readTrapAsked = (s: GameState) => packOf(s).trapAsked ?? [];
const clearTrapAsked = (s: GameState) => {
  packOf(s).trapAsked = [];
};

/** Rampaging Destruction's mortal damage on `unit` after wards, or undefined when none. */
const inflicted = (events: GameEvent[], unit: string): number | undefined => {
  const hits = events.filter(
    (e) => e.t === 'damage' && e.unit === unit && e.source === 'Rampaging Destruction',
  );
  return hits.length === 0
    ? undefined
    : hits.reduce((a, e) => a + (e.t === 'damage' ? e.amount : 0), 0);
};

const rollOf = (events: GameEvent[], label: string): number => {
  const e = events.find((x) => x.t === 'roll' && x.label.startsWith(label));
  return e && e.t === 'roll' ? e.dice[0]! : 0;
};

describe('Ogor Mawtribes OM6e abilities match the data', () => {
  it('registers each 2026-range ability with its BSData id and name', () => {
    const faction = FACTIONS['ogor-mawtribes']!;
    const names = new Map<string, string>();
    for (const ws of faction.warscrolls) for (const a of ws.abilities) names.set(a.id, a.name);
    expect(new Set(OM6E_IDS).size).toBe(27);
    for (const id of OM6E_IDS) {
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });
});

describe('Ogor Mawtribes 2026 range and named characters (OM6e)', () => {
  it.each([
    [GLUTTHORN_DAMAGED_ID, GLUTTHORN, "Glutthorn's Horn and Hooves", 5],
    [MORGA_DAMAGED_ID, MORGA, "Grutta's Horn and Hooves", 5],
    [KRAGNOS_DAMAGED_ID, KRAGNOS, 'The Dread Mace', 4],
  ])('Battle Damaged (%s, %s): %s has %i attacks from 10 damage points', (_id, name, w, n) => {
    const { scenario, fresh, named } = setup();
    const s = fresh();
    const u = named(s, name);
    const weapon = weaponOf(scenario, u, w);
    u.damage = 9;
    expect(usedWeapon(scenario, s, u, weapon).attacks).toEqual(weapon.attacks);
    u.damage = 10;
    expect(usedWeapon(scenario, s, u, weapon).attacks).toEqual({ n: 0, sides: 0, plus: n });
  });

  it(`Battle Damaged (${KRAGNOS_DAMAGED_ID}): Kragnos has Control 10 from 10 damage points`, () => {
    const { fresh, named } = setup();
    const s = fresh();
    const kragnos = named(s, KRAGNOS);
    const def = getAbility(KRAGNOS_DAMAGED_ID)!;
    kragnos.damage = 9;
    expect(def.controlFor?.(kragnos)).toBeUndefined();
    kragnos.damage = 10;
    expect(def.controlFor?.(kragnos)).toBe(10);
  });

  it(`Ravenous Counter-Attack (${RAVENOUS_COUNTER_ATTACK_ID}): enemy units in combat with it do not count as having charged`, () => {
    const { fresh, ctxOf, named, foe, only, nextTo, scenario } = setup();
    const s = fresh();
    s.phase = 'charge';
    s.active = 1;
    const cav = named(s, CAVALRY);
    const dryads = foe(s, 'Dryads');
    const heralds = foe(s, "Kurnoth's Heralds");
    only(s, [cav, dryads, heralds]);
    nextTo(s, cav, dryads);
    placeUnit(scenario, s, heralds.id, 10, 40);
    s.units[dryads.id]!.charged = true;
    s.units[dryads.id]!.chargeDeclared = true;
    s.units[heralds.id]!.charged = true;
    EXT.afterAction!(ctxOf(s), 0);
    expect(s.units[dryads.id]!.charged).toBe(false);
    // The charge roll cannot be re-rolled into a second charge move.
    expect(s.units[dryads.id]!.chargeRerolled).toBe(true);
    // Not a unit out of combat with it.
    expect(s.units[heralds.id]!.charged).toBe(true);
  });

  it(`Shock and Gore (${SHOCK_AND_GORE_ID}): after a charge, on a 3+ -1 to wound for the target's attacks`, () => {
    const { scenario, fresh, ctxOf, named, foe, only, nextTo } = setup();
    const s0 = fresh();
    s0.phase = 'combat';
    const cav = named(s0, CAVALRY);
    const dryads = foe(s0, 'Dryads');
    only(s0, [cav, dryads]);
    nextTo(s0, cav, dryads);
    expect(combatOption(scenario, s0, cav, SHOCK_AND_GORE_ID)).toBeUndefined();
    s0.units[cav.id]!.charged = true;
    expect(combatOption(scenario, s0, cav, SHOCK_AND_GORE_ID)).toMatchObject({
      targets: [dryads.id],
    });
    const w = profileOf(scenario, dryads).weapons[0]!;
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 40 && seen.size < 2; rng++) {
      const s = editable({ ...s0, rng });
      const events: GameEvent[] = [];
      use(ctxOf(s, events), s.units[cav.id]!, SHOCK_AND_GORE_ID, s.units[dryads.id]!);
      const ok = rollOf(events, 'Shock and Gore') >= 3;
      seen.add(ok);
      const mods = weaponMods(scenario, s, s.units[dryads.id]!, s.units[cav.id]!, w, 'fight');
      expect(mods.wound).toBe(ok ? -1 : 0);
      // Once per turn for the army.
      expect(combatOption(scenario, s, s.units[cav.id]!, SHOCK_AND_GORE_ID)).toBeUndefined();
    }
    expect(seen.size).toBe(2);
  });

  it(`Relentless Predators (${RELENTLESS_PREDATORS_ID}): in the enemy movement phase, more than 9" from all enemy units, a D6" move`, () => {
    const { scenario, fresh, ctxOf, named, foe, only } = setup();
    const s = fresh();
    s.phase = 'movement';
    s.active = 1;
    const raiders = named(s, RAIDERS);
    const dryads = foe(s, 'Dryads');
    only(s, [raiders, dryads]);
    placeUnit(scenario, s, raiders.id, 20, 20);
    placeUnit(scenario, s, dryads.id, 20, 35);
    const offer = () =>
      endOfMovementAbilities(scenario, s, 0).find((o) => o.abilityId === RELENTLESS_PREDATORS_ID);
    expect(offer()).toMatchObject({ unit: raiders.id });
    // Not in its own turn.
    s.active = 0;
    expect(offer()).toBeUndefined();
    s.active = 1;
    // Not within 9" of an enemy unit.
    placeUnit(scenario, s, dryads.id, 20, 27);
    expect(unitsWithin(scenario, s.units[raiders.id]!, s.units[dryads.id]!, 9)).toBe(true);
    expect(offer()).toBeUndefined();
    placeUnit(scenario, s, dryads.id, 20, 35);
    const events: GameEvent[] = [];
    use(ctxOf(s, events), s.units[raiders.id]!, RELENTLESS_PREDATORS_ID);
    const roll = rollOf(events, 'Relentless Predators');
    expect(s.stack.at(-1)).toMatchObject({
      t: 'place',
      unit: raiders.id,
      reason: 'normal',
      allowance: roll,
      neverInCombat: true,
    });
    expect(offer()).toBeUndefined();
  });

  it(`Pitiless Warlord (${PITILESS_WARLORD_ID}): once per turn, a failed charge roll wholly within 12" re-rolls its lowest dice`, () => {
    const { scenario, fresh, ctxOf, named, foe, only } = setup();
    const s0 = fresh();
    s0.phase = 'charge';
    const tyrant = named(s0, GLUTTHORN);
    const raiders = named(s0, RAIDERS);
    const durthu = foe(s0, 'Spirit of Durthu');
    only(s0, [tyrant, raiders, durthu]);
    placeUnit(scenario, s0, tyrant.id, 20, 10);
    placeUnit(scenario, s0, raiders.id, 25, 10);
    placeUnit(scenario, s0, durthu.id, 25, 22);
    expect(unitGrants(scenario, s0, s0.units[raiders.id]!).chargeDieReroll).toBe(
      'Pitiless Warlord',
    );
    // Not for an enemy unit.
    expect(unitGrants(scenario, s0, s0.units[durthu.id]!).chargeDieReroll).toBeUndefined();
    for (let rng = 1; rng < 200; rng++) {
      const s = editable({ ...s0, rng });
      const unit = s.units[raiders.id]!;
      unit.chargeDeclared = true;
      const events: GameEvent[] = [];
      const ctx = ctxOf(s, events);
      rollAndPushCharge(ctx, unit);
      const reroll = events.find(
        (e) => e.t === 'note' && e.text.includes('re-rolls a charge dice'),
      );
      if (!reroll) continue;
      expect(unit.chargeDieRerolled).toBe(true);
      EXT.afterAction!(ctx, 0);
      // Used for the turn.
      expect(unitGrants(scenario, s, s.units[tyrant.id]!).chargeDieReroll).toBeUndefined();
      return;
    }
    throw new Error('no failed charge');
  });

  it(`Glutthorn Stampede (${GLUTTHORN_STAMPEDE_ID}): after a charge, on a 4+ (+1 against Infantry) the target has Strike-last`, () => {
    const { scenario, fresh, ctxOf, named, foe, only, nextTo } = setup();
    const s0 = fresh();
    s0.phase = 'combat';
    const tyrant = named(s0, GLUTTHORN);
    const dryads = foe(s0, 'Dryads');
    only(s0, [tyrant, dryads]);
    nextTo(s0, tyrant, dryads);
    s0.units[tyrant.id]!.charged = true;
    expect(combatOption(scenario, s0, tyrant, GLUTTHORN_STAMPEDE_ID)).toBeDefined();
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 40 && seen.size < 2; rng++) {
      const s = editable({ ...s0, rng });
      const events: GameEvent[] = [];
      use(ctxOf(s, events), s.units[tyrant.id]!, GLUTTHORN_STAMPEDE_ID, s.units[dryads.id]!);
      const ok = rollOf(events, 'Glutthorn Stampede') + 1 >= 4;
      seen.add(ok);
      const kw = unitGrants(scenario, s, s.units[dryads.id]!).keywords ?? [];
      expect(kw.includes('STRIKE-LAST')).toBe(ok);
    }
    expect(seen.size).toBe(2);
  });

  it(`An Ogor's Ogor (${AN_OGORS_OGOR_ID}): Morga keeps every meal it eats, each once`, () => {
    const { fresh, ctxOf, named } = setup();
    const s = fresh();
    const morga = named(s, MORGA);
    const tyrant = named(s, GLUTTHORN);
    const ctx = ctxOf(s);
    eatMeal(ctx, morga, 'bones');
    eatMeal(ctx, morga, 'raw');
    expect(mealsOf(s, morga).sort()).toEqual(['bones', 'raw']);
    expect(() => eatMeal(ctx, morga, 'bones')).toThrow(/eaten/);
    // Another unit's new meal replaces its old one.
    eatMeal(ctx, tyrant, 'bones');
    eatMeal(ctx, tyrant, 'raw');
    expect(mealsOf(s, tyrant)).toEqual(['raw']);
  });

  it(`A Light Snack (${A_LIGHT_SNACK_ID}): a roll above the target's Health slays a model`, () => {
    const { scenario, fresh, ctxOf, named, foe, only, nextTo } = setup();
    const s0 = fresh();
    s0.phase = 'combat';
    const morga = named(s0, MORGA);
    const dryads = foe(s0, 'Dryads');
    only(s0, [morga, dryads]);
    nextTo(s0, morga, dryads);
    expect(combatOption(scenario, s0, morga, A_LIGHT_SNACK_ID)).toBeDefined();
    const health = profileOf(scenario, dryads).health;
    const alive = (s: GameState) => s.units[dryads.id]!.models.filter((m) => m.alive).length;
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 60 && seen.size < 2; rng++) {
      const s = editable({ ...s0, rng });
      const events: GameEvent[] = [];
      use(ctxOf(s, events), s.units[morga.id]!, A_LIGHT_SNACK_ID, s.units[dryads.id]!);
      const ok = rollOf(events, 'A Light Snack') > health;
      seen.add(ok);
      expect(alive(s)).toBe(alive(s0) - (ok ? 1 : 0));
    }
    expect(seen.size).toBe(2);
  });

  it(`Been There, Ate That (${BEEN_THERE_ATE_THAT_ID}): Heal (D3) after slaying non-Monster models; Heal (D3+3) once a Monster it hurt is destroyed`, () => {
    const { fresh, ctxOf, named, foe } = setup();
    const s0 = fresh();
    const morga = named(s0, MORGA);
    const dryads = foe(s0, 'Dryads');
    const durthu = foe(s0, 'Spirit of Durthu');
    s0.units[morga.id]!.damage = 8;
    const hit = (s: GameState, unit: UnitState, amount: number, slain: number) =>
      EXT.afterAction!(
        ctxOf(s, [
          {
            t: 'damage',
            unit: unit.id,
            amount,
            slain,
            destroyed: false,
            source: `${morga.name} (fight)`,
          },
        ]),
        0,
      );
    // Nothing yet.
    expect(ateThat(s0, morga)).toBeUndefined();
    const s1 = editable(s0);
    hit(s1, dryads, 2, 2);
    expect(ateThat(s1, s1.units[morga.id]!)).toBe('slain');
    const events: GameEvent[] = [];
    EXT.turnEndChoices!(ctxOf(s1, events), 0);
    const d3 = rollOf(events, 'Been There, Ate That');
    expect(s1.units[morga.id]!.damage).toBe(8 - d3);
    // A Monster it damaged, then destroyed.
    const s2 = editable(s0);
    hit(s2, durthu, 3, 0);
    expect(ateThat(s2, s2.units[morga.id]!)).toBeUndefined();
    s2.units[durthu.id]!.status = 'destroyed';
    expect(ateThat(s2, s2.units[morga.id]!)).toBe('monster');
    const events2: GameEvent[] = [];
    EXT.turnEndChoices!(ctxOf(s2, events2), 0);
    expect(s2.units[morga.id]!.damage).toBe(8 - rollOf(events2, 'Been There, Ate That') - 3);
  });

  it(`The Right Motivation (${THE_RIGHT_MOTIVATION_ID}): 1 CP; hit rolls of 1 retaliate until damaged in the phase, then +1 Attacks`, () => {
    const { scenario, fresh, ctxOf, named, foe, only, nextTo } = setup();
    const s = fresh();
    s.phase = 'combat';
    s.players[0].cp = 2;
    const morga = named(s, MORGA);
    const ironguts = named(s, 'Ironguts');
    const dryads = foe(s, 'Dryads');
    only(s, [morga, ironguts, dryads]);
    nextTo(s, ironguts, dryads, 30, 20);
    placeUnit(scenario, s, morga.id, 30, 12);
    expect(combatOption(scenario, s, morga, THE_RIGHT_MOTIVATION_ID)).toMatchObject({
      targets: [ironguts.id],
    });
    use(ctxOf(s), s.units[morga.id]!, THE_RIGHT_MOTIVATION_ID, s.units[ironguts.id]!);
    expect(s.players[0].cp).toBe(1);
    expect(combatOption(scenario, s, morga, THE_RIGHT_MOTIVATION_ID)).toBeUndefined();
    const guts = s.units[ironguts.id]!;
    const foeUnit = s.units[dryads.id]!;
    expect(hitRetaliation(scenario, s, guts, foeUnit, 'fight', [1, 1, 4])).toEqual([
      { amount: 2, source: 'The Right Motivation' },
    ]);
    expect(hitRetaliation(scenario, s, guts, foeUnit, 'shoot', [1, 1])).toEqual([]);
    const melee = profileOf(scenario, guts).weapons.find((w) => w.kind === 'melee')!;
    expect(usedWeapon(scenario, s, guts, melee).attacks).toEqual(melee.attacks);
    s.damagedInPhases = { [guts.id]: ['combat'] };
    expect(hitRetaliation(scenario, s, guts, foeUnit, 'fight', [1, 1])).toEqual([]);
    expect(usedWeapon(scenario, s, guts, melee).attacks.plus).toBe(melee.attacks.plus + 1);
  });

  it(`Rampaging Destruction (${RAMPAGING_DESTRUCTION_ID}): after a charge, a dice per enemy unit within 1" or 2D6 multiplied on a Monster`, () => {
    const { scenario, fresh, ctxOf, named, foe, only, answer, option, gapFor } = setup();
    const s0 = fresh();
    s0.phase = 'charge';
    const kragnos = named(s0, KRAGNOS);
    const dryads = foe(s0, 'Dryads');
    const durthu = foe(s0, 'Spirit of Durthu');
    only(s0, [kragnos, dryads, durthu]);
    placeUnit(scenario, s0, kragnos.id, 30, 20);
    placeUnit(scenario, s0, dryads.id, 30, 20 - gapFor(kragnos, dryads));
    placeUnit(scenario, s0, durthu.id, 30, 20 + gapFor(kragnos, durthu));
    expect(option(s0, kragnos, RAMPAGING_DESTRUCTION_ID)).toBeUndefined();
    s0.units[kragnos.id]!.charged = true;
    expect(option(s0, kragnos, RAMPAGING_DESTRUCTION_ID)).toBeDefined();
    // Each enemy unit within 1": a dice, that much mortal damage on a 2+ (wards still apply).
    s0.players[1].rageDice = 0;
    const s1 = editable(s0);
    const events: GameEvent[] = [];
    const ctx = ctxOf(s1, events);
    use(ctx, s1.units[kragnos.id]!, RAMPAGING_DESTRUCTION_ID);
    answer(ctx, 'ogorRampagingDestruction', ['near']);
    for (const u of [dryads, durthu]) {
      const die = rollOf(events, `Rampaging Destruction on ${u.name}`);
      expect(inflicted(events, u.id) !== undefined).toBe(die >= 2);
      if (die >= 2) expect(inflicted(events, u.id)).toBeLessThanOrEqual(die);
    }
    expect(option(s1, s1.units[kragnos.id]!, RAMPAGING_DESTRUCTION_ID)).toBeUndefined();
    // The Monster: 2D6 multiplied, nothing on a 7.
    for (let rng = 1; rng < 30; rng++) {
      const s = editable({ ...s0, rng });
      const ev: GameEvent[] = [];
      const c = ctxOf(s, ev);
      use(c, s.units[kragnos.id]!, RAMPAGING_DESTRUCTION_ID);
      const frame = answer(c, 'ogorRampagingDestruction', [durthu.id]);
      expect(frame.defaults).toEqual([durthu.id]);
      const roll = ev.find((e) => e.t === 'roll' && e.label.includes('(2D6)'));
      const dice = roll && roll.t === 'roll' ? roll.dice : [0, 0];
      const want = dice[0]! + dice[1]! === 7 ? 0 : dice[0]! * dice[1]!;
      expect(inflicted(ev, durthu.id) !== undefined).toBe(want > 0);
      expect(inflicted(ev, durthu.id) ?? 0).toBeLessThanOrEqual(want);
    }
  });

  it(`The End of Empires (${THE_END_OF_EMPIRES_ID}): friendly Destruction units wholly within 12" roll a charge dice more this turn`, () => {
    const { scenario, fresh, ctxOf, named, only, option } = setup();
    const s = fresh();
    s.phase = 'charge';
    const kragnos = named(s, KRAGNOS);
    const cav = named(s, CAVALRY);
    const raiders = named(s, RAIDERS);
    only(s, [kragnos, cav, raiders]);
    placeUnit(scenario, s, kragnos.id, 20, 20);
    placeUnit(scenario, s, cav.id, 26, 20);
    placeUnit(scenario, s, raiders.id, 50, 20);
    expect(option(s, kragnos, THE_END_OF_EMPIRES_ID)).toBeDefined();
    use(ctxOf(s), s.units[kragnos.id]!, THE_END_OF_EMPIRES_ID);
    expect(unitGrants(scenario, s, s.units[cav.id]!).chargeExtraDie).toBe('The End of Empires');
    expect(unitGrants(scenario, s, s.units[raiders.id]!).chargeExtraDie).toBeUndefined();
    expect(option(s, s.units[kragnos.id]!, THE_END_OF_EMPIRES_ID)).toBeUndefined();
    // Not in the enemy's charge phase.
    const enemy = editable(s);
    enemy.active = 1;
    enemy.units[kragnos.id]!.abilitiesUsed = [];
    expect(option(enemy, enemy.units[kragnos.id]!, THE_END_OF_EMPIRES_ID)).toBeUndefined();
  });

  it(`The Shield Inviolate (${THE_SHIELD_INVIOLATE_ID}): on a 3+ an enemy spell that targets Kragnos has no effect on it`, () => {
    const { fresh, ctxOf, named, foe } = setup();
    const s0 = fresh();
    const kragnos = named(s0, KRAGNOS);
    const warsong = foe(s0, 'Warsong Revenant');
    const shield = getAbility(THE_SHIELD_INVIOLATE_ID)!;
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 40 && seen.size < 2; rng++) {
      const s = editable({ ...s0, rng });
      const events: GameEvent[] = [];
      const shrugged = shield.shrugsOffAbility!(
        ctxOf(s, events),
        kragnos,
        warsong,
        THE_MAW_OPENS_ID,
      );
      expect(shrugged).toBe(rollOf(events, 'The Shield Inviolate') >= 3);
      seen.add(shrugged);
    }
    expect(seen.size).toBe(2);
    // Not a friendly spell, nor an ability that is not a spell.
    const s = editable(s0);
    const morga = named(s, MORGA);
    expect(shield.shrugsOffAbility!(ctxOf(s), kragnos, morga, THE_MAW_OPENS_ID)).toBe(false);
    expect(shield.shrugsOffAbility!(ctxOf(s), kragnos, warsong, A_LIGHT_SNACK_ID)).toBe(false);
  });

  it(`Avatar of Destruction (${AVATAR_OF_DESTRUCTION_ID}): not automatically destroyed; 6 damage points instead`, () => {
    const { fresh, ctxOf, named } = setup();
    const s = fresh();
    const kragnos = named(s, KRAGNOS);
    const events: GameEvent[] = [];
    destroyUnit(ctxOf(s, events), s.units[kragnos.id]!, 'test');
    expect(s.units[kragnos.id]!.status).toBe('battlefield');
    expect(s.units[kragnos.id]!.damage).toBe(6);
    // Another unit is destroyed as usual.
    const morga = named(s, MORGA);
    destroyUnit(ctxOf(s), s.units[morga.id]!, 'test');
    expect(s.units[morga.id]!.status).toBe('destroyed');
  });

  it(`Ogor-Made Ammunition (${OGOR_MADE_AMMUNITION_ID}): shooting must target a visible enemy within 6"; Blastbelch is D6+2 attacks`, () => {
    const { scenario, fresh, ctxOf, named, foe, only, option } = setup();
    const s = fresh();
    s.phase = 'shooting';
    const grell = named(s, GRELL);
    const dryads = foe(s, 'Dryads');
    const heralds = foe(s, "Kurnoth's Heralds");
    only(s, [grell, dryads, heralds]);
    placeUnit(scenario, s, grell.id, 30, 20);
    placeUnit(scenario, s, dryads.id, 30, 28);
    placeUnit(scenario, s, heralds.id, 40, 20);
    expect(unitsWithin(scenario, s.units[grell.id]!, s.units[dryads.id]!, 6)).toBe(true);
    expect(option(s, grell, OGOR_MADE_AMMUNITION_ID)).toMatchObject({ targets: [dryads.id] });
    const shotAt = () =>
      weaponTargets(scenario, s, s.units[grell.id]!, 'shoot').flatMap((w) =>
        w.targets.map((t) => t.unit),
      );
    expect(new Set(shotAt())).toEqual(new Set([dryads.id, heralds.id]));
    use(ctxOf(s), s.units[grell.id]!, OGOR_MADE_AMMUNITION_ID, s.units[dryads.id]!);
    expect(new Set(shotAt())).toEqual(new Set([dryads.id]));
    const blast = weaponOf(scenario, grell, 'Blastbelch');
    expect(usedWeapon(scenario, s, s.units[grell.id]!, blast).attacks).toEqual({
      n: 1,
      sides: 6,
      plus: 2,
    });
    expect(option(s, s.units[grell.id]!, OGOR_MADE_AMMUNITION_ID)).toBeUndefined();
  });

  it(`Thunderous Diversion (${THUNDEROUS_DIVERSION_ID}): a unit in combat with an enemy Grell shot retreats unharmed and can still charge`, () => {
    const { scenario, fresh, ctxOf, named, foe, only, nextTo, option } = setup();
    const s = fresh();
    s.phase = 'shooting';
    const grell = named(s, GRELL);
    const ironguts = named(s, 'Ironguts');
    const dryads = foe(s, 'Dryads');
    only(s, [grell, ironguts, dryads]);
    nextTo(s, ironguts, dryads, 30, 20);
    placeUnit(scenario, s, grell.id, 30, 8);
    expect(option(s, grell, THUNDEROUS_DIVERSION_ID)).toBeUndefined();
    const shot: GameEvent = {
      t: 'attacks',
      attacker: grell.id,
      target: dryads.id,
      weapon: 'Blastbelch',
      mode: 'shoot',
      attacks: 3,
      hits: 2,
      crits: 0,
      wounds: 1,
      unsaved: 1,
      mortal: 0,
      damage: 2,
      warded: 0,
      dice: { hit: [], wound: [], save: [], ward: [] },
    };
    EXT.afterAction!(ctxOf(s, [shot]), 0);
    expect(option(s, grell, THUNDEROUS_DIVERSION_ID)).toMatchObject({ targets: [ironguts.id] });
    use(ctxOf(s), s.units[grell.id]!, THUNDEROUS_DIVERSION_ID, s.units[ironguts.id]!);
    expect(s.stack.at(-1)).toMatchObject({ t: 'place', unit: ironguts.id, reason: 'retreat' });
    const grants = unitGrants(scenario, s, s.units[ironguts.id]!);
    expect(grants.retreatAndCharge).toBe(true);
    expect(grants.noRetreatDamage).toBe(true);
  });

  it(`Oi! Pay Attention, Slobs! (${OI_PAY_ATTENTION_ID}): an enemy command within 6" has no effect and its CP come back; D3 damage on a friendly unit within 3"`, () => {
    const { scenario, fresh, ctxOf, named, foe, only } = setup();
    const s = fresh();
    s.active = 1;
    s.phase = 'hero';
    s.players[1].cp = 3;
    const grell = named(s, GRELL);
    const ironguts = named(s, 'Ironguts');
    const dryads = foe(s, 'Dryads');
    const heralds = foe(s, "Kurnoth's Heralds");
    only(s, [grell, ironguts, dryads, heralds]);
    placeUnit(scenario, s, grell.id, 30, 20);
    placeUnit(scenario, s, ironguts.id, 34, 20);
    placeUnit(scenario, s, dryads.id, 30, 25);
    placeUnit(scenario, s, heralds.id, 10, 40);
    EXT.afterAction!(ctxOf(s), 0);
    const events: GameEvent[] = [];
    const ctx = ctxOf(s, events);
    expect(useCommandOn(ctx, 'rally', s.units[dryads.id]!)).toBe(false);
    expect(s.players[1].cp).toBe(3);
    expect(s.players[1].commandsUsed).toContain('rally');
    const d3 = rollOf(events, 'Oi! Pay Attention, Slobs!');
    expect(d3).toBeGreaterThan(0);
    expect(mortalOn(s, events, ironguts.id)).toBe(d3);
    // Once per turn; and not for a unit more than 6" away.
    const s2 = editable(s);
    s2.players[1].commandsUsed = [];
    s2.units[dryads.id]!.commandUsed = null;
    expect(useCommandOn(ctxOf(s2), 'rally', s2.units[dryads.id]!)).toBe(true);
    const s3 = editable(s);
    s3.players[0].usedOncePerTurn = [];
    s3.players[1].commandsUsed = [];
    expect(useCommandOn(ctxOf(s3), 'rally', s3.units[heralds.id]!)).toBe(true);
  });

  it(`Blackpowder's Buccaneers (${BLACKPOWDERS_BUCCANEERS_ID}): Gorlok has its four tokens`, () => {
    const { fresh, named } = setup();
    const s = fresh();
    expect(buccaneersLeft(s, named(s, GORLOK)).sort()).toEqual([...BUCCANEERS].sort());
  });

  it(`Tiny Braggarts (${TINY_BRAGGARTS_ID}): a token's effect on a 2+ for the turn; removed on a 1`, () => {
    const { scenario, fresh, ctxOf, named, foe, only, nextTo, answer } = setup();
    const s0 = fresh();
    s0.phase = 'combat';
    const gorlok = named(s0, GORLOK);
    const heralds = foe(s0, "Kurnoth's Heralds");
    only(s0, [gorlok, heralds]);
    nextTo(s0, gorlok, heralds);
    expect(combatOption(scenario, s0, gorlok, TINY_BRAGGARTS_ID)).toBeDefined();
    const heraldWeapon = profileOf(scenario, heralds).weapons.find((w) => w.abilities.length > 0)!;
    const seen = new Set<string>();
    for (let rng = 1; rng < 120 && seen.size < 5; rng++) {
      for (const token of BUCCANEERS) {
        const s = editable({ ...s0, rng });
        const events: GameEvent[] = [];
        const ctx = ctxOf(s, events);
        use(ctx, s.units[gorlok.id]!, TINY_BRAGGARTS_ID);
        answer(ctx, 'ogorTinyBraggarts', [token]);
        const g = s.units[gorlok.id]!;
        expect(combatOption(scenario, s, g, TINY_BRAGGARTS_ID)).toBeUndefined();
        if (rollOf(events, `Tiny Braggarts: ${token}`) === 1) {
          expect(buccaneersLeft(s, g)).not.toContain(token);
          seen.add('lost');
          continue;
        }
        seen.add(token);
        expect(s.effects?.some((e) => e.id === braggartEffectId(token))).toBe(true);
        const h = s.units[heralds.id]!;
        if (token === 'Kagey') {
          expect(unitGrants(scenario, s, g).keywords).toContain('STRIKE-FIRST');
        } else if (token === 'Mange') {
          expect(hitRetaliation(scenario, s, g, h, 'fight', [1, 2, 1])[0]?.amount).toBe(2);
        } else if (token === 'Shreek') {
          const w = weaponAgainst(scenario, s, {
            attacker: h,
            target: g,
            weapon: heraldWeapon,
            mode: 'fight',
          });
          expect(w.abilities.every((a) => a.t === 'companion')).toBe(true);
        } else {
          const def = getAbility(TINY_BRAGGARTS_ID)!;
          expect(def.shrugsOffArtefact!(ctx, g, h, 'any')).toBe(true);
        }
      }
    }
    expect(seen.size).toBe(5);
  });

  it(`Hunting Beast (${HUNTING_BEAST_ID}): Thrafnir stalks an enemy unit within 12" (+1 Damage for the Trap Launcher); lost on a 1`, () => {
    const { scenario, fresh, ctxOf, named, foe, only, option } = setup();
    const s0 = fresh();
    s0.phase = 'movement';
    const hroth = named(s0, HROTHGORN);
    const dryads = foe(s0, 'Dryads');
    only(s0, [hroth, dryads]);
    placeUnit(scenario, s0, hroth.id, 30, 20);
    placeUnit(scenario, s0, dryads.id, 30, 28);
    expect(option(s0, hroth, HUNTING_BEAST_ID)).toMatchObject({ targets: [dryads.id] });
    const trap = weaponOf(scenario, hroth, 'Trap Launcher');
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 60 && seen.size < 2; rng++) {
      const s = editable({ ...s0, rng });
      const events: GameEvent[] = [];
      use(ctxOf(s, events), s.units[hroth.id]!, HUNTING_BEAST_ID, s.units[dryads.id]!);
      const ok = rollOf(events, 'Hunting Beast') >= 2;
      seen.add(ok);
      expect(thrafnirLeft(s, s.units[hroth.id]!)).toBe(ok);
      const w = weaponAgainst(scenario, s, {
        attacker: s.units[hroth.id]!,
        target: s.units[dryads.id]!,
        weapon: trap,
        mode: 'shoot',
      });
      expect(w.damage.plus).toBe(trap.damage.plus + (ok ? 1 : 0));
    }
    expect(seen.size).toBe(2);
  });

  it(`Gnoblar Minions (${GNOBLAR_MINIONS_ID}): Trap Launcher hit re-rolls while a gnoblar remains; save rolls of 1 remove one`, () => {
    const { scenario, fresh, ctxOf, named, foe } = setup();
    const s = fresh();
    const hroth = named(s, HROTHGORN);
    const dryads = foe(s, 'Dryads');
    const minions = getAbility(GNOBLAR_MINIONS_ID)!;
    const trap = weaponOf(scenario, hroth, 'Trap Launcher');
    const knife = weaponOf(scenario, hroth, 'Hunting Knife');
    const sit = (weapon: typeof trap) =>
      ({ attacker: hroth, target: dryads, weapon, mode: 'shoot' }) as const;
    expect(minions.rerollsHits!(hroth, sit(trap), scenario, s)).toBe(true);
    expect(minions.rerollsHits!(hroth, sit(knife), scenario, s)).toBe(false);
    const saved = (ones: number): GameEvent => ({
      t: 'attacks',
      attacker: dryads.id,
      target: hroth.id,
      weapon: 'x',
      mode: 'fight',
      attacks: 3,
      hits: 3,
      crits: 0,
      wounds: 3,
      unsaved: ones,
      mortal: 0,
      damage: ones,
      warded: 0,
      dice: { hit: [], wound: [], save: [...Array(ones).fill(1), 6], ward: [] },
    });
    EXT.afterAction!(ctxOf(s, [saved(2)]), 0);
    expect(minionsLeft(s, hroth)).toEqual([MINIONS[2]]);
    EXT.afterAction!(ctxOf(s, [saved(1)]), 0);
    expect(minionsLeft(s, hroth)).toEqual([]);
    expect(minions.rerollsHits!(hroth, sit(trap), scenario, s)).toBe(false);
  });

  it(`Hrothgorn's Mantrappers (${HROTHGORNS_MANTRAPPERS_ID}): once set up, the Bushwakka's Trap goes next to an objective or terrain feature`, () => {
    const { scenario, fresh, ctxOf, named } = setup();
    const s = fresh();
    const hroth = named(s, HROTHGORN);
    // Asked when the game started; asked again here as for a Hrothgorn set up later.
    expect(readTrapAsked(s)).toContain(hroth.id);
    clearTrapAsked(s);
    const ctx = ctxOf(s);
    EXT.startOfRound!(ctx, 0);
    const frame = s.stack.find((f) => f.t === 'packChoice' && f.key === 'ogorBushwakkasTrap');
    expect(frame).toBeDefined();
    const places = trapPlaces(scenario, s);
    expect(places.length).toBeGreaterThanOrEqual(activeObjectives(scenario, s).length);
    expect(frame?.t === 'packChoice' && frame.options.length).toBe(places.length);
    expect(frame?.t === 'packChoice' && frame.data?.unit).toBe(hroth.id);
    // Asked once.
    s.stack = [];
    EXT.startOfRound!(ctxOf(s), 0);
    expect(s.stack.some((f) => f.t === 'packChoice' && f.key === 'ogorBushwakkasTrap')).toBe(false);
  });

  it(`Bushwakka's Trap (${BUSHWAKKAS_TRAP_ID}): the first enemy unit to finish a move within 1" of it takes D3 mortal damage on a 2+`, () => {
    const { scenario, fresh, ctxOf, named, foe, only, answer } = setup();
    const s0 = fresh();
    const hroth = named(s0, HROTHGORN);
    const dryads = foe(s0, 'Dryads');
    only(s0, [hroth, dryads]);
    const objective = activeObjectives(scenario, s0)[0]!;
    placeUnit(scenario, s0, hroth.id, 5, 5);
    clearTrapAsked(s0);
    const ctx0 = ctxOf(s0);
    EXT.startOfRound!(ctx0, 0);
    answer(ctx0, 'ogorBushwakkasTrap', [`objective:${objective.id}`]);
    placeUnit(scenario, s0, dryads.id, objective.x, objective.y + 1.5);
    const moved: GameEvent = { t: 'moved', unit: dryads.id, kind: 'normal', dice: [], distance: 3 };
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 40 && seen.size < 2; rng++) {
      const s = editable({ ...s0, rng });
      const events: GameEvent[] = [moved];
      EXT.afterAction!(ctxOf(s, events), 0);
      const d3 = rollOf(events, "Bushwakka's Trap");
      expect(d3).toBeGreaterThan(0);
      seen.add(d3 >= 2);
      expect(mortalOn(s, events.slice(1), dryads.id)).toBe(d3 >= 2 ? d3 : 0);
      // Removed: a second move sets nothing off.
      const again: GameEvent[] = [moved];
      EXT.afterAction!(ctxOf(s, again), 0);
      expect(again).toHaveLength(1);
    }
    expect(seen.size).toBe(2);
  });

  it(`Biggest-Game Hunter (${BIGGEST_GAME_HUNTER_ID}): the crossbow is Damage 4 against a Monster`, () => {
    const { scenario, fresh, ctxOf, named, foe } = setup();
    const s = fresh();
    EXT.startOfPhase!(ctxOf(s), 0);
    const hunter = named(s, BLOODPELT);
    const bow = weaponOf(scenario, hunter, 'Skullshatter Crossbow and Impaling Spear');
    const against = (t: UnitState) =>
      weaponAgainst(scenario, s, { attacker: hunter, target: t, weapon: bow, mode: 'shoot' });
    expect(against(foe(s, 'Spirit of Durthu')).damage).toEqual({ n: 0, sides: 0, plus: 4 });
    expect(against(foe(s, 'Dryads')).damage).toEqual(bow.damage);
  });

  it(`The First Shot's Mine! (${THE_FIRST_SHOTS_MINE_ID}): +1 to hit for friendly Beastclaw shooting at a unit it damaged this turn`, () => {
    const { scenario, fresh, ctxOf, named, foe, only, option } = setup();
    const s = fresh();
    s.phase = 'shooting';
    const hunter = named(s, BLOODPELT);
    const raiders = named(s, RAIDERS);
    const grell = named(s, GRELL);
    const dryads = foe(s, 'Dryads');
    only(s, [hunter, raiders, grell, dryads]);
    expect(option(s, hunter, THE_FIRST_SHOTS_MINE_ID)).toBeUndefined();
    const shot: GameEvent = {
      t: 'attacks',
      attacker: hunter.id,
      target: dryads.id,
      weapon: 'x',
      mode: 'shoot',
      attacks: 4,
      hits: 2,
      crits: 0,
      wounds: 1,
      unsaved: 1,
      mortal: 0,
      damage: 2,
      warded: 0,
      dice: { hit: [], wound: [], save: [], ward: [] },
    };
    EXT.afterAction!(ctxOf(s, [shot]), 0);
    expect(option(s, hunter, THE_FIRST_SHOTS_MINE_ID)).toMatchObject({ targets: [dryads.id] });
    const bow = weaponOf(scenario, raiders, 'Hunter Crossbow and Blood Vulture');
    const blast = weaponOf(scenario, grell, 'Blastbelch');
    const hit = (u: UnitState, w: typeof bow) =>
      weaponMods(scenario, s, s.units[u.id]!, s.units[dryads.id]!, w, 'shoot').hit;
    const raidersBefore = hit(raiders, bow);
    const grellBefore = hit(grell, blast);
    use(ctxOf(s), s.units[hunter.id]!, THE_FIRST_SHOTS_MINE_ID, s.units[dryads.id]!);
    expect(hit(raiders, bow)).toBe(raidersBefore + 1);
    expect(hit(grell, blast)).toBe(grellBefore);
    expect(option(s, s.units[hunter.id]!, THE_FIRST_SHOTS_MINE_ID)).toBeUndefined();
  });
});
