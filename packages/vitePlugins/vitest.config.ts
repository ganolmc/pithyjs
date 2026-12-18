import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@pithyjs/router': path.resolve(__dirname, '../router/src'),
      '@pithyjs/compiler': path.resolve(__dirname, '../compiler/src'),
      '@pithyjs/design-system': path.resolve(__dirname, '../design-system/src'),
      '@pithyjs/shared': path.resolve(__dirname, '../shared/src'),
      '@pithyjs/template-transform': path.resolve(
        __dirname,
        '../template-transform/src'
      ),
    },
  },
  test: {
    // Use happy-dom for faster tests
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
