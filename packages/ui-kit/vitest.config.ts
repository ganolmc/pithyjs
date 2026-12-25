import { defineConfig } from 'vitest/config';
import path from 'path';
import { htmlTransformPlugin } from '../vitePlugins/src/index';
import { componentScopes } from './src/compiler';

export default defineConfig({
  plugins: [htmlTransformPlugin({ componentScopes })],
  // Installs the `@pithyjs/signals` test helpers, for `subscriberCount`.
  define: { __PITHY_TEST__: 'true' },
  resolve: {
    // ARRAY form, not the object map, so the bare `@pithyjs/ssr` entry can be
    // matched EXACTLY. Object-form keys are PREFIX matches; entries are tried
    // in order and the first hit wins, which is why the more specific paths
    // come first here.
    alias: [
      {
        find: '@pithyjs/ui-kit',
        replacement: path.resolve(__dirname, './src/index.ts'),
      },
      // AOT factories import this subpath; it must precede the `@pithyjs/core` prefix match.
      {
        find: '@pithyjs/core/runtime/applyBindings',
        replacement: path.resolve(
          __dirname,
          '../core/src/runtime/applyBindings.ts'
        ),
      },
      {
        find: '@pithyjs/core',
        replacement: path.resolve(__dirname, '../core/src/index.ts'),
      },
      {
        find: '@pithyjs/signals',
        replacement: path.resolve(__dirname, '../signals/src/index.ts'),
      },
      {
        find: '@pithyjs/compiler',
        replacement: path.resolve(__dirname, '../compiler/src/index.ts'),
      },
      {
        find: '@pithyjs/template-transform',
        replacement: path.resolve(
          __dirname,
          '../template-transform/src/index.ts'
        ),
      },
      {
        find: '@pithyjs/router',
        replacement: path.resolve(__dirname, '../router/src/index.ts'),
      },
      {
        find: '@pithyjs/design-system/typography',
        replacement: path.resolve(
          __dirname,
          '../design-system/src/typography/index.ts'
        ),
      },
      {
        find: '@pithyjs/design-system/colors',
        replacement: path.resolve(
          __dirname,
          '../design-system/src/colors/index.ts'
        ),
      },
      {
        find: '@pithyjs/design-system/radius',
        replacement: path.resolve(
          __dirname,
          '../design-system/src/radius/index.ts'
        ),
      },
      {
        find: '@pithyjs/design-system/iconography',
        replacement: path.resolve(
          __dirname,
          '../design-system/src/iconography/index.ts'
        ),
      },
      {
        find: '@pithyjs/design-system',
        replacement: path.resolve(__dirname, '../design-system/src/index.ts'),
      },
      {
        find: '@pithyjs/shared',
        replacement: path.resolve(__dirname, '../shared/src/index.ts'),
      },

      // Test-only: the BUG-010 integration test drives the real
      // setupEnvironment() -> renderToString() path. ui-kit does not depend on
      // @pithyjs/ssr at runtime, and ssr does not depend on ui-kit, so this
      // edge exists only for tests and creates no cycle.
      //
      // The subpath is aliased so the test resolves ssr's SOURCE rather than
      // `packages/ssr/dist`, which is stale or absent in a fresh worktree — the
      // same class of problem as `src/compiler.ts` needing @pithyjs/vite-plugin
      // built.
      //
      // An earlier version of this comment also claimed a second copy of
      // `@pithyjs/core` would make `__PITHY_SSR__` read through a different
      // module instance. That is WRONG: `isSSRMode()` reads
      // `globalThis.__PITHY_SSR__` (`core/src/compile/ssrMode.ts` via
      // `pithyGlobals()`), which every copy shares — that is precisely why
      // `types/globals.ts` keeps SSR state there. Module identity is not an
      // invariant these tests depend on, and the claim is recorded as removed
      // so a future alias change is weighed on the real reason.
      {
        find: '@pithyjs/ssr/server',
        replacement: path.resolve(__dirname, '../ssr/src/server/index.ts'),
      },
      // EXACT match, and that is load-bearing. A prefix-matching entry here
      // also swallows `/client`, `/build` and `/browser` — all real export
      // subpaths — rewriting them to paths under `src/index.ts` that do not
      // exist. Measured: with the prefix form, importing `@pithyjs/ssr/client`
      // failed with "Failed to resolve import". Enumerating the subpaths
      // instead would work today and break the next time ssr adds one.
      {
        find: /^@pithyjs\/ssr$/,
        replacement: path.resolve(__dirname, '../ssr/src/index.ts'),
      },

      {
        find: '@pithyjs/vite-plugin',
        replacement: path.resolve(__dirname, '../vitePlugins/src/index.ts'),
      },
    ],
  },
  test: {
    environment: 'happy-dom',
    globals: true,
    testTimeout: 5000,
    hookTimeout: 10000,
    include: ['tests/**/*.test.ts', 'tests/**/*.spec.ts'],
    exclude: ['node_modules', 'dist'],
    setupFiles: ['tests/setup-a11y.ts'],
  },
});
