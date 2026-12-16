/**
 * D1f: the 2026 Seraphon spells and prayers, from data/lores.json; readings from I291. The
 * owner's Raptadon Hunters list has no Wizard, so its two Priests (Tetaxi and the Starseer)
 * chant the Prayers to the Old Ones.
 */
import { describe, expect, it } from 'vitest';
import {
  SERAPHON_RAPTADON_HUNTERS,
  SERAPHON_SUNCLAW_KROAK,
  SYLVANETH_LORDS_OF_THE_CLAN,
} from '../../data/lists.js';
import { chooseAction } from '../../ai/baseline.js';
import { abilityWeapon, getAbility, weaponAgainst } from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { gapToEnemies, profileOf, unitFootprints, unitWhollyWithin } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { attackModifiers, sumModifiers } from '../core/modifiers.js';
import {
  applyUntil,
  editable,
  keepOnly,
  placeUnit,
  startGame,
  weapon,
} from '../../engine/test-helpers.js';
import type { GameEvent, UnitId, UnitState } from '../../engine/types.js';
import { STONE_OF_TEHEMUNDI_ID } from './seraphonExtension.js';
import {
  BITE_OF_CHOTEC_ID,
  CELESTIAL_REINFORCEMENTS_ID,
  COMETS_CALL_ID,
  EMPOWER_CELESTITE_ID,
  huanchiStartOfPhase,
  SPEED_OF_HUANCHI_ID,
  TEACHINGS_OF_TEPOK_ID,
} from './seraphonLores.js';

const scenario = createScenario([SERAPHON_RAPTADON_HUNTERS, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

const TETAXI = '0:0';
const BASTILADON = '0:1';
const STEG_A = '0:2';
const STEG_B = '0:3';
const CHIEF = '0:9';
const DRYADS = '1:6';
const HORNS = "Stegadon's Horns and Feet";

function arena(at: Record<string, [number, number]>, phase: GameState['phase']): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, Object.keys(at));
  for (const [id, [x, y]] of Object.entries(at)) placeUnit(scenario, s, id, x, y);
  s.active = 0;
  s.phase = phase;
  s.stack = [];
  s.round = 2;
  return s;
}

const abilityOption = (s: GameState, id: UnitId, abilityId: string) => {
  const o = engine.unitOptions(s, id).find((x) => x.t === 'ability' && x.abilityId === abilityId);
  return o?.t === 'ability' ? o : undefined;
};
const ctxOf = (s: GameState, seed: number): Ctx => ({
  scenario,
  s,
  events: [],
  rng: new RngCursor(seed),
});
const meleeOf = (s: GameState, unit: UnitState, name: string) =>
  abilityWeapon(
    scenario,
    s,
    unit,
    profileOf(scenario, unit).weapons.find((w) => w.name === name)!,
  );
const hasCrit2 = (s: GameState, id: UnitId, name: string) =>
  meleeOf(s, s.units[id]!, name).abilities.some((a) => a.t === 'crit2Hits');

