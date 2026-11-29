/** @codex
{
  "id": "pithy.ssr.server.loaders",
  "title": "SSR Loader Execution",
  "category": "runtime"
}
*/

/**
 * @pithyjs/ssr - SSR Loader Execution
 *
 * Executes route loaders during server-side rendering and serializes
 * loader data for client hydration.
 */

import {
  combineAbortSignals,
  findBestMatch,
  type LoaderFunction,
  type LoaderContext,
  type RouteNode,
  type CacheOptions,
} from '@pithyjs/router';
import { getSSRContext, setLoaderData, setStatus } from './context.js';
import { isDev } from './utils.js';

// Create a fresh signal when no AbortSignal is provided.
// Avoid sharing a singleton to prevent accumulating abort listeners across requests.
const createNeverAbortSignal = (): AbortSignal => new AbortController().signal;

// Re-export serialization utilities
export {
  serializeLoaderData,
  deserializeLoaderData,
  type SerializedLoaderData,
} from './serialization.js';

// =============================================================================
// Types
// =============================================================================

/**
 * Route segment with loader information for SSR execution
 */
export interface SSRRouteSegment {
  /** Unique route segment ID */
  id: string;
  /** Loader function (if present) */
  loader?: LoaderFunction;
  /** Cache options for this loader */
  cacheOptions?: SSRLoaderCacheOptions;
}

/**
 * Cache options for SSR loaders (extends router CacheOptions with HTTP-specific fields)
 */
export interface SSRLoaderCacheOptions extends CacheOptions {
  /** Whether response can be cached by CDN (public vs private) */
  public?: boolean;
  /** Stale-while-revalidate window in seconds (for HTTP header) */
  swr?: number;
}

/**
 * Options for SSR loader execution
 */
export interface ExecuteLoadersOptions {
  /** Route segments to execute loaders for */
  segments: SSRRouteSegment[];
  /** Route parameters */
  params: Record<string, string>;
  /** Query parameters */
  query: Record<string, string>;
  /** Timeout in milliseconds (default: 30000) */
  timeout?: number;
  /** Abort signal for cancellation */
  signal?: AbortSignal;
  /** Whether to continue on loader error (default: false) */
  continueOnError?: boolean;
}

/**
 * Result from executing a single loader
 */
export interface SSRLoaderResult<T = unknown> {
  /** Route segment ID */
  id: string;
  /** Whether loader succeeded */
  success: boolean;
  /** Loader data (if successful) */
  data?: T;
  /** Error (if failed) */
  error?: SSRLoaderError;
  /** Execution time in milliseconds */
  timing: number;
  /** Cache hints from loader config */
  cacheHints?: SSRCacheHints;
}

/**
 * Loader error details
 */
export interface SSRLoaderError {
  /** Error message */
  message: string;
  /** Error name/type */
  name: string;
  /** Stack trace (in development) */
  stack?: string;
  /** Whether this was a timeout */
  isTimeout: boolean;
  /** Whether this was an abort */
  isAborted: boolean;
}

/**
 * Cache hints for HTTP headers
 */
export interface SSRCacheHints {
  /** Cache-Control: public or private */
  public: boolean;
  /** Max-age in seconds */
  maxAge: number;
  /** Stale-while-revalidate in seconds */
  swr?: number;
  /** Whether to skip cache entirely */
  noStore: boolean;
}

/**
 * Result from executeSSRLoaders
 */
export interface ExecuteLoadersResult {
  /** All loader results */
  results: SSRLoaderResult[];
  /** Combined loader data (keyed by segment ID) */
  loaderData: Record<string, unknown>;
  /** Whether all loaders succeeded */
  success: boolean;
  /** First error encountered (if any) */
  firstError?: SSRLoaderError;
  /** Total execution time in milliseconds */
  totalTiming: number;
  /** Aggregated cache hints (most restrictive wins) */
  cacheHints: SSRCacheHints;
}

// =============================================================================
// Loader Execution
// =============================================================================

