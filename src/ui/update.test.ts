import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installUpdate, useUpdate, watchForUpdates } from './update.js';

/** A service worker that goes `redundant` when the page holds updates, or takes over the page. */
class Worker extends EventTarget {
  state = 'installing';
  to(state: string) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

describe('installing a new version', () => {
  const container = new EventTarget();
  const reload = vi.fn();
  /** How each look for a new version ends, in order. */
  let looks: ('refused' | 'in' | 'nothing')[] = [];
  let held = new Set<string>();
  const reg = Object.assign(new EventTarget(), {
    active: {},
    installing: null as Worker | null,
    update: async () => {
      const look = looks.shift() ?? 'nothing';
      if (look === 'nothing') return;
      const worker = new Worker();
      reg.installing = worker;
      setTimeout(() => {
        reg.installing = null;
        if (look === 'in') container.dispatchEvent(new Event('controllerchange'));
        worker.to(look === 'in' ? 'activated' : 'redundant');
      }, 10);
    },
  });

  beforeEach(async () => {
    vi.useFakeTimers();
    held = new Set();
    vi.stubGlobal('navigator', { serviceWorker: container });
    vi.stubGlobal('window', { location: { reload } });
    vi.stubGlobal('Response', Object);
    vi.stubGlobal('caches', {
      open: async () => ({
        put: async (k: string) => void held.add(k),
        delete: async (k: string) => held.delete(k),
      }),
    });
    reload.mockClear();
    looks = [];
    await watchForUpdates(reg as unknown as ServiceWorkerRegistration);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    useUpdate.setState({ status: 'none' });
  });

  it('reloads into it', async () => {
    looks = ['in'];
    const done = installUpdate();
    await vi.runAllTimersAsync();
    await done;
    expect(reload).toHaveBeenCalledOnce();
  });

  it('tries again when a look that began earlier turned it away', async () => {
    looks = ['refused', 'nothing', 'in'];
    const done = installUpdate();
    await vi.runAllTimersAsync();
    await done;
    expect(reload).toHaveBeenCalledOnce();
  });

  it('goes on as it was, holding updates again, when there is none', async () => {
    const done = installUpdate();
    expect(useUpdate.getState().status).toBe('installing');
    await vi.runAllTimersAsync();
    await done;
    expect(reload).not.toHaveBeenCalled();
    expect(useUpdate.getState().status).toBe('none');
    expect(held.size).toBe(1);
  });
});
