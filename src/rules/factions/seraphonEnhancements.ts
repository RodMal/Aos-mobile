/**
 * The 2026 Seraphon enhancements (task D1e), from data/factions/seraphon.json. Registered by
 * the Seraphon extension (`seraphonExtension.ts`).
 *
 * - Being of the Stars (heroic trait), passive: ignore modifiers to the bearer's save rolls,
 *   positive and negative; Rend is a save-roll modifier, so it is ignored too (I288).
 * - Titanic Slam (monstrous trait), Your Combat Phase, RAMPAGE: pick an enemy unit in combat with
 *   the bearer and roll a dice, +1 if the bearer charged this turn; on a 3+ the target has
 *   Strike-last for the rest of the turn. Offered at the start of the bearer's own combat phase,
 *   once that phase (I289).
 */
import {
  abilitiesOf,
  addEffect,
  hasEffectiveKeyword,
  registerAbility,
} from '../../engine/abilities/effects.js';
import type { Ctx } from '../../engine/ctx.js';
import { d6s, illegal } from '../../engine/ctx.js';
import { enemiesInCombat, isFactionTerrainUnit } from '../../engine/query.js';
import type { GameState, ReactionOption, Scenario, UnitId, UnitState } from '../../engine/types.js';

export const BEING_OF_THE_STARS_ID = '85e-a68a-6de9-2cc1';
export const TITANIC_SLAM_ID = '9f65-27f9-70d6-a530';
/** Titanic Slam's Strike-last on its target, for the rest of the turn. */
export const TITANIC_SLAM_STRIKE_LAST_ID = '9f65-27f9-70d6-a530:strike-last';

registerAbility({
  id: BEING_OF_THE_STARS_ID,
  name: 'Being of the Stars',
  kind: 'passive',
  bsdata: true,
  passiveGrants: () => ({ ignoreSaveModifiers: true }),
});

// ─── Titanic Slam ─────────────────────────────────────────────────────────────

const onBattlefield = (scenario: Scenario, unit: UnitState): boolean =>
  unit.status === 'battlefield' && !isFactionTerrainUnit(scenario, unit);

/** Enemy units in combat with `unit` that Titanic Slam can pick. */
export const titanicSlamTargets = (
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): UnitState[] => enemiesInCombat(scenario, state, unit).filter((e) => onBattlefield(scenario, e));

/** Titanic Slam, offered at the start of the bearer's own combat phase, once that phase. */
export function titanicSlamOptions(
  scenario: Scenario,
  state: GameState,
  unit: UnitState,
): ReactionOption[] {
  if (
    state.phase !== 'combat' ||
    state.active !== unit.owner ||
    !onBattlefield(scenario, unit) ||
    unit.isManifestation ||
    (state.players[unit.owner].usedOncePerTurn ?? []).includes(TITANIC_SLAM_ID) ||
    !abilitiesOf(scenario, unit).some((a) => a.id === TITANIC_SLAM_ID)
  ) {
    return [];
  }
  const targets = titanicSlamTargets(scenario, state, unit);
  return targets.length === 0
    ? []
    : [
        {
          ability: 'pack',
          abilityId: TITANIC_SLAM_ID,
          name: 'Titanic Slam',
          unit: unit.id,
          cost: 0,
          targets: targets.map((t) => t.id),
        },
      ];
}

export function useTitanicSlam(ctx: Ctx, unit: UnitState, targetId: UnitId | undefined): void {
  const option = titanicSlamOptions(ctx.scenario, ctx.s, unit)[0];
  if (!option) illegal('Titanic Slam cannot be used now.');
  const target = ctx.s.units[targetId ?? ''];
  if (!target || !(option.targets ?? []).includes(target.id)) {
    illegal('Titanic Slam: pick an enemy unit in combat with this unit.');
  }
  const p = ctx.s.players[unit.owner];
  p.usedOncePerTurn = [...(p.usedOncePerTurn ?? []), TITANIC_SLAM_ID];
  const [die = 1] = d6s(ctx, 1);
  ctx.events.push({ t: 'roll', player: unit.owner, label: 'Titanic Slam', dice: [die] });
  const roll = die + (unit.charged ? 1 : 0);
  const text = unit.charged ? `${die} + 1 for the charge = ${roll}` : `${roll}`;
  if (roll < 3) {
    ctx.events.push({ t: 'note', text: `Titanic Slam: ${text}, no effect.` });
    return;
  }
  addEffect(ctx.s, {
    id: TITANIC_SLAM_STRIKE_LAST_ID,
    name: 'Titanic Slam (Strike-last)',
    sourceUnit: unit.id,
    targetUnit: target.id,
    owner: unit.owner,
    expires: 'turn',
  });
  ctx.events.push({
    t: 'note',
    text: `Titanic Slam: ${text}. ${target.name} has Strike-last for the rest of the turn.`,
  });
}

/** Whether `unit` already strikes last this turn, so Titanic Slam would add nothing. */
export const strikesLast = (scenario: Scenario, state: GameState, unit: UnitState): boolean =>
  hasEffectiveKeyword(scenario, state, unit, 'STRIKE-LAST');

registerAbility({
  id: TITANIC_SLAM_ID,
  name: 'Titanic Slam',
  kind: 'activated',
  bsdata: true,
});
registerAbility({
  id: TITANIC_SLAM_STRIKE_LAST_ID,
  name: 'Titanic Slam (Strike-last)',
  kind: 'activated',
  effectGrants: (eff, u) => (u.id === eff.targetUnit ? { keywords: ['STRIKE-LAST'] } : {}),
});