/** @codexApi {"parent":"pithy.ssr.server.loaders","name":"executeSSRLoaders","stability":"stable","signature":"(options: ExecuteLoadersOptions) => Promise<ExecuteLoadersResult>"} */
/**
 * Execute loaders for route segments during SSR
 *
 * Loaders are executed in sequence (parent to child) to allow parent
 * loader data to potentially inform child loaders.
 *
 * @param options - Loader execution options
 * @returns Result containing loader data and status
 *
 * @example
 * ```ts
 * const result = await executeSSRLoaders({
 *   segments: [
 *     { id: 'root', loader: rootLoader },
 *     { id: 'dashboard', loader: dashboardLoader }
 *   ],
 *   params: { id: '123' },
 *   query: { tab: 'settings' }
 * });
 *
 * if (result.success) {
 *   console.log('All loaders succeeded:', result.loaderData);
 * }
 * ```
 */
export async function executeSSRLoaders(
  options: ExecuteLoadersOptions
): Promise<ExecuteLoadersResult> {
  const {
    segments,
    params,
    query,
    timeout = 30000,
    signal: externalSignal,
    continueOnError = false,
  } = options;

  const startTime = performance.now();
  const results: SSRLoaderResult[] = [];
  const loaderData: Record<string, unknown> = {};
  let firstError: SSRLoaderError | undefined;

  // Track timeout state externally (since combineAbortSignals doesn't preserve reason)
  let didTimeout = false;

  // Create timeout abort controller
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => {
    didTimeout = true;
    timeoutController.abort();
  }, timeout);

  // Combine external signal with timeout (only if external signal exists)
  const signal = externalSignal
    ? combineAbortSignals([externalSignal, timeoutController.signal])
    : timeoutController.signal;

  // Helper to check if abort was timeout
  const isTimeoutAbort = () => didTimeout && signal.aborted;

  try {
    // Execute loaders sequentially (parent to child)
    for (const segment of segments) {
      // Skip segments without loaders
      if (!segment.loader) {
        continue;
      }

      // Check if already aborted
      if (signal.aborted) {
        const abortResult = createAbortedResult(segment.id, isTimeoutAbort());
        results.push(abortResult);
        if (!firstError) firstError = abortResult.error;
        break;
      }

      // Execute single loader
      const result = await executeSingleLoader(segment, {
        params,
        query,
        signal,
        isTimeoutAbort,
      });

      results.push(result);

      if (result.success && result.data !== undefined) {
        loaderData[segment.id] = result.data;

        // Store in SSR context if available
        const ctx = getSSRContext();
        if (ctx) {
          setLoaderData(segment.id, result.data);
        } else if (isDev()) {
          console.warn(
            `[SSR] Loader data for "${segment.id}" was not stored because no SSR context is active. ` +
              'Ensure executeSSRLoaders() is called within runWithSSRContext() or runWithSSRContextAsync() or as part of renderToString for proper hydration.'
          );
        }
      } else if (result.error) {
        if (!firstError) firstError = result.error;

        // Stop execution unless continueOnError is true
        if (!continueOnError) {
          break;
        }
      }
    }
  } finally {
    clearTimeout(timeoutId);
  }

  const totalTiming = performance.now() - startTime;
  const success = !firstError;

  // Set error status in SSR context if any loader failed
  if (!success) {
    const ctx = getSSRContext();
    if (ctx) {
      setStatus(500);
    } else if (isDev()) {
      console.warn(
        '[SSR] Loader error status (500) was not set because executeSSRLoaders() ran without an active SSR context. ' +
          'Ensure executeSSRLoaders() is called within runWithSSRContext() or runWithSSRContextAsync() or as part of renderToString for proper error handling.'
      );
    }
  }

  // Calculate aggregated cache hints
  const cacheHints = aggregateCacheHints(results);

  return {
    results,
    loaderData,
    success,
    firstError,
    totalTiming,
    cacheHints,
  };
}

