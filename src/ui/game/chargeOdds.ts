/**
 * What a charge needs and how likely it is, before the dice are rolled. Pure and exact: it counts
 * every throw of the dice that `rollAndPushCharge` (src/engine/commands.ts) would make, with the
 * abilities that add, drop, match, halve or re-roll them. `chargeOdds.test.ts` holds the two
 * together.
 */
import {
  CHARGE_END_RANGE,
  isFactionTerrainUnit,
  opponent,
  unitsOf,
  unitsWithin,
  type GameState,
  type Scenario,
  type UnitId,
  type UnitState,
} from '../../engine/index.js';
import { chargeDiceCount, unitGrants } from '../../engine/abilities/effects.js';
import { arcanePredatorPrey } from '../../engine/abilities/manifestations.js';
import { chargeRestriction } from '../../engine/relocate.js';
import { percent } from './danger.js';

/** One enemy the charge could end in combat with. */
export interface ChargeTarget {
  unit: UnitId;
  /** The least the dice must add up to (bonuses and penalties already taken off). */
  need: number;
  /** The chance that the roll is enough for this enemy, automatic re-rolls included. */
  chance: number;
}

export interface ChargeOdds {
  /** How many dice are thrown. */
  dice: number;
  /** The enemies in reach of the best roll, the nearest first. Empty: the charge cannot succeed. */
  targets: ChargeTarget[];
}

const FACES = [1, 2, 3, 4, 5, 6];

/** Every throw of `n` dice. */
function throws(n: number): number[][] {
  return n === 0 ? [[]] : throws(n - 1).flatMap((t) => FACES.map((f) => [...t, f]));
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * The odds of a charge roll for `unit` as it stands. `rerolled`: for a roll that is itself a
 * re-roll (Forward to Victory), which abilities cannot throw again.
 */
export function chargeOdds(
  scenario: Scenario,
  s: GameState,
  unit: UnitState,
  rerolled = unit.chargeRerolled ?? false,
): ChargeOdds {
  const grants = unitGrants(scenario, s, unit);
  const own = chargeDiceCount(scenario, s, unit);
  const predator = arcanePredatorPrey(scenario, s, unit) !== null;
  const more =
    Boolean(grants.chargeExtraDie ?? grants.chargeDiscardDie) && own + (predator ? 1 : 0) < 3;
  const discard = more && !grants.chargeExtraDie && Boolean(grants.chargeDiscardDie);
  const dice = own + (predator ? 1 : 0) + (more ? 1 : 0);

  // The dice in the order the engine throws them: its own, Arcane Predator's, the extra one.
  const all = throws(dice).map((t) => {
    if (own !== 2 || !grants.chargeMatchHighest) return t;
    const high = Math.max(t[0]!, t[1]!);
    return [high, high, ...t.slice(2)];
  });
  const kept = (t: readonly number[]) =>
    t.reduce((a, b) => a + b, 0) - (discard ? Math.min(...t) : 0);

  /** The least kept total that brings `enemy` within reach, or null. */
  const most = 6 * (dice - (discard ? 1 : 0));
  const needFor = (enemy: UnitState): number | null => {
    for (let k = 1; k <= most; k++) {
      const roll = (grants.halvesMoveRolls ? Math.ceil(k / 2) : k) + grants.chargeRollModifier;
      if (roll > 0 && unitsWithin(scenario, unit, enemy, roll + CHARGE_END_RANGE)) return k;
    }
    return null;
  };
  const only = chargeRestriction(scenario, s, unit);
  const needs = unitsOf(s, opponent(unit.owner))
    .filter((e) => !isFactionTerrainUnit(scenario, e) && (!only || only.includes(e.id)))
    .flatMap((e) => {
      const need = needFor(e);
      return need === null ? [] : [{ unit: e.id, need }];
    })
    .sort((a, b) => a.need - b.need);
  if (needs.length === 0) return { dice, targets: [] };

  // Only a roll that reaches nobody at all is thrown again by an ability.
  const least = needs[0]!.need;
  const dieAgain = Boolean(grants.chargeDieReroll) && !unit.chargeDieRerolled;
  const rollAgain = Boolean(grants.chargeReroll) && !rerolled;
  const lowest = (t: readonly number[]): number => {
    const slots = t.flatMap((_, i) => (predator && i === own ? [] : [i]));
    return slots.reduce((a, b) => (t[b]! < t[a]! ? b : a));
  };
  const chance = (need: number): number => {
    const ok = (t: readonly number[]) => (kept(t) >= need ? 1 : 0);
    const oneDie = (t: number[]) => {
      if (kept(t) >= least || !dieAgain) return ok(t);
      const low = lowest(t);
      return mean(FACES.map((f) => ok(t.map((x, i) => (i === low ? f : x)))));
    };
    const last = mean(all.map(oneDie));
    return rollAgain ? mean(all.map((t) => (kept(t) >= least ? ok(t) : last))) : last;
  };
  return { dice, targets: needs.map((t) => ({ ...t, chance: chance(t.need) })) };
}

/** The roll and its chance in words, for the nearest enemy: "Needs 9 or more, 28%". */
export function oddsText(odds: ChargeOdds): string {
  const best = odds.targets[0];
  if (!best) return 'Out of reach';
  return `Needs ${best.need} or more, ${percent(best.chance)}`;
}

/** How many enemies the longer line names. */
const NAMED = 3;

/** Who the charge can reach on what, nearest first: "Reaches Skinks on 5 or more (83%), ...". */
export function reachText(odds: ChargeOdds, name: (id: UnitId) => string): string {
  if (odds.targets.length === 0) return 'No enemy is within reach of the best roll.';
  const parts = odds.targets
    .slice(0, NAMED)
    .map((t) => `${name(t.unit)} on ${t.need} or more (${percent(t.chance)})`);
  return `Reaches ${parts.join(', ')}.`;
}
