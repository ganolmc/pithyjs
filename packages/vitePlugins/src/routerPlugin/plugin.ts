/** @codex
{
  "id": "pithy.vite-plugin-router",
  "title": "Vite Plugin for PithyJS Router",
  "category": "plugin",
  "description": "File-based routing plugin that scans a routes directory and generates a typed route manifest as a virtual module.",
  "since": "0.0.1",
  "stability": "experimental",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "plugin.test.ts" },
    "integration": { "required": true, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import type { Plugin } from 'vite';
import { join } from 'path';
import {
  scanRoutes,
  buildRouteTree,
  validateRoutes,
  routeWarnings,
} from './scanner';
import {
  generateManifest,
  generateCliOutput,
  validateManifest,
} from './manifest';

/**
 * Vite plugin options
 */
export interface PithyRouterPluginOptions {
  /** Routes directory relative to project root */
  routesDir?: string;
  /** File extensions to scan */
  extensions?: string[];
  /** Enable TypeScript support */
  typescript?: boolean;
  /** Enable debug logging */
  debug?: boolean;
}

/**
 * Vite plugin for PithyJS file-based routing.
 *
 * Scans a routes directory for `page`, `layout`, `loading`, `error`,
 * `loader`, and `config` files, then generates a typed route manifest
 * exposed as the `virtual:pithy/routes.gen` virtual module.
 *
 * @param options - Plugin configuration for routes directory, extensions, and debug mode
 * @returns A Vite plugin that provides file-based route generation
 *
 * @example
 * ```ts
 * import { pithyRouter } from '@pithyjs/vite-plugin';
 *
 * export default defineConfig({
 *   plugins: [pithyRouter({ routesDir: 'src/routes' })],
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.vite-plugin-router","name":"pithyRouter","stability":"experimental","signature":"(options?: PithyRouterPluginOptions) => Plugin"} */
export function pithyRouter(options: PithyRouterPluginOptions = {}): Plugin {
  const {
    routesDir = 'src/routes',
    extensions = ['ts', 'js'],
    typescript = true,
    debug = false,
  } = options;

  let resolvedRoutesDir: string;
  let cachedManifest: string | null = null;

  // Helper function to generate route manifest
  async function generateRouteManifest() {
    try {
      // Scan routes directory
      const routeFiles = await scanRoutes({
        routesDir: resolvedRoutesDir,
        extensions,
        typescript,
      });

      if (debug) {
        console.log(`[pithy-router] Found ${routeFiles.length} route files`);
      }

      // Build route tree
      const routes = buildRouteTree(routeFiles);

      // Validate routes
      const routeErrors = validateRoutes(routes);
      const manifestErrors = validateManifest(routes);
      const allErrors = [...routeErrors, ...manifestErrors];

      if (allErrors.length > 0) {
        console.error('[pithy-router] Route validation errors:');
        allErrors.forEach(error => console.error(`  - ${error}`));

        // In development, continue with warnings
        // In production, this might throw
        if (process.env.NODE_ENV === 'production') {
          throw new Error(`Route validation failed: ${allErrors.join(', ')}`);
        }
      }

      for (const warning of routeWarnings(routes)) {
        console.warn(`[pithy-router] ${warning}`);
      }

      // Generate manifest
      cachedManifest = generateManifest(routes);

      if (debug) {
        console.log('[pithy-router] Generated route tree:');
        console.log(generateCliOutput(routes));
      }

      return cachedManifest;
    } catch (error) {
      console.error('[pithy-router] Failed to generate route manifest:', error);

      // Return empty manifest as fallback
      cachedManifest = `
        // Route generation failed - fallback manifest
        export const routes = [];
        export type RouteManifest = typeof routes;
      `;

      return cachedManifest;
    }
  }

  return {
    name: 'pithy-router',

    configResolved(config) {
      // Resolve routes directory relative to project root
      resolvedRoutesDir = join(config.root, routesDir);

      if (debug) {
        console.log(`[pithy-router] Routes directory: ${resolvedRoutesDir}`);
      }
    },

    async buildStart() {
      // Initial route scanning and validation
      await generateRouteManifest();
    },

    resolveId(id) {
      // Handle virtual module imports
      if (id === 'virtual:pithy/routes.gen') {
        return id;
      }
      return null;
    },

    async load(id) {
      // Serve the generated route manifest
      if (id === 'virtual:pithy/routes.gen') {
        if (!cachedManifest) {
          await generateRouteManifest();
        }
        return cachedManifest;
      }
      return null;
    },

    // Watch for route file changes in development
    configureServer(server) {
      // Watch routes directory for changes
      server.watcher.add(resolvedRoutesDir);

      server.watcher.on('change', async file => {
        if (file.startsWith(resolvedRoutesDir)) {
          if (debug) {
            console.log(`[pithy-router] Route file changed: ${file}`);
          }

          // Invalidate cached manifest
          cachedManifest = null;

          // Trigger HMR for the virtual module
          const module = server.moduleGraph.getModuleById(
            'virtual:pithy/routes.gen'
          );
          if (module) {
            server.reloadModule(module);
          }
        }
      });

      server.watcher.on('add', async file => {
        if (file.startsWith(resolvedRoutesDir)) {
          if (debug) {
            console.log(`[pithy-router] Route file added: ${file}`);
          }

          cachedManifest = null;

          const module = server.moduleGraph.getModuleById(
            'virtual:pithy/routes.gen'
          );
          if (module) {
            server.reloadModule(module);
          }
        }
      });

      server.watcher.on('unlink', async file => {
        if (file.startsWith(resolvedRoutesDir)) {
          if (debug) {
            console.log(`[pithy-router] Route file removed: ${file}`);
          }

          cachedManifest = null;

          const module = server.moduleGraph.getModuleById(
            'virtual:pithy/routes.gen'
          );
          if (module) {
            server.reloadModule(module);
          }
        }
      });
    },
  };
}
