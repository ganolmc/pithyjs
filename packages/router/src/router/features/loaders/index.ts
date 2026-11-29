/** @codex
{
  "id": "pithy.router.loader",
  "title": "Route Loader System with ResourceCache",
  "category": "runtime"
}
*/

import type {
  LoaderContext,
  LoaderFunction,
  ResourceState,
  CacheStrategy,
  RouteCacheOptions,
} from '../../core/types';
import { generateQueryKey, combineAbortSignals } from './engine';
import { ResourceCache, type CacheKey } from './cache';

// Re-export types from core for convenience
export type {
  LoaderContext,
  LoaderFunction,
  ResourceState,
  CacheStrategy,
  RouteCacheOptions,
};

/** @codexApi {"parent":"pithy.router.loader","name":"CacheOptions","stability":"stable","signature":"interface CacheOptions","description":"Cache configuration with TTL and strategy for route loaders"} */
/**
 * Cache configuration options for route loaders
 * Controls caching behavior with TTL and strategy settings
 */
export interface CacheOptions {
  /** Time-to-live in milliseconds */
  ttl?: number;
  /** Cache strategy */
  strategy?: CacheStrategy;
}

// Re-export ResourceCache and CacheKey from cache module
export { ResourceCache, type CacheKey } from './cache';

/**
 * Global resource cache instance
 */
const globalResourceCache = new ResourceCache();

/** @codexApi {"parent":"pithy.router.loader","name":"LoaderManager","stability":"stable","signature":"class LoaderManager","description":"Manages route loaders with caching and cancellation support"} */
/**
 * Loader manager for handling route loaders with caching and cancellation
 */
export class LoaderManager {
  private activeLoaders = new Map<string, AbortController>();

  /** @codexApi {"parent":"pithy.router.loader","name":"executeLoader","stability":"stable","signature":"<T>(routeId: string, loader: LoaderFunction<T>, context: LoaderContext, options?: CacheOptions) => Promise<T>","description":"Execute a loader with caching and cancellation support"} */
  /**
   * Execute a loader with caching and cancellation support
   */
  public async executeLoader<T>(
    routeId: string,
    loader: LoaderFunction<T>,
    context: LoaderContext,
    options: CacheOptions = {}
  ): Promise<T> {
    const { params, query, signal, navId } = context;

    // Generate cache key
    const cacheKey: CacheKey = {
      routeId,
      params: JSON.stringify(params),
      queryKey: generateQueryKey(query),
    };

    // Check cache first (unless no-store)
    if (options.strategy !== 'no-store') {
      const cached = globalResourceCache.get<T>(cacheKey);
      if (cached !== null) {
        // For stale-while-revalidate, return cached data but revalidate in background
        if (options.strategy === 'swr') {
          this.revalidateInBackground(
            routeId,
            loader,
            context,
            cacheKey,
            options
          );
        }
        return cached;
      }
    }

    // Cancel any existing loader for this route
    const existingController = this.activeLoaders.get(routeId);
    if (existingController) {
      existingController.abort();
    }

    // Create new abort controller for this loader
    const loaderController = new AbortController();
    this.activeLoaders.set(routeId, loaderController);

    // Chain abort signals
    const combinedSignal = combineAbortSignals([
      signal,
      loaderController.signal,
    ]);

    try {
      // Execute loader with combined abort signal
      const loaderContext: LoaderContext = {
        ...context,
        signal: combinedSignal,
      };

      const result = await Promise.resolve(loader(loaderContext));

      // Cache result if successful and not aborted
      if (!combinedSignal.aborted && options.strategy !== 'no-store') {
        globalResourceCache.set(cacheKey, result, navId, options);
      }

      return result;
    } finally {
      // Clean up active loader
      this.activeLoaders.delete(routeId);
    }
  }

  /**
   * Revalidate cached data in background for stale-while-revalidate
   */
  private async revalidateInBackground<T>(
    routeId: string,
    loader: LoaderFunction<T>,
    context: LoaderContext,
    cacheKey: CacheKey,
    options: CacheOptions
  ): Promise<void> {
    try {
      const result = await Promise.resolve(loader(context));
      if (!context.signal.aborted) {
        globalResourceCache.set(cacheKey, result, context.navId, options);
      }
    } catch (error) {
      // Silently fail background revalidation
      console.warn('Background revalidation failed:', error);
    }
  }
}

/**
 * Global loader manager instance
 */
const globalLoaderManager = new LoaderManager();

/** @codexApi {"parent":"pithy.router.loader","name":"executeRouteLoader","stability":"stable","signature":"<T>(routeId: string, loader: LoaderFunction<T>, context: LoaderContext, options?: CacheOptions) => Promise<T>","description":"Execute a route loader with caching and cancellation via global manager"} */
/**
 * Execute a route loader with caching and cancellation
 */
export async function executeRouteLoader<T>(
  routeId: string,
  loader: LoaderFunction<T>,
  context: LoaderContext,
  options?: CacheOptions
): Promise<T> {
  return globalLoaderManager.executeLoader(routeId, loader, context, options);
}

/** @codexApi {"parent":"pithy.router.loader","name":"getResourceCache","stability":"stable","signature":"() => ResourceCache","description":"Get the global resource cache instance"} */
/**
 * Get the global resource cache
 */
export function getResourceCache(): ResourceCache {
  return globalResourceCache;
}
