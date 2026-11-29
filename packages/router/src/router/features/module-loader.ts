/** @codex
{
  "id": "pithy.router.module-loader",
  "title": "Route Module Loader with Shared Cache Integration",
  "category": "runtime"
}
*/

/**
 * Module Loader Utility
 *
 * Provides integration with @pithyjs/core's shared module cache for route imports.
 * Falls back to direct imports if core is not available.
 *
 * @module router/features/module-loader
 */

import { ROUTE_MODULE_TYPES, type RouteModuleType } from '../core/constants';

/**
 * Cached reference to the module loader function
 */
let cachedLoader:
  | ((key: string, loader: () => Promise<unknown>) => Promise<unknown>)
  | null = null;

/**
 * Get the module loader function from @pithyjs/core
 * Caches the result for performance
 */
async function getModuleLoader(): Promise<
  (key: string, loader: () => Promise<unknown>) => Promise<unknown>
> {
  if (cachedLoader) {
    return cachedLoader;
  }

  try {
    const core = await import('@pithyjs/core');
    if (core.loadModule) {
      const loader = core.loadModule;
      cachedLoader = loader;
      return loader;
    }
  } catch {
    // Core not available
  }

  // Fallback: direct import without caching
  cachedLoader = (_key: string, loader: () => Promise<unknown>) => loader();
  return cachedLoader;
}

/** @codexApi {"parent":"pithy.router.module-loader","name":"loadRouteModule","stability":"stable","signature":"<T>(key: string, loader: () => Promise<T>) => Promise<T>"} */
/**
 * Load a route module through the shared cache
 *
 * @param key - Cache key for deduplication (e.g., "route:/users:page")
 * @param loader - Dynamic import function
 * @returns The loaded module
 */
export async function loadRouteModule<T>(
  key: string,
  loader: () => Promise<T>
): Promise<T> {
  const moduleLoader = await getModuleLoader();
  return moduleLoader(key, loader) as Promise<T>;
}

/** @codexApi {"parent":"pithy.router.module-loader","name":"getRouteModuleKey","stability":"stable","signature":"(pattern: string, type: RouteModuleType) => string"} */
/**
 * Generate a cache key for a route module
 *
 * @param pattern - Route pattern (e.g., "/users/:id")
 * @param type - Module type ("page", "layout", "loading", "error", "loader")
 * @returns Cache key (e.g., "route:/users/:id:page")
 */
export function getRouteModuleKey(
  pattern: string,
  type: RouteModuleType
): string {
  return `route:${pattern}:${type}`;
}

/** @codexApi {"parent":"pithy.router.module-loader","name":"getLayoutModuleKey","stability":"internal","signature":"(node: { pattern: string; id: string }) => string"} */
/**
 * Cache key for a route node's layout. Keyed by node as well as pattern: a
 * route group's layout shares its URL pattern with the layout above it.
 */
export function getLayoutModuleKey(node: {
  pattern: string;
  id: string;
}): string {
  return getRouteModuleKey(`${node.pattern}#${node.id}`, 'layout');
}

/**
 * Invalidate a route module in the cache (for HMR)
 */
async function invalidateRouteModule(key: string): Promise<boolean> {
  try {
    const core = await import('@pithyjs/core');
    if (core.invalidateModule) {
      return core.invalidateModule(key);
    }
  } catch {
    // Core not available
  }
  return false;
}

/**
 * Invalidate all cached modules for a route pattern (for HMR)
 * Clears page, layout, loading, error, and loader cache entries
 */
async function invalidateRouteModules(pattern: string): Promise<void> {
  for (const type of ROUTE_MODULE_TYPES) {
    await invalidateRouteModule(getRouteModuleKey(pattern, type));
  }
}

interface InvalidatableRoute {
  pattern: string;
  id?: string;
  children?: InvalidatableRoute[];
}

/** @codexApi {"parent":"pithy.router.module-loader","name":"invalidateAllRouteModules","stability":"stable","signature":"(routes: Array<{ pattern: string; id?: string; children?: unknown[] }>) => Promise<void>"} */
/**
 * Invalidate all route modules of a route tree, nested routes included
 * (for HMR full refresh)
 *
 * @param routes - Route nodes to invalidate
 */
export async function invalidateAllRouteModules(
  routes: InvalidatableRoute[]
): Promise<void> {
  for (const route of routes) {
    await invalidateRouteModules(route.pattern);
    if (route.id !== undefined) {
      await invalidateRouteModule(
        getLayoutModuleKey({ pattern: route.pattern, id: route.id })
      );
    }
    if (route.children?.length) {
      await invalidateAllRouteModules(route.children);
    }
  }
}

/** @codexApi {"parent":"pithy.router.module-loader","name":"clearAllModuleCache","stability":"stable","signature":"() => Promise<void>"} */
/**
 * Clear all route modules from the shared cache (for testing)
 * This clears both the loader cache and the @pithyjs/core module cache
 */
export async function clearAllModuleCache(): Promise<void> {
  // Reset the local loader cache
  cachedLoader = null;

  // Clear the @pithyjs/core module cache if available
  try {
    const core = await import('@pithyjs/core');
    if (core.clearModuleCache) {
      core.clearModuleCache();
    }
  } catch {
    // Core not available
  }
}
