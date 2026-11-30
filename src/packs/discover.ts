/**
 * Finds the private faction packs at build time (P1): every `<packs dir>/<id>/index.ts`, where
 * the packs dir is the `@aos-packs` alias in `vite.config.ts` (`private/packs`, gitignored;
 * `AOS_PACKS_DIR` points it elsewhere, e.g. at the test fixtures). A missing folder globs to
 * nothing, so the public build has no pack code at all. Imported first by the app and the NPC
 * worker so both install the same packs before any game is built. Vite-only (`import.meta.glob`).
 */
/// <reference types="vite/client" />
import { installPack } from './install.js';
import type { FactionPack } from './types.js';

const modules = import.meta.glob<FactionPack>('@aos-packs/*/index.ts', {
  eager: true,
  import: 'default',
});

/** Installs each module's pack; a broken pack is skipped and reported, never fatal. */
export function installModules(found: Record<string, FactionPack>): string[] {
  const errors: string[] = [];
  for (const path of Object.keys(found).sort()) {
    try {
      installPack(found[path]!);
    } catch (e) {
      errors.push(`${path}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return errors;
}

/** The pack modules the build found, by path. */
export const DISCOVERED: Readonly<Record<string, FactionPack>> = modules;

export const PACK_ERRORS: readonly string[] = installModules(modules);
for (const e of PACK_ERRORS) console.error(`faction pack not installed: ${e}`);
