/**
 * D1e: the 2026 Seraphon enhancements, from data/factions/seraphon.json; readings from I288.
 * The owner's Raptadon Hunters list gives its Stegadon Chief Coatl Familiar, Being of the Stars
 * and Titanic Slam.
 */
import { describe, expect, it } from 'vitest';
import { SERAPHON_RAPTADON_HUNTERS, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { chooseAction } from '../../ai/baseline.js';
import { abilitiesOf, hasEffectiveKeyword, unitGrants } from '../../engine/abilities/effects.js';
import { COATL_FAMILIAR_ID } from '../../engine/abilities/seraphon.js';
import { weaponMods } from '../../engine/combat.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import {
  applyUntil,
  editable,
  enterCombat,
  keepOnly,
  placeUnit,
  startGame,
  weapon,
} from '../../engine/test-helpers.js';
import type { Action, StepResult, UnitId } from '../../engine/types.js';
import {
  BEING_OF_THE_STARS_ID,
  TITANIC_SLAM_ID,
  TITANIC_SLAM_STRIKE_LAST_ID,
} from './seraphonEnhancements.js';
import { STONE_OF_TEHEMUNDI_ID } from './seraphonExtension.js';

const scenario = createScenario([SERAPHON_RAPTADON_HUNTERS, SYLVANETH_LORDS_OF_THE_CLAN]);
const engine = createEngine(scenario);

const STEG_A = '0:2';
const CHIEF = '0:9';
const DRYADS = '1:6';

function arena(at: Record<string, [number, number]>, phase: GameState['phase']): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, Object.keys(at));
  for (const [id, [x, y]] of Object.entries(at)) placeUnit(scenario, s, id, x, y);
  s.phase = phase;
  s.stack = [];
  return s;
}

describe('Being of the Stars (85e-a68a-6de9-2cc1; I288)', () => {
  const s = arena({ [CHIEF]: [30, 30], [STEG_A]: [10, 10], [DRYADS]: [30, 37] }, 'combat');
  const mods = (target: UnitId, rend: number) =>
    weaponMods(scenario, s, s.units[DRYADS]!, s.units[target]!, weapon({ rend }), 'fight');

  it('is the Stegadon Chief’s on the owner’s list, and only his', () => {
    expect(abilitiesOf(scenario, s.units[CHIEF]!).map((a) => a.id)).toContain(
      BEING_OF_THE_STARS_ID,
    );
    expect(unitGrants(scenario, s, s.units[CHIEF]!).ignoreSaveModifiers).toBe(true);
    expect(unitGrants(scenario, s, s.units[STEG_A]!).ignoreSaveModifiers).toBeFalsy();
  });

  it('ignores Rend and other save-roll modifiers for the bearer', () => {
    const rend2 = weapon({ rend: 2 });
    expect(mods(CHIEF, 2).rend + rend2.rend).toBe(0);
    expect(mods(STEG_A, 2).rend + rend2.rend).toBe(2);
  });
});

