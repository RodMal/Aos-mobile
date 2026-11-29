/**
 * The computer opponent, off the main thread. The UI posts a game state; the worker answers
 * with the action the NPC chooses and the search steps it spent. The worker builds its own
 * copy of the scenario and engine, and keeps the turn's step budget (`src/ai/budget.ts`).
 */
import { chooseAction } from '../ai/baseline.js';
import { createTurnBudget } from '../ai/budget.js';
import { chooseNpcWithBudget, loadChampion } from '../ai/index.js';
import type { Action, GameState } from '../engine/index.js';
import { engine } from '../game.js';

export interface NpcRequest {
  id: number;
  state: GameState;
  /** 'baseline' is for the test-only e2e page; normal play always uses the champion. */
  npc: 'champion' | 'baseline';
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
  const { id, state, npc, stallMs } = event.data;
  try {
    if (stallMs) for (const end = Date.now() + stallMs; Date.now() < end;);
    const { action, nodes } =
      npc === 'baseline'
        ? { action: chooseAction(engine, state), nodes: 0 }
        : chooseNpcWithBudget(engine, state, loadChampion(), turn);
    scope.postMessage({ id, action, nodes });
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
