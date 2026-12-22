/**
 * The engines training plays on: one for each pair of lists and battleplan. Self-play can rotate
 * over every faction's list (`everyMatchup`), and a player's game replays on the lists and the
 * battleplan it was played with (`engineCache`), whichever factions those are.
 *
 * Pure: no I/O. Building an engine is slow (the set-up is computed once for each), so the cache
 * keeps one per matchup.
 */
import { DEFAULT_BATTLEPLAN_ID, type BattleplanId } from '../../data/battlefield.js';
import type { ArmyList } from '../../data/lists.js';
import { createEngine, createScenario, type Engine } from '../../engine/index.js';
import { battlefieldForPlan } from '../../rules/battleplans/index.js';

export type ListPair = [ArmyList, ArmyList];

/** Every ordered pair of different lists: each army plays each other army from both seats. */
export function everyMatchup(lists: readonly ArmyList[]): ListPair[] {
  return lists.flatMap((a) => lists.filter((b) => b !== a).map((b): ListPair => [a, b]));
}

/** The engine for two lists (player 0 first) on a battleplan. Throws on a list it can't build. */
export function matchupEngine(
  lists: ListPair,
  battleplan: BattleplanId = DEFAULT_BATTLEPLAN_ID,
): Engine {
  return createEngine(createScenario(lists, { battlefield: battlefieldForPlan(battleplan) }));
}

/** `matchupEngine`, built once for each pair of lists and battleplan. */
export function engineCache(): (lists: ListPair, battleplan: BattleplanId) => Engine {
  const engines = new Map<string, Engine>();
  return (lists, battleplan) => {
    const key = `${battleplan}:${JSON.stringify(lists)}`;
    let engine = engines.get(key);
    if (!engine) {
      engine = matchupEngine(lists, battleplan);
      engines.set(key, engine);
    }
    return engine;
  };
}

/** The factions of a matchup, player 0's first: `'seraphon:sylvaneth'`. */
export function matchupOf(engine: Engine): string {
  const [a, b] = engine.scenario.armies;
  return `${a.faction}:${b.faction}`;
}
