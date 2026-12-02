/**
 * Shared helpers for battleplan twist choices (`BattleplanChoiceFrame`), kept separate from
 * `index.ts` so individual battleplan modules can push choices without circular imports.
 */
import { illegal, type Ctx } from '../../engine/ctx.js';
import type { Action, BattleplanChoiceFrame } from '../../engine/types.js';

/** The engine's default answer to a battleplan twist question. */
export function defaultBattleplanChoice(frame: BattleplanChoiceFrame): Action {
  if (frame.defaults) {
    return frame.defaults.length === 0 && frame.min === 0
      ? { t: 'pass' }
      : { t: 'choose', value: frame.defaults.join(',') };
  }
  if (frame.min === 0) return { t: 'pass' };
  return {
    t: 'choose',
    value: frame.options
      .slice(0, frame.min)
      .map((o) => o.id)
      .join(','),
  };
}

/** The option ids a `choose` (or `pass`) answer to a battleplan question names, validated. */
export function parseBattleplanChoice(frame: BattleplanChoiceFrame, action: Action): string[] {
  if (action.t === 'pass') {
    if (frame.min > 0) illegal(`${frame.title}: pick at least ${frame.min}.`);
    return [];
  }
  if (action.t !== 'choose') illegal(`${frame.title}: choose an option.`);
  const ids = action.value === '' ? [] : action.value.split(',');
  if (new Set(ids).size !== ids.length) illegal(`${frame.title}: an option is picked twice.`);
  for (const id of ids) {
    if (!frame.options.some((o) => o.id === id)) {
      illegal(`${frame.title}: "${id}" is not an option.`);
    }
  }
  if (ids.length < frame.min || ids.length > frame.max) {
    illegal(
      frame.min === frame.max
        ? `${frame.title}: pick exactly ${frame.min}.`
        : `${frame.title}: pick ${frame.min} to ${frame.max}.`,
    );
  }
  return ids;
}

/** Pushes a battleplan twist question onto the stack, verifying its default answer is legal. */
export function pushBattleplanChoice(ctx: Ctx, frame: Omit<BattleplanChoiceFrame, 't'>): void {
  if (frame.options.length === 0 && frame.min > 0) {
    throw new Error(`battleplan ${frame.battleplanId}: question "${frame.key}" has no options`);
  }
  const full: BattleplanChoiceFrame = { t: 'battleplanChoice', ...frame };
  try {
    parseBattleplanChoice(full, defaultBattleplanChoice(full));
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    throw new Error(
      `battleplan ${frame.battleplanId}: question "${frame.key}" has illegal defaults (${why})`,
      { cause: e },
    );
  }
  ctx.s.stack.push(full);
}
