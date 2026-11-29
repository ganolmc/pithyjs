/** @codex
{
  "id": "pithy.ssr.server.context",
  "title": "SSR Context & Request Isolation",
  "category": "runtime"
}
*/

/**
 * @pithyjs/ssr - SSR Context & Request Isolation
 *
 * Provides per-request context isolation using AsyncLocalStorage.
 * This ensures concurrent SSR requests don't interfere with each other.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import type { SSRContext, HeadState } from '../shared/types.js';
import { createEmptyHeadState } from '../index.js';

// =============================================================================
// AsyncLocalStorage Instance
// =============================================================================

/**
 * AsyncLocalStorage instance for SSR context isolation.
 * Each SSR request runs in its own async context with isolated state.
 */
const ssrContextStorage = new AsyncLocalStorage<SSRContext>();

/**
 * AsyncLocalStorage instance for component context isolation.
 * This isolates the component context (passed to renderToString) per request,
 * preventing data leakage between concurrent renders.
 *
 * @see Task 14 in docs/ssr/progress-tracker.md
 */
const componentContextStorage = new AsyncLocalStorage<
  Record<string, unknown>
>();

// =============================================================================
// Global Getter Bridge (Installed Once at Module Init)
// =============================================================================

/**
 * Install a stable global getter that @pithyjs/core can use to access the component context.
 * This is installed ONCE at module initialization time to avoid race conditions.
 * The getter delegates to AsyncLocalStorage, which provides proper isolation.
 *
 * This approach avoids the race condition that would occur if we installed/removed
 * the getter per-request (overlapping requests could delete each other's getters).
 */
function installGlobalComponentContextGetter(): void {
  // Only install if not already present (idempotent)
  if (
    typeof (globalThis as Record<string, unknown>).__getComponentContext !==
    'function'
  ) {
    (globalThis as Record<string, unknown>).__getComponentContext = () => {
      return componentContextStorage.getStore();
    };
  }
}

// Install the getter immediately when this module is loaded
installGlobalComponentContextGetter();

// =============================================================================
// Context Creation
// =============================================================================

/**
 * Options for creating SSR context
 */
export interface CreateSSRContextOptions {
  /** URL being rendered */
  url: string;
  /** Route parameters (parsed from URL) */
  params?: Record<string, string>;
  /** Query parameters (parsed from URL) */
  query?: Record<string, string>;
  /** Initial loader data (if pre-populated) */
  loaderData?: Record<string, unknown>;
  /** Initial head state */
  head?: Partial<HeadState>;
  /** Initial HTTP status code */
  status?: number;
}

/** @codexApi {"parent":"pithy.ssr.server.context","name":"createSSRContext","stability":"stable","signature":"(options: CreateSSRContextOptions) => SSRContext"} */
/**
 * Create a new SSR context for a request
 *
 * @param options - Context creation options
 * @returns A new SSR context instance
 *
 * @example
 * ```ts
 * const context = createSSRContext({
 *   url: '/dashboard',
 *   params: { id: '123' },
 *   query: { tab: 'settings' }
 * });
 * ```
 */
export function createSSRContext(options: CreateSSRContextOptions): SSRContext {
  const {
    url,
    params = {},
    query = {},
    loaderData = {},
    head,
    status = 200,
  } = options;

  // Parse query from URL if not provided
  let queryParams = query;
  if (Object.keys(query).length === 0 && url.includes('?')) {
    const urlObj = new URL(url, 'http://localhost');
    queryParams = Object.fromEntries(urlObj.searchParams.entries());
  }

  // Create empty head state and merge with any provided values
  const headState: HeadState = {
    ...createEmptyHeadState(),
    ...head,
  };

  return {
    url,
    params,
    query: queryParams,
    head: headState,
    loaderData,
    isSSR: true,
    status,
    redirectTo: undefined,
  };
}

// =============================================================================
// Context Access
// =============================================================================

/** @codexApi {"parent":"pithy.ssr.server.context","name":"getSSRContext","stability":"stable","signature":"() => SSRContext | undefined"} */
/**
 * Get the current SSR context
 *
 * Returns undefined when called outside of an SSR render.
 * Use this to access the current request's context during component rendering.
 *
 * @returns The current SSR context or undefined
 *
 * @example
 * ```ts
 * function MyComponent() {
 *   const ctx = getSSRContext();
 *   if (ctx) {
 *     // Running in SSR mode
 *     console.log('Rendering URL:', ctx.url);
 *   }
 * }
 * ```
 */
