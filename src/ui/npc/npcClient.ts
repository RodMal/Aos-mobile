/**
 * The computer opponent as the UI sees it: an async "what do you do now?".
 *
 * The NPC (`src/ai`) runs in a Web Worker so the board stays responsive while it thinks. Search
 * never runs on the main thread: if the worker cannot be started, fails, or takes longer than
 * the watchdog allows (3 s; the only time-based path in the NPC), the baseline answers instead
 * and a stuck worker is restarted.
 */
import { chooseAction } from '../../ai/baseline.js';
import type { BattleplanId } from '../../data/battlefield.js';
import { packOrFallback } from '../../engine/extensions.js';
import type { Action, Engine, GameState } from '../../engine/index.js';
import type { NpcStyle } from '../../ai/index.js';
import type { NpcMemory } from '../../ai/memory.js';
import type { NpcRequest, NpcResponse } from '../../worker/npc.worker.js';

export interface NpcClient {
  chooseAction(state: GameState): Promise<Action>;
  dispose(): void;
}

/** How long the worker may take for one decision before the baseline answers. */
export const WATCHDOG_MS = 3000;

/** The part of `Worker` the client uses (lets tests supply a fake). */
export interface WorkerLike {
  onmessage: ((event: MessageEvent<NpcResponse>) => void) | null;
  onerror: ((event: unknown) => void) | null;
  postMessage(request: NpcRequest): void;
  terminate(): void;
}

export interface NpcClientOptions {
  createWorker?: () => WorkerLike;
  watchdogMs?: number;
  /** Test-only: ask the worker to stay busy this long per decision. */
  stallMs?: number;
  /** The learned memory the current game started with (M5m); null or absent: none. */
  memory?: () => NpcMemory | null;
  /** The style the player picked for the current game (RG13); undefined: the champion. */
  style?: () => NpcStyle | undefined;
}

/**
 * Which NPC plays. Normal play always uses the champion and ignores the URL. Only the test-only
 * `?e2e` page honours `npc=`: it plays the baseline unless the URL says `npc=champion`.
 */
export function npcChoice(search: string): 'champion' | 'baseline' {
  const params = new URLSearchParams(search);
  if (!params.has('e2e')) return 'champion';
  return params.get('npc') === 'champion' ? 'champion' : 'baseline';
}

/** Test-only (`?e2e&think=ms`): how long the worker stalls per decision. */
export function npcStall(search: string): number {
  const params = new URLSearchParams(search);
  if (!params.has('e2e')) return 0;
  const ms = Number(params.get('think'));
  return Number.isFinite(ms) && ms > 0 ? Math.min(ms, 2500) : 0;
}

const startWorker = (): WorkerLike =>
  new Worker(new URL('../../worker/npc.worker.ts', import.meta.url), {
    type: 'module',
  }) as unknown as WorkerLike;

export function createNpcClient(
  /** The engine, or a getter for it when a new game can switch the lists (`playLists`). */
  engineOrGetter: Engine | (() => Engine),
  which: 'champion' | 'baseline' = npcChoice(window.location.search),
  options: NpcClientOptions = {},
): NpcClient {
  const createWorker = options.createWorker ?? startWorker;
  const watchdogMs = options.watchdogMs ?? WATCHDOG_MS;
  const stallMs = options.stallMs ?? npcStall(window.location.search);
  /** The fallback is always the baseline: search never runs on the UI thread. */
  const engineNow = (): Engine =>
    typeof engineOrGetter === 'function' ? engineOrGetter() : engineOrGetter;
  // A private pack's NPC hook answers first for its army, as in the worker (P1).
  const local = (state: GameState): Action => packOrFallback(engineNow(), state, chooseAction);
  let worker: WorkerLike | null = null;
  let nextId = 1;
  interface Entry {
    state: GameState;
    resolve: (action: Action) => void;
    reject: (err: unknown) => void;
    timer: ReturnType<typeof setTimeout> | undefined;
  }
  const pending = new Map<number, Entry>();

  const settle = (id: number): Entry | undefined => {
    const entry = pending.get(id);
    if (!entry) return undefined;
    clearTimeout(entry.timer);
    pending.delete(id);
    return entry;
  };

  const answerLocally = (entry: Entry): void => {
    try {
      entry.resolve(local(entry.state));
    } catch (err) {
      entry.reject(err);
    }
  };

  const start = (): void => {
    try {
      const w = createWorker();
      w.onmessage = (event) => {
        const entry = settle(event.data.id);
        if (!entry) return;
        if ('action' in event.data) entry.resolve(event.data.action);
        else answerLocally(entry);
      };
      w.onerror = () => {
        // The worker died: answer what is waiting with the baseline and stop using it.
        w.terminate();
        if (worker === w) worker = null;
        for (const id of [...pending.keys()]) answerLocally(settle(id)!);
      };
      worker = w;
    } catch {
      worker = null;
    }
  };
  start();

  /** The worker took too long: restart it and play the baseline for this decision. */
  const onWatchdog = (id: number): void => {
    const entry = settle(id);
    if (!entry) return;
    worker?.terminate();
    worker = null;
    start();
    answerLocally(entry);
  };

  return {
    chooseAction(state) {
      if (!worker) {
        try {
          return Promise.resolve(local(state));
        } catch (err) {
          return Promise.reject(err instanceof Error ? err : new Error(String(err)));
        }
      }
      const id = nextId++;
      return new Promise<Action>((resolve, reject) => {
        const timer = setTimeout(() => onWatchdog(id), watchdogMs);
        pending.set(id, { state, resolve, reject, timer });
        const { armies, battlefield } = engineNow().scenario;
        const memory = which === 'champion' ? options.memory?.() : null;
        const style = which === 'champion' ? options.style?.() : undefined;
        const request: NpcRequest = {
          id,
          state,
          npc: which,
          lists: [armies[0].list, armies[1].list],
          battleplan: battlefield.id as BattleplanId,
          ...(stallMs ? { stallMs } : {}),
          ...(memory ? { memory } : {}),
          ...(style ? { style } : {}),
        };
        worker!.postMessage(request);
      });
    },
    dispose() {
      worker?.terminate();
      worker = null;
      for (const e of pending.values()) clearTimeout(e.timer);
      pending.clear();
    },
  };
}
