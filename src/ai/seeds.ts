/**
 * Seed ranges (M5q). The champion gate plays only the held-out range; training, tuning and
 * `pnpm selfplay` must never use it, so a config cannot be picked by trying it on the gate's games.
 */
export const HELD_OUT_SEED_START = 2_000_000_000;
export const HELD_OUT_SEED_COUNT = 1000;

export function isHeldOutSeed(seed: number): boolean {
  return seed >= HELD_OUT_SEED_START && seed < HELD_OUT_SEED_START + HELD_OUT_SEED_COUNT;
}

/** The game seed of gate seed number `i` (1-based). */
export function heldOutSeed(i: number): number {
  if (!Number.isInteger(i) || i < 1 || i > HELD_OUT_SEED_COUNT) {
    throw new Error(`held-out seed index ${i} is outside 1..${HELD_OUT_SEED_COUNT}`);
  }
  return HELD_OUT_SEED_START + i - 1;
}

/** Throws when `seed` is held out for the gate; `who` names the caller. */
export function refuseHeldOut(seed: number, who: string): void {
  if (isHeldOutSeed(seed)) {
    throw new Error(
      `${who}: seed ${seed} is in the gate's held-out range ${HELD_OUT_SEED_START}..${HELD_OUT_SEED_START + HELD_OUT_SEED_COUNT - 1}`,
    );
  }
}
