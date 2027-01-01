import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEngine, createScenario, type GameState } from '../../engine/index.js';
import { SERAPHON_SUNCLAW_STARHOST, SYLVANETH_LORDS_OF_THE_CLAN } from '../../data/lists.js';
import { startGame } from '../../engine/test-helpers.js';
import { chooseAction } from '../../ai/baseline.js';
import { packOrFallback, registerNpcHook } from '../../engine/extensions.js';
import {
  createNpcClient,
  npcChoice,
  npcStall,
  type WorkerLike,
  type NpcClientOptions,
} from './npcClient.js';

describe('npcChoice', () => {
  it('is the champion in normal play whatever npc= says', () => {
    expect(npcChoice('')).toBe('champion');
    expect(npcChoice('?npc=baseline')).toBe('champion');
  });
  it('is the baseline on the e2e page unless npc=champion', () => {
    expect(npcChoice('?e2e')).toBe('baseline');
    expect(npcChoice('?e2e&npc=champion')).toBe('champion');
  });
  it('only stalls on the e2e page', () => {
    expect(npcStall('?think=900')).toBe(0);
    expect(npcStall('?e2e&think=900')).toBe(900);
  });
});

describe('the watchdog', () => {
  afterEach(() => vi.useRealTimers());
  const engine = createEngine(
    createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]),
  );
  const state: GameState = startGame(engine, 3);

  type Fake = WorkerLike & { terminated: boolean; posted: unknown[] };
  function fake() {
    const workers: Fake[] = [];
    const createWorker: NonNullable<NpcClientOptions['createWorker']> = () => {
      const w: Fake = {
        onmessage: null,
        onerror: null,
        terminated: false,
        posted: [],
        postMessage(r) {
          w.posted.push(r);
        },
        terminate() {
          w.terminated = true;
        },
      };
      workers.push(w);
      return w;
    };
    return { workers, createWorker };
  }

  it('restarts a stuck worker after 3 s and plays the baseline', async () => {
    vi.useFakeTimers();
    const { workers, createWorker } = fake();
    const client = createNpcClient(engine, 'champion', { createWorker, stallMs: 0 });
    const result = client.chooseAction(state);
    await vi.advanceTimersByTimeAsync(2999);
    expect(workers).toHaveLength(1);
    expect(workers[0]!.terminated).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(workers).toHaveLength(2);
    expect(workers[0]!.terminated).toBe(true);
    await expect(result).resolves.toEqual(chooseAction(engine, state));
  });

  it('tells the worker the style picked for the game (RG13)', () => {
    const { workers, createWorker } = fake();
    let style: 'bold' | undefined = 'bold';
    const client = createNpcClient(engine, 'champion', {
      createWorker,
      stallMs: 0,
      style: () => style,
    });
    void client.chooseAction(state);
    style = undefined;
    void client.chooseAction(state);
    expect(workers[0]!.posted[0]).toMatchObject({ style: 'bold' });
    expect(workers[0]!.posted[1]).not.toHaveProperty('style');
    client.dispose();
  });

  it('does not fire when the worker answers in time', async () => {
    vi.useFakeTimers();
    const { workers, createWorker } = fake();
    const client = createNpcClient(engine, 'champion', { createWorker, stallMs: 0 });
    const result = client.chooseAction(state);
    const action = chooseAction(engine, state);
    const id = (workers[0]!.posted[0] as { id: number }).id;
    workers[0]!.onmessage!({ data: { id, action, nodes: 4 } } as MessageEvent);
    await expect(result).resolves.toEqual(action);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(workers).toHaveLength(1);
    expect(workers[0]!.terminated).toBe(false);
  });
});

describe('the fallback with a private pack (P1)', () => {
  it("asks the pack's NPC hook before the baseline when the worker cannot start", async () => {
    const engine = createEngine(
      createScenario([SYLVANETH_LORDS_OF_THE_CLAN, SERAPHON_SUNCLAW_STARHOST]),
    );
    const state = startGame(engine, 3);
    const player = engine.decision(state)!.player;
    const createWorker = (): WorkerLike => {
      throw new Error('no workers here');
    };
    const client = createNpcClient(engine, 'champion', { createWorker, stallMs: 0 });
    await expect(client.chooseAction(state)).resolves.toEqual(chooseAction(engine, state));
    // Registered last: the hook stays for the rest of this file.
    const marker = { t: 'choose', value: 'from-the-pack-hook' } as const;
    registerNpcHook({
      packId: 'npc-client-test',
      factions: [engine.scenario.armies[player].faction],
      chooseAction: () => marker,
    });
    await expect(client.chooseAction(state)).resolves.toEqual(marker);
    expect(packOrFallback(engine, state, chooseAction)).toEqual(marker);
  });
});
