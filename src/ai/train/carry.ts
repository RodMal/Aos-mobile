/**
 * Playing on from a digest (RG5): the states a game went through under older rules, as starting
 * positions for today's engine. A state is used only if today's lists are still legal, every unit
 * in it still exists, and the engine can say what is to be decided; otherwise the game counts only
 * through its digest.
 *
 * Pure: no clock, no I/O.
 */
import { BATTLEPLANS } from '../../data/battlefield.js';
import { unitsOf, type Engine, type GameState } from '../../engine/index.js';
import { checkList } from '../../rules/army/legality.js';
import type { GameDigest } from './digest.js';
import { engineCache, matchupOf, type ListPair } from './engines.js';
import type { LostGame } from './lost.js';

const engineOf = engineCache();

/** True when today's engine can play on from `state`. */
export function playable(engine: Engine, state: GameState): boolean {
  try {
    const known = ([0, 1] as const).every((p) =>
      unitsOf(state, p).every((u) => engine.scenario.profiles[u.profileId] !== undefined),
    );
    const d = known ? engine.decision(state) : null;
    if (!d) return false;
    for (const u of unitsOf(state, d.player)) engine.unitOptions(state, u.id);
    return true;
  } catch {
    return false;
  }
}

/**
 * The starts of the NPC's own turns in rounds 1 to `rounds`, ready to be played on
 * (`compareGame`); null when none can be. All of them, not only the ones a fall followed: picking
 * those would favour turns the dice went against.
 */
export function carryForward(digest: GameDigest, rounds = 3): LostGame | null {
  const plan = BATTLEPLANS.find((b) => b.id === digest.battleplan && b.implemented);
  const lists = digest.lists as ListPair;
  if (!plan || !lists.every((l) => checkList(l).legal)) return null;
  const engine = engineOf(lists, plan.id);
  const npc = digest.humanPlayer === 0 ? 1 : 0;
  const positions = digest.starts
    .filter((s) => s.active === npc && s.round <= rounds && playable(engine, s))
    .map((state) => ({ state, loser: npc as 0 | 1, fall: 0 }));
  return positions.length > 0 ? { engine, matchup: matchupOf(engine), positions } : null;
}
