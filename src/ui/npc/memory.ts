/**
 * The NPC's learned memory on the device (M5m): `localStorage` under `aos.npc.memory`. UI layer
 * only; the learning itself is pure (`src/ai/memory.ts`) and runs in the NPC worker.
 *
 * - When a game starts (`beginGameMemory`), the stored memory is read and migrated to the
 *   shipped champion and rules version (written back when that changed it). That snapshot is
 *   what the NPC plays with for the whole game, and its hash goes on the game record.
 *   The snapshot is also kept under `aos.npc.gameMemory`; a reload mid-game resumes with it
 *   when its hash matches the record's `npc.memoryHash` (else the current memory, re-stamped).
 * - When a game ends (`startLearner`), the worker replays the record and answers with the
 *   updated memory, which is stored. A game is learned once.
 *
 * The memory is never reset or discarded, and the app has no control to do so (owner,
 * 2026-11-29).
 */
import championJson from '../../ai/params/champion.json';
import { loadChampion } from '../../ai/index.js';
import {
  emptyMemory,
  hashText,
  NpcMemorySchema,
  migrateMemory,
  recordId,
  type NpcMemory,
} from '../../ai/memory.js';
import type { NpcLearnRequest, NpcResponse } from '../../worker/npc.worker.js';
import { RULES_VERSION } from '../game/rulesVersion.js';
import type { NpcStamp, Session } from '../game/session.js';

export const MEMORY_KEY = 'aos.npc.memory';
/** The memory the current game started with (under 20 KB, as the memory itself). */
export const GAME_MEMORY_KEY = 'aos.npc.gameMemory';

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The stored memory as raw JSON, or undefined when there is none (or it is not JSON). */
function readRaw(store: Storage | null): { text: string | null; value: unknown } {
  try {
    const text = store?.getItem(MEMORY_KEY) ?? null;
    return { text, value: text === null ? undefined : (JSON.parse(text) as unknown) };
  } catch {
    return { text: null, value: undefined };
  }
}

/** The stored memory, migrated to the shipped champion and rules version (empty if none). */
export function readMemory(store: Storage | null = storage()): NpcMemory {
  const { value } = readRaw(store);
  const champion = loadChampion();
  return value === undefined
    ? emptyMemory(champion, RULES_VERSION)
    : migrateMemory(value, champion, RULES_VERSION);
}

export function writeMemory(memory: NpcMemory, store: Storage | null = storage()): void {
  try {
    store?.setItem(MEMORY_KEY, JSON.stringify(memory));
  } catch {
    // Storage full or disabled: the NPC simply does not remember this game.
  }
}

let gameMemory: NpcMemory | null = null;

/** The stored snapshot of the current game's memory when its hash is `hash`, else null. */
function readGameSnapshot(store: Storage | null, hash: string): NpcMemory | null {
  try {
    const text = store?.getItem(GAME_MEMORY_KEY) ?? null;
    if (text === null || hashText(text) !== hash) return null;
    const parsed = NpcMemorySchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Reads the memory for a game that is starting (or resuming) and fixes it for that game. A
 * memory that migration changed is written back. Returns the record's `npc` stamp.
 */
export function beginGameMemory(store: Storage | null = storage(), resume?: NpcStamp): NpcStamp {
  const version = (championJson as { version: number }).version;
  // A resumed game plays on with the memory it started with, kept under its own key, so a game
  // learned meanwhile (finished just before this one started) does not change it mid-game.
  // (A new champion since then migrates the memory instead.)
  if (resume && resume.version === version) {
    const snapshot = readGameSnapshot(store, resume.memoryHash);
    if (snapshot) {
      gameMemory = snapshot;
      return resume;
    }
  }
  const { text } = readRaw(store);
  const memory = readMemory(store);
  if (text !== null && JSON.stringify(memory) !== text) writeMemory(memory, store);
  gameMemory = memory;
  const json = JSON.stringify(memory);
  try {
    store?.setItem(GAME_MEMORY_KEY, json);
  } catch {
    // Storage full or disabled: a reload then plays on with the current memory.
  }
  // The style the player picked stays with the game, whatever its memory (RG13).
  const style = resume?.style;
  return { version, memoryHash: hashText(json), ...(style ? { style } : {}) };
}

/** The memory the current game plays with (null before any game began). */
export function currentGameMemory(): NpcMemory | null {
  return gameMemory;
}

/** How many games the stored memory holds (for the menu). */
export function rememberedGames(store: Storage | null = storage()): number {
  const { value } = readRaw(store);
  const games = (value as { games?: unknown } | undefined)?.games;
  return Array.isArray(games) ? games.length : 0;
}

export type Learn = (req: NpcLearnRequest['learn']) => Promise<NpcMemory>;

/** Learns in a short-lived worker; if it cannot run, on this thread (after the game). */
export const learnInWorker: Learn = (req) =>
  new Promise<NpcMemory>((resolve, reject) => {
    const local = () =>
      import('../../worker/learn.js').then((m) => resolve(m.learnFromGame(req)), reject);
    let worker: Worker;
    try {
      worker = new Worker(new URL('../../worker/npc.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      void local();
      return;
    }
    worker.onmessage = (event: MessageEvent<NpcResponse>) => {
      worker.terminate();
      if ('memory' in event.data) resolve(event.data.memory);
      else void local();
    };
    worker.onerror = () => {
      worker.terminate();
      void local();
    };
    const request: NpcLearnRequest = { id: 1, learn: req };
    worker.postMessage(request);
  });

const learning = new Set<string>();

/** Learns from a finished game once; resolves when the memory is stored (false: skipped). */
export async function learnFinished(
  session: Session,
  learn: Learn = learnInWorker,
  store: Storage | null = storage(),
): Promise<boolean> {
  const winner = session.state.winner;
  if (winner === null) return false;
  const record = {
    seed: session.seed,
    humanPlayer: session.humanPlayer,
    ...(session.deploy ? { deploy: true as const } : {}),
    actions: session.history.map((h) => h.action),
  };
  const id = recordId(record);
  if (learning.has(id)) return false;
  const stored = readRaw(store).value as { games?: { id?: unknown }[] } | undefined;
  if (stored?.games?.some((g) => g?.id === id)) return false;
  learning.add(id);
  try {
    const memory = await learn({
      record,
      winner,
      // Read again: another tab may have learned meanwhile.
      memory: readRaw(store).value ?? null,
      rulesVersion: RULES_VERSION,
      lists: session.lists,
      battleplan: session.battleplan,
    });
    writeMemory(memory, store);
    return true;
  } catch {
    return false;
  } finally {
    learning.delete(id);
  }
}

interface Watchable {
  getState?(): { session: Session };
  subscribe(listener: (s: { session: Session }) => void): () => void;
}

/** Wires learning to the game store: each finished game is learned once, after it ends. */
export function startLearner(game: Watchable, learn: Learn = learnInWorker): void {
  const onSession = ({ session }: { session: Session }) => {
    if (session.state.winner === null) return;
    void learnFinished(session, learn);
  };
  game.subscribe(onSession);
  if (game.getState) onSession(game.getState());
}
