import { beforeEach, describe, expect, it, vi } from 'vitest';
import { engine } from '../../game.js';
import { newSession } from './session.js';
import { setSharing, sharing } from './sharing.js';
import {
  OUTBOX_KEY,
  OUTBOX_MAX_GAMES,
  deleteShared,
  deviceId,
  enqueue,
  flush,
  outgoing,
  readOutbox,
  startSharing,
  stopSharing,
  writeOutbox,
  type UploadBody,
} from './upload.js';

class MemStore implements Storage {
  m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  clear() {
    this.m.clear();
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}

let store: MemStore;
beforeEach(() => {
  store = new MemStore();
});
const res = (status: number) => ({ ok: status >= 200 && status < 300, status }) as Response;

describe('outbox', () => {
  it('queues a finished game once, with the service shape', () => {
    const s = newSession(engine, 7, 0);
    expect(enqueue(s, store)).toBe(true);
    expect(enqueue(s, store)).toBe(false);
    const [item] = readOutbox(store);
    expect(Object.keys(item!).sort()).toEqual(
      ['deviceId', 'npcVersion', 'record', 'rulesVersion', 'schemaVersion'].sort(),
    );
    expect(item!.deviceId).toMatch(/^[0-9a-f-]{36}$/);
    expect(deviceId(store)).toBe(item!.deviceId);
    expect(item!.record.seed).toBe(7);
  });

  it('keeps the last 200 games, dropping the oldest', () => {
    enqueue(newSession(engine, 1, 0), store);
    const base = readOutbox(store)[0]!;
    const items = Array.from({ length: 230 }, (_, i) => ({
      ...base,
      record: { ...base.record, seed: i },
    })) as UploadBody[];
    writeOutbox(items, store);
    const out = readOutbox(store);
    expect(out).toHaveLength(OUTBOX_MAX_GAMES);
    expect(out[0]!.record.seed).toBe(30);
  });
});

describe('flush', () => {
  const queue = (n: number) => {
    setSharing(true, store);
    for (let i = 0; i < n; i++) enqueue(newSession(engine, i + 1, 0), store);
  };

  it('sends nothing without a URL and keeps the queue', async () => {
    queue(2);
    const f = vi.fn();
    await flush('', store, f as unknown as typeof fetch);
    expect(f).not.toHaveBeenCalled();
    expect(readOutbox(store)).toHaveLength(2);
  });

  it('empties the queue on 2xx and on a duplicate answer', async () => {
    queue(2);
    const f = vi.fn().mockResolvedValueOnce(res(200)).mockResolvedValueOnce(res(409));
    await flush('http://x/games', store, f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(2);
    expect(store.getItem(OUTBOX_KEY)).toBe('[]');
  });

  it('keeps the record when the service is offline or failing', async () => {
    vi.useFakeTimers();
    queue(1);
    const f = vi.fn().mockRejectedValue(new TypeError('offline'));
    await flush('http://x/games', store, f as unknown as typeof fetch);
    expect(readOutbox(store)).toHaveLength(1);
    const g = vi.fn().mockResolvedValue(res(503));
    await flush('http://x/games', store, g as unknown as typeof fetch);
    expect(readOutbox(store)).toHaveLength(1);
    vi.clearAllTimers();
    vi.useRealTimers();
  });
});

describe('sharing (RG4)', () => {
  const finish = (seed: number) => enqueue(newSession(engine, seed, 0), store);
  const send = async () => {
    const seeds: number[] = [];
    const f = vi.fn((_url: string, init: RequestInit) => {
      seeds.push((JSON.parse(init.body as string) as UploadBody).record.seed);
      return Promise.resolve(res(201));
    });
    await flush('http://x/games', store, f as unknown as typeof fetch);
    return seeds;
  };

  it('sends nothing until the player agrees, then only from that game on', async () => {
    expect(sharing(store)).toBeNull();
    finish(1);
    finish(2);
    expect(await send()).toEqual([]);
    startSharing(false, store);
    finish(3);
    expect(await send()).toEqual([2, 3]);
    expect(readOutbox(store).map((g) => g.record.seed)).toEqual([1]);
  });

  it('sends the earlier games when the player ticks them', async () => {
    finish(1);
    finish(2);
    startSharing(true, store);
    expect(await send()).toEqual([1, 2]);
  });

  it('stops at once, with the games still waiting', async () => {
    setSharing(true, store);
    finish(1);
    stopSharing(store);
    finish(2);
    expect(sharing(store)).toBe(false);
    expect(await send()).toEqual([]);
    expect(readOutbox(store)).toHaveLength(2);
  });

  it('sends no typed list title, and not the mark that it is shared', () => {
    setSharing(true, store);
    finish(1);
    const [game] = readOutbox(store);
    game!.record.lists![0] = { ...game!.record.lists![0], id: 'abc', title: "Rodrigo's army" };
    const body = outgoing(game!);
    expect(JSON.stringify(body)).not.toContain('Rodrigo');
    expect(body).not.toHaveProperty('share');
    expect(body.record.lists!.map((l) => l.title)).toEqual(['Sylvaneth', 'Seraphon']);
    expect(body.record.lists![0].units).toEqual(game!.record.lists![0].units);
  });

  it('passes over a refused game, and keeps one that ends while another is being sent', async () => {
    setSharing(true, store);
    finish(1);
    finish(2);
    const f = vi
      .fn()
      .mockResolvedValueOnce(res(400))
      .mockImplementationOnce(() => {
        finish(3);
        return Promise.resolve(res(201));
      })
      .mockResolvedValueOnce(res(201));
    await flush('http://x/games', store, f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(3);
    expect(readOutbox(store).map((g) => g.record.seed)).toEqual([1]);
  });

  it('asks the service to delete what this device sent, and stops sharing', async () => {
    setSharing(true, store);
    const f = vi.fn().mockResolvedValue(res(200));
    expect(await deleteShared('http://x/games', store, f as unknown as typeof fetch)).toBe(true);
    const [, init] = f.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('DELETE');
    expect(JSON.parse(init.body as string)).toEqual({ deviceId: deviceId(store) });
    expect(sharing(store)).toBe(false);
    const down = vi.fn().mockRejectedValue(new TypeError('offline'));
    expect(await deleteShared('http://x/games', store, down as unknown as typeof fetch)).toBe(
      false,
    );
  });
});
