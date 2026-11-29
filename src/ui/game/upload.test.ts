import { beforeEach, describe, expect, it, vi } from 'vitest';
import { engine } from '../../game.js';
import { newSession } from './session.js';
import {
  OUTBOX_KEY,
  OUTBOX_MAX_GAMES,
  deviceId,
  enqueue,
  flush,
  readOutbox,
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