describe('Titanic Slam (9f65-27f9-70d6-a530; I289)', () => {
  const BELTHANOS = '1:1';
  // The Chief within 1" of Belthanos (and the Dryads behind it, when asked for).
  const field = (opts: { charged?: boolean; dryads?: boolean; active?: 0 | 1 } = {}) => {
    const at: Record<string, [number, number]> = { [CHIEF]: [30, 36], [BELTHANOS]: [30, 30] };
    if (opts.dryads) at[DRYADS] = [30, 40];
    const s = arena(at, 'charge');
    s.round = 2;
    s.active = opts.active ?? 0;
    for (const p of [0, 1] as const) {
      s.players[p].cp = 0;
      s.players[p].usedOncePerTurn = [];
      s.players[p].usedOncePerBattle = [];
    }
    s.units[CHIEF]!.charged = opts.charged ?? false;
    return enterCombat(engine, s);
  };
  const slamOption = (s: GameState) => {
    const d = engine.decision(s);
    if (d?.kind !== 'reaction' || d.player !== 0) return undefined;
    return d.options.find((o) => o.ability === 'pack' && o.abilityId === TITANIC_SLAM_ID);
  };
  const slam = (target: UnitId): Action => ({
    t: 'ability',
    unit: CHIEF,
    abilityId: TITANIC_SLAM_ID,
    target,
  });
  const rolled = (r: StepResult): number[] =>
    r.events.flatMap((e) => (e.t === 'roll' && e.label === 'Titanic Slam' ? e.dice : []));
  const strikesLastNow = (r: StepResult, id: UnitId): boolean =>
    hasEffectiveKeyword(scenario, r.state, r.state.units[id]!, 'STRIKE-LAST');

  it('is offered at the start of the bearer’s own combat phase, against enemies in combat', () => {
    expect(slamOption(field())?.targets).toEqual([BELTHANOS]);
    expect(slamOption(field({ active: 1 }))).toBeUndefined();
  });

  it('gives the target Strike-last for the turn on a 3+, and nothing on a 2', () => {
    const hit = applyUntil(engine, field(), slam(BELTHANOS), (r) => rolled(r)[0] === 3);
    expect(strikesLastNow(hit, BELTHANOS)).toBe(true);
    expect(hit.state.effects?.find((e) => e.id === TITANIC_SLAM_STRIKE_LAST_ID)?.expires).toBe(
      'turn',
    );
    expect(slamOption(hit.state)).toBeUndefined();
    const miss = applyUntil(engine, field(), slam(BELTHANOS), (r) => rolled(r)[0] === 2);
    expect(strikesLastNow(miss, BELTHANOS)).toBe(false);
    expect(miss.state.players[0].usedOncePerTurn).toContain(TITANIC_SLAM_ID);
  });

  it('adds 1 to the roll if the bearer charged this turn', () => {
    const r = applyUntil(
      engine,
      field({ charged: true }),
      slam(BELTHANOS),
      (x) => rolled(x)[0] === 2,
    );
    expect(strikesLastNow(r, BELTHANOS)).toBe(true);
  });

  it('the computer slams the enemy with the most wounds left that does not already strike last', () => {
    const s = field({ dryads: true });
    expect([...(slamOption(s)?.targets ?? [])].sort()).toEqual([BELTHANOS, DRYADS].sort());
    expect(chooseAction(engine, s)).toEqual(slam(BELTHANOS));
  });
});

describe('Coatl Familiar on a prayer (2302-6d4-c346-7bc6; I290)', () => {
  const TETAXI = '0:0';
  // Tetaxi chants the Stone of Tehemundi (chanting value 4) at the Dryads, the Chief near him.
  const field = () => {
    const s = arena({ [TETAXI]: [30, 20], [CHIEF]: [36, 20], [DRYADS]: [30, 34] }, 'hero');
    s.round = 2;
    s.active = 0;
    s.players[0].usedOncePerBattle = [];
    s.units[TETAXI]!.ritualPoints = 2;
    return s;
  };
  const chant: Action = {
    t: 'ability',
    unit: TETAXI,
    abilityId: STONE_OF_TEHEMUNDI_ID,
    target: DRYADS,
  };

  it('is offered by the Chief when a friendly Priest declares a prayer', () => {
    const d = engine.decision(engine.apply(field(), chant).state);
    expect(d).toMatchObject({ kind: 'reaction', player: 0 });
    if (d?.kind !== 'reaction') throw new Error('no reaction');
    expect(d.options).toContainEqual({ ability: 'coatlFamiliar', unit: CHIEF, cost: 0 });
  });

  it('answers the prayer with a 7 that adds no ritual points, and the points are lost', () => {
    const declared = engine.apply(field(), chant).state;
    const done = engine.apply(declared, {
      t: 'ability',
      unit: CHIEF,
      abilityId: COATL_FAMILIAR_ID,
    });
    expect(done.events.find((e) => e.t === 'chant')).toMatchObject({
      total: 7,
      answered: true,
      ritualPoints: 0,
      fixed: true,
    });
    expect(done.state.units[TETAXI]!.ritualPoints).toBe(0);
    expect(done.state.players[0].usedOncePerBattle).toContain(`${CHIEF}:${COATL_FAMILIAR_ID}`);
    // The Stone rolled its single dice (a roll of 7 is under its 8+).
    expect(done.events.some((e) => e.t === 'roll' && e.label.startsWith('The Stone'))).toBe(true);
  });

  it('the computer keeps it when the prayer is already likely (a 4+ is a coin flip at worst)', () => {
    const declared = engine.apply(field(), chant).state;
    expect(chooseAction(engine, declared)).not.toMatchObject({ abilityId: COATL_FAMILIAR_ID });
  });
});