describe('Bite of Chotec (8fd4-abe8-9d27-7a89; I291)', () => {
  // Tetaxi with two Stegadons and the Chief near him, the Bastiladon far off.
  const field = () =>
    arena(
      {
        [TETAXI]: [30, 20],
        [STEG_A]: [30, 28],
        [STEG_B]: [22, 20],
        [CHIEF]: [38, 20],
        [BASTILADON]: [30, 50],
        [DRYADS]: [30, 40],
      },
      'hero',
    );
  const prayer = getAbility(BITE_OF_CHOTEC_ID)!;
  const chant = (s: GameState, roll: number, second?: UnitId) =>
    prayer.resolve!({
      ctx: ctxOf(s, 1),
      unit: s.units[TETAXI]!,
      target: s.units[STEG_A]!,
      ...(second ? { secondTarget: s.units[second]! } : {}),
      roll,
    });

  it('is a prayer of Tetaxi, chanting value 4, Unlimited, at a friendly Seraphon unit wholly within 12"', () => {
    const o = abilityOption(field(), TETAXI, BITE_OF_CHOTEC_ID);
    expect(o).toMatchObject({ kind: 'prayer' });
    expect(o?.targets).toEqual(expect.arrayContaining([STEG_A, STEG_B, CHIEF]));
    expect(o?.targets).not.toContain(BASTILADON);
    expect(o?.targets).not.toContain(DRYADS);
    expect(prayer).toMatchObject({ chantingValue: 4, highChantThreshold: 8, unlimited: true });
  });

  it('gives the target’s melee weapons Crit (2 Hits), Companion weapons included, until its next turn', () => {
    const s = field();
    expect(hasCrit2(s, STEG_A, HORNS)).toBe(false);
    chant(s, 5, STEG_B);
    expect((s.effects ?? []).filter((e) => e.id === BITE_OF_CHOTEC_ID)).toMatchObject([
      { targetUnit: STEG_A, expires: 'startOfNextTurn' },
    ]);
    expect(hasCrit2(s, STEG_A, HORNS)).toBe(true);
    expect(hasCrit2(s, STEG_B, HORNS)).toBe(false);
    const javelins = profileOf(scenario, s.units[STEG_A]!).weapons.find((w) => w.kind !== 'melee')!;
    expect(
      abilityWeapon(scenario, s, s.units[STEG_A]!, javelins).abilities.some(
        (a) => a.t === 'crit2Hits',
      ),
    ).toBe(false);
  });

  it('takes a second target on a chanting roll of 8 or more', () => {
    const s = field();
    chant(s, 8, STEG_B);
    expect(hasCrit2(s, STEG_A, HORNS)).toBe(true);
    expect(hasCrit2(s, STEG_B, HORNS)).toBe(true);
  });

  it('adds Crit (2 Hits) beside a weapon’s own Crit ability', () => {
    const s = field();
    prayer.resolve!({ ctx: ctxOf(s, 1), unit: s.units[TETAXI]!, target: s.units[CHIEF]!, roll: 4 });
    const spear = meleeOf(s, s.units[CHIEF]!, "Chief's Warspear");
    expect(spear.abilities.map((a) => a.t)).toEqual(
      expect.arrayContaining(['critAutoWound', 'crit2Hits']),
    );
  });

  it('the computer chants it once Tetaxi has chanted the Stone of Tehemundi', () => {
    const s = field();
    s.units[TETAXI]!.abilitiesUsed = [STONE_OF_TEHEMUNDI_ID];
    s.units[TETAXI]!.castsUsed = 1;
    const act = chooseAction(engine, s);
    expect(act).toMatchObject({ t: 'ability', unit: TETAXI, abilityId: BITE_OF_CHOTEC_ID });
  });
});

describe('Teachings of Tepok (f90e-d966-2a14-1a2a; I292)', () => {
  // A Stegadon on the centre objective (30,22), Tetaxi beside it, the Dryads in combat with it.
  const CENTRE = 'scions-of-the-comet';
  const field = (held: 0 | 1 | null = 0) => {
    const s = arena({ [TETAXI]: [22, 22], [STEG_A]: [30, 22], [DRYADS]: [30, 28] }, 'hero');
    for (const o of s.objectives) o.controller = o.id === CENTRE ? held : null;
    return s;
  };
  const prayer = getAbility(TEACHINGS_OF_TEPOK_ID)!;
  const chant = (s: GameState, roll: number) =>
    prayer.resolve!({
      ctx: ctxOf(s, 1),
      unit: s.units[TETAXI]!,
      target: s.units[STEG_A]!,
      roll,
    });
  const charging = weapon({
    abilities: [{ t: 'chargeDamage', value: 1 }, { t: 'crit2Hits' }, { t: 'companion' }],
  });
  const against = (s: GameState, w = charging) =>
    weaponAgainst(scenario, s, {
      attacker: s.units[DRYADS]!,
      target: s.units[STEG_A]!,
      weapon: w,
      mode: 'fight',
    }).abilities.map((a) => a.t);

  it('is a prayer, chanting value 3, at a friendly Seraphon unit wholly within 12"', () => {
    const o = abilityOption(field(), TETAXI, TEACHINGS_OF_TEPOK_ID);
    expect(o).toMatchObject({ kind: 'prayer' });
    expect(o?.targets).toContain(STEG_A);
    expect(prayer).toMatchObject({ chantingValue: 3 });
    expect(prayer.unlimited).toBeFalsy();
  });

  it('on the objective its player holds, attacks at the target lose Charge (+1 Damage) this turn', () => {
    const s = field();
    chant(s, 4);
    expect((s.effects ?? []).find((e) => e.id === TEACHINGS_OF_TEPOK_ID)).toMatchObject({
      targetUnit: STEG_A,
      expires: 'turn',
    });
    expect(against(s)).toEqual(['crit2Hits', 'companion']);
  });

  it('on 7+ they lose every weapon ability but Companion', () => {
    const s = field();
    chant(s, 7);
    expect(against(s)).toEqual(['companion']);
  });

  it('does nothing off the objective, or on one the enemy holds', () => {
    const lost = field(1);
    chant(lost, 7);
    expect(against(lost)).toEqual(['chargeDamage', 'crit2Hits', 'companion']);
    const off = field();
    placeUnit(scenario, off, STEG_A, 30, 14);
    chant(off, 7);
    expect(against(off)).toEqual(['chargeDamage', 'crit2Hits', 'companion']);
  });

  it('the computer chants it only on a unit holding an objective', () => {
    // The Dryads far off, so the Stegadon has nothing of its own to do first.
    const s = field();
    placeUnit(scenario, s, DRYADS, 8, 50);
    s.units[TETAXI]!.abilitiesUsed = [STONE_OF_TEHEMUNDI_ID, BITE_OF_CHOTEC_ID];
    s.units[TETAXI]!.castsUsed = 1;
    expect(chooseAction(engine, s)).toMatchObject({
      t: 'ability',
      unit: TETAXI,
      abilityId: TEACHINGS_OF_TEPOK_ID,
      target: STEG_A,
    });
    const lost = field(1);
    placeUnit(scenario, lost, DRYADS, 8, 50);
    lost.units[TETAXI]!.abilitiesUsed = [STONE_OF_TEHEMUNDI_ID, BITE_OF_CHOTEC_ID];
    lost.units[TETAXI]!.castsUsed = 1;
    expect(chooseAction(engine, lost)).not.toMatchObject({ abilityId: TEACHINGS_OF_TEPOK_ID });
  });
});

