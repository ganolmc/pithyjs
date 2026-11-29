import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@pithyjs/design-system': path.resolve(__dirname, './src'),
    },
  },
  test: {
    // Use node environment for color math tests (no DOM needed)
    // Typography manager tests will override to use jsdom
    environment: 'node',

    // Global test utilities
    globals: true,

    // Coverage configuration
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'dist/',
        'src/**/tests/',
        'src/**/scripts/',
        '**/*.test.ts',
        '**/*.spec.ts',
      ],
    },

    // Test timeout
    testTimeout: 5000,

    // Hooks timeout
    hookTimeout: 10000,

    // Include test files
    include: ['src/**/tests/**/*.test.ts', 'src/**/tests/**/*.spec.ts'],

    // Exclude patterns
    exclude: ['node_modules', 'dist'],

    // Environment matching - use jsdom for typography manager tests
    environmentMatchGlobs: [
      ['src/typography/tests/typography-manager.test.ts', 'jsdom'],
    ],
  },
});
