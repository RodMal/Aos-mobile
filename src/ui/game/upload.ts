/**
 * Sends finished games to the game store (M5o) in the background. UI layer only: the core knows
 * nothing of it. A finished game goes into a localStorage outbox first, so nothing is lost; the
 * outbox is sent when a service URL is configured, one record at a time, and a record leaves it
 * only on a 2xx or a duplicate (409) answer. Failures retry with backoff, on the next start and
 * when the device comes back online. Upload never blocks play: every call is fire-and-forget.
 */
import championJson from '../../ai/params/champion.json';
import { SCHEMA_VERSION } from '../../data/schema/common.js';
import { RULES_VERSION, toRecord, type GameRecord, type Session } from './session.js';

export const OUTBOX_KEY = 'aos.games.outbox';
export const DEVICE_KEY = 'aos.games.deviceId';
const LAST_KEY = 'aos.games.last';
export const OUTBOX_MAX_GAMES = 200;
export const OUTBOX_MAX_BYTES = 2_000_000;

/** What the service takes (M5o): anonymous, with a random device id. */
export interface UploadBody {
  schemaVersion: string;
  rulesVersion: number;
  npcVersion: number;
  deviceId: string;
  record: GameRecord;
}

/** The service URL: a build-time constant (`VITE_GAMES_URL`), empty by default: nothing is sent. */
export function gamesUrl(): string {
  const built = (import.meta.env?.VITE_GAMES_URL as string | undefined) ?? '';
  if (built) return built;
  // e2e only: a test points the page at a mocked service (the build has no URL).
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('e2e')) {
    return (window as unknown as { __aosGamesUrl?: string }).__aosGamesUrl ?? '';
  }
  return '';
}

export function deviceId(store: Storage = localStorage): string {
  try {
    const have = store.getItem(DEVICE_KEY);
    if (have) return have;
    const id = crypto.randomUUID();
    store.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

export function readOutbox(store: Storage = localStorage): UploadBody[] {
  try {
    const v: unknown = JSON.parse(store.getItem(OUTBOX_KEY) ?? '[]');
    return Array.isArray(v) ? (v as UploadBody[]) : [];
  } catch {
    return [];
  }
}

/** Stores the outbox capped at 200 games and about 2 MB, dropping the oldest first. */
export function writeOutbox(items: UploadBody[], store: Storage = localStorage): void {
  let list = items.slice(-OUTBOX_MAX_GAMES);
  let json = JSON.stringify(list);
  while (json.length > OUTBOX_MAX_BYTES && list.length > 1) {
    list = list.slice(1);
    json = JSON.stringify(list);
  }
  try {
    store.setItem(OUTBOX_KEY, json);
  } catch {
    // Storage full or disabled: the game is simply not queued.
  }
}

/** Queues a finished game; the same game is queued once. */
export function enqueue(session: Session, store: Storage = localStorage): boolean {
  const record = toRecord(session);
  // A game of a private faction pack (P1) stays on the device: its lists hold unreleased content
  // and training knows only the core factions.
  if (record.packs) return false;
  const key = `${record.seed}:${record.actions.length}:${record.rules}`;
  try {
    if (store.getItem(LAST_KEY) === key) return false;
    store.setItem(LAST_KEY, key);
  } catch {
    // Queue anyway.
  }
  writeOutbox(
    [
      ...readOutbox(store),
      {
        schemaVersion: SCHEMA_VERSION,
        rulesVersion: RULES_VERSION,
        npcVersion: (championJson as { version: number }).version,
        deviceId: deviceId(store),
        record,
      },
    ],
    store,
  );
  return true;
}

let flushing = false;
let failures = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

export function backoffMs(n: number): number {
  return Math.min(5 * 60_000, 5_000 * 2 ** Math.max(0, n - 1));
}

/** Sends the queue. Resolves when it stops (empty, no URL, or a failure scheduled a retry). */
export async function flush(
  url: string = gamesUrl(),
  store: Storage = localStorage,
  doFetch: typeof fetch = (...a) => fetch(...a),
): Promise<void> {
  if (!url || flushing) return;
  flushing = true;
  let refused = 0;
  try {
    for (;;) {
      const queue = readOutbox(store);
      const head = queue[0];
      if (!head || refused >= queue.length) {
        if (!head) failures = 0;
        return;
      }
      let done = false;
      let transient = true;
      try {
        const res = await doFetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(head),
        });
        done = res.ok || res.status === 409;
        transient = !done && (res.status >= 500 || res.status === 408 || res.status === 429);
      } catch {
        // Offline or blocked: retry later.
      }
      if (done) {
        failures = 0;
        refused = 0;
        writeOutbox(queue.slice(1), store);
      } else if (transient) {
        failures++;
        clearTimeout(timer);
        timer = setTimeout(() => void flush(url, store, doFetch), backoffMs(failures));
        return;
      } else {
        // Refused for good: move it behind the rest so it never blocks the queue.
        refused++;
        writeOutbox([...queue.slice(1), head], store);
      }
    }
  } finally {
    flushing = false;
  }
}

interface Watchable {
  getState?(): { session: Session };
  subscribe(listener: (s: { session: Session }) => void): () => void;
}

/** Wires the uploader to the game store: queue at game end, flush at start and when online. */
export function startUploader(game: Watchable): void {
  const run = () => void flush();
  window.addEventListener('online', () => {
    failures = 0;
    run();
  });
  const onSession = ({ session }: { session: Session }) => {
    if (session.state.winner === null) return;
    if (enqueue(session)) run();
  };
  game.subscribe(onSession);
  if (game.getState) onSession(game.getState());
  run();
}
