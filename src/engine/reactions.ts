import { COMMANDS } from '../rules/core/commands.js';
import { packEndOfShootingOptions } from './extensions.js';
import {
  answerCastReaction,
  answerChantReroll,
  ownUnbind,
  resolvePendingSpell,
} from './abilities/magic.js';
import { baseRollReactionId, useRollReaction } from './abilities/effects.js';
import {
  FIGHT_THROUGH_THE_PAIN_ID,
  allocateOne,
  allocatePending,
  resolveAttacks,
} from './combat.js';
import {
  GLAMOURWEAVE_REROLL_ID,
  HUNTMASTERS_STRIKE_ID,
  MERCILESS_AMBUSH_ID,
  RHYTHM_OF_THE_CHASE_ID,
} from './abilities/sylvaneth.js';
import {
  confirmMercilessAmbush,
  huntmastersStrike,
  mercilessAmbush,
  rhythmOfTheChase,
} from './relocating.js';
import { illegal, type Ctx } from './ctx.js';
import { rollAndPushCharge } from './commands.js';
import { beginAttacks, offerEnemyChargeReactions } from './placing.js';
import {
  endOfMovementAbilities,
  endOfPhaseAbilities,
  kindOfAbilityId,
  startOfCombatAbilities,
  useReactionAbility,
} from './anyPhase.js';
import { opponent, unitsOf } from './query.js';
import { spendRageToNegateDamage } from '../rules/core/fury.js';
import {
  type Action,
  type CommandId,
  type Frame,
  type ReactionOption,
  type UnitId,
} from './types.js';
import {
  canCounterCharge,
  canMagicalIntervention,
  canRally,
  canRedeploy,
  coveringFireAllocations,
  powerThroughTargets,
} from './eligibility.js';
import {
  counterCharge,
  coveringFire,
  magicalIntervention,
  furyOfTheForest,
  powerThrough,
  rally,
  redeploy,
  useCommandOn,
} from './commands.js';

