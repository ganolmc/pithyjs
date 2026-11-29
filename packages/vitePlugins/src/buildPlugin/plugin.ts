/** @codex
{
  "id": "pithy.vite.build-plugin",
  "title": "PithyJS Build Optimization Plugin",
  "category": "plugin",
  "description": "Build optimization plugin providing chunk naming strategies, vendor splitting, and route-based code splitting.",
  "since": "0.0.1",
  "stability": "stable",
  "testing": {
    "unit": { "required": false, "covered": false },
    "integration": { "required": true, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import type { Plugin, UserConfig } from 'vite';

/**
 * Build plugin options
 */
interface PithyBuildOptions {
  /**
   * Enable vendor chunk splitting for framework packages
   * @default true
   */
  vendorChunks?: boolean;

  /**
   * Prefix for lazy-loaded component chunks
   * @default "lazy-"
   */
  lazyChunkPrefix?: string;

  /**
   * Prefix for route chunks
   * @default "route-"
   */
  routeChunkPrefix?: string;

  /**
   * Routes directory name (used for route chunk detection)
   * @default "routes"
   */
  routesDir?: string;

  /**
   * Emit source maps (`build.sourcemap`). Leave unset to keep the app's own
   * `build.sourcemap`, or Vite's default (off).
   *
   * Off by default because a map embeds the original source (`sourcesContent`)
   * and a production build publishes it next to the bundle. Pass `true` only
   * when shipping that source is intended.
   *
   * @default undefined (the app's `build.sourcemap`, else off)
   */
  sourcemap?: boolean;

  /**
   * Build target
   * @default "esnext"
   */
  target?: string;
}

const DEFAULT_OPTIONS: Required<Omit<PithyBuildOptions, 'sourcemap'>> = {
  vendorChunks: true,
  lazyChunkPrefix: 'lazy-',
  routeChunkPrefix: 'route-',
  routesDir: 'routes',
  target: 'esnext',
};

/**
 * Whether every path from an entry to `id` crosses at least one `import()`.
 *
 * This is the question the `vendor` catch-all has to ask. A module reached only
 * through a dynamic import is code the app deliberately deferred; naming a
 * chunk for it merges it into a chunk the entry preloads and the deferral is
 * undone. Shiki is the case that exposed this — its WASM engine and ~300
 * grammars — but `parse5` is the same shape, and so is every future lazy
 * dependency. Hence a general rule rather than a list of names.
 *
 * STATIC IMPORTERS ALONE ARE NOT ENOUGH, which is the subtle half: a lazy
 * package's own closure has static importers — `hast-util-to-html` is
 * statically imported by `@shikijs/core`, which is itself only dynamically
 * imported. Asking "does it have a static importer?" keeps the closure in
 * `vendor` and leaves the bug in place. The walk has to continue upward until
 * it reaches an entry or a dynamic boundary.
 *
 * A module with no importers at all is an entry, so not deferred. A module
 * shared with eagerly-reachable code returns false and stays in `vendor`,
 * which is what stops it being duplicated into every chunk that wants it.
 */
function isDeferredOnly(
  id: string,
  getModuleInfo: (id: string) => {
    importers: readonly string[];
    dynamicImporters: readonly string[];
  } | null,
  seen: Set<string> = new Set()
): boolean {
  if (seen.has(id)) return true;
  seen.add(id);

  const info = getModuleInfo(id);
  if (!info) return false;

  // No static importer, but something `import()`s it: a deferred root.
  if (info.importers.length === 0) return info.dynamicImporters.length > 0;

  return info.importers.every(importer =>
    isDeferredOnly(importer, getModuleInfo, seen)
  );
}

