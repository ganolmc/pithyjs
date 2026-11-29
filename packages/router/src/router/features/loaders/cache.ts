/** @codex
{
  "id": "pithy.router.loader.cache",
  "title": "Resource Cache with TTL and Caching Policies",
  "category": "runtime"
}
*/

import type { NavigationId } from '../../core/types';
import type { CacheOptions } from './index';

/**
 * Resource cache entry with TTL
 */
interface CacheEntry<T = unknown> {
  /** Cached data */
  data: T;
  /** Timestamp when cached */
  cachedAt: number;
  /** Time-to-live in milliseconds */
  ttl: number;
  /** Navigation ID that cached this data */
  navId: NavigationId;
}

/**
 * Cache key for resource cache
 */
export interface CacheKey {
  /** Route ID */
  routeId: string;
  /** Serialized params */
  params: string;
  /** Serialized query (for cache key) */
  queryKey: string;
}

/** @codexApi {"parent":"pithy.router.loader.cache","name":"ResourceCache","stability":"stable","signature":"class ResourceCache"} */
/**
 * Resource cache with TTL and size limits
 * Implements enhanced prefetch policy & cache layer from architectural improvements
 */
export class ResourceCache {
  private cache = new Map<string, CacheEntry>();
  private maxSize: number;
  private defaultTTL: number;

  /**
   * Create a new resource cache
   * @param maxSize - Maximum number of entries (default: 100)
   * @param defaultTTL - Default time-to-live in milliseconds (default: 300000 = 5 minutes)
   */
  constructor(maxSize = 100, defaultTTL = 300000) {
    this.maxSize = maxSize;
    this.defaultTTL = defaultTTL;
  }

  /**
   * Generate cache key from route and parameters
   */
  private generateKey(key: CacheKey): string {
    return `${key.routeId}:${key.params}:${key.queryKey}`;
  }

  /**
   * Check if cache entry is still valid
   */
  private isValid(entry: CacheEntry): boolean {
    return Date.now() - entry.cachedAt < entry.ttl;
  }

  /** @codexApi {"parent":"pithy.router.loader.cache","name":"get","stability":"stable","signature":"<T>(key: CacheKey) => T | null"} */
  /**
   * Get cached data if valid
   */
  public get<T>(key: CacheKey): T | null {
    const cacheKey = this.generateKey(key);
    const entry = this.cache.get(cacheKey);

    if (!entry || !this.isValid(entry)) {
      if (entry) {
        this.cache.delete(cacheKey);
      }
      return null;
    }

    return entry.data as T;
  }

  /** @codexApi {"parent":"pithy.router.loader.cache","name":"set","stability":"stable","signature":"<T>(key: CacheKey, data: T, navId: NavigationId, options?: CacheOptions) => void"} */
  /**
   * Set cached data with TTL
   */
  public set<T>(
    key: CacheKey,
    data: T,
    navId: NavigationId,
    options: CacheOptions = {}
  ): void {
    const cacheKey = this.generateKey(key);
    const ttl = options.ttl || this.defaultTTL;

    // Enforce size limit by removing oldest entries
    if (this.cache.size >= this.maxSize) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) {
        this.cache.delete(oldestKey);
      }
    }

    this.cache.set(cacheKey, {
      data,
      cachedAt: Date.now(),
      ttl,
      navId,
    });
  }

  /** @codexApi {"parent":"pithy.router.loader.cache","name":"clear","stability":"stable","signature":"() => void"} */
  /**
   * Clear all cached data
   */
  public clear(): void {
    this.cache.clear();
  }
}