export function answerReaction(ctx: Ctx, action: Action): void {
  const { s } = ctx;
  const reaction = s.stack[s.stack.length - 1];
  if (reaction?.t !== 'reaction') illegal('There is no reaction to answer.');

  const under = s.stack[s.stack.length - 2];

  // -1. Merciless Ambush: confirm (pay and roll) or cancel, before any dice are rolled.
  if (reaction.trigger.startsWith('ambush:')) {
    s.stack.pop();
    if (action.t === 'pass') return;
    const ok =
      action.t === 'ability' &&
      action.abilityId === MERCILESS_AMBUSH_ID &&
      reaction.options.some((o) => o.ability === 'mercilessAmbush' && o.unit === action.unit);
    if (!ok) illegal('Confirm Merciless Ambush or cancel it.');
    confirmMercilessAmbush(ctx, action.unit);
    return;
  }

  // 0. A Glamourweave re-roll: re-roll this failed roll, or keep it for a later one.
  if (under?.t === 'resolve' && reaction.options.some((o) => o.ability === 'glamourweave')) {
    let reroll: boolean;
    if (action.t === 'pass') reroll = false;
    else if (action.t === 'ability' && action.abilityId === GLAMOURWEAVE_REROLL_ID) reroll = true;
    else illegal('Re-roll the failed roll or keep it.');
    s.stack.pop(); // reaction
    const frame = s.stack.pop() as Extract<Frame, { t: 'resolve' }>;
    resolveAttacks(ctx, { ...frame, choices: [...(frame.choices ?? []), reroll] });
    return;
  }

  // 0b. Celestial Conduit and Coatl Familiar, offered when a spell is declared.
  if (under?.t === 'castReact') {
    answerCastReaction(ctx, action);
    return;
  }

  // 0c. Wyldwood Revenants, offered on a chanting roll of 1.
  if (under?.t === 'chantReact') {
    answerChantReroll(ctx, action);
    return;
  }

  // 1a. Spellmaster: the caster's own army may unbind its spell (the opponent has not).
  if (under?.t === 'spell' && reaction.trigger.startsWith('ownUnbind:')) {
    const opt =
      action.t === 'ability'
        ? reaction.options.find(
            (o) =>
              o.ability === 'pack' && o.unit === action.unit && o.abilityId === action.abilityId,
          )
        : undefined;
    if (action.t !== 'pass' && !opt) illegal('Unbind the spell or pass.');
    s.stack.pop(); // reaction
    const spellFrame = s.stack.pop() as Extract<Frame, { t: 'spell' }>;
    if (opt) ownUnbind(ctx, spellFrame, opt.unit, opt.abilityId!);
    else resolvePendingSpell(ctx, spellFrame);
    return;
  }

  // 1. Unbind reaction to a pending spell
  if (under?.t === 'spell') {
    if (action.t === 'ability' && action.abilityId === 'unbind') {
      const ok = reaction.options.some((o) => o.ability === 'unbind' && o.unit === action.unit);
      if (!ok) illegal('That unit cannot unbind this spell.');
      s.stack.pop(); // reaction
      const spellFrame = s.stack.pop() as Extract<Frame, { t: 'spell' }>;
      resolvePendingSpell(ctx, spellFrame, action.unit);
      return;
    }
    // A roll reaction taken with the unbind (Talismans of Shadow): the unbinder is `unit`.
    const withReaction =
      action.t === 'ability'
        ? reaction.options.find(
            (o) =>
              o.ability === 'pack' && o.unit === action.unit && o.abilityId === action.abilityId,
          )
        : undefined;
    if (withReaction) {
      const unbinder = s.units[withReaction.unit]!;
      const bonus = useRollReaction(ctx, withReaction.abilityId!, unbinder, 'unbind');
      if (bonus === null) illegal('That reaction is not available.');
      s.stack.pop(); // reaction
      const spellFrame = s.stack.pop() as Extract<Frame, { t: 'spell' }>;
      resolvePendingSpell(ctx, spellFrame, unbinder.id, bonus, withReaction.abilityId);
      return;
    }
    if (action.t === 'pass') {
      s.stack.pop(); // reaction
      const spellFrame = s.stack.pop() as Extract<Frame, { t: 'spell' }>;
      resolvePendingSpell(ctx, spellFrame);
      return;
    }
    illegal('Unbind the spell or pass.');
  }

  // 1b. A pack reaction to a declared charge (Bristling Attitude), then the charge roll.
  if (under?.t === 'chargeRoll') {
    if (action.t !== 'ability' && action.t !== 'pass') illegal('Use a reaction or pass.');
    s.stack.pop(); // reaction
    if (action.t === 'ability' && !useReactionAbility(ctx, reaction.options, action)) {
      illegal('That reaction is not available.');
    }
    // A reaction that asks a question first (Gauntlet of Serpents) leaves the charge roll waiting
    // under it: the answer rolls it, or not.
    if (s.stack[s.stack.length - 1]?.t !== 'chargeRoll') return;
    const frame = s.stack[s.stack.length - 1] as Extract<Frame, { t: 'chargeRoll' }>;
    // The charging army's own reactions (Destined for Battle): the opponent's come next, but not
    // on a Counter-charge, which they are not offered on.
    if (reaction.trigger.startsWith('ownCharge:') && s.units[frame.unit]!.owner === s.active) {
      offerEnemyChargeReactions(ctx, s.units[frame.unit]!);
      return;
    }
    s.stack.pop();
    rollAndPushCharge(ctx, s.units[frame.unit]!);
    return;
  }

  // 2. All-out Defence (and pack reactions) to pending attacks
  if (under?.t === 'resolve') {
    let defended: UnitId[] = [];
    // A pack reaction (Throngs of the Faithful) keeps the window open for the rest.
    if (action.t === 'ability') {
      if (!useReactionAbility(ctx, reaction.options, action)) {
        illegal('That reaction is not available.');
      }
      // One use of an ability offered in several ways (`ability#way`) takes them all away.
      const used = baseRollReactionId(action.abilityId);
      const several = used !== action.abilityId;
      const rest = reaction.options.filter(
        (o) =>
          !(
            o.ability === 'pack' &&
            (o.abilityId === action.abilityId ||
              (several && o.unit === action.unit && baseRollReactionId(o.abilityId!) === used))
          ),
      );
      if (rest.length > 0) {
        s.stack[s.stack.length - 1] = { ...reaction, options: rest };
        return;
      }
    } else if (action.t === 'command') {
      const ok = reaction.options.some(
        (o) => o.command === action.command && o.unit === action.unit,
      );
      if (!ok) illegal('That reaction is not available.');
      // Mantle of Entrails: All-out Defence with no effect defends nothing.
      if (useCommandOn(ctx, 'allOutDefence', s.units[action.unit]!)) defended = [action.unit];
    } else if (action.t !== 'pass') {
      illegal('Use a reaction or pass.');
    }
    s.stack.pop();
    const pending = s.stack.pop() as Extract<Frame, { t: 'resolve' }>;
    if (reaction.trigger.startsWith('ownAttack:')) resolveAttacks(ctx, pending);
    else beginAttacks(ctx, { ...pending, defended });
    return;
  }

  // 3. Fight Through the Pain before attack damage is allocated
  if (under?.t === 'allocate') {
    const option = reaction.options.find((o) => o.ability === 'fightThroughThePain')!;
    const incoming = option.damage ?? 0;
    let amount = incoming;
    if (action.t === 'ability' && action.abilityId === FIGHT_THROUGH_THE_PAIN_ID) {
      if (action.unit !== option.unit) illegal('Fight Through the Pain protects the unit hit.');
      const max = option.maxRageDice ?? 0;
      const dice = action.rageDice ?? max;
      if (!Number.isInteger(dice) || dice < 1 || dice > max) {
        illegal(`Spend between 1 and ${max} rage dice on Fight Through the Pain.`);
      }
      amount -= spendRageToNegateDamage(
        ctx,
        reaction.player,
        incoming,
        dice,
        s.units[option.unit],
      ).damageNegated;
    } else if (action.t !== 'pass') {
      illegal('Spend rage dice on Fight Through the Pain, or take the damage.');
    }
    s.stack.pop(); // reaction
    const frame = s.stack.pop() as Extract<Frame, { t: 'allocate' }>;
    allocateOne(ctx, frame, amount);
    allocatePending(ctx, frame);
    return;
  }

  // 4. Phase / move command reactions (rally, redeploy, coveringFire, counterCharge, magicalIntervention, powerThrough)
  s.stack.pop(); // pop reaction frame (leaving `endPhase` on the stack if present)
  if (action.t === 'pass') {
    // No Covering Fire: the pack's own shooting phase abilities are still to come.
    const packShots =
      reaction.trigger === 'phase:shooting' &&
      reaction.options.some((o) => o.command === 'coveringFire') &&
      packEndOfShootingOptions(ctx.scenario, s, reaction.player).length > 0;
    if (under?.t === 'endPhase' && !packShots) {
      s.reactionsOffered = [...(s.reactionsOffered ?? []), 'endPhasePassed'];
    }
    return;
  }
  // The start-of-combat window shows its abilities as they are now (`startOfCombatOptions`), not
  // as it opened: an earlier one may have brought a unit into range (Ceaseless Violence).
  const offered = reaction.window
    ? startOfCombatAbilities(ctx.scenario, s, reaction.player)
    : reaction.options;
  if (reaction.trigger === 'start:combat') keepWindowOpen(ctx, reaction, action);
  if (useReactionAbility(ctx, offered, action)) return;
  if (action.t === 'ability' && action.abilityId === HUNTMASTERS_STRIKE_ID) {
    const ok = reaction.options.some(
      (o) => o.ability === 'huntmastersStrike' && o.unit === action.unit,
    );
    if (!ok) illegal('That reaction is not available.');
    huntmastersStrike(ctx, action.unit);
    return;
  }
  if (action.t === 'ability' && action.abilityId === RHYTHM_OF_THE_CHASE_ID) {
    const opt = offered.find((o) => o.ability === 'rhythmOfTheChase' && o.unit === action.unit);
    if (!opt || (action.target && !opt.targets?.includes(action.target))) {
      illegal('That reaction is not available.');
    }
    rhythmOfTheChase(ctx, action.unit, action.target);
    return;
  }
  if (action.t === 'command') {
    const ok = reaction.options.some((o) => o.command === action.command && o.unit === action.unit);
    if (!ok) illegal('That reaction is not available.');
    executeReactionCommand(ctx, action.command, action.unit, action.target);
    return;
  }
  illegal('Use a reaction or pass.');
}

