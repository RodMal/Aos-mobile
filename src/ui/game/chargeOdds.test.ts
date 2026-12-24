import { describe, expect, it, vi } from 'vitest';
import { SERAPHON_PLACEHOLDER, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import type * as Effects from '../../engine/abilities/effects.js';
import type { UnitGrants } from '../../engine/abilities/types.js';
import { rollAndPushCharge } from '../../engine/commands.js';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { RngCursor } from '../../engine/rng.js';
import { editable, keepOnly, passTo, placeUnit, startGame } from '../../engine/test-helpers.js';
import { chargeOdds, oddsText, reachText } from './chargeOdds.js';

/** What abilities do to the charge roll under test. */
let extra: Partial<UnitGrants> = {};
vi.mock('../../engine/abilities/effects.js', async (original) => {
  const real = await original<typeof Effects>();
  const unitGrants: typeof real.unitGrants = (...a) => ({ ...real.unitGrants(...a), ...extra });
  return {
    ...real,
    unitGrants,
    chargeDiceCount: (...a: Parameters<typeof real.chargeDiceCount>) =>
      (unitGrants(...a).chargeDiceFewer ?? 0) > 0 ? 1 : 2,
  };
});

const scenario = createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_PLACEHOLDER]);
const engine = createEngine(scenario);
const DRYADS = '0:6';
const SAURUS = '1:1';
const SKINKS = '1:7';

/** Dryads in their charge phase, Saurus Guard about 7.4" away and Skinks further off. */
function arena(): GameState {
  const s = editable(startGame(engine, 1));
  keepOnly(s, [DRYADS, SAURUS, SKINKS]);
  placeUnit(scenario, s, DRYADS, 20, 22, 90);
  placeUnit(scenario, s, SAURUS, 30, 22, 270);
  placeUnit(scenario, s, SKINKS, 20, 35, 0);
  for (const p of s.players) Object.assign(p, { cp: 0, rageDice: 0 });
  return editable(passTo(engine, s, 'charge'));
}

const names = (id: string) => (id === SAURUS ? 'Saurus Guard' : 'Skinks');

describe('charge odds', () => {
  it('counts the 36 throws of two dice', () => {
    extra = {};
    const s = arena();
    const odds = chargeOdds(scenario, s, s.units[DRYADS]!);
    expect(odds.dice).toBe(2);
    const near = odds.targets[0]!;
    expect(near.unit).toBe(SAURUS);
    const ways = [6, 7, 8, 9].includes(near.need)
      ? { 6: 26, 7: 21, 8: 15, 9: 10 }[near.need as 6 | 7 | 8 | 9]
      : NaN;
    expect(near.chance).toBeCloseTo(ways / 36);
    expect(oddsText(odds)).toBe(`Needs ${near.need} or more, ${Math.round((ways / 36) * 100)}%`);
    expect(reachText(odds, names)).toContain(`Reaches Saurus Guard on ${near.need} or more (`);
    expect(odds.targets.map((t) => t.need)).toEqual(
      odds.targets.map((t) => t.need).sort((a, b) => a - b),
    );
  });

  it('takes a bonus off the number needed on the dice', () => {
    extra = {};
    const s = arena();
    const plain = chargeOdds(scenario, s, s.units[DRYADS]!).targets[0]!;
    extra = { chargeRollModifier: 2 };
    expect(chargeOdds(scenario, s, s.units[DRYADS]!).targets[0]!.need).toBe(plain.need - 2);
  });

  it('says when no roll is enough', () => {
    extra = { chargeDiceFewer: 1, chargeRollModifier: -2 };
    const s = arena();
    const odds = chargeOdds(scenario, s, s.units[DRYADS]!);
    expect(odds).toEqual({ dice: 1, targets: [] });
    expect(oddsText(odds)).toBe('Out of reach');
  });

  const CASES: [string, Partial<UnitGrants>][] = [
    ['two dice', {}],
    ['+1', { chargeRollModifier: 1 }],
    ['one die', { chargeDiceFewer: 1, chargeRollModifier: 3 }],
    ['the lowest die matched', { chargeMatchHighest: true }],
    ['a third die', { chargeExtraDie: 'x' }],
    ['a third die, the lowest dropped', { chargeDiscardDie: 'x' }],
    ['halved', { halvesMoveRolls: 'x', chargeRollModifier: 4 }],
    ['a failed roll thrown again', { chargeReroll: 'x' }],
    ['one die of a failed roll thrown again', { chargeDieReroll: 'x' }],
    [
      'both re-rolls and a third die',
      { chargeReroll: 'x', chargeDieReroll: 'x', chargeExtraDie: 'x' },
    ],
    ['a match, then one die again', { chargeMatchHighest: true, chargeDieReroll: 'x' }],
  ];
  it.each(CASES)('agrees with the engine: %s', (_, grants) => {
    extra = grants;
    const s = arena();
    const { targets } = chargeOdds(scenario, s, s.units[DRYADS]!);
    expect(targets.length).toBeGreaterThan(0);
    const THROWS = 1500;
    const met = targets.map(() => 0);
    const rng = new RngCursor(12345);
    for (let k = 0; k < THROWS; k++) {
      const unit = { ...s.units[DRYADS]! };
      const now = { ...s, units: { ...s.units, [DRYADS]: unit }, stack: [...s.stack] };
      const ctx = { scenario, s: now, rng, events: [] } as unknown as Parameters<
        typeof rollAndPushCharge
      >[0];
      const kept = rollAndPushCharge(ctx, unit);
      // `kept` is the roll before its modifier (and after halving).
      targets.forEach((t, i) => {
        const need = grants.halvesMoveRolls ? Math.ceil(t.need / 2) : t.need;
        if (kept >= need) met[i]!++;
      });
    }
    // Four standard errors of a chance near a half.
    targets.forEach((t, i) => expect(Math.abs(met[i]! / THROWS - t.chance)).toBeLessThan(0.052));
  });
});
