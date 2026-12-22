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

/** Installs the new version and reloads into it. When that fails, the app goes on as it was. */
export async function installUpdate(): Promise<void> {
  const reg = registration;
  if (!reg || useUpdate.getState().status === 'installing') return;
  useUpdate.setState({ status: 'installing' });
  const taken = new Promise<boolean>((done) => {
    navigator.serviceWorker.addEventListener('controllerchange', () => done(true), { once: true });
    setTimeout(() => done(false), GIVE_UP_MS);
    void release()
      .then(() => reg.update())
      .then(() => {
        const worker = reg.installing;
        // Nothing to install: it was withdrawn, or it is already in.
        if (!worker) return done(false);
        worker.addEventListener('statechange', () => {
          if (worker.state === 'redundant') done(false);
        });
      })
      .catch(() => done(false));
  });
  if (await taken) {
    window.location.reload();
    return;
  }
  await hold().catch(() => undefined);
  useUpdate.setState({ status: 'none' });
}
