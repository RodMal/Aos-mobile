import { pileInPrevented, shootDeclared } from './abilities/effects.js';
import { magicOptionsForUnit } from './abilities/magic.js';
import { allocatePending, checkAllocations, weaponTargets } from './combat.js';
import { illegal, type Ctx } from './ctx.js';
import { pileInDistance } from './movement.js';
import { opponent } from './query.js';
import { canUsePlaceOfPower } from './terrain.js';
import { type Action, type PlayerId, type UnitId } from './types.js';
import { currentFightTier, eligibleFighters } from './eligibility.js';
import { advanceEndlessGrowth } from '../rules/factions/sylvaneth.js';
import { advancePhase, finishTurn, startTurn } from './turns.js';
import { reactionOptions, unitOptions } from './decisions.js';
import { startAttacks } from './placing.js';
import { offerEndOfPhaseReaction } from './reactions.js';
import { askSetAblaze } from '../rules/core/setAblaze.js';

export function declareShoot(ctx: Ctx, action: Extract<Action, { t: 'shoot' }>): void {
  const { s } = ctx;
  const unit = s.units[action.unit];
  if (!unit || !unitOptions(ctx.scenario, s, action.unit).some((o) => o.t === 'shoot')) {
    illegal('That unit cannot shoot now.');
  }
  if (action.allocations.length === 0) illegal('Pick a target for at least one weapon.');
  checkAllocations(weaponTargets(ctx.scenario, s, unit, 'shoot'), action.allocations);
  unit.shot = true;
  shootDeclared(ctx, unit, action.allocations);
  startAttacks(ctx, unit, 'shoot', action.allocations, action.allOutAttack ?? false);
}

export function declareFight(ctx: Ctx, player: PlayerId, unitId: UnitId): void {
  const { s } = ctx;
  if (!eligibleFighters(ctx.scenario, s, player).some((u) => u.id === unitId)) {
    illegal('That unit cannot fight now.');
  }
  const tier = currentFightTier(ctx.scenario, s);
  s.units[unitId]!.fought = true;
  s.fightTier = tier;
  s.fightPicker = opponent(player);
  s.stack.push({ t: 'targets', unit: unitId, mode: 'fight' });
  // The Crusherguts: a unit that cannot make pile-in moves goes straight to its attacks.
  if (pileInPrevented(s, s.units[unitId]!)) return;
  s.stack.push({
    t: 'place',
    unit: unitId,
    reason: 'pileIn',
    allowance: pileInDistance(ctx.scenario, s, s.units[unitId]!),
    dice: [],
  });
}

export function declareTargets(ctx: Ctx, action: Extract<Action, { t: 'targets' }>): void {
  const { s } = ctx;
  const frame = s.stack[s.stack.length - 1];
  if (frame?.t !== 'targets') illegal('No unit is choosing targets.');
  const unit = s.units[frame.unit]!;
  checkAllocations(weaponTargets(ctx.scenario, s, unit, frame.mode), action.allocations);
  s.stack.pop();
  if (action.allocations.length === 0) {
    if (action.allOutAttack) illegal('All-out Attack needs at least one attack.');
    return;
  }
  if (frame.mode === 'shoot') shootDeclared(ctx, unit, action.allocations);
  startAttacks(ctx, unit, frame.mode, action.allocations, action.allOutAttack ?? false);
}

/** Settle completed helper frames (`targets` with no enemies, or `endPhase` after reactions). */
export function settle(ctx: Ctx): void {
  const { s } = ctx;
  for (;;) {
    const top = s.stack[s.stack.length - 1];
    if (!top) break;
    if (top.t === 'allocate') {
      // A question asked before damage was allocated (Destined to Serve) has been answered: the
      // allocation goes on.
      s.stack.pop();
      allocatePending(ctx, top);
      continue;
    }
    if (
      top.t === 'targets' &&
      weaponTargets(ctx.scenario, s, s.units[top.unit]!, top.mode).length === 0
    ) {
      s.stack.pop();
      ctx.events.push({
        t: 'note',
        text: `${s.units[top.unit]!.name} has no enemy in range to attack.`,
      });
      continue;
    }
    if (
      top.t === 'magicalIntervention' &&
      magicOptionsForUnit(ctx.scenario, s, s.units[top.unit]!).length === 0
    ) {
      const u = s.units[top.unit]!;
      u.magicalIntervention = false;
      s.stack.pop();
      continue;
    }
    if (
      top.t === 'place' &&
      top.reason === 'charge' &&
      s.units[top.unit]?.status !== 'battlefield'
    ) {
      // The charging unit was destroyed after its roll (Gauntlet of Serpents): no move is left.
      s.stack.pop();
      continue;
    }
    if (top.t === 'placeOfPower') {
      const u = s.units[top.hero];
      if (!u || !canUsePlaceOfPower(ctx.scenario, s, u)) {
        s.stack.pop();
        continue;
      }
    }
    if (top.t === 'endGrowth') {
      // Mortal damage held for Fight Through the Pain is allocated first (the caller loops).
      if ((s.pendingMortal?.length ?? 0) > 0) break;
      if (advanceEndlessGrowth(ctx, top)) break; // waiting for the player's choice
      s.stack.pop();
      continue;
    }
    if (top.t === 'setAblaze') {
      if ((s.pendingMortal?.length ?? 0) > 0) break;
      s.stack.pop();
      askSetAblaze(ctx, top.player);
      continue;
    }
    if (top.t === 'roundBegin') {
      if ((s.pendingMortal?.length ?? 0) > 0) break;
      s.stack.pop();
      startTurn(ctx);
      continue;
    }
    if (top.t === 'turnEnd') {
      // Mortal damage held for Fight Through the Pain is allocated first (the caller loops).
      if ((s.pendingMortal?.length ?? 0) > 0) break;
      s.stack.pop();
      finishTurn(ctx);
      continue;
    }
    if (
      top.t === 'reaction' &&
      (top.trigger === 'start:combat' || top.trigger.startsWith('phase:')) &&
      reactionOptions(ctx.scenario, s, top).length === 0
    ) {
      // What was resolved since it opened left nothing for this one to do.
      s.stack.pop();
      continue;
    }
    if (top.t === 'endPhase') {
      if (offerEndOfPhaseReaction(ctx)) {
        continue;
      }
      s.stack.pop();
      advancePhase(ctx);
      continue;
    }
    break;
  }
}
