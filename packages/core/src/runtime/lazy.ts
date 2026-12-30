/** @codex
{
  "id": "pithy.core.lazy",
  "title": "Lazy Loading Runtime Helper",
  "category": "runtime"
}
*/

/**
 * Lazy Loading Runtime
 *
 * Provides the `lazy()` function for component-level lazy loading.
 * Components wrapped with lazy() are only loaded when triggered by @defer directive.
 *
 * @module runtime/lazy
 */

import { signal, type Signal } from '@pithyjs/signals';
import { DEFAULT_LAZY_TIMEOUT, type LoadingPriority } from '@pithyjs/compiler';
import { loadModule, invalidateModule, getModuleRecord } from './module-cache';

/** Identifies LazyHandle instances (internal), from any copy of core. */
const LAZY_HANDLE_SYMBOL = Symbol.for('pithy-lazy-handle');

/** @codexApi {"parent":"pithy.core.lazy","name":"LazyState","stability":"stable","signature":"type LazyState = 'idle' | 'loading' | 'loaded' | 'error'"} */
/** Possible states for a lazy component */
export type LazyState = 'idle' | 'loading' | 'loaded' | 'error';

/** @codexApi {"parent":"pithy.core.lazy","name":"LazyOptions","stability":"stable","signature":"interface LazyOptions"} */
/** Options for configuring lazy loading behavior */
export interface LazyOptions {
  /**
   * Custom key for this lazy component in the module cache.
   * Should start with 'lazy-' to match Vite chunk naming convention.
   *
   * @example
   * ```ts
   * // Use with Vite magic comment for chunk naming
   * const UserCard = lazy(
   *   () => import(/* webpackChunkName: "lazy-UserCard" *\/ './UserCard.pithy'),
   *   { key: 'lazy-UserCard' }
   * );
   * ```
   */
  key?: string;

  /**
   * Callback invoked when loading fails.
   * Called with the error that occurred.
   */
  onError?: (error: unknown) => void;

  /**
   * Timeout in milliseconds before loading is considered failed.
   * @default DEFAULT_LAZY_TIMEOUT (30 seconds)
   */
  timeoutMs?: number;

  /**
   * Loading priority hint.
   * 'high' modules are loaded before 'low' priority modules.
   * @default 'low'
   */
  priority?: LoadingPriority;
}

/** @codexApi {"parent":"pithy.core.lazy","name":"LazyHandle","stability":"stable","signature":"interface LazyHandle<T>"} */
/** Handle returned by lazy() for controlling lazy component loading */
export interface LazyHandle<T> {
  /**
   * Unique key for this lazy component in the module cache.
   * Format: 'component:{path}'
   */
  readonly key: string;

  /**
   * Trigger the load (idempotent, returns cached promise).
   * Multiple calls return the same promise.
   */
  load: () => Promise<T>;

  /**
   * Current loading state as a reactive signal.
   * Subscribe to this for reactive UI updates.
   */
  state: Signal<LazyState>;

  /**
   * Resolved module value (undefined until loaded).
   */
  module: T | undefined;

  /**
   * Error if load failed (undefined otherwise).
   */
  error: Error | undefined;

  /**
   * Cancel an in-flight load.
   * Has no effect if already loaded or idle.
   */
  cancel: () => void;

  /**
   * Retry loading after an error.
   * Clears the error state and attempts to load again.
   */
  retry: () => Promise<T>;

  /**
   * Loading priority for this component.
   */
  readonly priority: LoadingPriority;
}

/** Internal tracking for lazy handles */
interface LazyInternal<T> {
  handle: LazyHandle<T>;
  abortController: AbortController | null;
  timeoutId: ReturnType<typeof setTimeout> | null;
  /** What callers of an unfinished load hold; a retry keeps it. */
  waiting: Waiting<T> | null;
  /** Which request may change the handle: the last one started. */
  attempt: number;
}

interface Waiting<T> {
  promise: Promise<T>;
  resolve: (module: T) => void;
  reject: (error: unknown) => void;
}

function createWaiting<T>(): Waiting<T> {
  const waiting = {} as Waiting<T>;
  waiting.promise = new Promise<T>((resolve, reject) =>
    Object.assign(waiting, { resolve, reject })
  );
  return waiting;
}

