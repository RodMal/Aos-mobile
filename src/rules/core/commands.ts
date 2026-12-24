/**
 * The command table and the restrictions every command shares (GHB 2026-27, Commands
 * 2026-27, 1.2): "Each unit can only use 1 command in each phase, each command can only be
 * used 1 time by each army in each phase, and you must spend a number of command points
 * equal to the command point cost to use a command."
 *
 * Ported from aos-webapp `rules/commands.ts`. Only the four commands of milestone M2 are
 * playable; the rest are listed so the UI can name them, with `implemented: false`.
 */
import type { CommandId, GameState, Phase, PlayerId, UnitState } from '../../engine/types.js';

export type CommandTurn = 'your' | 'enemy' | 'any';

export interface CommandDefinition {
  id: CommandId;
  name: string;
  cost: number;
  phases: Phase[];
  turn: CommandTurn;
  implemented: boolean;
  effect: string;
}

export const COMMANDS: Record<CommandId, CommandDefinition> = {
  rally: {
    id: 'rally',
    name: 'Rally',
    cost: 1,
    phases: ['hero'],
    turn: 'any',
    implemented: true,
    effect:
      'A unit not in combat makes 6 rally rolls; each 4+ is a rally point. Heal 1 per point, or return a slain model for points equal to its Health.',
  },
  atTheDouble: {
    id: 'atTheDouble',
    name: 'At the Double',
    cost: 1,
    phases: ['movement'],
    turn: 'your',
    implemented: true,
    effect: 'A unit that runs does not make a run roll: it counts as 6.',
  },
  allOutAttack: {
    id: 'allOutAttack',
    name: 'All-out Attack',
    cost: 1,
    phases: ['shooting', 'combat'],
    turn: 'any',
    implemented: true,
    effect:
      'Add 1 to hit rolls for that attack, including Companion weapons. Subtract 1 from save rolls for the unit until the end of the turn.',
  },
  allOutDefence: {
    id: 'allOutDefence',
    name: 'All-out Defence',
    cost: 1,
    phases: ['shooting', 'combat'],
    turn: 'any',
    implemented: true,
    effect: 'Reaction when a unit is targeted: add 1 to its save rolls for those attacks.',
  },
  forwardToVictory: {
    id: 'forwardToVictory',
    name: 'Forward to Victory',
    cost: 1,
    phases: ['charge'],
    turn: 'your',
    implemented: true,
    effect: 'Re-roll the charge roll.',
  },
  redeploy: {
    id: 'redeploy',
    name: 'Redeploy',
    cost: 1,
    phases: ['movement'],
    turn: 'enemy',
    implemented: true,
    effect: 'A unit not in combat moves up to D6".',
  },
  counterCharge: {
    id: 'counterCharge',
    name: 'Counter-charge',
    cost: 2,
    phases: ['charge'],
    turn: 'enemy',
    implemented: true,
    effect: 'A unit not in combat charges in the enemy charge phase.',
  },
  coveringFire: {
    id: 'coveringFire',
    name: 'Covering Fire',
    cost: 1,
    phases: ['shooting'],
    turn: 'enemy',
    implemented: true,
    effect: 'A unit shoots the closest enemy unit with -1 to hit.',
  },
  magicalIntervention: {
    id: 'magicalIntervention',
    name: 'Magical Intervention',
    cost: 1,
    phases: ['hero'],
    turn: 'enemy',
    implemented: true,
    effect: 'A Wizard or Priest casts or chants in the enemy hero phase at -1.',
  },
  powerThrough: {
    id: 'powerThrough',
    name: 'Power Through',
    cost: 1,
    phases: ['end'],
    turn: 'any',
    implemented: true,
    effect: 'A unit that charged inflicts D3 mortal damage on a weaker enemy and moves.',
  },
  furyOfTheForest: {
    id: 'furyOfTheForest',
    name: 'Fury of The Forest',
    cost: 1,
    phases: ['combat'],
    turn: 'enemy',
    implemented: true,
    effect:
      'A Sylvaneth unit wholly within the creeping overgrowth and in combat with only 1 enemy unit has Strike-first for the rest of the turn.',
  },
  landAwakens: {
    id: 'landAwakens',
    name: 'The Land Awakens',
    cost: 1,
    phases: ['end'],
    turn: 'your',
    implemented: true,
    effect:
      'A destroyed non-Hero Revenant Infantry or Dryads unit: set up a replacement unit with half its models (rounding up) wholly within the creeping overgrowth and more than 9" from all enemy units.',
  },
  goddessOfLife: {
    id: 'goddessOfLife',
    name: 'The Goddess Of Life',
    cost: 2,
    phases: ['movement'],
    turn: 'your',
    implemented: true,
    effect:
      'Once per battle, even if destroyed: set up a replacement unit with 8 damage points allocated to it (no ward rolls) wholly within the creeping overgrowth and more than 9" from all enemy units.',
  },
  mercilessAmbush: {
    id: 'mercilessAmbush',
    name: 'Merciless Ambush',
    cost: 1,
    phases: ['charge'],
    turn: 'your',
    implemented: true,
    effect:
      'A unit not in combat that has not run or retreated makes a charge roll of 2D6, then may be set up again within 1/2" of an enemy unit and wholly within X" of a terrain feature that has a friendly overgrown token, X being the charge roll. If it is, it has charged.',
  },
  fromTheDepths: {
    id: 'fromTheDepths',
    name: 'From the Depths of the Cauldron',
    cost: 1,
    phases: ['hero'],
    turn: 'your',
    implemented: true,
    effect:
      "Redd the Maw: a visible friendly non-Hero Ogor Mawtribes unit wholly within 12\" can use 'Eat 'Em Alive' at once, as if it were the end of the turn and it were eligible.",
  },
  rightMotivation: {
    id: 'rightMotivation',
    name: 'The Right Motivation',
    cost: 1,
    phases: ['combat'],
    turn: 'any',
    implemented: true,
    effect:
      'Morga the Mighty: a visible friendly Ogor Mawtribes Infantry unit wholly within 12" gets, for the rest of the turn: while it has had no damage points allocated this phase, 1 mortal damage on the attacking unit for each unmodified hit roll of 1 for a combat attack that targets it; once it has, +1 Attacks for its melee weapons.',
  },
  silverSummoner: {
    id: 'silverSummoner',
    name: 'Silver Summoner',
    cost: 1,
    phases: ['movement'],
    turn: 'your',
    implemented: true,
    effect:
      'A destroyed friendly non-Warflock Arcanite unit: set up a replacement unit with half its models (rounding up) more than 9" from all enemy units and wholly within 12" of a friendly Argent Shard visible to the Hero.',
  },
  summonDaemonsOfTzeentch: {
    id: 'summonDaemonsOfTzeentch',
    name: 'Summon Daemons of Tzeentch',
    cost: 1,
    phases: ['movement'],
    turn: 'your',
    implemented: true,
    effect:
      'Once per turn for the army, the Lord of Change: a destroyed friendly non-Hero non-Unique Disciples of Tzeentch Daemon unit comes back as a replacement unit with half its models (rounding up), wholly within 12" of the Lord of Change and more than 9" from all enemy units.',
  },
  etherealTranslocation: {
    id: 'etherealTranslocation',
    name: 'Ethereal Translocation',
    cost: 1,
    phases: ['movement'],
    turn: 'your',
    implemented: true,
    effect:
      'Once per turn for the army, a friendly Nighthaunt unit that is not in combat is removed from the battlefield and set up again more than 9" from all enemy units.',
  },
  valorousIntervention: {
    id: 'valorousIntervention',
    name: 'Valorous Intervention',
    cost: 1,
    phases: ['combat'],
    turn: 'any',
    implemented: true,
    effect:
      'The Light of Eltharion, when not in combat: it is set up again within 1" of a friendly Lumineth Realm-lords unit that is in combat, in combat itself, and counts as having charged.',
  },
  imbuedWithArcaneFire: {
    id: 'imbuedWithArcaneFire',
    name: 'Imbued with Arcane Fire',
    cost: 1,
    phases: ['combat'],
    turn: 'any',
    implemented: true,
    effect:
      'Once per turn for the army, the Magister: a visible friendly Arcanite unit wholly within 12" of it has Crit (Mortal) on its melee weapons until the start of your next turn.',
  },
  furyOfThePack: {
    id: 'furyOfThePack',
    name: 'Fury of the Pack',
    cost: 1,
    phases: ['combat'],
    turn: 'any',
    implemented: true,
    effect:
      'Saurus Scar-Veteran on Aggradon: a visible friendly Aggradon Lancers unit wholly within 12" gets, for the rest of the turn, +1 Attacks for its Companion weapons for each of its models that is slain; it cannot use commands for the rest of the phase.',
  },
  summonLoyalSubjects: {
    id: 'summonLoyalSubjects',
    name: 'Summon Loyal Subjects',
    cost: 1,
    phases: ['movement'],
    turn: 'your',
    implemented: true,
    effect:
      'Once per turn for the army, an Abhorrant: a destroyed friendly Serfs or Knights unit comes back as a replacement unit with half its models (rounding up), set up wholly within 6" of a battlefield edge and more than 9" from all enemy units.',
  },
};

