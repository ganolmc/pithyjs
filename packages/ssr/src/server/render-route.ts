/** @codex
{
  "id": "pithy.ssr.server.render-route",
  "title": "SSR Route Rendering Pipeline",
  "category": "runtime"
}
*/

/**
 * @pithyjs/ssr - Full SSR Route Pipeline
 *
 * High-level `renderRoute()` function that orchestrates the complete SSR pipeline:
 * URL → route match → loader execution → component render → HTML output.
 *
 * For manual orchestration, use `renderToString()` directly.
 */

import type { Component } from '@pithyjs/core';
import {
  flattenRouteTree,
  findMatchingEntry,
  matchRoute,
  type RouteNode,
  type RouteMatch,
} from '@pithyjs/router';
import type { RenderResult, HeadState } from '../shared/types.js';
import { renderToString } from './render.js';
import {
  executeSSRLoaders,
  extractLoadersFromRouteTree,
  generateCacheControlHeader,
  type ExecuteLoadersResult,
} from './loaders.js';

// =============================================================================
// Types
// =============================================================================

/**
 * Options for renderRoute()
 */
export interface RenderRouteOptions {
  /** URL to render (e.g., '/dashboard?tab=settings') */
  url: string;
  /** The root component to render */
  App: Component;
  /** Route tree from the router manifest */
  routes: RouteNode[];
  /** Additional context to pass to components */
  context?: Record<string, unknown>;
  /** App container ID (default: 'app') */
  appId?: string;
  /** Initial head state */
  head?: Partial<HeadState>;
  /** Initial HTTP status code (default: 200; preserved when set, otherwise falls back to 404 if no route matches or 500 on loader error) */
  status?: number;
  /** Loader execution timeout in milliseconds (default: 30000) */
  loaderTimeout?: number;
  /** Whether to continue rendering after a loader error (default: false) */
  continueOnError?: boolean;
  /** Abort signal for cancellation */
  signal?: AbortSignal;
}

/**
 * Result from renderRoute(), extends RenderResult with route-specific data
 */
export interface RenderRouteResult extends RenderResult {
  /** The route match result with params and pattern (undefined if no route matched) */
  routeMatch?: RouteMatch;
  /** Loader execution result (undefined if no loaders ran) */
  loaderResult?: ExecuteLoadersResult;
  /** Generated Cache-Control header value from loader cache hints */
  cacheControl?: string;
}

// =============================================================================
// Implementation
// =============================================================================

/** @codexApi {"parent":"pithy.ssr.server.render-route","name":"renderRoute","stability":"experimental","signature":"(options: RenderRouteOptions) => Promise<RenderRouteResult>"} */
/**
 * Render a route to HTML with automatic route matching and loader execution.
 *
 * This is the high-level SSR entry point that handles the complete pipeline:
 * 1. Parse URL into path and query
 * 2. Match URL against route tree
 * 3. Extract route parameters
 * 4. Execute route loaders
 * 5. Render the component with all data
 * 6. Return HTML with cache hints
 *
 * For manual control over each step, use `renderToString()` directly.
 *
 * @param options - Route render options
 * @returns Rendered HTML with route-specific metadata
 *
 * @example Basic usage
 * ```ts
 * const result = await renderRoute({
 *   url: '/dashboard',
 *   App,
 *   routes,
 * });
 *
 * if (result.redirectTo) {
 *   res.redirect(result.status, result.redirectTo);
 * } else {
 *   res.status(result.status).send(htmlShell({
 *     html: result.html,
 *     head: result.head,
 *     state: result.state,
 *     scripts: ['/entry-client.js'],
 *   }));
 * }
 * ```
 *
 * @example With cache headers
 * ```ts
 * const result = await renderRoute({ url: '/blog/123', App, routes });
 * if (result.cacheControl) {
 *   res.setHeader('Cache-Control', result.cacheControl);
 * }
 * ```
 */
