/** @codex
{
  "id": "pithy.ssr.server.app",
  "title": "PithyApp SSR Application",
  "category": "runtime"
}
*/

/**
 * @pithyjs/ssr - PithyApp
 *
 * Web Standard `Request → Response` boundary that wraps the SSR pipeline
 * (`renderRoute()` + `htmlShell()`) into a single embeddable SSR engine.
 *
 * This is the public API layer that framework adapters (Node.js, serverless)
 * and `@pithyjs/server` (V0.2) will consume.
 *
 * ## Usage
 *
 * ```typescript
 * import { createApp } from '@pithyjs/ssr/server';
 *
 * const app = createApp({
 *   routes,
 *   App,
 *   entryClient: '/entry-client.js',
 * });
 *
 * // Add middleware
 * app.use(async (request, next) => {
 *   const start = Date.now();
 *   const response = await next();
 *   console.log(`${request.url} took ${Date.now() - start}ms`);
 *   return response;
 * });
 *
 * // Handle a request
 * const response = await app.render(new Request('http://localhost/'));
 * ```
 */

import type { Component } from '@pithyjs/core';
import type { RouteNode } from '@pithyjs/router';
import type { HeadState, PreloadHint } from '../shared/types.js';
import { renderRoute, type RenderRouteResult } from './render-route.js';
import { htmlShell } from './html-shell.js';
import { SSRWorkerPool, type SSRWorkerPoolOptions } from './worker-pool.js';

// =============================================================================
// Types
// =============================================================================

/**
 * Options for creating a PithyApp instance
 */
export interface PithyAppOptions {
  /** Route tree from the router manifest */
  routes: RouteNode[];
  /** The root component to render */
  App: Component;
  /** Client entry script path (included in HTML via <script type="module">) */
  entryClient: string;
  /** Stylesheet URLs to include in the HTML */
  styles?: string[];
  /** Resource preload hints */
  preloads?: PreloadHint[];
  /** Default head state merged with per-route head() calls */
  defaultHead?: Partial<HeadState>;
  /** App container element ID (default: 'app') */
  appId?: string;
  /** Enable worker pool for concurrent rendering (true for defaults, or SSRWorkerPoolOptions) */
  workerPool?: boolean | SSRWorkerPoolOptions;
  /** Loader execution timeout in milliseconds (default: 30000) */
  loaderTimeout?: number;
  /** Whether to continue rendering after a loader error (default: false) */
  continueOnError?: boolean;
  /** Path to the App component module (required when workerPool is enabled) */
  componentPath?: string;
  /** Path to the route manifest module (recommended when workerPool is enabled for full pipeline rendering) */
  routeManifestPath?: string;
}

/**
 * Koa-style onion middleware for request/response interception
 */
export type PithyMiddleware = (
  request: Request,
  next: () => Promise<Response>
) => Promise<Response>;

// =============================================================================
// Implementation
// =============================================================================

/** @codexApi {"parent":"pithy.ssr.server.app","name":"PithyApp","stability":"experimental","signature":"class PithyApp"} */
/**
 * Web Standard SSR application.
 *
 * Wraps the full SSR pipeline (`renderRoute()` + `htmlShell()`) behind a
 * `Request → Response` interface with middleware support.
 */
export class PithyApp {
  private readonly options: PithyAppOptions;
  private readonly middlewares: PithyMiddleware[] = [];
  private readonly pool: SSRWorkerPool | undefined;
  private isShutdown = false;

  constructor(options: PithyAppOptions) {
    this.options = options;

    // Validate: worker pool requires componentPath
    if (options.workerPool && !options.componentPath) {
      throw new Error(
        'PithyApp: componentPath is required when workerPool is enabled. ' +
          'Components are not serializable across worker threads.'
      );
    }

    // Initialize worker pool if requested
    if (options.workerPool) {
      const poolOptions: SSRWorkerPoolOptions =
        typeof options.workerPool === 'object' ? options.workerPool : {};
      this.pool = new SSRWorkerPool(poolOptions);
    }
  }

  /** @codexApi {"parent":"pithy.ssr.server.app","name":"use","stability":"experimental","signature":"(middleware: PithyMiddleware) => this"} */
  /**
   * Add a middleware to the chain.
   *
   * Middlewares execute in registration order (first added = outermost).
   * Each middleware receives the request and a `next()` function to call
   * the next middleware or the core render.
   *
   * @returns this (for chaining)
   */
  use(middleware: PithyMiddleware): this {
    this.middlewares.push(middleware);
    return this;
  }

