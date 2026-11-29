/**
 * SSR Worker Thread
 *
 * Runs in a worker thread and handles SSR requests with full isolation.
 * Each worker has its own DOM globals (via happy-dom), enabling concurrent
 * rendering without shared state conflicts.
 *
 * ## Two Rendering Modes
 *
 * 1. **Full pipeline** (when `routeManifestPath` is provided):
 *    Uses `renderRoute()` for URL → route match → loaders → render → HTML.
 *    Route manifests are cached per worker lifecycle.
 *
 * 2. **Simple render** (no `routeManifestPath`):
 *    Falls back to `renderToString()` for direct component rendering.
 */

import { parentPort } from 'worker_threads';
import { renderToString } from './render.js';
import { renderRoute, type RenderRouteResult } from './render-route.js';
import type { RouteNode } from '@pithyjs/router';
import type { WorkerRequest, WorkerResponse } from './worker-protocol.js';

// =============================================================================
// Route Manifest Cache
// =============================================================================

/**
 * Cache for imported route manifests, keyed by resolved module path.
 * Each worker imports a manifest at most once; subsequent requests reuse
 * the cached routes. This is safe because production manifests are static
 * and workers are recycled via maxRendersPerWorker.
 */
const routeManifestCache = new Map<string, RouteNode[]>();

/**
 * Import and cache a route manifest module.
 * Supports both named `routes` export and default export.
 */
async function loadRouteManifest(manifestPath: string): Promise<RouteNode[]> {
  const cached = routeManifestCache.get(manifestPath);
  if (cached) return cached;

  const manifestModule = await import(manifestPath);
  const routes: RouteNode[] | undefined =
    manifestModule.routes ?? manifestModule.default;

  if (!Array.isArray(routes)) {
    throw new Error(
      `Route manifest at ${manifestPath} does not export a valid routes array. ` +
        `Expected a named \`routes\` export or default export of RouteNode[].`
    );
  }

  routeManifestCache.set(manifestPath, routes);
  return routes;
}

// =============================================================================
// Worker Entry
// =============================================================================

if (!parentPort) {
  throw new Error('This file must be run as a worker thread');
}

const port = parentPort;

port.on('message', async (request: WorkerRequest) => {
  if (request.type !== 'render') {
    port.postMessage({
      id: request.id,
      type: 'error',
      error: `Unknown request type: ${request.type}`,
    } satisfies WorkerResponse);
    return;
  }

  try {
    // Dynamically import the App component
    const appModule = await import(request.options.componentPath);
    const App = appModule.default ?? appModule.App;

    if (typeof App !== 'function') {
      throw new Error(
        `Component at ${request.options.componentPath} does not export a valid App component`
      );
    }

    let result: RenderRouteResult;

    if (request.options.routeManifestPath) {
      // Full pipeline: route matching + loaders + render
      const routes = await loadRouteManifest(request.options.routeManifestPath);

      result = await renderRoute({
        url: request.options.url,
        App,
        routes,
        context: request.options.context,
        appId: request.options.appId,
        head: request.options.defaultHead,
        status: request.options.status,
        loaderTimeout: request.options.loaderTimeout,
        continueOnError: request.options.continueOnError,
      });
    } else {
      // Simple render: direct component rendering (no route matching)
      const renderResult = await renderToString({
        url: request.options.url,
        App,
        context: request.options.context,
        appId: request.options.appId,
        head: request.options.defaultHead,
        status: request.options.status,
      });

      // Wrap RenderResult as RenderRouteResult (no route-specific fields)
      result = {
        ...renderResult,
        routeMatch: undefined,
        loaderResult: undefined,
        cacheControl: undefined,
      };
    }

    port.postMessage({
      id: request.id,
      type: 'result',
      result,
    } satisfies WorkerResponse);
  } catch (error) {
    port.postMessage({
      id: request.id,
      type: 'error',
      error: error instanceof Error ? error.message : String(error),
    } satisfies WorkerResponse);
  }
});
