import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@pithyjs/core': path.resolve(__dirname, './src/index.ts'),
      '@pithyjs/signals': path.resolve(__dirname, '../signals/src/index.ts'),
      '@pithyjs/router': path.resolve(__dirname, '../router/src/index.ts'),
      '@pithyjs/compiler': path.resolve(__dirname, '../compiler/src/index.ts'),
      '@pithyjs/template-transform': path.resolve(
        __dirname,
        '../template-transform/src/index.ts'
      ),
      '@pithyjs/shared': path.resolve(__dirname, '../shared/src/index.ts'),
      '@pithyjs/design-system': path.resolve(
        __dirname,
        '../design-system/src/index.ts'
      ),
    },
  },
  test: {
    // Use happy-dom for faster tests (lighter than jsdom)
    environment: 'happy-dom',

    // Global test utilities
    globals: true,

    // Coverage configuration
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'dist/',
        'tests/',
        '**/*.test.ts',
        '**/*.spec.ts',
      ],
    },

    // Test timeout
    testTimeout: 5000,

    // Hooks timeout
    hookTimeout: 10000,

    // Include test files
    include: ['tests/**/*.test.ts', 'tests/**/*.spec.ts'],

    // Exclude patterns
    exclude: ['node_modules', 'dist'],

    // Setup files
    setupFiles: ['./tests/setup.ts'],
  },
});
