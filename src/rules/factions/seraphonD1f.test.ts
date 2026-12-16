/**
 * D1f: the 2026 Seraphon spells and prayers, from data/lores.json; readings from I291. The
 * owner's Raptadon Hunters list has no Wizard, so its two Priests (Tetaxi and the Starseer)
 * chant the Prayers to the Old Ones.
 */
import { describe, expect, it } from 'vitest';
import { SERAPHON_RAPTADON_HUNTERS, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { chooseAction } from '../../ai/baseline.js';
import { abilityWeapon, getAbility } from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { profileOf } from '../../engine/query.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, placeUnit, startGame } from '../../engine/test-helpers.js';
import type { UnitId, UnitState } from '../../engine/types.js';
import { STONE_OF_TEHEMUNDI_ID } from './seraphonExtension.js';
import { BITE_OF_CHOTEC_ID } from './seraphonLores.js';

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
