import { defineConfig } from 'vitest/config';

// Full-game simulations (NPC vs NPC with invariants). Slower than unit tests, so they have
// their own command: `pnpm test:sim`. SIM_SEEDS sets how many seeded games run.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/sim/**/*.test.ts'],
    // In CI the slow learning tests (M5m) have a job of their own, learning.yml.
    exclude: process.env.SIM_WITHOUT_LEARNING ? ['tests/sim/npc-memory-*.test.ts'] : [],
    testTimeout: 600_000,
    // Run test files one at a time: the wall-clock budget test in full-game.test.ts must not
    // share the CPU with the long, CPU-heavy npc-memory sims.
    fileParallelism: false,
  },
});
