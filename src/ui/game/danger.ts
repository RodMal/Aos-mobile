/**
 * When a choice could cost the player a unit: the health it has left, and how likely each answer is
 * to save it. Pure: the dice are the engine's own, thrown many times over on copies of the state.
 */
import {
  aliveCount,
  profileOf,
  type Action,
  type Engine,
  type GameState,
  type Scenario,
  type UnitId,
  type UnitState,
} from '../../engine/index.js';
import { painDefinitions } from '../../engine/abilities/effects.js';
import { attackEndangers } from './reactionSkip.js';

/** Damage points `unit` can take before it is destroyed, all its models together. */
export function healthLeft(scenario: Scenario, unit: UnitState): number {
  return aliveCount(unit) * profileOf(scenario, unit).health - unit.damage;
}

/** Fight Through the Pain: the chance that `dice` rage dice keep `unit` alive through `damage`. */
export function painSaves(
  scenario: Scenario,
  s: GameState,
  unit: UnitState,
  damage: number,
  dice: number,
): number {
  const need = damage - healthLeft(scenario, unit) + 1;
  const rerolls = painDefinitions(scenario, unit).some((d) =>
    d.rerollsPainDice?.(unit, scenario, s),
  );
  // A 3+, or a 3+ on either of two throws.
  const p = rerolls ? 8 / 9 : 2 / 3;
  return atLeast(need, dice, p);
}

/** The chance of `need` or more successes in `n` throws that each succeed with chance `p`. */
function atLeast(need: number, n: number, p: number): number {
  let sum = 0;
  let ways = 1;
  for (let k = 0; k <= n; k++) {
    if (k > 0) ways = (ways * (n - k + 1)) / k;
    if (k >= need) sum += ways * p ** k * (1 - p) ** (n - k);
  }
  return sum;
}

/** How likely the waiting attacks are to destroy a unit. */
export interface AttackRisk {
  unit: UnitId;
  left: number;
  /** Chance that it is destroyed when nothing is used. */
  risk: number;
  /** The same with All-out Defence on it; null when that is not on offer. */
  defended: number | null;
}

/** Enough throws for a figure to the nearest 5%, and few enough for a phone to do at once. */
const THROWS = 100;
/** Below this a unit is not in danger worth a line. */
const WORTH_SAYING = 0.05;

/**
 * The risk to each of `player`'s units that the attacks waiting under a reaction could destroy. Units
 * in no real danger are left out.
 */
export function attackRisks(
  engine: Engine,
  s: GameState,
  player: 0 | 1,
  defendable: readonly UnitId[],
): AttackRisk[] {
  const under = s.stack[s.stack.length - 2];
  if (under?.t !== 'resolve') return [];
  const targets = [...new Set(under.allocations.map((a) => a.target))].filter((id) => {
    const u = s.units[id];
    return (
      u?.owner === player && u.status === 'battlefield' && attackEndangers(engine.scenario, s, u)
    );
  });
  return targets.flatMap((unit): AttackRisk[] => {
    const risk = chanceDestroyed(engine, s, unit, { t: 'pass' });
    if (risk < WORTH_SAYING) return [];
    const defended = defendable.includes(unit)
      ? chanceDestroyed(engine, s, unit, { t: 'command', command: 'allOutDefence', unit })
      : null;
    return [{ unit, left: healthLeft(engine.scenario, s.units[unit]!), risk, defended }];
  });
}

/** How often `unit` is destroyed when the reaction is answered with `answer`. */
function chanceDestroyed(engine: Engine, s: GameState, unit: UnitId, answer: Action): number {
  let dead = 0;
  for (let k = 1; k <= THROWS; k++) {
    const after = settle(engine, { ...s, rng: (s.rng + k * 2654435761) >>> 0 }, answer);
    if (after.units[unit]!.status !== 'battlefield') dead++;
  }
  return dead / THROWS;
}

/** The state once the waiting attacks have done their damage, any question on the way answered. */
function settle(engine: Engine, s: GameState, answer: Action): GameState {
  const at = s.stack.length - 2;
  let now = engine.apply(s, answer).state;
  for (let i = 0; i < 12; i++) {
    const frame = now.stack[at];
    if (frame?.t !== 'resolve' && frame?.t !== 'allocate') break;
    const d = engine.decision(now);
    if (!d) break;
    // A failed roll that can be thrown again is; rage dice are a question of their own later.
    const again =
      d.kind === 'reaction' ? d.options.find((o) => o.ability === 'glamourweave') : undefined;
    now = engine.apply(
      now,
      again
        ? { t: 'ability', unit: again.unit, abilityId: 'glamourweave' }
        : engine.defaultAction(now),
    ).state;
  }
  return now;
}

/** A chance in words: exact ones to the nearest 1%, thrown ones to the nearest 5%. */
export function percent(p: number, step: 1 | 5 = 1): string {
  if (p <= 0) return '0%';
  if (p >= 1) return '100%';
  const n = Math.round((p * 100) / step) * step;
  if (n <= 0) return `under ${step}%`;
  if (n >= 100) return `over ${100 - step}%`;
  return `${n}%`;
}