/**
 * Vite plugin for PithyJS build optimizations.
 *
 * Provides:
 * - Chunk naming strategy for lazy-loaded components
 * - Route-based chunk naming
 * - Framework vendor chunk splitting
 * - Optimized asset naming
 *
 * @param options - Build configuration options
 * @returns Vite plugin
 *
 * @example
 * ```ts
 * // vite.config.ts
 * import { pithyBuild } from '@pithyjs/vite-plugin';
 *
 * export default defineConfig({
 *   plugins: [
 *     pithyBuild(),
 *   ],
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.vite.build-plugin","name":"pithyBuild","stability":"stable","signature":"(options?: PithyBuildOptions) => Plugin"} */
export function pithyBuild(options: PithyBuildOptions = {}): Plugin {
  const config: Required<Omit<PithyBuildOptions, 'sourcemap'>> &
    Pick<PithyBuildOptions, 'sourcemap'> = {
    ...DEFAULT_OPTIONS,
    ...options,
  };

  return {
    name: 'pithy:build',
    // Apply only during build
    apply: 'build',

    config(): UserConfig {
      return {
        build: {
          rollupOptions: {
            output: {
              // Chunk naming strategy
              chunkFileNames: chunkInfo => {
                const routesPattern = `/${config.routesDir}/`;

                // Route chunks get route-based names
                if (chunkInfo.facadeModuleId?.includes(routesPattern)) {
                  const routePath =
                    chunkInfo.facadeModuleId
                      .split(routesPattern)[1]
                      ?.replace(/\+page\.(ts|js|pithy)$/, '')
                      .replace(/\//g, '-')
                      .replace(/-$/, '')
                      // Sanitize dynamic route segments: [id] -> _id_, [...slug] -> _slug_
                      .replace(/\[\.\.\.([^\]]+)\]/g, '_$1_')
                      .replace(/\[([^\]]+)\]/g, '_$1_') || 'index';
                  return `assets/${config.routeChunkPrefix}${routePath}-[hash].js`;
                }

                // Vendor chunks keep their names
                if (chunkInfo.name?.startsWith('vendor')) {
                  return `assets/[name]-[hash].js`;
                }

                // Dynamic entry chunks (from dynamic imports) are lazy-loaded components
                // Detect by: isDynamicEntry=true AND not a route AND not a vendor
                if (chunkInfo.isDynamicEntry && chunkInfo.facadeModuleId) {
                  const moduleId = chunkInfo.facadeModuleId;
                  const isVendor =
                    moduleId.includes('node_modules') ||
                    moduleId.includes('@pithyjs/') ||
                    moduleId.includes('packages/core/') ||
                    moduleId.includes('packages/signals/') ||
                    moduleId.includes('packages/router/') ||
                    moduleId.includes('packages/design-system/');

                  if (!isVendor) {
                    // This is a lazy-loaded component chunk
                    return `assets/${config.lazyChunkPrefix}[name]-[hash].js`;
                  }
                }

                // Default chunk naming
                return 'assets/[name]-[hash].js';
              },

              // Entry chunks
              entryFileNames: 'assets/[name]-[hash].js',

              // Assets like CSS
              assetFileNames: 'assets/[name]-[hash].[ext]',

              // Manual chunk splitting for better caching
              manualChunks: config.vendorChunks
                ? (id, { getModuleInfo }) => {
                    // Core framework chunks - cached long-term
                    // These patterns work both for local development (packages/)
                    // and npm installs (node_modules/@pithyjs/)
                    if (
                      id.includes('@pithyjs/core') ||
                      id.includes('packages/core/')
                    ) {
                      return 'vendor-pithy-core';
                    }
                    if (
                      id.includes('@pithyjs/signals') ||
                      id.includes('packages/signals/')
                    ) {
                      return 'vendor-pithy-signals';
                    }
                    if (
                      id.includes('@pithyjs/router') ||
                      id.includes('packages/router/')
                    ) {
                      return 'vendor-pithy-router';
                    }
                    if (
                      id.includes('@pithyjs/design-system') ||
                      id.includes('packages/design-system/')
                    ) {
                      return 'vendor-pithy-design';
                    }

                    // Node modules vendor chunk — EXCEPT anything the app only
                    // reaches through `import()`. `vendor` is imported by the
                    // entry and preloaded by the HTML, so naming a chunk for a
                    // deferred module undoes the deferral.
                    if (id.includes('node_modules')) {
                      return isDeferredOnly(id, getModuleInfo)
                        ? undefined
                        : 'vendor';
                    }

                    return undefined;
                  }
                : undefined,
            },
          },
          // Only when asked: a value here would override the app's own
          // `build.sourcemap`, and a default of `true` published every app's
          // original source.
          ...(config.sourcemap !== undefined
            ? { sourcemap: config.sourcemap }
            : {}),
          target: config.target,
        },
      };
    },
  };
}
