/// <reference types="vite-plugin-pwa/client" />
/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The game store's POST URL (M5o); empty by default, then finished games stay queued. */
  readonly VITE_GAMES_URL?: string;
}
