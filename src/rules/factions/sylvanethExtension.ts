/**
 * The Sylvaneth engine extension (pack id `sylvaneth`): where the abilities a player chooses to
 * use, outside the built-in list, meet the engine. The built-in list's own (Groundshaker,
 * Lifebloom, Huntmaster's Strike and the battle traits) are core code and do not come through here.
 */
import { registerExtension, type EngineExtension } from '../../engine/extensions.js';
import {
  activatedCombatOptions,
  activatedEndOfPhaseOptions,
  activatedOnChoice,
  activatedTurnEnd,
  activatedUnitOptions,
  askLashAfterCoveringFire,
  memoriesStartOfTurn,
  recordDamage,
  recordFallen,
  SYLVANETH_PACK_ID,
  useActivated,
} from './sylvanethActivated.js';
import { magicOnChoice, mystifliesUnbind } from './sylvanethMagic.js';
import { moveAfterAttacks, movesOnChoice, movesTurnEnd, recordShots } from './sylvanethMoves.js';

export const SYLVANETH_EXTENSION: EngineExtension = {
  packId: SYLVANETH_PACK_ID,
  factions: ['sylvaneth'],
  startOfTurn(ctx, player) {
    memoriesStartOfTurn(ctx, player);
  },
  afterAction(ctx, player) {
    recordDamage(ctx, player);
    recordFallen(ctx, player);
    recordShots(ctx, player);
    mystifliesUnbind(ctx, player);
  },
  afterActionChoices(ctx, player) {
    askLashAfterCoveringFire(ctx, player);
    moveAfterAttacks(ctx, player);
  },
  turnEndChoices(ctx, player) {
    activatedTurnEnd(ctx, player);
    movesTurnEnd(ctx, player);
  },
  unitOptions(scenario, state, unit, decision) {
    return activatedUnitOptions(scenario, state, unit, decision);
  },
  startOfCombatOptions(scenario, state, player) {
    return activatedCombatOptions(scenario, state, player);
  },
  endOfPhaseOptions(scenario, state, player) {
    return activatedEndOfPhaseOptions(scenario, state, player);
  },
  useAbility(ctx, action) {
    return useActivated(ctx, action);
  },
  onChoice(ctx, frame, ids) {
    if (activatedOnChoice(ctx, frame, ids) || movesOnChoice(ctx, frame, ids)) return;
    magicOnChoice(ctx, frame, ids);
  },
};

registerExtension(SYLVANETH_EXTENSION);
