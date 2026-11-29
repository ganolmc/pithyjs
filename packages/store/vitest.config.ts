import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@pithyjs/signals': path.resolve(__dirname, '../signals/src/index.ts'),
    },
  },
  test: {
    globals: true,
    testTimeout: 5000,
    include: ['tests/**/*.test.ts', 'tests/**/*.spec.ts'],
    exclude: ['node_modules', 'dist'],
  },
});