describe('Speed of Huanchi (4d0b-0923-3fed-981d; I293)', () => {
  // Tetaxi with two Stegadons in his own deployment, the Dryads far off; Belthanos in combat
  // with the second Stegadon when asked for.
  const BELTHANOS = '1:1';
  const field = (engaged = false) => {
    const at: Record<string, [number, number]> = {
      [TETAXI]: [30, 4],
      [STEG_A]: [24, 6],
      [STEG_B]: [36, 6],
      [DRYADS]: [30, 58],
    };
    if (engaged) at[BELTHANOS] = [36, 12];
    return arena(at, 'hero');
  };
  const prayer = getAbility(SPEED_OF_HUANCHI_ID)!;
  const chant = (s: GameState, roll: number) =>
    prayer.resolve!({ ctx: ctxOf(s, 1), unit: s.units[TETAXI]!, target: s.units[STEG_A]!, roll });

  it('is a prayer, chanting value 4, at a friendly Skink unit wholly within 12" that is not in combat', () => {
    const o = abilityOption(field(true), TETAXI, SPEED_OF_HUANCHI_ID);
    expect(o).toMatchObject({ kind: 'prayer' });
    expect(o?.targets).toContain(STEG_A);
    expect(o?.targets).not.toContain(STEG_B);
    expect(prayer).toMatchObject({ chantingValue: 4 });
    const fresh = field();
    fresh.units[STEG_A]!.setUpThisTurn = true;
    expect(abilityOption(fresh, TETAXI, SPEED_OF_HUANCHI_ID)?.targets).not.toContain(STEG_A);
  });

  it('moves the target 5", or 8" on 7+, never into combat, without using its own move', () => {
    const s = field();
    chant(s, 6);
    expect(s.stack.at(-1)).toMatchObject({
      t: 'place',
      unit: STEG_A,
      reason: 'normal',
      allowance: 5,
      neverInCombat: true,
      extraMove: true,
    });
    const far = field();
    chant(far, 7);
    expect(far.stack.at(-1)).toMatchObject({ t: 'place', allowance: 8 });
    expect(far.units[STEG_A]!.moved).toBeNull();
  });

  it('counts as having run from the start of the shooting phase, unless it retreated', () => {
    const s = field();
    chant(s, 6);
    s.stack = [];
    s.units[STEG_B]!.moved = 'retreat';
    s.effects!.push({ ...s.effects!.at(-1)!, targetUnit: STEG_B });
    huanchiStartOfPhase(ctxOf(s, 1), 0);
    expect(s.units[STEG_A]!.moved).toBeNull();
    s.phase = 'shooting';
    huanchiStartOfPhase(ctxOf(s, 1), 0);
    expect(s.units[STEG_A]!.moved).toBe('run');
    expect(s.units[STEG_B]!.moved).toBe('retreat');
  });

  it('the computer chants it only on a unit too far off to shoot or charge anyway', () => {
    const s = field();
    s.units[TETAXI]!.abilitiesUsed = [STONE_OF_TEHEMUNDI_ID, BITE_OF_CHOTEC_ID];
    s.units[TETAXI]!.castsUsed = 1;
    expect(chooseAction(engine, s)).toMatchObject({
      t: 'ability',
      unit: TETAXI,
      abilityId: SPEED_OF_HUANCHI_ID,
    });
    const near = field();
    placeUnit(scenario, near, DRYADS, 30, 30);
    near.units[TETAXI]!.abilitiesUsed = [STONE_OF_TEHEMUNDI_ID, BITE_OF_CHOTEC_ID];
    near.units[TETAXI]!.castsUsed = 1;
    expect(chooseAction(engine, near)).not.toMatchObject({ abilityId: SPEED_OF_HUANCHI_ID });
  });
});

