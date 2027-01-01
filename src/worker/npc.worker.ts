/**
 * The computer opponent, off the main thread. The UI posts a game state; the worker answers
 * with the action the NPC chooses and the search steps it spent. The worker builds its own
 * copy of the scenario and engine for the game's lists (`playLists`), and keeps the turn's step
 * budget (`src/ai/budget.ts`).
 *
 * M5m: a decision request may carry the game's learned memory (read when the game started);
 * the champion then plays with its weight adjustment and its model of the owner. A `learn`
 * request, sent after a game has ended (outside any game), replays the finished game and
 * answers with the updated memory; the UI stores it.
 */
// First: the same private faction packs as the page (P1).
import '../packs/discover.js';
import { chooseAction } from '../ai/baseline.js';
import { createTurnBudget } from '../ai/budget.js';
import { chooseNpcWithBudget, loadNpc, type NpcStyle } from '../ai/index.js';
import { adaptedNpc, memoryHash, type LearnRecord, type NpcMemory } from '../ai/memory.js';
import type { BattleplanId } from '../data/battlefield.js';
import type { ArmyList } from '../data/lists.js';
import { packOrFallback } from '../engine/extensions.js';
import type { Action, GameState, PlayerId } from '../engine/index.js';
import { playLists } from '../game.js';
import { learnFromGame } from './learn.js';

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
  /** The learned memory the game started with (M5m); absent: the champion as shipped. */
  memory?: NpcMemory;
  /** The style the player picked for the game (RG13); absent: the champion. */
  style?: NpcStyle;
}

/** After a game has ended: learn from it (M5m). */
export interface NpcLearnRequest {
  id: number;
  learn: {
    record: LearnRecord;
    /** The game's result as the app saw it. */
    winner: PlayerId | 'draw';
    /** The stored memory (any version; migrated first), or null for none. */
    memory: unknown;
    rulesVersion: number;
    lists: [ArmyList, ArmyList];
    battleplan?: BattleplanId;
  };
}

export type NpcResponse =
  | { id: number; action: Action; nodes: number }
  | { id: number; memory: NpcMemory }
  | { id: number; error: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<NpcRequest | NpcLearnRequest>) => void) | null;
  postMessage(message: NpcResponse): void;
};

const turn = createTurnBudget();

/** The adapted NPC of the last memory and style seen (neither changes during a game). */
let adapted: { key: string; npc: ReturnType<typeof adaptedNpc> } | null = null;

function npcFor(
  memory: NpcMemory | undefined,
  style: NpcStyle | undefined,
): ReturnType<typeof adaptedNpc> {
  if (!memory) return { config: loadNpc(style), opponent: null };
  const key = `${style ?? ''}:${memoryHash(memory)}`;
  if (adapted?.key !== key) adapted = { key, npc: adaptedNpc(loadNpc(style), memory) };
  return adapted.npc;
}

scope.onmessage = (event) => {
  const data = event.data;
  if ('learn' in data) {
    try {
      scope.postMessage({ id: data.id, memory: learnFromGame(data.learn) });
    } catch (err) {
      scope.postMessage({ id: data.id, error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }
  const { id, state, npc, stallMs, lists, battleplan, memory, style } = data;
  try {
    const engine = playLists(lists, battleplan);
    if (stallMs) for (const end = Date.now() + stallMs; Date.now() < end;);
    let answer: { action: Action; nodes: number };
    if (npc === 'baseline') {
      answer = { action: packOrFallback(engine, state, chooseAction), nodes: 0 };
    } else {
      const { config, opponent } = npcFor(memory, style);
      answer = chooseNpcWithBudget(engine, state, config, turn, opponent);
    }
    scope.postMessage({ id, ...answer });
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
