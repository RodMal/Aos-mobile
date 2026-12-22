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

export const SYLVANETH_EXTENSION: EngineExtension = {
  packId: SYLVANETH_PACK_ID,
  factions: ['sylvaneth'],
  startOfTurn(ctx, player) {
    memoriesStartOfTurn(ctx, player);
  },
  afterAction(ctx, player) {
    recordDamage(ctx, player);
    recordFallen(ctx, player);
  },
  afterActionChoices(ctx, player) {
    askLashAfterCoveringFire(ctx, player);
  },
  turnEndChoices(ctx, player) {
    activatedTurnEnd(ctx, player);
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
    activatedOnChoice(ctx, frame, ids);
  },
};

registerExtension(SYLVANETH_EXTENSION);
