/**
 * Quick-start deployment check (M5k): when either army has a unit that can deploy into reserve /
 * deep strike (found by ability id or the `DEPLOY` keyword in faction data, never by list id),
 * Quick start runs the deployment phase instead of skipping it.
 */
import { findEnhancement, findWarscroll, isKnownFaction } from '../../data/catalog.js';
import type { ArmyList } from '../../data/lists.js';
import type { Ability } from '../../data/schema/index.js';
import { CHAMELEON_AMBUSH_ID, HIDDEN_HUNTERS_ID } from '../../engine/abilities/seraphon.js';

const RESERVE_DEPLOY_ABILITY_IDS: ReadonlySet<string> = new Set([
  HIDDEN_HUNTERS_ID,
  CHAMELEON_AMBUSH_ID,
]);

function isReserveDeployAbility(a: Ability): boolean {
  return a.keywords.includes('DEPLOY') || RESERVE_DEPLOY_ABILITY_IDS.has(a.id);
}

/**
 * True when any unit in `list` has a deployment-phase reserve / deep-strike ability (found by
 * ability id or `DEPLOY` keyword in the faction data, never by list id).
 */
export function listHasDeployReserve(list: ArmyList): boolean {
  if (!isKnownFaction(list.faction)) return false;
  for (const unit of list.units) {
    try {
      const ws = findWarscroll(list.faction, unit.name);
      if (ws.abilities.some(isReserveDeployAbility)) return true;
    } catch {
      // Unknown unit name is handled by list legality checks.
    }
    for (const enh of unit.enhancements ?? []) {
      try {
        if (isReserveDeployAbility(findEnhancement(list.faction, enh).ability)) return true;
      } catch {
        // Unknown enhancement name is handled by list legality checks.
      }
    }
  }
  return false;
}

/**
 * Quick start (`deploy: false`) must not skip deployment when either army can set up in reserve /
 * deep strike (M5k): returns true in that case so the deployment phase runs.
 */
export function effectiveDeployMode(
  requestedDeploy: boolean,
  lists: readonly [ArmyList, ArmyList],
): boolean {
  return requestedDeploy || lists.some(listHasDeployReserve);
}