/**
 * Why `player` cannot use `command` with `unit` right now, or null if they can. Checks the
 * timing (phase and whose turn), the cost and the once-per-phase limits; command-specific
 * conditions (Rally's "not in combat") are checked by the caller.
 */
export function commandBlocker(
  state: GameState,
  player: PlayerId,
  command: CommandId,
  unit: UnitState,
  extraCost = 0,
  /** The command is for a unit that may be off the battlefield (The Land Awakens, The Goddess Of Life). */
  destroyedUnit = false,
): string | null {
  const def = COMMANDS[command];
  if (!def.implemented) return `${def.name} is not available yet.`;
  if (!def.phases.includes(state.phase)) return `${def.name} cannot be used in this phase.`;
  if (def.turn === 'your' && state.active !== player) return `${def.name} is used in your turn.`;
  if (def.turn === 'enemy' && state.active === player) {
    return `${def.name} is used in the enemy turn.`;
  }
  if (
    unit.owner !== player ||
    (destroyedUnit ? unit.status === 'reserve' : unit.status !== 'battlefield') ||
    unit.isManifestation
  ) {
    return `${unit.name} cannot use commands.`;
  }
  if (state.players[player].cp < def.cost + extraCost) {
    return `${def.name} costs ${def.cost + extraCost} CP${extraCost ? ' (Creeping Dread)' : ''}.`;
  }
  if ((state.players[player].commandsUsed ?? []).includes(command)) {
    return `${def.name} has already been used this phase.`;
  }
  if (unit.commandUsed) return `${unit.name} has already used a command this phase.`;
  return null;
}

/** Spends the cost and records the use against the army and the unit. Mutates `state`. */
export function payCommand(
  state: GameState,
  player: PlayerId,
  command: CommandId,
  unit: UnitState,
  extraCost = 0,
) {
  const p = state.players[player];
  p.cp -= COMMANDS[command].cost + extraCost;
  p.commandsUsed = [...(p.commandsUsed ?? []), command];
  unit.commandUsed = command;
}

/** Clears the once-per-phase records. Mutates `state`. */
export function clearPhaseCommands(state: GameState): void {
  for (const p of state.players) p.commandsUsed = [];
  for (const id of state.unitOrder) state.units[id]!.commandUsed = null;
}
