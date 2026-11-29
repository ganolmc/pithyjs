import { defineConfig } from 'vitest/config';

// The glob, not a filtered copy of `vitest.workspace.ts`: a derivation that
// misses one spelling fails silently, and a partial miss reads as tests rotting
// in `signal.ts` rather than as lost wiring.
export default defineConfig({
  test: {
    projects: ['packages/signals/**/vitest.config.ts'],
  },
});
