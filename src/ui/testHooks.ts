/**
 * Hooks for e2e tests only, loaded when the URL has `e2e`: the engine, the baseline NPC, two
 * read-only queries (base-to-base distance, faction terrain), `playBuiltIn` (switch the engine to
 * two built-in lists by id, for a test of a unit the default matchup lacks) and the game store
 * (`game`), for a
 * test that sets a position up by hand (`game.setState({ session })`). Loaded only with `?e2e`;
 * `game` lets e2e tests replace the running game's state, so it must never ship in normal play.
 */
import { chooseAction } from '../ai/baseline.js';
import { isFactionTerrainUnit, unitDistance } from '../engine/index.js';
import { ARMY_LISTS, type ArmyList } from '../data/lists.js';
import { engine, playLists } from '../game.js';
import { useGame } from './game/instance.js';

declare global {
  interface Window {
    __aosTest?: {
      engine: typeof engine;
      chooseAction: typeof chooseAction;
      unitDistance: typeof unitDistance;
      isFactionTerrainUnit: typeof isFactionTerrainUnit;
      playBuiltIn: typeof playBuiltIn;
      game: typeof useGame;
    };
  }
}

/** Switches the engine to two built-in or retired lists (player 0 first) and returns them. */
function playBuiltIn(ids: [string, string]): [ArmyList, ArmyList] {
  const find = (id: string): ArmyList => {
    const list = ARMY_LISTS.find((l) => l.id === id);
    if (!list) throw new Error(`no built-in list ${id}`);
    return list;
  };
  const lists: [ArmyList, ArmyList] = [find(ids[0]), find(ids[1])];
  playLists(lists);
  return lists;
}

window.__aosTest = {
  get engine() {
    return engine;
  },
  chooseAction,
  unitDistance,
  isFactionTerrainUnit,
  playBuiltIn,
  game: useGame,
};
