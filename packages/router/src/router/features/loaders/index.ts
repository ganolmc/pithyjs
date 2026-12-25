/** @codex
{
  "id": "pithy.router.loader",
  "title": "Route Loader System with ResourceCache",
  "category": "runtime"
}
*/

import {
  LOADER_FAILED,
  type LoaderContext,
  type LoaderFunction,
  type ResourceState,
  type CacheStrategy,
  type RouteCacheOptions,
} from '../../core/types';
import { generateQueryKey, combineAbortSignals } from './engine';
import { ResourceCache, type CacheKey, type PendingLoad } from './cache';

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
  /** A speculative run: it never cancels a loader that is already running. */
  prefetch?: boolean;
}

// Re-export ResourceCache and CacheKey from cache module
export { ResourceCache, type CacheKey } from './cache';
export { generateQueryKey } from './engine';

/**
 * Global resource cache instance
 */
const globalResourceCache = new ResourceCache();

interface ActiveLoader {
  routeId: string;
  /** The cache entry the run will write. */
  key: string;
  kind: 'navigation' | 'prefetch' | 'refresh';
  /** Runs with `no-store`, so its result is not cached. */
  noStore: boolean;
  controller: AbortController;
  load: PendingLoad;
  result: Promise<unknown>;
}

/** @codexApi {"parent":"pithy.router.loader","name":"LoaderManager","stability":"stable","signature":"class LoaderManager","description":"Manages route loaders with caching and cancellation support"} */
/**
 * Loader manager for handling route loaders with caching and cancellation
 */
export class LoaderManager {
  private activeLoaders = new Set<ActiveLoader>();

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
    const { params, query, signal } = context;
    if (signal.aborted) {
      throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    }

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
          this.revalidateInBackground(loader, context, cacheKey, options);
        }
        return cached;
      }
    }

    const key = JSON.stringify(cacheKey);
    for (const active of this.activeLoaders) {
      if (active.routeId !== routeId || active.kind === 'refresh') continue;
      if (options.prefetch) {
        // Only a run that will still fill the cache, if this one would.
        if (
          active.key === key &&
          !active.load.superseded &&
          (!active.noStore || options.strategy === 'no-store')
        ) {
          return active.result as Promise<T>;
        }
      } else if (active.key === key || active.kind === 'navigation') {
        // Aborted runs do not write the cache, so an overtaken prefetch cannot
        // replace this run's data. Prefetches of other entries go on.
        active.controller.abort();
      }
    }

    return this.run(
      options.prefetch ? 'prefetch' : 'navigation',
      loader,
      context,
      cacheKey,
      options
    );
  }

  /**
   * Revalidate cached data in background for stale-while-revalidate
   */
  private async revalidateInBackground<T>(
    loader: LoaderFunction<T>,
    context: LoaderContext,
    cacheKey: CacheKey,
    options: CacheOptions
  ): Promise<void> {
    try {
      await this.run('refresh', loader, context, cacheKey, options);
    } catch (error) {
      // Silently fail background revalidation
      console.warn('Background revalidation failed:', error);
    }
  }

  /** Run the loader, and cache its result unless the entry has changed since. */
  private async run<T>(
    kind: ActiveLoader['kind'],
    loader: LoaderFunction<T>,
    context: LoaderContext,
    cacheKey: CacheKey,
    options: CacheOptions
  ): Promise<T> {
    const controller = new AbortController();
    const signal = combineAbortSignals([context.signal, controller.signal]);
    // Before the loader, which may start another run itself.
    const load = globalResourceCache.begin(cacheKey);
    const result = (async () => loader({ ...context, signal }))();
    const active: ActiveLoader = {
      routeId: cacheKey.routeId,
      key: JSON.stringify(cacheKey),
      kind,
      noStore: options.strategy === 'no-store',
      controller,
      load,
      result,
    };
    // On abort too: a cancelled loader may never settle.
    const forget = () => {
      this.activeLoaders.delete(active);
      globalResourceCache.end(load);
    };
    if (signal.aborted) {
      forget();
    } else {
      this.activeLoaders.add(active);
      signal.addEventListener('abort', forget, { once: true });
    }

    try {
      const data = await result;
      if (
        !signal.aborted &&
        options.strategy !== 'no-store' &&
        data !== LOADER_FAILED
      ) {
        globalResourceCache.set(cacheKey, data, context.navId, options, load);
      }
      return data;
    } finally {
      forget();
      signal.removeEventListener('abort', forget);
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
