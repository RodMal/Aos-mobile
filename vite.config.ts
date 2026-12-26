import { createHash } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

// `base: './'` keeps every asset URL relative, so the same `dist/` works at a domain root and
// under a GitHub Pages project path (/Aos-mobile/). The PWA manifest and service worker are
// relative too ('./' start_url and scope resolve against the manifest's own URL).
// Private faction packs (P1, docs/PRIVATE-PACKS.md): `src/packs/discover.ts` globs
// `@aos-packs/*/index.ts`. The folder is gitignored and absent in CI and the public build, where
// the glob finds nothing. AOS_PACKS_DIR points it elsewhere (the e2e run of the fake test pack).
const packsDir = resolve(import.meta.dirname, process.env.AOS_PACKS_DIR ?? 'private/packs');
// Vitest's module cache keeps `discover.ts` with the glob's result baked in, so a pack folder
// added or removed would not be seen (or a removed one imported). One cache per set of packs.
const packNames = existsSync(packsDir)
  ? readdirSync(packsDir)
      .filter((d) => existsSync(resolve(packsDir, d, 'index.ts')))
      .sort()
  : [];
const packsKey = createHash('sha1')
  .update([packsDir, ...packNames].join('\0'))
  .digest('hex')
  .slice(0, 12);

export default defineConfig({
  base: './',
  resolve: { alias: { '@aos-packs': packsDir } },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'AoS Mobile',
        short_name: 'AoS',
        description: 'Play Warhammer Age of Sigmar 4 against a computer opponent, on a phone.',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#13221d',
        background_color: '#13221d',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,json,webmanifest,woff2,webp}'],
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
        // Holds a new version back while a game is on (src/ui/update.ts).
        importScripts: ['sw-hold.js'],
        // The app is one bundle with every faction's data in it; with Ogor Mawtribes and Blades
        // of Khorne it passed Workbox's 2 MiB default, and a file over the limit is not
        // precached, so the app would not work offline.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
  worker: { format: 'es' },
  build: { target: 'es2022', sourcemap: true },
  test: {
    environment: 'node',
    // CI's machines vary: tests that search a move or a set-up passed at 4.7 s of the default 5 s
    // on one run and failed at 5 s on the next. A test that needs longer sets its own limit.
    testTimeout: 30_000,
    // A private pack's own tests run with the rest when the pack is present (P1).
    include: ['src/**/*.test.{ts,tsx}', 'private/packs/*/**/*.test.ts', 'services/**/*.test.ts'],
    fsModuleCachePath: `node_modules/.vitest-cache/packs-${packsKey}`,
  },
});