// Lord Kroak casts the Lore of Celestial Manipulation; the Kroxigor, the Scar-Veteran on
// Carnosaur and the Saurus Warriors are Saurus or Kroxigor, the Hunters of Huanchi are Skinks.
// No manifestation lore, so Kroak's choice is among the Celestial Manipulation spells.
const kScenario = createScenario([
  { ...SERAPHON_SUNCLAW_KROAK, manifestationLore: undefined },
  SYLVANETH_LORDS_OF_THE_CLAN,
]);
const kEngine = createEngine(kScenario);
const KROAK = '0:0';
const HUNTERS = '0:1';
const KROXIGOR = '0:3';
const CARNOSAUR = '0:4';
const WARRIORS = '0:5';
const BELTHANOS = '1:1';

/** A hero phase of Kroak's army, round 2, with only the units in `at`, placed there. */
function kField(at: Record<string, [number, number]>): GameState {
  const s = editable(startGame(kEngine, 1));
  keepOnly(s, Object.keys(at));
  for (const [id, [x, y]] of Object.entries(at)) placeUnit(kScenario, s, id, x, y);
  s.active = 0;
  s.phase = 'hero';
  s.stack = [];
  s.round = 2;
  return s;
}

describe('Empower Celestite (e0c2-6f59-3b19-9e51; I294)', () => {
  const field = (): GameState =>
    kField({
      [KROAK]: [30, 20],
      [HUNTERS]: [22, 20],
      [KROXIGOR]: [30, 27],
      [CARNOSAUR]: [38, 20],
      [WARRIORS]: [30, 50],
      [DRYADS]: [30, 31],
    });
  const spell = getAbility(EMPOWER_CELESTITE_ID)!;
  const cast = (s: GameState, target: UnitId) =>
    spell.resolve!({
      ctx: { scenario: kScenario, s, events: [], rng: new RngCursor(1) },
      unit: s.units[KROAK]!,
      target: s.units[target]!,
      roll: 7,
    });
  const meleeMods = (s: GameState, id: UnitId, name: string) => {
    const unit = s.units[id]!;
    const w = profileOf(kScenario, unit).weapons.find((x) => x.name === name)!;
    return sumModifiers(
      attackModifiers(kScenario, s, {
        attacker: unit,
        target: s.units[DRYADS]!,
        weapon: w,
        mode: 'fight',
      }),
      w,
    );
  };

  it('is a spell, casting value 7, Unlimited, at a friendly Saurus or Kroxigor unit wholly within 12"', () => {
    expect(spell.kind).toBe('spell');
    expect(spell.castingValue).toBe(7);
    expect(spell.unlimited).toBe(true);
    const o = kEngine
      .unitOptions(field(), KROAK)
      .find((x) => x.t === 'ability' && x.abilityId === EMPOWER_CELESTITE_ID);
    const targets = o?.t === 'ability' ? o.targets : [];
    expect(targets).toEqual(expect.arrayContaining([KROXIGOR, CARNOSAUR]));
    expect(targets).not.toContain(HUNTERS);
    expect(targets).not.toContain(WARRIORS); // more than 12" away
  });

  it('adds 1 to the Rend of the target’s melee weapons for the rest of the turn, not Companion ones', () => {
    const s = field();
    const hammer = 'Moonstone Hammer';
    expect(meleeMods(s, KROXIGOR, hammer).rend).toBe(0);
    cast(s, KROXIGOR);
    expect(meleeMods(s, KROXIGOR, hammer).rend).toBe(1);
    expect(s.effects!.find((e) => e.id === EMPOWER_CELESTITE_ID)!.expires).toBe('turn');
    cast(s, CARNOSAUR);
    const carnoWeapons = profileOf(kScenario, s.units[CARNOSAUR]!).weapons;
    const rider = carnoWeapons.find(
      (w) => w.kind === 'melee' && !w.abilities.some((a) => a.t === 'companion'),
    )!;
    const jaws = carnoWeapons.find((w) => w.abilities.some((a) => a.t === 'companion'))!;
    expect(meleeMods(s, CARNOSAUR, rider.name).rend).toBe(1);
    expect(meleeMods(s, CARNOSAUR, jaws.name).rend).toBe(0);
  });

  it('the computer casts it, after its damage spells, on the Kroxigor about to charge', () => {
    const s = field();
    placeUnit(kScenario, s, DRYADS, 30, 37);
    // Comet's Call comes first.
    s.units[KROAK]!.abilitiesUsed = ['78d-5a7e-a6c9-7674'];
    s.units[KROAK]!.castsUsed = 1;
    expect(chooseAction(kEngine, s)).toMatchObject({
      t: 'ability',
      unit: KROAK,
      abilityId: EMPOWER_CELESTITE_ID,
      target: KROXIGOR,
    });
  });
});

