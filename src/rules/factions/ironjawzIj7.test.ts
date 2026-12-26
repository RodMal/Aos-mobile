import { describe, expect, it } from 'vitest';
import { getAbility } from '../../engine/abilities/effects.js';
import { magicOptionsForUnit } from '../../engine/abilities/magic.js';
import { placeUnit } from '../../engine/test-helpers.js';
import type { GameState } from '../../engine/types.js';
import { jawzKit, looks } from './ironjawz.fixtures.js';
import * as IL from './ironjawzLores.js';

const NAMES = [
  'Weirdnob Shaman',
  'Warchanter',
  'Brutes',
  'Gore-gruntas',
  'Kragnos, the End of Empires',
];
const kit = jawzKit(
  NAMES.map((name, i) => ({ name, regiment: 0, ...(i === 0 ? { general: true } : {}) })),
);
const { scenario } = kit;
const { place, grants, weapon, beside } = looks(kit);
const [SHAMAN, CHANTER, BRUTES, GRUNTAS, KRAGNOS] = NAMES.map((_, i) => `0:${i}`) as [
  string,
  string,
  string,
  string,
  string,
];
const [ALARIELLE, DURTHU, DRYADS] = ['1:0', '1:2', '1:6'] as const;
const options = (s: GameState, unit: string, ability: string) =>
  magicOptionsForUnit(scenario, s, s.units[unit]!).flatMap((o) =>
    o.t === 'ability' && o.abilityId === ability ? (o.targets ?? []) : [],
  );
/** The answer to `prayer` with the chanting roll `roll` and then `dice`. */
const chant = (
  s: GameState,
  prayer: string,
  roll: number,
  target: string,
  second?: string,
  dice: number[] = [],
) =>
  getAbility(prayer)!.resolve!({
    ctx: kit.ctx(s, dice),
    unit: s.units[CHANTER]!,
    target: s.units[target]!,
    ...(second ? { secondTarget: s.units[second]! } : {}),
    roll,
  });

describe('Lore of the Weird (IJ7)', () => {
  it("Bash 'Em, Ladz: Crit (2 Hits) for its melee weapons, Companion ones too", () => {
    const s = kit.fresh([SHAMAN, GRUNTAS, KRAGNOS, DRYADS]);
    beside(s, SHAMAN, GRUNTAS);
    expect(options(s, SHAMAN, IL.BASH_EM_ID)).toContain(GRUNTAS);
    expect(options(s, SHAMAN, IL.BASH_EM_ID)).not.toContain(DRYADS);
    kit.cast(s, SHAMAN, IL.BASH_EM_ID, GRUNTAS);
    for (const name of ['Choppa or Hacka', "Grunta's Tusks"])
      expect(weapon(s, GRUNTAS, name).now.abilities.map((a) => a.t)).toContain('crit2Hits');
    // A weapon that has it already gains nothing.
    kit.cast(s, SHAMAN, IL.BASH_EM_ID, KRAGNOS);
    const breaker = weapon(s, KRAGNOS, 'Tuskbreaker');
    expect(breaker.now.abilities).toEqual(breaker.printed.abilities);
  });

  it('Da Great Big Green Hand of Gork: a unit is set up within 24" of the caster, 9" from enemies', () => {
    const s = kit.fresh([SHAMAN, BRUTES, KRAGNOS, DRYADS]);
    beside(s, SHAMAN, BRUTES);
    placeUnit(scenario, s, KRAGNOS, 20, 12);
    placeUnit(scenario, s, DRYADS, 26, 12);
    const targets = options(s, SHAMAN, IL.GREEN_HAND_ID);
    // Not the caster, and not a unit in combat.
    expect(targets).toEqual([BRUTES]);
    placeUnit(scenario, s, DRYADS, 55, 40);
    kit.cast(s, SHAMAN, IL.GREEN_HAND_ID, BRUTES);
    expect(place(s)).toMatchObject({ unit: BRUTES, reason: 'relocate', minEnemyGap: 9 });
    expect(kit.wrong(s, 35, 22)).toEqual([]);
    expect(kit.wrong(s, 50, 22)).not.toEqual([]);
  });

  it("Mighty 'Eadbutt: D3 mortal damage, 3 on a Wizard", () => {
    const s = kit.fresh([SHAMAN, ALARIELLE, DURTHU]);
    kit.near(s, SHAMAN, DURTHU, 17);
    expect(options(s, SHAMAN, IL.EADBUTT_ID)).toContain(DURTHU);
    kit.cast(s, SHAMAN, IL.EADBUTT_ID, DURTHU, [1]);
    kit.cast(s, SHAMAN, IL.EADBUTT_ID, ALARIELLE, [1]);
    expect([kit.hurt(s, DURTHU), kit.hurt(s, ALARIELLE)]).toEqual([1, 3]);
  });
});

describe('Warbeats (IJ7)', () => {
  it("Fixin' Beat: Heal (D6), or Heal (D3+3) on an 8+", () => {
    const s = kit.fresh([CHANTER, KRAGNOS, DRYADS]);
    s.units[KRAGNOS]!.damage = 12;
    chant(s, IL.FIXIN_BEAT_ID, 7, KRAGNOS, undefined, [5]);
    expect(s.units[KRAGNOS]!.damage).toBe(7);
    chant(s, IL.FIXIN_BEAT_ID, 8, KRAGNOS, undefined, [2]);
    expect(s.units[KRAGNOS]!.damage).toBe(2);
  });

  it("Get 'Em Beat: +1 to charge rolls this turn, and 1 more dice on an 8+", () => {
    const s = kit.fresh([CHANTER, BRUTES, GRUNTAS, DRYADS]);
    beside(s, CHANTER, BRUTES);
    expect(options(s, CHANTER, IL.GET_EM_BEAT_ID)).toContain(BRUTES);
    chant(s, IL.GET_EM_BEAT_ID, 7, BRUTES);
    chant(s, IL.GET_EM_BEAT_ID, 8, GRUNTAS);
    expect(grants(s, BRUTES)).toMatchObject({ chargeRollModifier: 1 });
    expect(grants(s, BRUTES).chargeExtraDie).toBeUndefined();
    expect(grants(s, GRUNTAS)).toMatchObject({
      chargeRollModifier: 1,
      chargeExtraDie: "Get 'Em Beat",
    });
  });

  it('Killa Beat: +1 Damage in combat, for a second unit too on a 10+', () => {
    const s = kit.fresh([CHANTER, BRUTES, KRAGNOS, DURTHU]);
    chant(s, IL.KILLA_BEAT_ID, 9, BRUTES, KRAGNOS);
    expect(kit.mods(s, BRUTES, DURTHU)).toEqual(['damage:Killa Beat=1']);
    expect(kit.mods(s, KRAGNOS, DURTHU)).toEqual([]);
    chant(s, IL.KILLA_BEAT_ID, 10, BRUTES, KRAGNOS);
    expect(kit.mods(s, KRAGNOS, DURTHU)).toEqual(['damage:Killa Beat=1']);
  });
});
