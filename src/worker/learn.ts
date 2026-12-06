/**
 * Learning from a finished game (M5m), as the NPC worker runs it (and the page, if the worker
 * cannot start). Pure: the stored memory comes in, the updated memory goes out; the UI layer
 * reads and writes `localStorage` (`src/ui/npc/memory.ts`).
 */
import { loadChampion } from '../ai/index.js';
import { learnGame, migrateMemory, observeRecord, type NpcMemory } from '../ai/memory.js';
import { playLists } from '../game.js';
import type { NpcLearnRequest } from './npc.worker.js';

export function learnFromGame(req: NpcLearnRequest['learn']): NpcMemory {
  const champion = loadChampion();
  const engine = playLists(req.lists, req.battleplan);
  const memory = migrateMemory(req.memory ?? undefined, champion, req.rulesVersion);
  return learnGame(memory, observeRecord(engine, req.record, req.winner), champion);
}
