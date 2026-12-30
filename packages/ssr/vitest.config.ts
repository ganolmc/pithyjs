import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@pithyjs/core/compile/parseHtml': path.resolve(
        __dirname,
        '../core/src/compile/parseHtml.ts'
      ),
      '@pithyjs/core/runtime/applyBindings': path.resolve(
        __dirname,
        '../core/src/runtime/applyBindings.ts'
      ),
      '@pithyjs/core': path.resolve(__dirname, '../core/src/index.ts'),
      '@pithyjs/compiler': path.resolve(__dirname, '../compiler/src/index.ts'),
      '@pithyjs/template-transform': path.resolve(
        __dirname,
        '../template-transform/src/index.ts'
      ),
      '@pithyjs/signals': path.resolve(__dirname, '../signals/src/index.ts'),
      '@pithyjs/router': path.resolve(__dirname, '../router/src/index.ts'),
      // Subpath first: the bare alias below points at a *file*, so a prefix
      // match would produce `…/src/index.ts/sprite`.
      '@pithyjs/shared/sprite': path.resolve(
        __dirname,
        '../shared/src/sprite/index.ts'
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

    // Test timeout
    testTimeout: 5000,

    // Hooks timeout
    hookTimeout: 10000,

    // Include test files
    include: ['src/**/*.test.ts', 'src/**/*.spec.ts'],

    // Exclude patterns
    exclude: ['node_modules', 'dist'],

    // Setup files
    setupFiles: ['./tests/setup.ts'],
  },
});