/**
 * The start-of-combat window stays open for its player after one ability: a player may use
 * several (Groundshaker and Rhythm of the Chase, say) before the next player is asked. Pushed
 * below anything the ability pushes; `settle` drops it when nothing is left.
 */
function keepWindowOpen(
  ctx: Ctx,
  reaction: Extract<Frame, { t: 'reaction' }>,
  action: Action,
): void {
  if (action.t === 'pass' || !('unit' in action)) return;
  const kind = action.t === 'ability' ? kindOfAbilityId(action.abilityId) : undefined;
  const options = reaction.options.filter(
    (o) =>
      !(
        o.unit === action.unit &&
        (action.t === 'command' ? o.command === action.command : o.ability === kind)
      ),
  );
  if (options.length > 0 || reaction.window) ctx.s.stack.push({ ...reaction, options });
}

export function executeReactionCommand(
  ctx: Ctx,
  command: CommandId,
  unitId: UnitId,
  targetId?: UnitId,
): void {
  switch (command) {
    case 'rally':
      rally(ctx, unitId);
      break;
    case 'redeploy':
      redeploy(ctx, unitId);
      // Once per phase: the window comes back without it (Scything Blade may be left).
      ctx.s.reactionsOffered = [...(ctx.s.reactionsOffered ?? []), 'redeploy'];
      break;
    case 'coveringFire':
      coveringFire(ctx, unitId);
      break;
    case 'counterCharge':
      counterCharge(ctx, unitId);
      break;
    case 'magicalIntervention':
      magicalIntervention(ctx, unitId);
      break;
    case 'powerThrough':
      powerThrough(ctx, unitId, targetId);
      break;
    case 'furyOfTheForest':
      furyOfTheForest(ctx, unitId);
      break;
    case 'mercilessAmbush':
      mercilessAmbush(ctx, unitId);
      break;
    default:
      illegal(`Command ${command} cannot be used here.`);
  }
}

