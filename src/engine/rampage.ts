/**
 * Rampage abilities that an enemy unit's ability makes do nothing (A Tough Grot to Swallow). The one
 * who swallows it is asked once a Rampage ability has been declared: it then counts as used, and
 * whatever it was used in goes on without it.
 */
import { isRampageAbility } from './abilities/effects.js';
import { kindOfAbilityId } from './anyPhase.js';
import type { Ctx } from './ctx.js';
import { reactionOptions, unitOptions } from './decisions.js';
import type { Action, Decision, UnitState } from './types.js';

/** Whether the Rampage ability `rampager` has declared has no effect; it rolls its own dice. */
export type RampageSwallow = (ctx: Ctx, rampager: UnitState) => boolean;

const SWALLOWS: RampageSwallow[] = [];

export function registerRampageSwallow(swallow: RampageSwallow): void {
  SWALLOWS.push(swallow);
}

/** `unit` has declared a Rampage ability that no action of its own names: whether it is swallowed. */
export const rampageSwallowed = (ctx: Ctx, unit: UnitState): boolean =>
  SWALLOWS.some((swallow) => swallow(ctx, unit));

/** The unit and Rampage ability that `action` declares now, if it does. */
function rampageOf(ctx: Ctx, d: Decision, action: Action): { unit: UnitState; id: string } | null {
  const { scenario, s } = ctx;
  const top = s.stack[s.stack.length - 1];
  if (d.kind === 'packChoice') {
    // An End of Any Turn ability, used by answering its question.
    if (action.t !== 'choose' || action.value === '' || top?.t !== 'packChoice') return null;
    const unit = s.units[String(top.data?.['unit'])];
    const id = String(top.data?.['ability']);
    return unit && top.min === 0 && isRampageAbility(scenario, unit, id) ? { unit, id } : null;
  }
  if (action.t !== 'ability') return null;
  const unit = s.units[action.unit];
  const id = action.abilityId;
  if (!unit || !isRampageAbility(scenario, unit, id)) return null;
  const offered =
    d.kind === 'reaction' && top?.t === 'reaction'
      ? reactionOptions(scenario, s, top).some(
          (o) =>
            o.unit === unit.id && (o.abilityId === id || (o.ability ?? '') === kindOfAbilityId(id)),
        )
      : (d.kind === 'main' || d.kind === 'fightPick') &&
        unitOptions(scenario, s, unit.id).some((o) => o.t === 'ability' && o.abilityId === id);
  return offered ? { unit, id } : null;
}

/** Reaction windows whose abilities are worked out again each time they are shown. */
const STAYS_OPEN = /^(start:combat|phase:)/;

/**
 * What is left to do of `action` once a Rampage ability it declares may have been swallowed: the
 * action itself when it was not, null when nothing is left, or a pass of the question it answered.
 */
export function afterRampageSwallow(ctx: Ctx, d: Decision, action: Action): Action | null {
  if (SWALLOWS.length === 0) return action;
  const declared = rampageOf(ctx, d, action);
  if (!declared || !rampageSwallowed(ctx, declared.unit)) return action;
  const { unit, id } = declared;
  unit.abilitiesUsed = [...(unit.abilitiesUsed ?? []), id];
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), id];
  if (d.kind === 'packChoice') return { t: 'choose', value: '' };
  const waits = d.kind === 'reaction' && !STAYS_OPEN.test(d.trigger);
  return waits ? { t: 'pass' } : null;
}
