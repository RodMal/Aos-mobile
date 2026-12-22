/**
 * Sends finished games to the game store (RG3, services/games) in the background. UI layer only:
 * the core knows nothing of it. A finished game goes into a localStorage outbox first, so nothing
 * is lost. Only games marked `share` are ever sent: those the player agreed to (RG4, `sharing.ts`),
 * when a service URL is configured, one record at a time. A record leaves the outbox only on a 2xx
 * or a duplicate (409) answer. Failures retry with backoff, on the next start and
 * when the device comes back online. Upload never blocks play: every call is fire-and-forget.
 */
import championJson from '../../ai/params/champion.json';
import { factionOf } from '../../data/catalog.js';
import { SCHEMA_VERSION } from '../../data/schema/common.js';
import { RULES_VERSION, toRecord, type GameRecord, type Session } from './session.js';
import { setSharing, sharing } from './sharing.js';

export const OUTBOX_KEY = 'aos.games.outbox';
export const DEVICE_KEY = 'aos.games.deviceId';
const LAST_KEY = 'aos.games.last';
export const OUTBOX_MAX_GAMES = 200;
export const OUTBOX_MAX_BYTES = 2_000_000;

/** What the service takes (RG3): no name or account, only a random device id. */
export interface UploadBody {
  schemaVersion: string;
  rulesVersion: number;
  npcVersion: number;
  deviceId: string;
  record: GameRecord;
}

/** A game in the outbox. `share` stays on the device: only games that have it are sent. */
export interface QueuedGame extends UploadBody {
  share?: true;
}

/**
 * What leaves the device for a queued game: without `share`, and with each list titled by its
 * faction, since a player may have typed anything as a title.
 */
export function outgoing({ share: _share, ...body }: QueuedGame): UploadBody {
  const { lists } = body.record;
  if (!lists) return body;
  const [a, b] = lists;
  const plain = (l: typeof a, id: string) => ({ ...l, id, title: factionOf(l.faction).name });
  return { ...body, record: { ...body.record, lists: [plain(a, 'list-1'), plain(b, 'list-2')] } };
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

export function readOutbox(store: Storage = localStorage): QueuedGame[] {
  try {
    const v: unknown = JSON.parse(store.getItem(OUTBOX_KEY) ?? '[]');
    return Array.isArray(v) ? (v as QueuedGame[]) : [];
  } catch {
    return [];
  }
}

/** Stores the outbox capped at 200 games and about 2 MB, dropping the oldest first. */
export function writeOutbox(items: QueuedGame[], store: Storage = localStorage): void {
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

const gameKey = (r: GameRecord): string => `${r.seed}:${r.actions.length}:${r.rules}`;

/** Queues a finished game; the same game is queued once. */
export function enqueue(session: Session, store: Storage = localStorage): boolean {
  const record = toRecord(session);
  // A game of a private faction pack (P1) stays on the device: its lists hold unreleased content
  // and training knows only the core factions.
  if (record.packs) return false;
  const key = gameKey(record);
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
        ...(sharing(store) ? { share: true as const } : {}),
      },
    ],
    store,
  );
  return true;
}

/**
 * The player agrees: the last finished game and later ones are sent, and with `earlier` the other
 * games still on the device too.
 */
export function startSharing(earlier: boolean, store: Storage = localStorage): void {
  setSharing(true, store);
  const queue = readOutbox(store);
  writeOutbox(
    queue.map((g, i) => (earlier || i === queue.length - 1 ? { ...g, share: true as const } : g)),
    store,
  );
}

/** Nothing more is sent, the games still waiting included; they stay on the device. */
export function stopSharing(store: Storage = localStorage): void {
  setSharing(false, store);
  writeOutbox(
    readOutbox(store).map(({ share: _share, ...g }) => g),
    store,
  );
}

/** Deletes every game this device sent, and stops sharing. False when the service did not answer. */
export async function deleteShared(
  url: string = gamesUrl(),
  store: Storage = localStorage,
  doFetch: typeof fetch = (...a) => fetch(...a),
): Promise<boolean> {
  // First, so no game goes out behind the deletion.
  stopSharing(store);
  try {
    const res = await doFetch(url, {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ deviceId: deviceId(store) }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

let flushing = false;
let failures = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

export function backoffMs(n: number): number {
  return Math.min(5 * 60_000, 5_000 * 2 ** Math.max(0, n - 1));
}

/**
 * Sends the shared games. Resolves when it stops (none left, no URL, or a failure scheduled a
 * retry). A game the service refuses for good is passed over until the next start.
 */
export async function flush(
  url: string = gamesUrl(),
  store: Storage = localStorage,
  doFetch: typeof fetch = (...a) => fetch(...a),
): Promise<void> {
  if (!url || flushing) return;
  flushing = true;
  const refused = new Set<string>();
  try {
    for (;;) {
      // Read again each time: a game may have been queued, or sharing stopped, meanwhile.
      const next = readOutbox(store).find((g) => g.share && !refused.has(gameKey(g.record)));
      if (!next) {
        if (refused.size === 0) failures = 0;
        return;
      }
      const key = gameKey(next.record);
      let done = false;
      let transient = true;
      try {
        const res = await doFetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(outgoing(next)),
        });
        done = res.ok || res.status === 409;
        transient = !done && (res.status >= 500 || res.status === 408 || res.status === 429);
      } catch {
        // Offline or blocked: retry later.
      }
      if (done) {
        failures = 0;
        writeOutbox(
          readOutbox(store).filter((g) => gameKey(g.record) !== key),
          store,
        );
      } else if (transient) {
        failures++;
        clearTimeout(timer);
        timer = setTimeout(() => void flush(url, store, doFetch), backoffMs(failures));
        return;
      } else {
        refused.add(key);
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
