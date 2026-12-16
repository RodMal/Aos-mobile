import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../../data/catalog.js';
import {
  abilityShruggedOff,
  getAbility,
  hitOneRerollsOf,
  unitGrants,
} from '../../engine/abilities/effects.js';
import { endOfPhaseAbilities, startOfCombatAbilities } from '../../engine/anyPhase.js';
import { resolveAttacks, usedWeapon, weaponMods } from '../../engine/combat.js';
import { profileOf } from '../../engine/query.js';
import { editable, placeUnit } from '../../engine/test-helpers.js';
import type { ActiveEffect, GameEvent, GameState, UnitState } from '../../engine/types.js';
import { gutSetup } from './ogorMawtribesGutbusters.fixtures.js';
import {
  BEEN_THERE_ID,
  BULL_CHARGE_ID,
  DISPLAYS_OF_MIGHT_ID,
  FIRING_FROM_THE_BELLY_ID,
  GUTLESS_ID,
  NASTY_TRAPS_ID,
  OGOR_MAWTRIBES_EXTENSION as EXT,
  OBLITERATING_BLAST_ID,
  PERSONAL_ENFORCERS_ID,
  POWDER_GNOBLARS_ID,
  RAIN_OF_SCRAP_ID,
  TASTE_FOR_THE_ARCANE_ID,
  blastTargets,
  collateralTargets,
  powderGnoblars,
  rainTargets,
} from './ogorMawtribes.js';

const OM6C_IDS = [
  PERSONAL_ENFORCERS_ID,
  DISPLAYS_OF_MIGHT_ID,
  BEEN_THERE_ID,
  FIRING_FROM_THE_BELLY_ID,
  POWDER_GNOBLARS_ID,
  TASTE_FOR_THE_ARCANE_ID,
  NASTY_TRAPS_ID,
  GUTLESS_ID,
  OBLITERATING_BLAST_ID,
  RAIN_OF_SCRAP_ID,
];

const tags = (w: { abilities: readonly { t: string }[] }) => w.abilities.map((a) => a.t);

/** Mortal damage inflicted on `unit`: dealt, or waiting to be allocated (after reactions). */
function mortalOn(state: GameState, events: GameEvent[], unit: string): number {
  const dealt = events
    .filter((e) => e.t === 'damage' && e.unit === unit)
    .reduce((a, e) => a + (e.t === 'damage' ? e.amount : 0), 0);
  const pending = state.stack
    .flatMap((f) => (f.t === 'allocate' ? (f.pending ?? []) : []))
    .filter((p) => p.target === unit)
    .reduce((a, p) => a + p.amount, 0);
  return dealt + pending;
}

describe('Ogor Mawtribes OM6c abilities match the data', () => {
  it('registers each Gutbuster unit and war machine ability with its BSData id and name', () => {
    const faction = FACTIONS['ogor-mawtribes']!;
    const names = new Map<string, string>();
    for (const ws of faction.warscrolls) for (const a of ws.abilities) names.set(a.id, a.name);
    expect(OM6C_IDS).toHaveLength(10);
    for (const id of OM6C_IDS) {
      expect(getAbility(id)?.bsdata).toBe(true);
      expect(getAbility(id)?.name).toBe(names.get(id));
    }
  });

  it('reads the Gutbuster weapon abilities from the data', () => {
    const { scenario, fresh, named } = gutSetup();
    const s = fresh();
    const weapon = (unit: string, name: string) =>
      profileOf(scenario, named(s, unit)).weapons.find((w) => w.name.startsWith(name))!;
    expect(tags(weapon('Tyrant', "Tyrant's Meatcleavers"))).toContain('critMortal');
    expect(tags(weapon('Gnoblar Scraplauncher', 'Piles of Old Scrap'))).toContain('crit2Hits');
    expect(tags(weapon('Gnoblar Scraplauncher', "Rhinox's Sharp Horns"))).toContain('companion');
    expect(tags(weapon('Ironblaster', "Rhinox's Sharp Horns"))).toContain('companion');
    expect(tags(weapon('Firebelly', 'Fire Breath'))).toContain('shootInCombat');
    expect(tags(weapon('Maneaters', 'Pistols or Throwing Weapons'))).toContain('shootInCombat');
  });
});

