import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: {
    // Deliberately the opposite of `packages/signals/vitest.config.ts`: this
    // suite has to measure the artifact users get, and the seam changes what
    // code exists. Measured, today's seam is retention-neutral — every registry
    // it adds is keyed by an object that already holds the value (`disposer` ->
    // node, root `dispose` -> `owner`, `read` -> its node) — so the
    // suite is green either way. That is what makes leaving it on the cheaper
    // mistake to make: the first strongly-held registry would move these
    // numbers with nothing to say so.
    __PITHY_TEST__: 'false',
  },
  test: {
    name: 'signals-retention',
    environment: 'node',
    include: ['**/*.test.ts'],
    exclude: ['node_modules', 'dist'],
  },
});