  /** @codexApi {"parent":"pithy.ssr.server.app","name":"render","stability":"experimental","signature":"(request: Request) => Promise<Response>"} */
  /**
   * Render a request to a Response.
   *
   * Executes the middleware chain, then the core render pipeline.
   * Returns a 500 Response for unhandled runtime errors.
   * Throws if called after shutdown() (programming error).
   *
   * @param request - Web Standard Request
   * @returns Web Standard Response with rendered HTML
   */
  async render(request: Request): Promise<Response> {
    if (this.isShutdown) {
      throw new Error('PithyApp: render() called after shutdown()');
    }

    try {
      // Build middleware chain via reduceRight (Koa onion model)
      const coreRender = () => this.coreRender(request);
      const chain = this.middlewares.reduceRight<() => Promise<Response>>(
        (next, middleware) => () => middleware(request, next),
        coreRender
      );

      return await chain();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return new Response(`Internal Server Error: ${message}`, {
        status: 500,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  }

  /**
   * Core render pipeline: URL → renderRoute/pool → redirect or htmlShell → Response
   */
  private async coreRender(request: Request): Promise<Response> {
    const { options } = this;
    const urlObj = new URL(request.url);
    const url = urlObj.pathname + urlObj.search;

    let result: RenderRouteResult;

    if (this.pool && options.componentPath) {
      // Worker pool mode
      result = await this.pool.render({
        url,
        componentPath: options.componentPath,
        routeManifestPath: options.routeManifestPath,
        context: undefined, // context is not serializable across workers
        appId: options.appId,
        loaderTimeout: options.loaderTimeout,
        continueOnError: options.continueOnError,
        defaultHead: options.defaultHead,
      });
    } else {
      // Direct render mode
      result = await renderRoute({
        url,
        App: options.App,
        routes: options.routes,
        appId: options.appId,
        head: options.defaultHead,
        loaderTimeout: options.loaderTimeout,
        continueOnError: options.continueOnError,
      });
    }

    // Handle redirects
    if (result.redirectTo) {
      return new Response(null, {
        status: result.status,
        headers: { Location: result.redirectTo },
      });
    }

    // Generate full HTML document
    const fullHtml = htmlShell({
      html: result.html,
      head: result.head,
      state: result.state,
      scripts: [options.entryClient],
      styles: options.styles,
      preloads: options.preloads,
      appId: options.appId,
    });

    // Build response headers
    const headers = new Headers({
      'Content-Type': 'text/html; charset=utf-8',
    });

    if (result.cacheControl) {
      headers.set('Cache-Control', result.cacheControl);
    }

    if (result.timing) {
      headers.set('X-Render-Time', `${result.timing.total.toFixed(2)}ms`);
    }

    return new Response(fullHtml, {
      status: result.status,
      headers,
    });
  }

  /** @codexApi {"parent":"pithy.ssr.server.app","name":"warmup","stability":"experimental","signature":"() => Promise<void>"} */
  /**
   * Warm up the application.
   *
   * Currently a no-op (the worker pool initializes in the constructor).
   * Reserved for future use (e.g., pre-compiling routes, warming caches).
   */
  async warmup(): Promise<void> {
    // No-op: pool initializes eagerly in constructor
  }

  /** @codexApi {"parent":"pithy.ssr.server.app","name":"shutdown","stability":"experimental","signature":"() => Promise<void>"} */
  /**
   * Shut down the application and release resources.
   *
   * Safe to call multiple times.
   */
  async shutdown(): Promise<void> {
    this.isShutdown = true;
    if (this.pool) {
      await this.pool.shutdown();
    }
  }

  /** @codexApi {"parent":"pithy.ssr.server.app","name":"getStats","stability":"experimental","signature":"() => WorkerPoolStats | undefined"} */
  /**
   * Get worker pool statistics.
   *
   * @returns Pool stats if worker pool is enabled, undefined otherwise
   */
  getStats() {
    return this.pool?.getStats();
  }
}

/** @codexApi {"parent":"pithy.ssr.server.app","name":"createApp","stability":"experimental","signature":"(options: PithyAppOptions) => PithyApp"} */
/**
 * Create a new PithyApp instance.
 *
 * @param options - Application configuration
 * @returns A new PithyApp instance
 *
 * @example
 * ```typescript
 * const app = createApp({
 *   routes,
 *   App,
 *   entryClient: '/entry-client.js',
 *   styles: ['/styles.css'],
 *   defaultHead: { title: 'My App' },
 * });
 *
 * const response = await app.render(new Request('http://localhost/'));
 * ```
 */
export function createApp(options: PithyAppOptions): PithyApp {
  return new PithyApp(options);
}