/** @codexApi {"parent":"pithy.ssr.server.loaders","name":"createSSRLoaderContext","stability":"stable","signature":"(options: { params: Record<string, string>; query: Record<string, string>; signal?: AbortSignal }) => LoaderContext"} */
/**
 * Create a LoaderContext for SSR execution
 *
 * @param options - Context options
 * @returns LoaderContext compatible with router loaders
 *
 * @example
 * ```ts
 * const context = createSSRLoaderContext({
 *   params: { id: '123' },
 *   query: { filter: 'active' }
 * });
 * const data = await myLoader(context);
 * ```
 */
export function createSSRLoaderContext(options: {
  params: Record<string, string>;
  query: Record<string, string>;
  signal?: AbortSignal;
}): LoaderContext {
  const { params, query, signal } = options;

  return {
    params,
    query,
    signal: signal ?? createNeverAbortSignal(),
    // Use 0 as navId for SSR (single request, no navigation tracking)
    navId: 0,
  };
}

// =============================================================================
// Single Loader Execution
// =============================================================================

/**
 * Execute a single loader with error handling
 */
async function executeSingleLoader(
  segment: SSRRouteSegment,
  contextOptions: {
    params: Record<string, string>;
    query: Record<string, string>;
    signal: AbortSignal;
    isTimeoutAbort: () => boolean;
  }
): Promise<SSRLoaderResult> {
  const startTime = performance.now();

  // Create loader context
  const context = createSSRLoaderContext(contextOptions);

  try {
    // Execute loader (may be sync or async)
    const data = await Promise.resolve(segment.loader!(context));

    const timing = performance.now() - startTime;

    return {
      id: segment.id,
      success: true,
      data,
      timing,
      cacheHints: deriveCacheHints(segment.cacheOptions),
    };
  } catch (error) {
    const timing = performance.now() - startTime;

    return {
      id: segment.id,
      success: false,
      error: normalizeLoaderError(
        error,
        contextOptions.signal,
        contextOptions.isTimeoutAbort
      ),
      timing,
      cacheHints: { public: false, maxAge: 0, noStore: true },
    };
  }
}

/**
 * Create a result for an aborted loader
 */
function createAbortedResult(id: string, isTimeout: boolean): SSRLoaderResult {
  return {
    id,
    success: false,
    error: {
      message: isTimeout
        ? 'Loader execution timeout'
        : 'Loader execution aborted',
      name: isTimeout ? 'TimeoutError' : 'AbortError',
      isTimeout,
      isAborted: true,
    },
    timing: 0,
    cacheHints: { public: false, maxAge: 0, noStore: true },
  };
}

// =============================================================================
// Cache Hints
// =============================================================================

/**
 * Derive cache hints from loader cache options
 */
function deriveCacheHints(options?: SSRLoaderCacheOptions): SSRCacheHints {
  if (!options) {
    // Default: private, cache for 5 minutes
    return {
      public: false,
      maxAge: 300,
      noStore: false,
    };
  }

  if (options.strategy === 'no-store') {
    return {
      public: false,
      maxAge: 0,
      noStore: true,
    };
  }

  return {
    public: options.public ?? false,
    maxAge: options.ttl ? Math.floor(options.ttl / 1000) : 300,
    swr: options.swr,
    noStore: false,
  };
}

/**
 * Aggregate cache hints from multiple loaders (most restrictive wins)
 *
 * Rules:
 * - public/private: Only public if ALL loaders explicitly allow public
 * - maxAge: Shortest wins
 * - swr: Shortest wins
 * - noStore: Any noStore makes result noStore
 */
