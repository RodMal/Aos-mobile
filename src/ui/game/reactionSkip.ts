/**
 * Which reactions need no question: one the player asked not to hear about again this phase, one
 * already answered as part of a question about several units, and one that could not change
 * anything. Pure.
 */
import {
  aliveCount,
  expectedWeaponDamage,
  profileOf,
  type Decision,
  type GameState,
  type ReactionOption,
  type Scenario,
  type UnitId,
  type UnitState,
} from '../../engine/index.js';
import { painDefinitions, unitGrants } from '../../engine/abilities/effects.js';
import { supremeUnbindBonus } from '../../rules/factions/kroak.js';
import { destinyGain } from '../../rules/factions/tzeentchDestiny.js';
import { reactionGroups } from './reactionGroups.js';

type Reaction = Extract<Decision, { kind: 'reaction' }>;

const PAIN = 'Fight Through the Pain';

/** The commands and abilities the player will not be asked about until the phase ends. */
export interface Muted {
  phase: string;
  names: string[];
}

/** Rage dice the player set aside for units further on in the same damage, in order. */
export interface PainPlan {
  phase: string;
  attacker: UnitId;
  dice: { unit: UnitId; dice: number }[];
}

/** One phase of one turn, as a key. */
export function phaseKey(s: GameState): string {
  return `${s.round}:${s.turnIndex}:${s.phase}`;
}

/** The names a reaction offers, as its rows show them. */
export function offeredNames(options: readonly ReactionOption[]): string[] {
  return [
    ...reactionGroups(options).map((g) => g.name),
    ...(options.some((o) => o.ability === 'fightThroughThePain') ? [PAIN] : []),
  ];
}

/** `muted` with everything `d` offers added; a mute from another phase is dropped. */
export function mute(muted: Muted | null, s: GameState, d: Reaction): Muted {
  const phase = phaseKey(s);
  const before = muted?.phase === phase ? muted.names : [];
  return { phase, names: [...new Set([...before, ...offeredNames(d.options)])] };
}

/** True when a reaction of this kind can come again in the same phase. */
export function mayRepeat(trigger: string): boolean {
  return /^(shoot|fight|ownAttack|charge|move|spell|pain):/.test(trigger);
}

/** All-out Defence: the average damage it must save to be worth a question on its own... */
const WORTH_ASKING = 0.5;
/** ...unless this many times the average damage would destroy the unit. */
const DANGER = 3;

/** The average damage of the waiting attacks on `unit`, and how much of it All-out Defence saves. */
function defenceOdds(
  scenario: Scenario,
  s: GameState,
  attack: Extract<GameState['stack'][number], { t: 'resolve' }>,
  unit: UnitState,
): { taken: number; saved: number } {
  const attacker = s.units[attack.unit]!;
  const models = attacker.models.flatMap((m, i) => (m.alive ? [i] : []));
  const average = (allOutDefence: boolean) =>
    attack.allocations.reduce((sum, a) => {
      const weapon = profileOf(scenario, attacker).weapons.find((w) => w.id === a.weaponId);
      if (a.target !== unit.id || !weapon) return sum;
      return (
        sum +
        expectedWeaponDamage(scenario, s, attacker, unit, weapon, attack.mode, models, {
          allOutAttack: attack.allOutAttack,
          allOutDefence,
          ...(attack.coveringFire ? { coveringFire: true } : {}),
        })
      );
    }, 0);
  const taken = average(false);
  return { taken, saved: taken - average(true) };
}

/** True when the attacks waiting under a reaction, at several times their average, destroy `unit`. */
export function attackEndangers(scenario: Scenario, s: GameState, unit: UnitState): boolean {
  const under = s.stack[s.stack.length - 2];
  if (under?.t !== 'resolve') return false;
  const left = aliveCount(unit) * profileOf(scenario, unit).health - unit.damage;
  return defenceOdds(scenario, s, under, unit).taken * DANGER >= left;
}

