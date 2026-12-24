/**
 * The reaction panel's rows: one per command or ability, with every unit (and target) it may be
 * used on, and who a reaction is about, for the arrows on the board. Pure.
 */
import type { Action, GameState, ReactionOption, UnitId } from '../../engine/index.js';
import {
  ARMOUR_CRUNCHER_ID,
  ARMOUR_CRUNCHER_ROLL_ID,
  COATL_FAMILIAR_ID,
  GROUNDSHAKER_ID,
  GUARDIAN_OF_THE_GLADES_ID,
  HUNTMASTERS_STRIKE_ID,
  LIFEBLOOM_ID,
  LIVING_BATTERING_RAM_ID,
  MERCILESS_AMBUSH_ID,
  RHYTHM_OF_THE_CHASE_ID,
  SCYTHING_BLADE_ID,
  VENGEFUL_FOREST_SPIRITS_ID,
  WYLDWOOD_REVENANTS_ID,
} from '../../engine/index.js';
import { COMMANDS } from '../../rules/core/commands.js';
import { COMMAND_NAMES } from './eventText.js';

/** One way to use a row: a unit, and a target when the ability names one. */
export interface ReactionChoice {
  unit: UnitId;
  target?: UnitId;
  action: Action;
}

/** One row of the panel. */
export interface ReactionGroup {
  /** The command's or ability's name; also the row's key. */
  name: string;
  /** What it does, in a line. */
  effect?: string;
  cost: number;
  testId?: string;
  choices: ReactionChoice[];
  /** Bound for the Great Oubliette: several targets are picked, then used at once. */
  multi?: ReactionOption;
}

interface Named {
  name: string;
  effect?: string;
  testId: string;
  abilityId: string;
}

/** The abilities the panel knows, by the engine's short name. */
const ABILITIES: Partial<Record<NonNullable<ReactionOption['ability']>, Named>> = {
  unbind: {
    name: 'Unbind',
    effect: 'Roll 2D6: beat the casting roll and the spell has no effect.',
    testId: 'unbind',
    abilityId: 'unbind',
  },
  huntmastersStrike: {
    name: "Huntmaster's Strike",
    testId: 'huntmasters-strike',
    abilityId: HUNTMASTERS_STRIKE_ID,
  },
  rhythmOfTheChase: {
    name: 'Rhythm of the Chase',
    testId: 'rhythm-of-the-chase',
    abilityId: RHYTHM_OF_THE_CHASE_ID,
  },
  scythingBlade: {
    name: 'Scything Blade',
    effect: 'Move in a straight line: D6 mortal damage on a 2+ to units it passes across.',
    testId: 'scything-blade',
    abilityId: SCYTHING_BLADE_ID,
  },
  lifebloom: {
    name: 'Lifebloom',
    effect: 'Heal 2D6.',
    testId: 'lifebloom',
    abilityId: LIFEBLOOM_ID,
  },
  livingBatteringRam: {
    name: 'Living Battering Ram',
    testId: 'living-battering-ram',
    abilityId: LIVING_BATTERING_RAM_ID,
  },
  groundshaker: { name: 'Groundshaker', testId: 'groundshaker', abilityId: GROUNDSHAKER_ID },
  armourCruncher: {
    name: 'Armour Cruncher (spend a rage dice)',
    testId: 'armour-cruncher',
    abilityId: ARMOUR_CRUNCHER_ID,
  },
  armourCruncherRoll: {
    name: 'Armour Cruncher (roll a dice)',
    testId: 'armour-cruncher-roll',
    abilityId: ARMOUR_CRUNCHER_ROLL_ID,
  },
  mercilessAmbush: {
    name: 'Merciless Ambush',
    effect: 'Pay and roll the charge.',
    testId: 'merciless-ambush-confirm',
    abilityId: MERCILESS_AMBUSH_ID,
  },
  guardianOfTheGlades: {
    name: 'Guardian Of The Glades',
    effect:
      'Add 2 to the charge roll. The charge must end within ½" of an enemy in combat with another of your Sylvaneth Heroes.',
    testId: 'guardian-of-the-glades',
    abilityId: GUARDIAN_OF_THE_GLADES_ID,
  },
  wyldwoodRevenants: {
    name: 'Wyldwood Revenants',
    effect: 'Re-roll the 1.',
    testId: 'wyldwood-revenants',
    abilityId: WYLDWOOD_REVENANTS_ID,
  },
  coatlFamiliar: {
    name: 'Coatl Familiar',
    effect: 'Use a 7 instead of rolling.',
    testId: 'coatl-familiar',
    abilityId: COATL_FAMILIAR_ID,
  },
};