export function offerEndOfPhaseReaction(ctx: Ctx): boolean {
  const { s } = ctx;
  const nonActive = opponent(s.active);
  const offered = s.reactionsOffered ?? [];
  if (offered.includes('endPhasePassed')) return false;

  if (s.phase === 'hero') {
    const options: ReactionOption[] = [];
    for (const u of unitsOf(s, nonActive)) {
      if (canMagicalIntervention(ctx.scenario, s, u)) {
        options.push({
          command: 'magicalIntervention',
          unit: u.id,
          cost: COMMANDS.magicalIntervention.cost,
        });
      }
      if (canRally(ctx.scenario, s, u)) {
        options.push({
          command: 'rally',
          unit: u.id,
          cost: COMMANDS.rally.cost,
        });
      }
    }
    // Any Hero Phase abilities (Lifebloom), after the active player has finished (Core 13.0, R13).
    options.push(...endOfPhaseAbilities(ctx.scenario, s, nonActive));
    if (options.length > 0) {
      if (s.stack[s.stack.length - 1]?.t !== 'endPhase') {
        s.stack.push({ t: 'endPhase' });
      }
      s.stack.push({
        t: 'reaction',
        player: nonActive,
        options,
        trigger: 'phase:hero',
      });
      return true;
    }
  }

  if (s.phase === 'movement') {
    // After the active player has finished all movement-phase activations: Redeploy (once per
    // phase) and Scything Blade (M4o) in one window, offered again with what is left after
    // one is used; passing ends both.
    const options: ReactionOption[] = [];
    if (!offered.includes('redeploy')) {
      for (const u of unitsOf(s, nonActive)) {
        if (canRedeploy(ctx.scenario, s, u)) {
          options.push({ command: 'redeploy', unit: u.id, cost: COMMANDS.redeploy.cost });
        }
      }
    }
    options.push(...endOfMovementAbilities(ctx.scenario, s, nonActive));
    if (options.length > 0) {
      if (s.stack[s.stack.length - 1]?.t !== 'endPhase') s.stack.push({ t: 'endPhase' });
      s.stack.push({ t: 'reaction', player: nonActive, options, trigger: 'phase:movement' });
      return true;
    }
  }

  if (s.phase === 'shooting' && !offered.includes('coveringFire')) {
    const turnHadActivity = unitsOf(s, s.active).some(
      (u) => u.moved !== null || u.shot || (u.castsUsed ?? 0) > 0,
    );
    if (turnHadActivity) {
      const units = unitsOf(s, nonActive).filter(
        (u) => coveringFireAllocations(ctx.scenario, s, u).length > 0,
      );
      if (units.length > 0) {
        s.reactionsOffered = [...offered, 'coveringFire'];
        s.stack.push({ t: 'endPhase' });
        s.stack.push({
          t: 'reaction',
          player: nonActive,
          options: units.map((u) => ({
            command: 'coveringFire',
            unit: u.id,
            cost: COMMANDS.coveringFire.cost,
          })),
          trigger: 'phase:shooting',
        });
        return true;
      }
    }
  }

  // Any Shooting Phase abilities of the pack army, after Covering Fire (Ghostly Howl).
  if (s.phase === 'shooting') {
    const options = packEndOfShootingOptions(ctx.scenario, s, nonActive);
    if (options.length > 0) {
      if (s.stack[s.stack.length - 1]?.t !== 'endPhase') s.stack.push({ t: 'endPhase' });
      s.stack.push({ t: 'reaction', player: nonActive, options, trigger: 'phase:shooting' });
      return true;
    }
  }

  if (s.phase === 'charge' && !offered.includes('counterCharge')) {
    const units = unitsOf(s, nonActive).filter((u) => canCounterCharge(ctx.scenario, s, u));
    if (units.length > 0) {
      s.reactionsOffered = [...offered, 'counterCharge'];
      s.stack.push({ t: 'endPhase' });
      s.stack.push({
        t: 'reaction',
        player: nonActive,
        options: units.map((u) => ({
          command: 'counterCharge',
          unit: u.id,
          cost: COMMANDS.counterCharge.cost,
        })),
        trigger: 'phase:charge',
      });
      return true;
    }
  }

  // Any Charge Phase abilities (Living Battering Ram), after the active player has finished and
  // after Counter-charge, for a unit that charged this turn (Core 13.0, R13).
  if (s.phase === 'charge') {
    const options = endOfPhaseAbilities(ctx.scenario, s, nonActive);
    if (options.length > 0) {
      if (s.stack[s.stack.length - 1]?.t !== 'endPhase') s.stack.push({ t: 'endPhase' });
      s.stack.push({ t: 'reaction', player: nonActive, options, trigger: 'phase:charge' });
      return true;
    }
  }

  if (s.phase === 'end' && !offered.includes('powerThrough')) {
    const units = unitsOf(s, nonActive).filter(
      (u) => powerThroughTargets(ctx.scenario, s, u).length > 0,
    );
    if (units.length > 0) {
      s.reactionsOffered = [...offered, 'powerThrough'];
      s.stack.push({ t: 'endPhase' });
      s.stack.push({
        t: 'reaction',
        player: nonActive,
        options: units.map((u) => ({
          command: 'powerThrough',
          unit: u.id,
          cost: COMMANDS.powerThrough.cost,
        })),
        trigger: 'phase:end',
      });
      return true;
    }
  }

  return false;
}