export async function renderRoute(
  options: RenderRouteOptions
): Promise<RenderRouteResult> {
  const {
    url,
    App,
    routes,
    context,
    appId,
    head,
    status,
    loaderTimeout,
    continueOnError = false,
    signal,
  } = options;

  // 1. Parse URL into path and query
  const routeMatchStart = performance.now();
  const urlObj = new URL(url, 'http://localhost');
  const urlPath = urlObj.pathname;
  const query: Record<string, string> = {};
  urlObj.searchParams.forEach((value, key) => {
    query[key] = value;
  });

  // 2. Match URL against route tree
  // A layout-only node wraps routes; it is never a destination itself
  const flatRoutes = flattenRouteTree(routes).filter(
    e => e.node.imports.page || !e.node.imports.layout
  );
  const entry = findMatchingEntry(urlPath, flatRoutes);

  if (!entry) {
    // No matching route — render with 404 status
    const routeMatchTime = performance.now() - routeMatchStart;
    const result = await renderToString({
      url,
      App,
      context,
      appId,
      head,
      query,
      status: status ?? 404,
    });

    if (result.timing) {
      result.timing.routeMatch = routeMatchTime;
      result.timing.total += routeMatchTime;
    }

    return {
      ...result,
      routeMatch: undefined,
      loaderResult: undefined,
      cacheControl: undefined,
    };
  }

  // 3. Extract params from matched route
  const routeMatchResult = matchRoute(urlPath, entry.node.pattern);
  const routeMatchTime = performance.now() - routeMatchStart;

  // Defensive: matchRoute returned null despite findMatchingEntry succeeding.
  // This shouldn't happen in practice, but guard against edge cases.
  if (!routeMatchResult) {
    const result = await renderToString({
      url,
      App,
      context,
      appId,
      head,
      query,
      status: status ?? 404,
    });

    if (result.timing) {
      result.timing.routeMatch = routeMatchTime;
      result.timing.total += routeMatchTime;
    }

    return {
      ...result,
      routeMatch: undefined,
      loaderResult: undefined,
      cacheControl: undefined,
    };
  }

  const params: Record<string, string> = {};
  if (routeMatchResult.params) {
    // Flatten params (RouteParams may have string | string[] values)
    for (const [key, value] of Object.entries(routeMatchResult.params)) {
      params[key] = Array.isArray(value) ? value.join('/') : String(value);
    }
  }

  // 4. Extract loaders from ancestor chain + matched route
  const matchedSegments = routeMatchResult.segments ?? [];
  const segments = await extractLoadersFromRouteTree(routes, matchedSegments);

  // 5. Execute loaders (outside SSR environment — loaders are pure data fetching)
  let loaderResult: ExecuteLoadersResult | undefined;
  let loaderData: Record<string, unknown> = {};

  if (segments.length > 0) {
    loaderResult = await executeSSRLoaders({
      segments,
      params,
      query,
      timeout: loaderTimeout,
      signal,
      continueOnError,
    });
    loaderData = loaderResult.loaderData;
  }

  // 6. Determine status code
  let resolvedStatus = status ?? 200;
  if (loaderResult && !loaderResult.success && resolvedStatus === 200) {
    resolvedStatus = 500;
  }

  // 7. Render the component with all collected data
  const result = await renderToString({
    url,
    App,
    context,
    appId,
    params,
    query,
    loaderData,
    head,
    status: resolvedStatus,
  });

  // 8. Overlay route matching and loader timing onto the render timing.
  // renderToString reports routeMatch=0 and loaders=0 since it doesn't
  // orchestrate those phases — renderRoute does.
  const loaderTime = loaderResult?.totalTiming ?? 0;
  if (result.timing) {
    result.timing.routeMatch = routeMatchTime;
    result.timing.loaders = loaderTime;
    result.timing.total += routeMatchTime + loaderTime;
  }

  // 9. Generate cache control header
  const cacheControl = loaderResult
    ? generateCacheControlHeader(loaderResult.cacheHints)
    : undefined;

  return {
    ...result,
    routeMatch: routeMatchResult,
    loaderResult,
    cacheControl,
  };
}