describe('Ogor Mawtribes Gutbuster units and war machines (OM6c)', () => {
  it(`Personal Enforcers (${PERSONAL_ENFORCERS_ID}): Ward (5+) for the Ironguts and Infantry Heroes in their combat range`, () => {
    const { scenario, fresh, named, gapFor, only } = gutSetup();
    const s = fresh();
    const ironguts = named(s, 'Ironguts');
    const tyrant = named(s, 'Tyrant');
    const blaster = named(s, 'Ironblaster');
    only(s, [ironguts, tyrant, blaster]);
    placeUnit(scenario, s, ironguts.id, 30, 30);
    placeUnit(scenario, s, tyrant.id, 30 + gapFor(ironguts, tyrant), 30);
    placeUnit(scenario, s, blaster.id, 30 - gapFor(ironguts, blaster), 30);
    expect(unitGrants(scenario, s, ironguts).ward).toBe(5);
    expect(unitGrants(scenario, s, tyrant).ward).toBe(5);
    // Not an Infantry Hero.
    expect(unitGrants(scenario, s, blaster).ward).toBeUndefined();
    placeUnit(scenario, s, tyrant.id, 55, 50);
    expect(unitGrants(scenario, s, ironguts).ward).toBeUndefined();
    expect(unitGrants(scenario, s, tyrant).ward).toBeUndefined();
  });

  it(`Displays of Might (${DISPLAYS_OF_MIGHT_ID}) and Gutless (${GUTLESS_ID}): who may Bull Charge`, () => {
    const { scenario, engine, fresh, named, foe, gapFor, only, option } = gutSetup();
    const s = fresh();
    s.phase = 'charge';
    const ironguts = named(s, 'Ironguts');
    const maneaters = named(s, 'Maneaters');
    const gnoblars = named(s, 'Gnoblars');
    const dryads = foe(s, 'Dryads');
    const heralds = foe(s, "Kurnoth's Heralds");
    const durthu = foe(s, 'Spirit of Durthu');
    only(s, [ironguts, maneaters, gnoblars, dryads, heralds, durthu]);
    placeUnit(scenario, s, ironguts.id, 10, 10);
    placeUnit(scenario, s, dryads.id, 10, 10 + gapFor(ironguts, dryads));
    placeUnit(scenario, s, maneaters.id, 30, 10);
    placeUnit(scenario, s, heralds.id, 30, 10 + gapFor(maneaters, heralds));
    placeUnit(scenario, s, gnoblars.id, 50, 30);
    placeUnit(scenario, s, durthu.id, 50, 30 + gapFor(gnoblars, durthu));
    for (const u of [ironguts, maneaters, gnoblars]) s.units[u.id]!.charged = true;
    // Gutless: never.
    expect(option(s, gnoblars, BULL_CHARGE_ID)).toBeUndefined();
    expect(option(s, maneaters, BULL_CHARGE_ID)).toBeDefined();
    let r = editable(
      engine.apply(s, {
        t: 'ability',
        unit: maneaters.id,
        abilityId: BULL_CHARGE_ID,
        target: heralds.id,
      }).state,
    );
    r.stack = [];
    // The Ironguts can Bull Charge after another unit did.
    expect(option(r, r.units[maneaters.id]!, BULL_CHARGE_ID)).toBeUndefined();
    expect(option(r, r.units[ironguts.id]!, BULL_CHARGE_ID)).toMatchObject({
      targets: [dryads.id],
    });
    r = editable(
      engine.apply(r, {
        t: 'ability',
        unit: ironguts.id,
        abilityId: BULL_CHARGE_ID,
        target: dryads.id,
      }).state,
    );
    r.stack = [];
    expect(option(r, r.units[ironguts.id]!, BULL_CHARGE_ID)).toBeUndefined();
  });

  it(`Been There, Done That (${BEEN_THERE_ID}): on a 4+ the first enemy ability on the Maneaters each turn has no effect`, () => {
    const { fresh, ctxOf, named, foe } = gutSetup();
    let shrugged = false;
    let held = false;
    for (let seed = 1; seed < 60 && !(shrugged && held); seed++) {
      const s = fresh(seed);
      const maneaters = named(s, 'Maneaters');
      const treelord = foe(s, 'Treelord Ancient');
      const ctx = ctxOf(s);
      // A friendly ability: not used.
      expect(abilityShruggedOff(ctx, named(s, 'Butcher'), maneaters, 'x')).toBe(false);
      const first = abilityShruggedOff(ctx, treelord, maneaters, 'x');
      const roll = ctx.events.find((e) => e.t === 'roll');
      expect(roll && roll.t === 'roll' && roll.dice[0]! >= 4).toBe(first);
      if (first) shrugged = true;
      else held = true;
      // Once per turn (army).
      expect(abilityShruggedOff(ctx, treelord, maneaters, 'x')).toBe(false);
    }
    expect(shrugged && held).toBe(true);
  });

  it(`Firing from the Belly (${FIRING_FROM_THE_BELLY_ID}): +1 to hit for shooting attacks if the unit has not moved`, () => {
    const { scenario, engine, fresh, named, foe, option } = gutSetup();
    const s = fresh();
    s.phase = 'shooting';
    const lb = named(s, 'Leadbelchers');
    const dryads = foe(s, 'Dryads');
    const gun = profileOf(scenario, lb).weapons.find((w) => w.kind === 'ranged')!;
    expect(weaponMods(scenario, s, lb, dryads, gun, 'shoot').hit).toBe(0);
    const moved = editable(s);
    moved.units[lb.id]!.moved = 'normal';
    expect(option(moved, moved.units[lb.id]!, FIRING_FROM_THE_BELLY_ID)).toBeUndefined();
    expect(option(s, lb, FIRING_FROM_THE_BELLY_ID)).toBeDefined();
    const r = engine.apply(s, {
      t: 'ability',
      unit: lb.id,
      abilityId: FIRING_FROM_THE_BELLY_ID,
    }).state;
    expect(weaponMods(scenario, r, r.units[lb.id]!, dryads, gun, 'shoot').hit).toBe(1);
    // Once per turn (army).
    expect(option(r, r.units[lb.id]!, FIRING_FROM_THE_BELLY_ID)).toBeUndefined();
  });

  it(`Powder Gnoblars (${POWDER_GNOBLARS_ID}): re-roll a hit roll of 1 per token; a miss removes a token`, () => {
    const { scenario, fresh, ctxOf, named, foe, gapFor, only } = gutSetup();
    const s0 = fresh();
    s0.phase = 'shooting';
    const lb = named(s0, 'Leadbelchers');
    const dryads = foe(s0, 'Dryads');
    only(s0, [lb, dryads]);
    placeUnit(scenario, s0, lb.id, 30, 20);
    placeUnit(scenario, s0, dryads.id, 30, 20 + gapFor(lb, dryads) + 5);
    expect(powderGnoblars(scenario, s0, lb)).toBe(2);
    expect(hitOneRerollsOf(scenario, s0, lb)).toBe(2);
    const gun = profileOf(scenario, lb).weapons.find((w) => w.kind === 'ranged')!;
    for (let rng = 1; rng < 300; rng++) {
      const s = editable({ ...s0, rng });
      const events: GameEvent[] = [];
      resolveAttacks(ctxOf(s, events), {
        t: 'resolve',
        unit: lb.id,
        mode: 'shoot',
        allocations: [{ weaponId: gun.id, target: dryads.id }],
        allOutAttack: false,
        defended: [],
      });
      const removed = events.find(
        (e) =>
          e.t === 'note' && e.text.startsWith('Powder Gnoblars: ') && e.text.includes('removed'),
      );
      if (!removed || removed.t !== 'note') continue;
      const lost = Number(removed.text.match(/: (\d) of/)![1]);
      expect(lost).toBeGreaterThan(0);
      expect(powderGnoblars(scenario, s, s.units[lb.id]!)).toBe(2 - lost);
      expect(hitOneRerollsOf(scenario, s, s.units[lb.id]!)).toBe(2 - lost);
      return;
    }
    throw new Error('no missed re-roll');
  });

  it(`A Taste for the Arcane (${TASTE_FOR_THE_ARCANE_ID}): on a 3+ near a Wizard or Priest, melee weapons gain Crit (2 Hits)`, () => {
    const { scenario, fresh, ctxOf, named, foe, only } = gutSetup();
    const s0 = fresh();
    s0.phase = 'combat';
    const cleavers = named(s0, 'Cleavers');
    const treelord = foe(s0, 'Treelord Ancient');
    only(s0, [cleavers, treelord]);
    placeUnit(scenario, s0, cleavers.id, 30, 30);
    placeUnit(scenario, s0, treelord.id, 55, 50);
    expect(
      startOfCombatAbilities(scenario, s0, 0).some((o) => o.abilityId === TASTE_FOR_THE_ARCANE_ID),
    ).toBe(false);
    placeUnit(scenario, s0, treelord.id, 38, 30);
    expect(startOfCombatAbilities(scenario, s0, 0)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ abilityId: TASTE_FOR_THE_ARCANE_ID, unit: cleavers.id }),
      ]),
    );
    const tools = profileOf(scenario, cleavers).weapons[0]!;
    for (let rng = 1; rng < 60; rng++) {
      const s = editable({ ...s0, rng });
      const ctx = ctxOf(s);
      EXT.useAbility!(ctx, { t: 'ability', unit: cleavers.id, abilityId: TASTE_FOR_THE_ARCANE_ID });
      const roll = ctx.events.find((e) => e.t === 'roll');
      if (!roll || roll.t !== 'roll' || roll.dice[0]! < 3) continue;
      expect(tags(usedWeapon(scenario, s, s.units[cleavers.id]!, tools))).toContain('crit2Hits');
      // Weapons that already have Crit (2 Hits) get Crit (Mortal) instead.
      const eff = s.effects!.find((e) => e.name === 'A Taste for the Arcane') as ActiveEffect;
      const twoHits = { ...tools, abilities: [{ t: 'crit2Hits' as const }] };
      const upgraded = getAbility(eff.id)!.effectWeaponFor!(
        eff,
        s.units[cleavers.id]!,
        twoHits,
        scenario,
        s,
      );
      expect(tags(upgraded)).toEqual(['critMortal']);
      // Once per phase.
      expect(
        startOfCombatAbilities(scenario, s, 0).some((o) => o.abilityId === TASTE_FOR_THE_ARCANE_ID),
      ).toBe(false);
      return;
    }
    throw new Error('no 3+');
  });

  it(`Nasty Traps and Tricks (${NASTY_TRAPS_ID}): D3 mortal damage on a 2+ to an enemy that charged into the Gnoblars`, () => {
    const { scenario, engine, fresh, named, foe, gapFor, only, option } = gutSetup();
    const s0 = fresh();
    s0.phase = 'charge';
    const gnoblars = named(s0, 'Gnoblars');
    const heralds = foe(s0, "Kurnoth's Heralds");
    only(s0, [gnoblars, heralds]);
    placeUnit(scenario, s0, gnoblars.id, 30, 30);
    placeUnit(scenario, s0, heralds.id, 30, 30 + gapFor(gnoblars, heralds));
    expect(option(s0, gnoblars, NASTY_TRAPS_ID)).toBeUndefined();
    s0.units[heralds.id]!.charged = true;
    expect(option(s0, gnoblars, NASTY_TRAPS_ID)).toMatchObject({ targets: [heralds.id] });
    // In the opponent's charge phase too, once they have finished it.
    const theirs = editable(s0);
    theirs.active = 1;
    expect(endOfPhaseAbilities(scenario, theirs, 0)).toEqual([
      expect.objectContaining({ abilityId: NASTY_TRAPS_ID, unit: gnoblars.id }),
    ]);
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 60 && seen.size < 2; rng++) {
      const r = engine.apply(editable({ ...s0, rng }), {
        t: 'ability',
        unit: gnoblars.id,
        abilityId: NASTY_TRAPS_ID,
        target: heralds.id,
      });
      const roll = r.events.find((e) => e.t === 'roll');
      const d3 = roll && roll.t === 'roll' ? roll.dice[0]! : 0;
      const dealt = mortalOn(r.state, r.events, heralds.id);
      expect(dealt).toBe(d3 >= 2 ? d3 : 0);
      seen.add(d3 >= 2);
      expect(option(r.state, r.state.units[gnoblars.id]!, NASTY_TRAPS_ID)).toBeUndefined();
    }
    expect(seen.size).toBe(2);
  });

  it(`Obliterating Blast (${OBLITERATING_BLAST_ID}): mortal damage equal to the roll, D3 on each unit the line crosses`, () => {
    const { scenario, engine, fresh, named, foe, only, option } = gutSetup();
    const s0 = fresh();
    s0.phase = 'shooting';
    const blaster = named(s0, 'Ironblaster');
    const gnoblars = named(s0, 'Gnoblars');
    const treelord = foe(s0, 'Treelord Ancient');
    only(s0, [blaster, gnoblars, treelord]);
    placeUnit(scenario, s0, blaster.id, 30, 10);
    placeUnit(scenario, s0, gnoblars.id, 30, 17);
    placeUnit(scenario, s0, treelord.id, 30, 24);
    expect(blastTargets(scenario, s0, blaster).map((u) => u.id)).toEqual([treelord.id]);
    expect(collateralTargets(scenario, s0, blaster, treelord).map((u) => u.id)).toEqual([
      gnoblars.id,
    ]);
    const ran = editable(s0);
    ran.units[blaster.id]!.moved = 'run';
    expect(option(ran, ran.units[blaster.id]!, OBLITERATING_BLAST_ID)).toBeUndefined();
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 60 && seen.size < 2; rng++) {
      const r = engine.apply(editable({ ...s0, rng }), {
        t: 'ability',
        unit: blaster.id,
        abilityId: OBLITERATING_BLAST_ID,
        target: treelord.id,
      });
      const die = r.events.find((e) => e.t === 'roll');
      const roll = die && die.t === 'roll' ? die.dice[0]! : 0;
      const dealt = (u: UnitState) => mortalOn(r.state, r.events, u.id);
      if (roll >= 3) {
        expect(dealt(treelord)).toBe(roll);
        expect(dealt(gnoblars)).toBeGreaterThanOrEqual(1);
        expect(dealt(gnoblars)).toBeLessThanOrEqual(3);
      } else {
        expect(dealt(treelord) + dealt(gnoblars)).toBe(0);
      }
      seen.add(roll >= 3);
      // The Ironblaster's Shoot ability: it does not also shoot.
      expect(r.state.units[blaster.id]!.shot).toBe(true);
    }
    expect(seen.size).toBe(2);
  });

  it(`Rain of Scrap (${RAIN_OF_SCRAP_ID}): -X" Move for a unit the Scraplauncher damaged, no Run or Retreat on a 3+`, () => {
    const { scenario, engine, fresh, ctxOf, named, foe, only, option } = gutSetup();
    const s0 = fresh();
    s0.phase = 'shooting';
    const scrap = named(s0, 'Gnoblar Scraplauncher');
    const heralds = foe(s0, "Kurnoth's Heralds");
    only(s0, [scrap, heralds]);
    expect(option(s0, scrap, RAIN_OF_SCRAP_ID)).toBeUndefined();
    const ctx = ctxOf(s0, [
      {
        t: 'attacks',
        attacker: scrap.id,
        target: heralds.id,
        weapon: 'Piles of Old Scrap',
        mode: 'shoot',
        attacks: 6,
        hits: 3,
        crits: 0,
        wounds: 2,
        unsaved: 2,
        mortal: 0,
        damage: 3,
        warded: 0,
        dice: { hit: [], wound: [], save: [], ward: [] },
      } as GameEvent,
    ]);
    EXT.afterAction!(ctx, 0);
    expect(rainTargets(s0, scrap).map((u) => u.id)).toEqual([heralds.id]);
    expect(option(s0, scrap, RAIN_OF_SCRAP_ID)).toMatchObject({ targets: [heralds.id] });
    const seen = new Set<boolean>();
    for (let rng = 1; rng < 60 && seen.size < 2; rng++) {
      const r = engine.apply(editable({ ...s0, rng }), {
        t: 'ability',
        unit: scrap.id,
        abilityId: RAIN_OF_SCRAP_ID,
        target: heralds.id,
      });
      const g = unitGrants(scenario, r.state, r.state.units[heralds.id]!);
      expect(g.moveBonus).toBe(-3);
      const die = r.events.find((e) => e.t === 'roll');
      const pinned = !!die && die.t === 'roll' && die.dice[0]! >= 3;
      expect(!!g.cannotRun && !!g.cannotRetreat).toBe(pinned);
      seen.add(pinned);
    }
    expect(seen.size).toBe(2);
  });
});
