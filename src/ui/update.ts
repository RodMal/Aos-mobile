/**
 * New versions of the app wait until no game is on. The page holds updates all the time
 * (`public/sw-hold.js` refuses to install one while it does) and lets one in only from the home
 * screen: by itself when there is no unfinished game, or when the player asks for it.
 */
import { create } from 'zustand';

const CACHE = 'aos-updates';
const HOLD = 'hold-updates';
/** Long enough for a slow phone connection to fetch the whole app. */
const GIVE_UP_MS = 60_000;
/** Tries at letting a new version in, and the wait before the next (longer each time). */
const TRIES = 5;
const RETRY_MS = 400;

interface UpdateStore {
  /** `ready`: a new version was found and is held back. `installing`: it is on its way in. */
  status: 'none' | 'ready' | 'installing';
}

export const useUpdate = create<UpdateStore>(() => ({ status: 'none' }));

let registration: ServiceWorkerRegistration | null = null;

async function hold(): Promise<void> {
  await (await caches.open(CACHE)).put(HOLD, new Response('1'));
}

async function release(): Promise<void> {
  await (await caches.open(CACHE)).delete(HOLD);
}

/** A new version that failed to install while another one is in use is one that was held back. */
function follow(worker: ServiceWorker | null): void {
  worker?.addEventListener('statechange', () => {
    if (worker.state === 'redundant' && registration?.active && worker !== registration.active) {
      if (useUpdate.getState().status === 'none') useUpdate.setState({ status: 'ready' });
    }
  });
}

/** Called once the service worker is registered (`src/main.tsx`). */
export async function watchForUpdates(reg: ServiceWorkerRegistration | undefined): Promise<void> {
  if (!reg) return;
  registration = reg;
  reg.addEventListener('updatefound', () => follow(reg.installing));
  follow(reg.installing);
  await hold().catch(() => undefined);
  await checkForUpdate();
}

/** Looks for a new version; offline, or with no service worker, there is none. */
export async function checkForUpdate(): Promise<void> {
  if (!registration || useUpdate.getState().status !== 'none') return;
  await registration.update().catch(() => undefined);
}

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * One try at letting the new version in. It ends when the version is turned away or there is none;
 * when it goes in, the page's controller changes, which `installUpdate` waits for.
 */
async function letIn(reg: ServiceWorkerRegistration): Promise<void> {
  await release();
  await reg.update();
  const worker = reg.installing;
  if (!worker || worker.state === 'redundant') return;
  await new Promise<void>((refused) => {
    worker.addEventListener('statechange', () => {
      if (worker.state === 'redundant') refused();
    });
  });
}

/**
 * Installs the new version and reloads into it. When that fails, the app goes on as it was. The
 * browser looks for new versions too, whenever a page opens: a look that began before the hold was
 * lifted still turns the version away, so it takes more than one try.
 */
export async function installUpdate(): Promise<void> {
  const reg = registration;
  if (!reg || useUpdate.getState().status === 'installing') return;
  useUpdate.setState({ status: 'installing' });
  let taken = false;
  const inside = new Promise<void>((done) => {
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      () => {
        taken = true;
        done();
      },
      { once: true },
    );
  });
  const giveUp = pause(GIVE_UP_MS);
  const tries = (async () => {
    for (let n = 1; n <= TRIES && !taken; n++) {
      await letIn(reg).catch(() => undefined);
      if (!taken) await pause(RETRY_MS * n);
    }
  })();
  await Promise.race([inside, tries, giveUp]);
  if (taken) {
    window.location.reload();
    return;
  }
  await hold().catch(() => undefined);
  useUpdate.setState({ status: 'none' });
}
