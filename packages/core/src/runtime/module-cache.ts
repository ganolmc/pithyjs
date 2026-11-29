/** @codex
{
  "id": "pithy.core.module-cache",
  "title": "Shared Module Cache for Dynamic Imports",
  "category": "runtime"
}
*/

/**
 * Shared Module Cache
 *
 * Provides a centralized cache for all dynamic imports across the framework.
 * Used by router, prefetch, and lazy components to prevent duplicate loads.
 *
 * @module runtime/module-cache
 */

/** Status of a cached module */
type ModuleStatus = 'pending' | 'resolved' | 'rejected';

/** @codexApi {"parent":"pithy.core.module-cache","name":"ModuleRecord","stability":"stable","signature":"interface ModuleRecord<T>"} */
export interface ModuleRecord<T = unknown> {
  status: ModuleStatus;
  promise: Promise<T>;
  value?: T;
  error?: unknown;
  /** Timestamp when the module was loaded (for cache invalidation) */
  loadedAt?: number;
}

/** Global module cache - shared across all features */
const moduleCache = new Map<string, ModuleRecord>();

/**
 * Load a module by dynamic import with caching.
 * Same module (by key) is only loaded once.
 *
 * @param key - Unique identifier for the module (e.g., 'route:/dashboard', 'component:HeavyChart')
 * @param loader - Function that returns the dynamic import promise
 * @returns Promise resolving to the loaded module
 *
 * @example
 * ```ts
 * // Router uses it for route chunks
 * loadModule('route:/dashboard', () => import('./routes/dashboard.pithy'));
 *
 * // lazy() uses it for component chunks
 * loadModule('component:HeavyChart', () => import('./HeavyChart.pithy'));
 * ```
 */
/** @codexApi {"parent":"pithy.core.module-cache","name":"loadModule","stability":"stable","signature":"<T>(key: string, loader: () => Promise<T>) => Promise<T>"} */
export function loadModule<T>(
  key: string,
  loader: () => Promise<T>
): Promise<T> {
  let record = moduleCache.get(key) as ModuleRecord<T> | undefined;

  if (record) {
    // Return cached promise (handles pending, resolved, or rejected)
    return record.promise;
  }

  // Create new record with pending status
  const promise = loader()
    .then(value => {
      // Update record on success
      const rec = moduleCache.get(key) as ModuleRecord<T>;
      if (rec) {
        rec.status = 'resolved';
        rec.value = value;
        rec.loadedAt = Date.now();
      }
      return value;
    })
    .catch(err => {
      // Update record on failure
      const rec = moduleCache.get(key) as ModuleRecord<T>;
      if (rec) {
        rec.status = 'rejected';
        rec.error = err;
      }
      throw err;
    });

  record = { status: 'pending', promise };
  moduleCache.set(key, record);

  return promise;
}

/**
 * Get current status of a cached module.
 *
 * @param key - Module identifier
 * @returns Module record or undefined if not cached
 */
/** @codexApi {"parent":"pithy.core.module-cache","name":"getModuleRecord","stability":"stable","signature":"<T>(key: string) => ModuleRecord<T> | undefined"} */
export function getModuleRecord<T = unknown>(
  key: string
): ModuleRecord<T> | undefined {
  return moduleCache.get(key) as ModuleRecord<T> | undefined;
}

/**
 * Invalidate a specific module from the cache.
 * Used for HMR to force reload of updated modules.
 *
 * @param key - Module identifier to invalidate
 * @returns True if module was found and removed
 */
/** @codexApi {"parent":"pithy.core.module-cache","name":"invalidateModule","stability":"stable","signature":"(key: string) => boolean"} */
export function invalidateModule(key: string): boolean {
  return moduleCache.delete(key);
}

/**
 * Get all resolved module keys.
 * Used for SSR to track which chunks were used during render.
 *
 * @returns Array of module keys that have been successfully loaded
 */
/** @codexApi {"parent":"pithy.core.module-cache","name":"getResolvedModuleKeys","stability":"stable","signature":"() => string[]"} */
export function getResolvedModuleKeys(): string[] {
  const keys: string[] = [];
  for (const [key, record] of moduleCache.entries()) {
    if (record.status === 'resolved') {
      keys.push(key);
    }
  }
  return keys;
}

/**
 * Clear entire module cache.
 * Use with caution - typically only for testing or full app reload.
 */
/** @codexApi {"parent":"pithy.core.module-cache","name":"clearModuleCache","stability":"stable","signature":"() => void"} */
export function clearModuleCache(): void {
  moduleCache.clear();
}

// Development-only logging
if (import.meta.env?.DEV) {
  // Expose cache for debugging
  (globalThis as Record<string, unknown>).__PITHY_MODULE_CACHE__ = moduleCache;
}