/** The row an option belongs to, before its choices are filled in. */
function rowOf(o: ReactionOption): ReactionGroup | null {
  if (o.command) {
    return {
      name: COMMAND_NAMES[o.command],
      effect: COMMANDS[o.command].effect,
      cost: o.cost,
      choices: [{ unit: o.unit, action: { t: 'command', command: o.command, unit: o.unit } }],
    };
  }
  if (o.ability === 'oubliette') {
    return {
      name: 'Bound for the Great Oubliette',
      cost: 0,
      testId: 'bound-oubliette',
      choices: [],
      multi: o,
    };
  }
  if (o.ability === 'vengefulForestSpirits') {
    const n = (o.targets ?? []).length;
    return {
      name: 'Vengeful Forest Spirits',
      effect: `D3 mortal damage on a 2+ to ${n} enemy ${n === 1 ? 'unit' : 'units'} within 3".`,
      cost: 0,
      testId: 'vengeful-forest-spirits',
      choices: [
        {
          unit: o.unit,
          action: { t: 'ability', unit: o.unit, abilityId: VENGEFUL_FOREST_SPIRITS_ID },
        },
      ],
    };
  }
  const known =
    o.ability === 'pack' && o.abilityId
      ? { name: o.name ?? o.abilityId, testId: 'pack-ability', abilityId: o.abilityId }
      : o.ability && ABILITIES[o.ability];
  if (!known) return null;
  const base = { t: 'ability' as const, unit: o.unit, abilityId: known.abilityId };
  // Only these name a target; the others list whom they affect, or nobody.
  const aims = !!o.targets?.length && o.ability !== 'mercilessAmbush';
  return {
    name: known.name,
    ...('effect' in known && known.effect ? { effect: known.effect } : {}),
    cost: o.cost,
    testId: known.testId,
    choices: aims
      ? o.targets!.map((target) => ({ unit: o.unit, target, action: { ...base, target } }))
      : [{ unit: o.unit, action: base }],
  };
}

/** One row per command or ability, in the order the engine offers them. */
export function reactionGroups(options: readonly ReactionOption[]): ReactionGroup[] {
  const rows = new Map<string, ReactionGroup>();
  for (const o of options) {
    const row = rowOf(o);
    if (!row) continue;
    // Two rows may share a name only when they are the same thing at the same price.
    const key = `${row.name}:${row.cost}:${row.multi ? o.unit : ''}`;
    const known = rows.get(key);
    if (known) known.choices.push(...row.choices);
    else rows.set(key, row);
  }
  return [...rows.values()];
}

/** The unit a tap on the board means for a choice: its target if it has one, else its unit. */
export function choiceUnit(c: ReactionChoice): UnitId {
  return c.target ?? c.unit;
}

/**
 * The units the acting unit has aimed at while a reaction waits: the targets of the attacks or of
 * the spell under it on the stack. Empty when it aims at nobody (a move, a charge).
 */
export function reactionTargets(state: GameState): UnitId[] {
  const frame = state.stack[state.stack.length - 2];
  if (!frame) return [];
  let ids: (UnitId | undefined)[] = [];
  if (frame.t === 'resolve') ids = frame.allocations.map((a) => a.target);
  else if (frame.t === 'spell') ids = [frame.target, ...(frame.targets ?? [])];
  else if (frame.t === 'castReact') ids = [frame.action.target, ...(frame.action.targets ?? [])];
  return [...new Set(ids)].filter((id): id is UnitId => !!id && !!state.units[id]);
}

/** The panel's heading: what kind of thing is being reacted to. */
export function reactionTitle(trigger: string): string {
  const kind = /^[A-Za-z]+/.exec(trigger)?.[0];
  switch (kind) {
    case 'shoot':
      return 'Enemy shooting';
    case 'fight':
      return 'Enemy attack';
    case 'charge':
      return 'Enemy charge';
    case 'move':
      return 'Enemy move';
    case 'spell':
      return 'Enemy spell';
    case 'ownUnbind':
    case 'declare':
      return 'Your spell';
    case 'chant':
      return 'Your prayer';
    case 'ownAttack':
      return 'Your attack';
    case 'ownCharge':
    case 'ambush':
      return 'Your charge';
    case 'start':
      return 'Start of combat';
    case 'end':
      return 'End of the turn';
    case 'phase':
      return 'End of the phase';
    default:
      return 'Reaction';
  }
}
