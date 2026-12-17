/**
 * A question asked before damage points are allocated to a unit (DT4, Destined to Serve): the
 * player may take damage points out of the unit's damage pool. Like Fight Through the Pain, the
 * damage waits under the question: attack damage in its `allocate` frame, mortal damage in
 * `pendingMortal` (held until the action ends, then allocated through an `allocate` frame). A
 * faction registers a hook; games of armies no hook applies to play exactly as before.
 *
 * The hook asks with `pushPackChoice` (the allocate frame waits under the question); its answer
 * takes points off with `reduceWaitingDamage`, and the allocation resumes once the question is
 * answered (`settle` resumes an `allocate` frame left on top of the stack).
 */
import type { Ctx } from './ctx.js';
import type { GameState, Scenario, UnitState } from './types.js';

export interface DamagePoolHook {
  id: string;
  /**
   * True when `unit`'s owner may be asked before damage points are allocated to it now. Pure;
   * called for every allocation, so it must be quick for units it does not concern.
   */
  applies(scenario: Scenario, state: GameState, unit: UnitState): boolean;
  /** Asks the question (one `pushPackChoice`) about `amount` damage points for `unit`. */
  ask(ctx: Ctx, unit: UnitState, amount: number): void;
}

const HOOKS: DamagePoolHook[] = [];

export function registerDamagePoolHook(hook: DamagePoolHook): void {
  if (HOOKS.some((h) => h.id === hook.id)) {
    throw new Error(`damage pool hook ${hook.id} is already registered`);
  }
  HOOKS.push(hook);
}

/** The hook that asks about damage for `unit` now, if any. */
export function damagePoolHookFor(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): DamagePoolHook | undefined {
  if (HOOKS.length === 0) return undefined;
  return HOOKS.find((h) => h.applies(scenario, state, unit));
}

/**
 * Takes up to `points` damage points off the damage waiting for the unit being asked about (the
 * first entry of the `allocate` frame on top of the stack). Returns the points taken off.
 */
export function reduceWaitingDamage(ctx: Ctx, points: number): number {
  const frame = ctx.s.stack[ctx.s.stack.length - 1];
  if (frame?.t !== 'allocate' || frame.pending.length === 0 || points <= 0) return 0;
  const first = frame.pending[0]!;
  const taken = Math.min(points, first.amount);
  frame.pending = [{ ...first, amount: first.amount - taken }, ...frame.pending.slice(1)];
  return taken;
}
