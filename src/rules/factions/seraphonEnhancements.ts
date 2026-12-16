/**
 * The 2026 Seraphon enhancements (task D1e), from data/factions/seraphon.json. Registered by
 * the Seraphon extension (`seraphonExtension.ts`).
 *
 * - Being of the Stars (heroic trait), passive: ignore modifiers to the bearer's save rolls,
 *   positive and negative; Rend is a save-roll modifier, so it is ignored too (I288).
 */
import { registerAbility } from '../../engine/abilities/effects.js';

export const BEING_OF_THE_STARS_ID = '85e-a68a-6de9-2cc1';

registerAbility({
  id: BEING_OF_THE_STARS_ID,
  name: 'Being of the Stars',
  kind: 'passive',
  bsdata: true,
  passiveGrants: () => ({ ignoreSaveModifiers: true }),
});