describe("Comet's Call (78d-5a7e-a6c9-7674, 2026 text; I295)", () => {
  const spell = getAbility(COMETS_CALL_ID)!;
  // The Dryads and Belthanos close together, 16" or so from Kroak; the Hunters stand by him.
  const field = (): GameState =>
    kField({ [KROAK]: [30, 10], [HUNTERS]: [22, 10], [DRYADS]: [28, 30], [BELTHANOS]: [34, 30] });
  const together = (s: GameState, ids: UnitId[]) =>
    spell.targetsTogether!(
      kScenario,
      s,
      s.units[KROAK]!,
      ids.map((id) => s.units[id]!),
    );

  it('is a spell, casting value 6, taking the enemy units around one point', () => {
    expect(spell.kind).toBe('spell');
    expect(spell.castingValue).toBe(6);
    expect((spell.maxTargets ?? 1) > 1).toBe(true);
    const s = field();
    expect(together(s, [DRYADS, BELTHANOS])).toBe(true);
    // Too far apart for one point within 3" of both.
    placeUnit(kScenario, s, BELTHANOS, 50, 30);
    expect(together(s, [DRYADS, BELTHANOS])).toBe(false);
    // A point 18" from Kroak, but more than 3" short of the unit.
    placeUnit(kScenario, s, BELTHANOS, 30, 48);
    expect(together(s, [BELTHANOS])).toBe(false);
  });

  it('inflicts D3 mortal damage on each target', () => {
    const r = applyUntil(
      kEngine,
      field(),
      { t: 'ability', unit: KROAK, abilityId: COMETS_CALL_ID, targets: [DRYADS, BELTHANOS] },
      (res) => res.events.some((e) => e.t === 'cast' && e.success),
    );
    const rolls = r.events.filter((e) => e.t === 'roll' && e.label === "Comet's Call");
    expect(rolls).toHaveLength(2);
    for (const e of rolls) {
      const d = e.t === 'roll' ? e.dice[0]! : 0;
      expect(d >= 1 && d <= 3).toBe(true);
    }
    // The damage is allocated in later steps: play them out (the computer allocates).
    const events = [...r.events];
    let state = r.state;
    for (let i = 0; i < 20 && state.stack.some((f) => f.t === 'allocate'); i++) {
      const next = kEngine.apply(state, chooseAction(kEngine, state));
      events.push(...next.events);
      state = next.state;
    }
    const hit = events.filter((e) => e.t === 'damage' && e.source === "Comet's Call");
    expect(hit.map((e) => (e.t === 'damage' ? e.unit : '')).sort()).toEqual([BELTHANOS, DRYADS]);
  });

  it('the computer casts it at every enemy unit that fits around one point', () => {
    const act = chooseAction(kEngine, field());
    expect(act).toMatchObject({ t: 'ability', unit: KROAK, abilityId: COMETS_CALL_ID });
    expect(act.t === 'ability' && [...(act.targets ?? [])].sort()).toEqual([BELTHANOS, DRYADS]);
  });
});

