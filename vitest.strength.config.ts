import { defineConfig } from 'vitest/config';

// The champion gate (M5f): `pnpm test:strength`. Plays many full games, so it has its own command
// and CI job. See tests/strength/gate.test.ts.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/strength/**/*.test.ts'],
    testTimeout: 3_600_000,
  },
});