/** False when using `o` could change nothing that matters: see each case for what that means. */
export function couldMatter(
  scenario: Scenario,
  s: GameState,
  player: 0 | 1,
  o: ReactionOption,
): boolean {
  if (o.cost > s.players[player].cp) return false;
  const under = s.stack[s.stack.length - 2];
  const unit = s.units[o.unit];
  if (!unit) return true;
  const left = aliveCount(unit) * profileOf(scenario, unit).health - unit.damage;
  if (o.command === 'allOutDefence' && under?.t === 'resolve') {
    const { taken, saved } = defenceOdds(scenario, s, under, unit);
    // Less than half a point on average, on a unit the attack does not endanger, is not worth a
    // question; nor is a save the bonus cannot better.
    return saved >= WORTH_ASKING || (saved > 1e-9 && taken * DANGER >= left);
  }
  // Master of Destiny on attacks: a 6 worth less than half a point of damage is not asked about.
  const gain = o.ability === 'pack' ? destinyGain(scenario, s, o) : null;
  if (gain !== null) return gain >= WORTH_ASKING;
  if (o.ability === 'unbind' && under?.t === 'spell') {
    // The most this unit can roll must beat the casting roll.
    const bonus =
      supremeUnbindBonus(scenario, unit) + (unitGrants(scenario, s, unit).unbindBonus ?? 0);
    return 12 + bonus > under.roll;
  }
  if (o.ability === 'fightThroughThePain') {
    // Each die stops at most 1 damage: too few to save the unit's last model change nothing.
    if (painDefinitions(scenario, unit).length > 0) return true;
    return (o.damage ?? 0) - (o.maxRageDice ?? 0) < left;
  }
  return true;
}

/** The dice set aside for this question, or null when it was not part of the plan. */
export function plannedPain(plan: PainPlan | null, s: GameState, o: ReactionOption): number | null {
  const under = s.stack[s.stack.length - 2];
  if (!plan || under?.t !== 'allocate') return null;
  if (plan.phase !== phaseKey(s) || plan.attacker !== under.attacker) return null;
  const entry = plan.dice.find((p) => p.unit === o.unit);
  return entry ? Math.min(entry.dice, o.maxRageDice ?? 0, o.damage ?? 0) : null;
}

/** The plan once the question about `unit` is answered: that entry and those before it are gone. */
export function afterPain(plan: PainPlan | null, unit: UnitId): PainPlan | null {
  if (!plan) return null;
  const at = plan.dice.findIndex((p) => p.unit === unit);
  const dice = plan.dice.slice(at + 1);
  return dice.length > 0 ? { ...plan, dice } : null;
}

/** Every unit whose owner will be asked about rage dice for the damage now waiting, in order. */
export function painQuestions(
  scenario: Scenario,
  s: GameState,
  option: ReactionOption,
): { unit: UnitId; damage: number }[] {
  const first = { unit: option.unit, damage: option.damage ?? 0 };
  const under = s.stack[s.stack.length - 2];
  if (under?.t !== 'allocate') return [first];
  const owner = s.units[option.unit]!.owner;
  const later = under.pending.slice(1).flatMap((p) => {
    const u = s.units[p.target]!;
    const asks =
      u.owner === owner &&
      u.status === 'battlefield' &&
      p.amount > 0 &&
      !profileOf(scenario, u).isFactionTerrain &&
      !unitGrants(scenario, s, u).noFightThroughThePain;
    return asks ? [{ unit: p.target, damage: p.amount }] : [];
  });
  return [first, ...later];
}

/** True when `d` can be passed without asking the player. */
export function skipsReaction(
  scenario: Scenario,
  s: GameState,
  d: Reaction,
  muted: Muted | null,
  askEvery: boolean,
): boolean {
  // Nothing left to use (Smoke and Mirrors took the only unit that could).
  if (d.options.length === 0) return true;
  // The player's own move, waiting for a yes: always asked.
  if (d.trigger.startsWith('ambush:')) return false;
  if (muted?.phase === phaseKey(s) && mayRepeat(d.trigger)) {
    const names = offeredNames(d.options);
    if (names.length > 0 && names.every((n) => muted.names.includes(n))) return true;
  }
  return !askEvery && d.options.every((o) => !couldMatter(scenario, s, d.player, o));
}