describe('Celestial Reinforcements (6086-ce9b-38be-28b2; I296)', () => {
  const spell = getAbility(CELESTIAL_REINFORCEMENTS_ID)!;
  // Kroak and the Hunters; the rest of his army is destroyed (Warriors, Kroxigor, Carnosaur...).
  // The Dryads stand far off.
  const field = (): GameState =>
    kField({ [KROAK]: [30, 10], [HUNTERS]: [22, 10], [DRYADS]: [30, 55] });
  const targetsOf = (s: GameState) => {
    const o = kEngine
      .unitOptions(s, KROAK)
      .find((x) => x.t === 'ability' && x.abilityId === CELESTIAL_REINFORCEMENTS_ID);
    return o?.t === 'ability' ? o.targets : [];
  };

  it('is a spell, casting value 7, at a destroyed friendly non-Hero non-Monster unit', () => {
    expect(spell.kind).toBe('spell');
    expect(spell.castingValue).toBe(7);
    const targets = targetsOf(field());
    expect(targets).toEqual(expect.arrayContaining([WARRIORS, KROXIGOR]));
    expect(targets).not.toContain(CARNOSAUR); // a Hero and a Monster
    expect(targets).not.toContain(HUNTERS); // on the battlefield
    expect(targets).not.toContain(DRYADS);
    const replaced = field();
    replaced.units[WARRIORS]!.replaced = true;
    expect(targetsOf(replaced)).not.toContain(WARRIORS);
  });

  it('sets up half the models wholly within 12" of the caster, more than 9" from enemy units', () => {
    const r = applyUntil(
      kEngine,
      field(),
      { t: 'ability', unit: KROAK, abilityId: CELESTIAL_REINFORCEMENTS_ID, target: WARRIORS },
      (res) => res.events.some((e) => e.t === 'cast' && e.success),
    );
    const top = r.state.stack[r.state.stack.length - 1];
    expect(top).toMatchObject({
      t: 'place',
      unit: WARRIORS,
      reason: 'replacement',
      replacement: { near: { units: [KROAK], range: 12, wholly: true } },
    });
    const warriors = r.state.units[WARRIORS]!;
    const half = Math.ceil(warriors.models.length / 2);
    expect(warriors.models.filter((m) => m.alive)).toHaveLength(half);
    expect(warriors.replaced).toBe(true);
    // The computer sets it up.
    const next = kEngine.apply(r.state, chooseAction(kEngine, r.state));
    const back = next.state.units[WARRIORS]!;
    expect(back.status).toBe('battlefield');
    expect(back.models.filter((m) => m.alive)).toHaveLength(half);
    expect(unitWhollyWithin(kScenario, next.state.units[KROAK]!, back, 12)).toBe(true);
    for (const fp of unitFootprints(kScenario, back)) {
      expect(gapToEnemies(kScenario, next.state, back.owner, fp)).toBeGreaterThan(9);
    }
  });

  it('takes -1 to the casting roll in the enemy turn, on top of Magical Intervention', () => {
    const castOf = (res: { events: readonly GameEvent[] }) => {
      const e = res.events.find((x) => x.t === 'cast');
      return e?.t === 'cast' ? e : undefined;
    };
    const action = {
      t: 'ability' as const,
      unit: KROAK,
      abilityId: CELESTIAL_REINFORCEMENTS_ID,
      target: WARRIORS,
    };
    const own = castOf(kEngine.apply(field(), action))!;
    const ownBonus = own.total - own.dice[0]! - own.dice[1]!;

    const s = field();
    s.active = 1;
    const passed = kEngine.apply(s, { t: 'pass' });
    const d = kEngine.decision(passed.state);
    expect(
      d?.kind === 'reaction' &&
        d.options.some((o) => 'command' in o && o.command === 'magicalIntervention'),
    ).toBe(true);
    const intervened = kEngine.apply(passed.state, {
      t: 'command',
      command: 'magicalIntervention',
      unit: KROAK,
    });
    const theirs = castOf(kEngine.apply(intervened.state, action))!;
    expect(theirs.total - theirs.dice[0]! - theirs.dice[1]!).toBe(ownBonus - 2);
  });

  it('the computer brings back its most valuable destroyed unit', () => {
    const s = field();
    const act = chooseAction(kEngine, s);
    expect(act).toMatchObject({
      t: 'ability',
      unit: KROAK,
      abilityId: CELESTIAL_REINFORCEMENTS_ID,
    });
    const best = [...targetsOf(s)].sort(
      (a, b) => profileOf(kScenario, s.units[b]!).points - profileOf(kScenario, s.units[a]!).points,
    )[0];
    expect(act.t === 'ability' && act.target).toBe(best);
  });
});
