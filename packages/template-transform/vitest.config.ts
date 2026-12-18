import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@pithyjs/compiler': path.resolve(__dirname, '../compiler/src'),
      '@pithyjs/shared': path.resolve(__dirname, '../shared/src'),
    },
  },
  test: {
    globals: true,
    include: ['tests/**/*.test.ts'],
    exclude: ['node_modules', 'dist'],
  },
});
