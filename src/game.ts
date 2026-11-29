/**
 * The game the app plays: two army lists (player 0 is the attacker) on Into the Fire. Shared
 * by the UI and the NPC worker so both build exactly the same scenario. It starts with the
 * built-in matchup, the owner's Sylvaneth list against the owner's Seraphon list; a new game,
 * or a saved game being continued, switches it with `playLists` (L3). `scenario` and `engine`
 * are live bindings: read them at use time, never copy them at import.
 */
import {
  SERAPHON_SUNCLAW_STARHOST,
  SYLVANETH_LORDS_OF_THE_CLAN,
  type ArmyList,
} from './data/lists.js';
import { createEngine, createScenario, type Engine, type Scenario } from './engine/index.js';

/** The matchup of a game saved before lists could be picked, and of a URL-started game. */
export const DEFAULT_LISTS: [ArmyList, ArmyList] = [
  SYLVANETH_LORDS_OF_THE_CLAN,
  SERAPHON_SUNCLAW_STARHOST,
];

const key = (lists: readonly [ArmyList, ArmyList]): string => JSON.stringify(lists);

let current = key(DEFAULT_LISTS);
export let scenario: Scenario = createScenario(DEFAULT_LISTS);
export let engine: Engine = createEngine(scenario);

/** The two lists the current engine plays. */
export function currentLists(): [ArmyList, ArmyList] {
  return [scenario.armies[0].list, scenario.armies[1].list];
}

/** Switches the game to these lists (a no-op when they are the current ones); the new engine. */
export function playLists(lists: [ArmyList, ArmyList]): Engine {
  const k = key(lists);
  if (k === current) return engine;
  current = k;
  scenario = createScenario(lists);
  engine = createEngine(scenario);
  return engine;
}
