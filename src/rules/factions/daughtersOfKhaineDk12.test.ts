import { describe, expect, it } from 'vitest';
import { SERAPHON_SUNCLAW_STARHOST, type ArmyList } from '../../data/lists.js';
import { DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD } from '../../data/lists.js';
import { getAbility, slainRetaliationDice, unitGrants } from '../../engine/abilities/effects.js';
import { resolveAttacks } from '../../engine/combat.js';
import { rollChargeDice } from '../../engine/commands.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { profileOf } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { GameEvent } from '../../engine/types.js';
import {
  ARCANE_RESONANCE_ID,
  DAUGHTERS_OF_KHAINE_EXTENSION as EXT,
  DANCE_OF_DEATH_ID,
  DOK_PACK_ID,
  EXSANGUINATING_GLARE_ID,
  FRENZIED_FERVOUR_ID,
  HEARTSEEKERS_ID,
  IRONSCALES_FURY_ID,
  OUTMANOEUVRE_ID,
} from './daughtersOfKhaine.js';

/** The Coven of Blood list with the six DK12 warscrolls added. */
const LIST: ArmyList = {
  ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD,
  id: 'dok-dk12',
  units: [
    ...DAUGHTERS_OF_KHAINE_COVEN_OF_BLOOD.units,
    { name: 'Sisters of Slaughter', regiment: 1 },
    { name: 'Witch Aelves', regiment: 1 },
    { name: 'Melusai Ironscale', regiment: 1 },
    { name: 'Doomfire Warlocks', regiment: 2 },
    { name: 'Blood Stalkers', regiment: 2 },
    { name: 'Bloodwrack Medusa', regiment: 2 },
  ],
};