function aggregateCacheHints(results: SSRLoaderResult[]): SSRCacheHints {
  // Track if ALL loaders allow public caching (most restrictive wins)
  // Starts true, becomes false permanently if ANY loader is private
  let allAllowPublic = true;
  let maxAge = Infinity;
  let swr: number | undefined;
  let noStore = false;
  let hasAnyHints = false;

  for (const result of results) {
    const hints = result.cacheHints;
    if (!hints) continue;

    hasAnyHints = true;

    // no-store is most restrictive - short circuit
    if (hints.noStore) {
      noStore = true;
      continue;
    }

    // If ANY loader requires private, result must be private
    // (public only if ALL loaders allow it)
    if (!hints.public) {
      allAllowPublic = false;
    }

    // Shortest max-age wins
    if (hints.maxAge < maxAge) {
      maxAge = hints.maxAge;
    }

    // Shortest swr wins
    if (hints.swr !== undefined) {
      swr = swr === undefined ? hints.swr : Math.min(swr, hints.swr);
    }
  }

  // If no loaders had cache hints, use restrictive defaults
  if (!hasAnyHints || maxAge === Infinity) {
    maxAge = 300;
  }

  // Final public status: must have hints, all must allow public, and no noStore
  const isPublic = hasAnyHints && allAllowPublic && !noStore;

  return {
    public: isPublic,
    maxAge: noStore ? 0 : maxAge,
    swr: noStore ? undefined : swr,
    noStore,
  };
}

/** @codexApi {"parent":"pithy.ssr.server.loaders","name":"generateCacheControlHeader","stability":"stable","signature":"(hints: SSRCacheHints) => string"} */
/**
 * Generate Cache-Control header value from cache hints
 *
 * @param hints - Aggregated cache hints
 * @returns Cache-Control header value
 *
 * @example
 * ```ts
 * const cacheControl = generateCacheControlHeader(result.cacheHints);
 * res.setHeader('Cache-Control', cacheControl);
 * ```
 */
export function generateCacheControlHeader(hints: SSRCacheHints): string {
  if (hints.noStore) {
    return 'no-store, no-cache, must-revalidate';
  }

  const directives: string[] = [];

  directives.push(hints.public ? 'public' : 'private');
  directives.push(`max-age=${hints.maxAge}`);

  if (hints.swr !== undefined) {
    directives.push(`stale-while-revalidate=${hints.swr}`);
  }

  return directives.join(', ');
}

// =============================================================================
// Route Segment Extraction
// =============================================================================

/** @codexApi {"parent":"pithy.ssr.server.loaders","name":"extractLoadersFromRouteTree","stability":"stable","signature":"(nodes: RouteNode[], matchedPath: string[]) => Promise<SSRRouteSegment[]>"} */
/**
 * Extract loader segments from matched route nodes
 *
 * Handles both nested route trees AND flat manifests (where all routes are
 * at the top level with full path patterns like `/dashboard/settings`).
 *
 * @param nodes - Route nodes (may be flat or nested)
 * @param matchedPath - Matched path segments (e.g., ['dashboard', 'settings'])
 * @returns Array of route segments with loaders (parent to child order)
 *
 * @example
 * ```ts
 * const segments = await extractLoadersFromRouteTree(routes, ['dashboard', 'settings']);
 * ```
 */
export async function extractLoadersFromRouteTree(
  nodes: RouteNode[],
  matchedPath: string[]
): Promise<SSRRouteSegment[]> {
  const segments: SSRRouteSegment[] = [];

  // Build all URL prefixes from matched path segments
  // e.g., ['dashboard', 'settings'] → ['/', '/dashboard', '/dashboard/settings']
  const prefixes = buildUrlPrefixes(matchedPath);

  // Track which route IDs we've already processed to avoid duplicates
  const processedIds = new Set<string>();

  // Collect all route nodes (flatten if nested)
  const allNodes = collectAllNodes(nodes);

  // For each URL prefix, find matching routes and collect their loaders
  for (const prefix of prefixes) {
    const node = findMatchingNodeByPattern(allNodes, prefix);
    if (!node || processedIds.has(node.id)) continue;

    processedIds.add(node.id);

    // Load loader if present
    if (node.imports.loader) {
      try {
        const loaderModule = await node.imports.loader();
        const loaderExport = loaderModule.default ?? loaderModule.loader;
        const loader =
          typeof loaderExport === 'function'
            ? (loaderExport as LoaderFunction)
            : undefined;

        // Load config for cache options
        let cacheOptions: SSRLoaderCacheOptions | undefined;
        if (node.imports.config) {
          const configModule = await node.imports.config();
          const cache = configModule.cache;
          if (cache && typeof cache === 'object') {
            const { strategy, ttl } = cache as CacheOptions;
            cacheOptions = { strategy, ttl };
          }
        }

        segments.push({
          id: node.id,
          loader,
          cacheOptions,
        });
      } catch (error) {
        // Warn in development about failed loader imports
        if (isDev()) {
          console.warn(
            `[SSR] Failed to import loader for route "${node.id}":`,
            error instanceof Error ? error.message : error
          );
        }
      }
    }
  }

  return segments;
}