export function getSSRContext(): SSRContext | undefined {
  return ssrContextStorage.getStore();
}

/** @codexApi {"parent":"pithy.ssr.server.context","name":"requireSSRContext","stability":"stable","signature":"() => SSRContext"} */
/**
 * Get the current SSR context or throw if not in SSR
 *
 * Use this when you need the context and it would be an error
 * to call outside SSR (e.g., in head() function).
 *
 * @returns The current SSR context
 * @throws Error if called outside SSR render
 *
 * @example
 * ```ts
 * function head(config: HeadConfig) {
 *   const ctx = requireSSRContext();
 *   // Merge config into ctx.head...
 * }
 * ```
 */
export function requireSSRContext(): SSRContext {
  const ctx = ssrContextStorage.getStore();
  if (!ctx) {
    throw new Error(
      'SSR context not found. This function must be called within runWithSSRContext().'
    );
  }
  return ctx;
}

// =============================================================================
// Context Execution
// =============================================================================

/** @codexApi {"parent":"pithy.ssr.server.context","name":"runWithSSRContext","stability":"stable","signature":"<T>(context: SSRContext, fn: () => T) => T"} */
/**
 * Execute a function with SSR context
 *
 * All code executed within the callback has access to the SSR context
 * via getSSRContext(). This uses AsyncLocalStorage for isolation,
 * so concurrent requests don't interfere with each other.
 *
 * @param context - The SSR context for this request
 * @param fn - The function to execute with context
 * @returns The return value of the function
 *
 * @example
 * ```ts
 * const result = runWithSSRContext(context, () => {
 *   // head() calls here will use this context
 *   return renderComponent(App);
 * });
 * ```
 */
export function runWithSSRContext<T>(context: SSRContext, fn: () => T): T {
  return ssrContextStorage.run(context, fn);
}

/** @codexApi {"parent":"pithy.ssr.server.context","name":"runWithSSRContextAsync","stability":"stable","signature":"<T>(context: SSRContext, fn: () => Promise<T>) => Promise<T>"} */
/**
 * Execute an async function with SSR context
 *
 * Same as runWithSSRContext but for async functions.
 * The context is preserved across await boundaries.
 *
 * @param context - The SSR context for this request
 * @param fn - The async function to execute with context
 * @returns A promise resolving to the function's return value
 *
 * @example
 * ```ts
 * const result = await runWithSSRContextAsync(context, async () => {
 *   await executeLoaders();
 *   return renderComponent(App);
 * });
 * ```
 */
export async function runWithSSRContextAsync<T>(
  context: SSRContext,
  fn: () => Promise<T>
): Promise<T> {
  return ssrContextStorage.run(context, fn);
}

// =============================================================================
// Context Utilities
// =============================================================================

/** @codexApi {"parent":"pithy.ssr.server.context","name":"isSSR","stability":"stable","signature":"() => boolean"} */
/**
 * Check if currently running in SSR mode
 *
 * @returns True if within an SSR render context
 *
 * @example
 * ```ts
 * if (isSSR()) {
 *   // Skip client-only code
 * }
 * ```
 */
export function isSSR(): boolean {
  return ssrContextStorage.getStore() !== undefined;
}

/** @codexApi {"parent":"pithy.ssr.server.context","name":"updateSSRContext","stability":"stable","signature":"(updates: Partial<Omit<SSRContext, 'isSSR'>>) => void"} */
/**
 * Update the current SSR context
 *
 * Allows modifying the context during rendering (e.g., setting redirectTo, status).
 *
 * @param updates - Partial context updates to apply
 * @throws Error if called outside SSR render
 *
 * @example
 * ```ts
 * updateSSRContext({ status: 404 });
 * updateSSRContext({ redirectTo: '/login' });
 * ```
 */
export function updateSSRContext(
  updates: Partial<Omit<SSRContext, 'isSSR'>>
): void {
  const ctx = requireSSRContext();
  Object.assign(ctx, updates);
}

/** @codexApi {"parent":"pithy.ssr.server.context","name":"setLoaderData","stability":"stable","signature":"(key: string, data: unknown) => void"} */
/**
 * Set loader data for a route segment
 *
 * @param key - Route segment ID or key
 * @param data - Loader data to store
 * @throws Error if called outside SSR render
 *
 * @example
 * ```ts
 * setLoaderData('dashboard', { user: userData, stats: dashboardStats });
 * ```
 */
