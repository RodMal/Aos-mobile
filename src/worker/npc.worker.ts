/**
 * The computer opponent, off the main thread. The UI posts a game state; the worker answers
 * with the action the NPC chooses and the search steps it spent. The worker builds its own
 * copy of the scenario and engine for the game's lists (`playLists`), and keeps the turn's step
 * budget (`src/ai/budget.ts`).
 */
// First: the same private faction packs as the page (P1).
import '../packs/discover.js';
import { chooseAction } from '../ai/baseline.js';
import { createTurnBudget } from '../ai/budget.js';
import { chooseNpcWithBudget, loadChampion } from '../ai/index.js';
import type { BattleplanId } from '../data/battlefield.js';
import type { ArmyList } from '../data/lists.js';
import { packOrFallback } from '../engine/extensions.js';
import type { Action, GameState } from '../engine/index.js';
import { playLists } from '../game.js';

export interface NpcRequest {
  id: number;
  state: GameState;
  /** 'baseline' is for the test-only e2e page; normal play always uses the champion. */
  npc: 'champion' | 'baseline';
  /** The game's two lists, player 0 first (L3). */
  lists: [ArmyList, ArmyList];
  /** The game's battleplan id; defaults to Into the Fire. */
  battleplan?: BattleplanId;
  /** Test-only (`?e2e&think=ms`): the worker stays busy this long before answering. */
  stallMs?: number;
}

export type NpcResponse =
  { id: number; action: Action; nodes: number } | { id: number; error: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<NpcRequest>) => void) | null;
  postMessage(message: NpcResponse): void;
};

const turn = createTurnBudget();

scope.onmessage = (event) => {
  const { id, state, npc, stallMs, lists, battleplan } = event.data;
  try {
    const engine = playLists(lists, battleplan);
    if (stallMs) for (const end = Date.now() + stallMs; Date.now() < end;);
    const { action, nodes } =
      npc === 'baseline'
        ? { action: packOrFallback(engine, state, chooseAction), nodes: 0 }
        : chooseNpcWithBudget(engine, state, loadChampion(), turn);
    scope.postMessage({ id, action, nodes });
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