/**
 * Build URL prefixes from path segments
 * e.g., ['dashboard', 'settings'] → ['/', '/dashboard', '/dashboard/settings']
 */
function buildUrlPrefixes(pathSegments: string[]): string[] {
  const prefixes: string[] = ['/'];

  let currentPath = '';
  for (const segment of pathSegments) {
    currentPath += '/' + segment;
    prefixes.push(currentPath);
  }

  return prefixes;
}

/**
 * Collect all route nodes (flattens nested tree structure)
 * This ensures we can match routes regardless of whether manifest is flat or nested
 */
function collectAllNodes(nodes: RouteNode[]): RouteNode[] {
  const result: RouteNode[] = [];

  for (const node of nodes) {
    result.push(node);
    if (node.children.length > 0) {
      result.push(...collectAllNodes(node.children));
    }
  }

  return result;
}

/**
 * Find a matching node using pattern matching
 *
 * For SSR loader extraction, we prioritize exact pattern matches over catch-all
 * patterns. This ensures parent routes' loaders run even when a child catch-all
 * also matches the URL.
 *
 * Example: For URL prefix '/docs', we want to match pattern '/docs' exactly,
 * not '/docs/*' which would also match but is a child route.
 */
function findMatchingNodeByPattern(
  nodes: RouteNode[],
  urlPath: string
): RouteNode | undefined {
  // Build pattern-to-node map
  const nodeByPattern = new Map<string, RouteNode>();
  const patterns: string[] = [];

  for (const node of nodes) {
    // A layout-only directory (a route group's `layout.ts`) is not a route:
    // its loader never runs, so it must not stand in for a URL — least of all
    // one served by an unrelated sibling group that has no page at its own
    // pattern. A route group's layout also shares the pattern of the page it
    // wraps, which then owns that pattern.
    if (node.imports.layout && !node.imports.page) continue;
    if (!nodeByPattern.has(node.pattern)) patterns.push(node.pattern);
    nodeByPattern.set(node.pattern, node);
  }

  // First, check for an exact pattern match (highest priority for SSR loaders)
  // This ensures parent routes like '/docs' are matched before catch-all '/docs/*'
  if (nodeByPattern.has(urlPath)) {
    return nodeByPattern.get(urlPath);
  }

  // Fall back to findBestMatch for dynamic/catch-all patterns
  const match = findBestMatch(urlPath, patterns);
  if (!match) {
    return undefined;
  }

  return nodeByPattern.get(match.pattern);
}

// =============================================================================
// Utilities
// =============================================================================

/**
 * Normalize an error into SSRLoaderError format
 */
function normalizeLoaderError(
  error: unknown,
  signal: AbortSignal,
  isTimeoutAbort: () => boolean
): SSRLoaderError {
  const isAborted = signal.aborted;
  const isTimeout = isTimeoutAbort();

  if (error instanceof Error) {
    return {
      message: error.message,
      name: error.name,
      stack: isDev() ? error.stack : undefined,
      isTimeout,
      isAborted,
    };
  }

  return {
    message: String(error),
    name: 'Error',
    isTimeout,
    isAborted,
  };
}
