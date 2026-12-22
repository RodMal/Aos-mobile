// First: private faction packs install before any game is built (P1; none in the public build).
import './packs/discover.js';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './ui/App.js';
import { useGame } from './ui/game/instance.js';
import { startUploader } from './ui/game/upload.js';
import { startLearner } from './ui/npc/memory.js';
import { watchForUpdates } from './ui/update.js';
import './ui/styles.css';

// Offline support: the service worker precaches the app. A new deploy waits until no game is on.
registerSW({
  immediate: true,
  onRegisteredSW: (_url, registration) => void watchForUpdates(registration),
  onRegisterError: (e) => console.warn('service worker registration failed', e),
});

// e2e tests reach slow positions by letting the NPC play both sides (tests/e2e/positions.ts).
if (new URLSearchParams(window.location.search).has('e2e')) void import('./ui/testHooks.js');

// Finished games are queued and sent in the background (M5p); nothing is sent without a URL.
startUploader(useGame);
// The NPC learns from each finished game, in its worker, after the game (M5m).
startLearner(useGame);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