function setup() {
  const scenario = createScenario([LIST, SERAPHON_SUNCLAW_STARHOST]);
  const engine = createEngine(scenario);
  const fresh = (seed = 1): GameState => {
    const s = editable(startGame(engine, seed));
    Object.assign(s.players[0].ext![DOK_PACK_ID]!, { anointed: [], blessings: [], loyal: [] });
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
    Object.values(s.units).find((u) => u.name === name)!;
  /** `a` at (20, 22) and `b` just in combat with it, on its right. */
  const engage = (s: GameState, a: string, b: string) => {
    placeUnit(scenario, s, a, 20, 22);
    const edge = Math.max(...s.units[a]!.models.map((m) => m.x));
    placeUnit(scenario, s, b, edge + 2, 22);
  };
  return { scenario, engine, fresh, ctxOf, named, engage };
}

describe('The other matched-play Daughters of Khaine warscrolls (DK12)', () => {
  it(`Dance of Death (${DANCE_OF_DEATH_ID}): -1 to hit and wound for a charging enemy in combat with the Sisters of Slaughter`, () => {
    const { fresh, ctxOf, named, scenario, engage } = setup();
    const s = fresh();
    const sisters = named(s, 'Sisters of Slaughter');
    const krox = named(s, 'Kroxigor');
    keepOnly(s, [sisters.id, krox.id]);
    engage(s, sisters.id, krox.id);
    s.phase = 'combat';
    expect(EXT.startOfCombatOptions!(scenario, s, 0)).toEqual([]);
    krox.charged = true;
    const option = EXT.startOfCombatOptions!(scenario, s, 0).find(
      (o) => o.ability === 'pack' && o.abilityId === DANCE_OF_DEATH_ID,
    );
    expect(option?.targets).toEqual([krox.id]);
    const ctx = ctxOf(s);
    EXT.useAbility!(ctx, {
      t: 'ability',
      unit: sisters.id,
      abilityId: DANCE_OF_DEATH_ID,
      target: krox.id,
    });
    const eff = s.effects!.find((e) => e.id === DANCE_OF_DEATH_ID)!;
    expect(eff.targetUnit).toBe(krox.id);
    const mods = getAbility(DANCE_OF_DEATH_ID)!.effectModifiers!(
      eff,
      { mode: 'fight', attacker: krox, target: sisters } as never,
      scenario,
      s,
    );
    expect(mods.map((m) => [m.stat, m.value])).toEqual([
      ['hit', -1],
      ['wound', -1],
    ]);
    expect(EXT.startOfCombatOptions!(scenario, s, 0)).toEqual([]);
  });

  it(`Outmanoeuvre (${OUTMANOEUVRE_ID}), Frenzied Fervour (${FRENZIED_FERVOUR_ID}) and Arcane Resonance (${ARCANE_RESONANCE_ID})`, () => {
    const { fresh, named, scenario } = setup();
    const s = fresh();
    expect(unitGrants(scenario, s, named(s, 'Doomfire Warlocks')).redeployMinimum).toBe(4);
    const medusa = unitGrants(scenario, s, named(s, 'Bloodwrack Medusa'));
    expect([medusa.summonCastingBonus, medusa.banishBonus]).toEqual([1, 1]);
    const witches = named(s, 'Witch Aelves');
    const weapon = profileOf(scenario, witches).weapons.find((w) => w.kind === 'melee')!;
    const fervour = getAbility(FRENZIED_FERVOUR_ID)!.weaponFor!;
    expect(fervour(witches, weapon, scenario, s).rend).toBe(weapon.rend);
    witches.charged = true;
    expect(fervour(witches, weapon, scenario, s).rend).toBe(weapon.rend + 1);
  });

  it(`Exsanguinating Glare (${EXSANGUINATING_GLARE_ID}): D3 mortal damage on a 2+, then the target's Health if a model was slain`, () => {
    const { fresh, ctxOf, named, scenario } = setup();
    const s0 = fresh();
    const medusa = named(s0, 'Bloodwrack Medusa');
    const saurus = named(s0, 'Saurus Warriors');
    keepOnly(s0, [medusa.id, saurus.id]);
    placeUnit(scenario, s0, medusa.id, 20, 22);
    placeUnit(scenario, s0, saurus.id, 28, 22);
    Object.assign(s0, { phase: 'shooting', active: 0 });
    const options = EXT.unitOptions!(scenario, s0, medusa, {
      kind: 'main',
      player: 0,
      phase: 'shooting',
    });
    expect(options.some((o) => o.t === 'ability' && o.abilityId === EXSANGUINATING_GLARE_ID)).toBe(
      true,
    );
    let seen = 0;
    for (let rng = 1; rng < 100 && seen !== 3; rng++) {
      const s = editable({ ...s0, rng });
      const events: GameEvent[] = [];
      EXT.useAbility!(ctxOf(s, events), {
        t: 'ability',
        unit: medusa.id,
        abilityId: EXSANGUINATING_GLARE_ID,
        target: saurus.id,
      });
      const roll = events.find((e) => e.t === 'roll' && e.label === 'Exsanguinating Glare');
      const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
      const hits = events.filter((e) => e.t === 'damage' && e.source === 'Exsanguinating Glare');
      if (die === 1) {
        expect(hits).toEqual([]);
        seen |= 1;
      } else {
        expect(hits[0]).toMatchObject({ amount: die });
        if (hits[0]?.t === 'damage' && hits[0].slain > 0) {
          expect(hits).toHaveLength(2);
          seen |= 2;
        }
      }
    }
    expect(seen).toBe(3);
  });

  it(`Ironscale's Fury (${IRONSCALES_FURY_ID}): 2 dice per Blood Sister slain by a combat attack, 1 mortal damage each 5+`, () => {
    const { fresh, ctxOf, named, scenario, engage } = setup();
    const s0 = fresh();
    const sisters = named(s0, 'Blood Sisters');
    const ironscale = named(s0, 'Melusai Ironscale');
    const krox = named(s0, 'Kroxigor');
    keepOnly(s0, [sisters.id, ironscale.id, krox.id]);
    engage(s0, sisters.id, krox.id);
    placeUnit(scenario, s0, ironscale.id, 20, 26);
    s0.phase = 'combat';
    const option = EXT.startOfCombatOptions!(scenario, s0, 0).find(
      (o) => o.ability === 'pack' && o.abilityId === IRONSCALES_FURY_ID,
    );
    expect(option).toBeDefined();
    EXT.useAbility!(ctxOf(s0), { t: 'ability', unit: ironscale.id, abilityId: IRONSCALES_FURY_ID });
    expect(slainRetaliationDice(scenario, s0, sisters)).toEqual([
      { dice: 2, source: "Ironscale's Fury" },
    ]);
    const weapon = profileOf(scenario, krox).weapons.find((w) => w.kind === 'melee')!;
    for (let rng = 1; rng < 200; rng++) {
      const s = editable({ ...s0, rng });
      s.stack = [];
      const events: GameEvent[] = [];
      resolveAttacks(ctxOf(s, events), {
        t: 'resolve',
        unit: krox.id,
        mode: 'fight',
        allocations: [{ weaponId: weapon.id, target: sisters.id }],
        allOutAttack: false,
        defended: [],
      });
      const hit = events.find((e) => e.t === 'damage' && e.unit === sisters.id);
      if (hit?.t !== 'damage' || hit.slain === 0) continue;
      const roll = events.find((e) => e.t === 'roll' && e.label === "Ironscale's Fury");
      expect(roll?.t === 'roll' ? roll.dice.length : 0).toBe(hit.slain * 2);
      return;
    }
    throw new Error('no Blood Sister slain');
  });

  it(`Heartseekers (${HEARTSEEKERS_ID}): after shooting one unit, on a 3+ its charge rolls use 1 die`, () => {
    const { fresh, ctxOf, named, scenario } = setup();
    const s0 = fresh();
    const stalkers = named(s0, 'Blood Stalkers');
    const krox = named(s0, 'Kroxigor');
    keepOnly(s0, [stalkers.id, krox.id]);
    placeUnit(scenario, s0, stalkers.id, 20, 22);
    placeUnit(scenario, s0, krox.id, 34, 22);
    const shot = {
      t: 'attacks',
      attacker: stalkers.id,
      target: krox.id,
      mode: 'shoot',
    } as GameEvent;
    for (let rng = 1; rng < 50; rng++) {
      const s = editable({ ...s0, rng });
      const events: GameEvent[] = [shot];
      EXT.afterAction!(ctxOf(s, events), 0);
      const roll = events.find((e) => e.t === 'roll' && e.label === 'Heartseekers');
      expect(roll).toBeDefined();
      const die = roll?.t === 'roll' ? roll.dice[0]! : 0;
      const k = s.units[krox.id]!;
      expect(unitGrants(scenario, s, k).chargeDiceFewer ?? 0).toBe(die >= 3 ? 1 : 0);
      if (die < 3) continue;
      const charge = rollChargeDice(ctxOf(s), k);
      expect(charge.oneDie).toBe(true);
      expect(charge.dice[1]).toBe(0);
      // Once per turn (army): no second roll.
      const again: GameEvent[] = [shot];
      EXT.afterAction!(ctxOf(s, again), 0);
      expect(again.some((e) => e.t === 'roll')).toBe(false);
      return;
    }
    throw new Error('no Heartseekers roll of 3+');
  });
});