/** Counter for generating unique keys when path isn't available */
let lazyIdCounter = 0;

/**
 * Wrap a dynamic import for lazy loading.
 *
 * Creates a lazy handle that can be used with the @defer directive
 * to load components on-demand.
 *
 * @param loader - Function returning a dynamic import promise
 * @param options - Configuration options
 * @returns LazyHandle for controlling the lazy component
 *
 * @example
 * ```ts
 * // Basic usage
 * const UserCard = lazy(() => import('./UserCard.pithy'));
 *
 * // With options
 * const HeavyChart = lazy(() => import('./HeavyChart.pithy'), {
 *   timeoutMs: 10000,
 *   onError: (err) => console.error('Failed to load chart', err),
 * });
 * ```
 *
 * In template with the `@defer` directive:
 *
 * ```html
 * <div @defer="visible" @load="UserCard" @placeholder="Skeleton"></div>
 * ```
 */
/** @codexApi {"parent":"pithy.core.lazy","name":"lazy","stability":"stable","signature":"<T>(loader: () => Promise<T>, options?: LazyOptions) => LazyHandle<T>"} */
export function lazy<T = unknown>(
  loader: () => Promise<T>,
  options: LazyOptions = {}
): LazyHandle<T> {
  const {
    key: customKey,
    onError,
    timeoutMs = DEFAULT_LAZY_TIMEOUT,
    priority = 'low',
  } = options;

  // Generate unique key for this lazy component
  // Use custom key if provided (for predictable chunk naming)
  // Otherwise use a counter-based key
  const key = customKey
    ? `component:${customKey}`
    : `component:lazy-${++lazyIdCounter}`;

  // Create reactive state signal
  const state = signal<LazyState>('idle');

  // Internal state
  const internal: LazyInternal<T> = {
    handle: null as unknown as LazyHandle<T>, // Set below
    abortController: null,
    timeoutId: null,
    waiting: null,
    attempt: 0,
  };

  function clearLoadTimeout(): void {
    if (internal.timeoutId) clearTimeout(internal.timeoutId);
    internal.timeoutId = null;
  }

  /**
   * Cancel in-flight load
   */
  function cancel(): void {
    if (internal.abortController) {
      internal.abortController.abort();
      internal.abortController = null;
    }

    clearLoadTimeout();

    // Only reset to idle if we were loading
    if (state() === 'loading') {
      state.set('idle');
    }
  }

  /**
   * Load the component
   */
  function load(): Promise<T> {
    // If already loaded, return cached module
    const cached = getModuleRecord<T>(key);
    if (cached?.status === 'resolved' && cached.value !== undefined) {
      // Callers that still wait must get it too, instead of an older request's.
      if (internal.waiting) return start(() => cached.promise);
      internal.handle.module = cached.value;
      internal.handle.error = undefined;
      state.set('loaded');
      return Promise.resolve(cached.value);
    }

    // If already loading, return existing promise
    if (internal.waiting && state() === 'loading') {
      return internal.waiting.promise;
    }

    // If there was an error, need to call retry() instead
    if (cached?.status === 'rejected') {
      return retry();
    }

    return start(() => loadModule<T>(key, loader));
  }

  /** Starts a request; one that a newer request has replaced changes nothing. */
  function start(
    request: () => Promise<T>,
    beforeLoaded?: (module: T) => void
  ): Promise<T> {
    const attempt = ++internal.attempt;
    const isReplaced = () => attempt !== internal.attempt;
    clearLoadTimeout();

    // Shared with the requests this one replaces: their callers get its result.
    const waiting = (internal.waiting ??= createWaiting<T>());
    // Only the request that claims them may answer them.
    let claimed = false;
    const claim = () => {
      claimed = true;
      internal.waiting = null;
    };

    let pending: Promise<T>;
    try {
      state.set('loading');
      // A subscriber may have started a newer request.
      if (isReplaced()) return waiting.promise;
      internal.abortController = new AbortController();
      if (timeoutMs > 0) {
        internal.timeoutId = setTimeout(() => {
          const error = new Error(
            `Lazy load timeout: Component did not load within ${timeoutMs}ms`
          );
          handleError(error);
        }, timeoutMs);
      }
      pending = request();
    } catch (err) {
      pending = Promise.reject(err);
    }
    pending
      .then(module => {
        if (isReplaced()) return;

        // Clear timeout on success
        clearLoadTimeout();

        // Check if cancelled
        if (internal.abortController?.signal.aborted) {
          throw new Error('Load cancelled');
        }

        // Update handle BEFORE setting state (effects run synchronously)
        internal.handle.module = module;
        internal.handle.error = undefined;
        beforeLoaded?.(module);
        claim();
        state.set('loaded');
        waiting.resolve(module);
      })
      .catch(err => {
        let error = err;
        if (!isReplaced()) {
          claim();
          try {
            handleError(err);
          } catch (observerError) {
            error = observerError;
          }
        }
        if (claimed) waiting.reject(error);
      });

    return waiting.promise;
  }

  /**
   * Handle load error
   */
  function handleError(err: unknown): void {
    // Clear timeout
    clearLoadTimeout();

    // Don't update state if cancelled
    if (internal.abortController?.signal.aborted) {
      return;
    }

    // Update handle
    const error = err instanceof Error ? err : new Error(String(err));
    internal.handle.error = error;
    state.set('error');

    // Call error callback
    if (onError) {
      try {
        onError(error);
      } catch (callbackErr) {
        if (import.meta.env?.DEV) {
          console.error('[lazy] Error in onError callback:', callbackErr);
        }
      }
    }
  }

  /**
   * Retry after error
   */
  function retry(): Promise<T> {
    // Extract URL from error message for cache busting
    // Browser caches dynamic imports, so we need to bust the cache with a new URL
    let cacheBustUrl: string | null = null;
    if (internal.handle.error) {
      const errorMsg = internal.handle.error.message || '';
      // Extract URL from "Failed to fetch dynamically imported module: <url>"
      const urlMatch = errorMsg.match(/module:\s*(.+)$/);
      if (urlMatch) {
        const originalUrl = urlMatch[1].trim();
        // Add or update cache-bust parameter
        try {
          const url = new URL(originalUrl);
          url.searchParams.set('_retry', Date.now().toString());
          cacheBustUrl = url.href;
        } catch {
          // URL parsing failed, fall back to normal retry
        }
      }
    }

    // Clear previous error state
    internal.handle.error = undefined;

    // Invalidate cached error in our module cache
    invalidateModule(key);

    // Reset state
    state.set('idle');

    // If we have a cache-bust URL, use it to bypass browser's import cache
    if (cacheBustUrl) {
      return loadWithCacheBust(cacheBustUrl);
    }

    // Fall back to normal load
    return load();
  }

  /**
   * Load with a cache-busted URL (for retry after failure)
   */
  function loadWithCacheBust(url: string): Promise<T> {
    // This bypasses both our cache and the browser's import cache
    return start(
      () => import(/* @vite-ignore */ url) as Promise<T>,
      // Before the state is 'loaded': effects run synchronously and may call
      // load(), which needs to see the cached module.
      module => void loadModule(key, () => Promise.resolve(module))
    );
  }

  // Create the handle with symbol brand
  const handle = {
    [LAZY_HANDLE_SYMBOL]: true,
    key,
    load,
    state,
    module: undefined,
    error: undefined,
    cancel,
    retry,
    priority,
  } as LazyHandle<T>;

  // Store reference for internal use
  internal.handle = handle;

  return handle;
}

/**
 * Check if a value is a LazyHandle.
 * Uses Symbol-based branding for reliable type checking.
 *
 * @param value - Value to check
 * @returns True if value is a LazyHandle
 */
/** @codexApi {"parent":"pithy.core.lazy","name":"isLazyHandle","stability":"stable","signature":"(value: unknown) => value is LazyHandle<unknown>"} */
export function isLazyHandle(value: unknown): value is LazyHandle<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Record<symbol, unknown>)[LAZY_HANDLE_SYMBOL] === true
  );
}

/**
 * Preload a lazy component without mounting it.
 * Useful for prefetching on hover or when idle.
 *
 * @param handle - LazyHandle to preload
 * @returns Promise that resolves when loaded
 */
/** @codexApi {"parent":"pithy.core.lazy","name":"preloadLazy","stability":"stable","signature":"<T>(handle: LazyHandle<T>) => Promise<T>"} */
export function preloadLazy<T>(handle: LazyHandle<T>): Promise<T> {
  return handle.load();
}
