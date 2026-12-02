/**
 * Registry of implemented GHB 2026-27 battleplans and shared helpers for battleplan choice frames.
 */
import { battlefieldFor, type Battlefield } from '../../data/battlefield.js';
import { illegal, type Ctx } from '../../engine/ctx.js';
import type { Action } from '../../engine/types.js';
import { AVALANCHE_OF_ASH_RULES } from './avalancheOfAsh.js';
import { BLOODSTAINED_COASTS_RULES } from './bloodstainedCoasts.js';
import { defaultBattleplanChoice, parseBattleplanChoice, pushBattleplanChoice } from './choice.js';
import { CURSE_OF_THE_GNAW_RULES } from './curseOfTheGnaw.js';
import { ESCAPE_FROM_THE_COAST_RULES } from './escapeFromTheCoast.js';
import { INTO_THE_FIRE_RULES } from './intoTheFire.js';
import { POWER_OF_THE_REALMS_RULES } from './powerOfTheRealms.js';
import { TREACHEROUS_GROUND_RULES } from './treacherousGround.js';
import type { BattleplanRules } from './types.js';
import { WHATS_YOURS_IS_OURS_RULES } from './whatsYoursIsOurs.js';

export type { BattleplanRules, ScoreLine } from './types.js';
export { AVALANCHE_OF_ASH_RULES } from './avalancheOfAsh.js';
export { BLOODSTAINED_COASTS_RULES } from './bloodstainedCoasts.js';
export { CURSE_OF_THE_GNAW_RULES } from './curseOfTheGnaw.js';
export { ESCAPE_FROM_THE_COAST_RULES } from './escapeFromTheCoast.js';
export { INTO_THE_FIRE_RULES } from './intoTheFire.js';
export { POWER_OF_THE_REALMS_RULES } from './powerOfTheRealms.js';
export { TREACHEROUS_GROUND_RULES } from './treacherousGround.js';
export { WHATS_YOURS_IS_OURS_RULES } from './whatsYoursIsOurs.js';
export { defaultBattleplanChoice, parseBattleplanChoice, pushBattleplanChoice };

const BATTLEPLAN_REGISTRY: Record<string, BattleplanRules> = {
  [INTO_THE_FIRE_RULES.id]: INTO_THE_FIRE_RULES,
  [BLOODSTAINED_COASTS_RULES.id]: BLOODSTAINED_COASTS_RULES,
  [AVALANCHE_OF_ASH_RULES.id]: AVALANCHE_OF_ASH_RULES,
  [WHATS_YOURS_IS_OURS_RULES.id]: WHATS_YOURS_IS_OURS_RULES,
  [CURSE_OF_THE_GNAW_RULES.id]: CURSE_OF_THE_GNAW_RULES,
  [TREACHEROUS_GROUND_RULES.id]: TREACHEROUS_GROUND_RULES,
  [ESCAPE_FROM_THE_COAST_RULES.id]: ESCAPE_FROM_THE_COAST_RULES,
  [POWER_OF_THE_REALMS_RULES.id]: POWER_OF_THE_REALMS_RULES,
};

/** True when a rules implementation is registered for `battlefieldId`. */
export function hasBattleplanRules(battlefieldId: string): boolean {
  return Object.prototype.hasOwnProperty.call(BATTLEPLAN_REGISTRY, battlefieldId);
}

/**
 * The rules for a battleplan id. Throws if no rules are registered for that id (never silently
 * falls back to Into the Fire).
 */
export function battleplanRules(battlefieldId: string): BattleplanRules {
  if (!hasBattleplanRules(battlefieldId)) {
    throw new Error(`No rules registered for battleplan "${battlefieldId}".`);
  }
  return BATTLEPLAN_REGISTRY[battlefieldId]!;
}

/** Builds the `Battlefield` for an implemented battleplan using the terrain layout its rules specify. */
export function battlefieldForPlan(battlefieldId: string): Battlefield {
  const rules = battleplanRules(battlefieldId);
  return battlefieldFor(rules.id, rules.terrainId);
}

/** Answers the battleplan twist question on top of the stack: pops it and calls `onChoice`. */
export function answerBattleplanChoice(ctx: Ctx, action: Action): void {
  const frame = ctx.s.stack[ctx.s.stack.length - 1];
  if (frame?.t !== 'battleplanChoice') illegal('There is no battleplan choice to answer.');
  const ids = parseBattleplanChoice(frame, action);
  ctx.s.stack.pop();
  battleplanRules(frame.battleplanId).onChoice?.(ctx, frame, ids);
}