export function setLoaderData(key: string, data: unknown): void {
  const ctx = requireSSRContext();
  ctx.loaderData[key] = data;
}

/** @codexApi {"parent":"pithy.ssr.server.context","name":"getLoaderData","stability":"stable","signature":"<T>(key: string) => T | undefined"} */
/**
 * Get loader data for a route segment
 *
 * @param key - Route segment ID or key
 * @returns The loader data or undefined
 *
 * @example
 * ```ts
 * const data = getLoaderData<DashboardData>('dashboard');
 * ```
 */
export function getLoaderData<T>(key: string): T | undefined {
  const ctx = getSSRContext();
  if (!ctx) return undefined;
  return ctx.loaderData[key] as T | undefined;
}

/** @codexApi {"parent":"pithy.ssr.server.context","name":"setRedirect","stability":"stable","signature":"(url: string, status?: number) => void"} */
/**
 * Set a redirect response
 *
 * @param url - URL to redirect to
 * @param status - HTTP status code (default: 302)
 * @throws Error if called outside SSR render
 *
 * @example
 * ```ts
 * setRedirect('/login', 302);
 * ```
 */
export function setRedirect(url: string, status: number = 302): void {
  const ctx = requireSSRContext();
  ctx.redirectTo = url;
  ctx.status = status;
}

/** @codexApi {"parent":"pithy.ssr.server.context","name":"setStatus","stability":"stable","signature":"(status: number) => void"} */
/**
 * Set HTTP status code
 *
 * @param status - HTTP status code
 * @throws Error if called outside SSR render
 *
 * @example
 * ```ts
 * setStatus(404);
 * ```
 */
export function setStatus(status: number): void {
  const ctx = requireSSRContext();
  ctx.status = status;
}

// =============================================================================
// onDestroy Callback Isolation (Internal)
// =============================================================================

/**
 * AsyncLocalStorage for onDestroy callback isolation.
 * Prevents concurrent SSR requests from interleaving onDestroy() callbacks
 * into the wrong component/request.
 */
const destroyCallbacksStorage = new AsyncLocalStorage<{
  callbacks: (() => void)[];
}>();

/**
 * Install global getter/setter bridge for @pithyjs/core's onDestroy module.
 * Same pattern as __getComponentContext — installed once, delegates to AsyncLocalStorage.
 */
function installGlobalDestroyCallbacksHooks(): void {
  if (
    typeof (globalThis as Record<string, unknown>)
      .__pithyGetDestroyCallbacks !== 'function'
  ) {
    (globalThis as Record<string, unknown>).__pithyGetDestroyCallbacks = () => {
      return destroyCallbacksStorage.getStore()?.callbacks;
    };
  }
  if (
    typeof (globalThis as Record<string, unknown>)
      .__pithySetDestroyCallbacks !== 'function'
  ) {
    (globalThis as Record<string, unknown>).__pithySetDestroyCallbacks = (
      cbs: (() => void)[]
    ) => {
      const store = destroyCallbacksStorage.getStore();
      if (store) store.callbacks = cbs;
    };
  }
}

installGlobalDestroyCallbacksHooks();

/**
 * @internal
 * Execute a function with isolated onDestroy callback storage.
 * Used by renderToString to prevent callback interleaving between concurrent requests.
 */
export function runWithDestroyCallbacks<T>(fn: () => T): T {
  return destroyCallbacksStorage.run({ callbacks: [] }, fn);
}

// =============================================================================
// Component Context Isolation (Internal)
// =============================================================================

/**
 * @internal
 * Get the current component context
 *
 * Used internally by renderToString. Not exported as public API.
 * Access from @pithyjs/core is via the __getComponentContext global getter.
 */
export function getComponentContext(): Record<string, unknown> | undefined {
  return componentContextStorage.getStore();
}

/**
 * @internal
 * Execute a function with component context
 *
 * Used internally by renderToString to wrap rendering with isolated context.
 * Not exported as public API - users pass context via renderToString options.
 */
export function runWithComponentContext<T>(
  context: Record<string, unknown>,
  fn: () => T
): T {
  return componentContextStorage.run(context, fn);
}

/**
 * @internal
 * Execute an async function with component context
 *
 * Used internally. Context is preserved across await boundaries.
 * Not exported as public API.
 */
export async function runWithComponentContextAsync<T>(
  context: Record<string, unknown>,
  fn: () => Promise<T>
): Promise<T> {
  return componentContextStorage.run(context, fn);
}
