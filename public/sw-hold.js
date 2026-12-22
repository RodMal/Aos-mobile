/* global self, caches */
// Runs inside the service worker (vite.config.ts, `importScripts`). A new version installs only when
// the page asks for it: while the page holds updates (src/ui/update.ts), installing it fails here
// and the version in use stays, even when the app is closed and opened again. Without this a new
// version takes over the next time the app opens, and a game played under older rules is lost.
self.addEventListener('install', (event) => {
  // The first visit has nothing to keep.
  if (!self.registration.active) return;
  event.waitUntil(
    caches
      .open('aos-updates')
      .then((cache) => cache.match('hold-updates'))
      .then((held) => {
        if (held) throw new Error('A new version is ready; the app installs it when no game is on.');
      }),
  );
});
