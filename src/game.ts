/**
 * The game the app plays: two army lists (player 0 is the attacker) on a chosen battleplan
 * (default Into the Fire). Shared by the UI and the NPC worker so both build exactly the same
 * scenario. It starts with the built-in matchup, the owner's Sylvaneth list against the owner's
 * Seraphon list; a new game, or a saved game being continued, switches it with `playLists` (L3).
 * `scenario` and `engine` are live bindings: read them at use time, never copy them at import.
 */
import { DEFAULT_BATTLEPLAN_ID, type BattleplanId } from './data/battlefield.js';
import {
  SERAPHON_SUNCLAW_STARHOST,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from './data/lists.js';
import { createEngine, createScenario, type Engine, type Scenario } from './engine/index.js';
import { battlefieldForPlan } from './rules/battleplans/index.js';

export { DEFAULT_BATTLEPLAN_ID };

/** The matchup of a game saved before lists could be picked, and of a URL-started game. */
export const DEFAULT_LISTS: [ArmyList, ArmyList] = [
  SYLVANETH_LORDS_OF_THE_CLAN,
  SERAPHON_SUNCLAW_STARHOST,
];

const key = (lists: readonly [ArmyList, ArmyList], battleplan: BattleplanId): string =>
  `${battleplan}:${JSON.stringify(lists)}`;

let current = key(DEFAULT_LISTS, DEFAULT_BATTLEPLAN_ID);
export let scenario: Scenario = createScenario(DEFAULT_LISTS, {
  battlefield: battlefieldForPlan(DEFAULT_BATTLEPLAN_ID),
});
export let engine: Engine = createEngine(scenario);

/** The two lists the current engine plays. */
export function currentLists(): [ArmyList, ArmyList] {
  return [scenario.armies[0].list, scenario.armies[1].list];
}

/** The battleplan id the current engine plays. */
export function currentBattleplan(): BattleplanId {
  return scenario.battlefield.id as BattleplanId;
}

/** Switches the game to these lists and battleplan (a no-op when unchanged); returns the engine. */
export function playLists(
  lists: [ArmyList, ArmyList],
  battleplan: BattleplanId = DEFAULT_BATTLEPLAN_ID,
): Engine {
  const k = key(lists, battleplan);
  if (k === current) return engine;
  current = k;
  scenario = createScenario(lists, { battlefield: battlefieldForPlan(battleplan) });
  engine = createEngine(scenario);
  return engine;
}
