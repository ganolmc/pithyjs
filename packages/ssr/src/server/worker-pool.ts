/** @codex
{
  "id": "pithy.ssr.server.worker-pool",
  "title": "SSR Worker Pool for Concurrent Rendering",
  "category": "runtime"
}
*/

/**
 * @pithyjs/ssr - Worker Pool for Concurrent SSR
 *
 * Provides a worker pool for concurrent server-side rendering.
 * Each worker has its own isolated DOM environment (via happy-dom),
 * enabling true parallel SSR without global state conflicts.
 *
 * ## Why Worker Threads?
 *
 * The DOM environment (document, window, etc.) uses global variables that
 * cannot be isolated per-request in a single thread. AsyncLocalStorage only
 * isolates JavaScript state, not the DOM globals.
 *
 * Worker threads provide true isolation - each worker has its own global scope,
 * so each can have its own DOM environment running concurrently.
 *
 * ## Usage
 *
 * ```typescript
 * import { createSSRWorkerPool } from '@pithyjs/ssr/server';
 *
 * // Create a pool (defaults to os.availableParallelism() workers)
 * const pool = createSSRWorkerPool();
 *
 * // Render requests concurrently
 * app.get('*', async (req, res) => {
 *   const result = await pool.render({
 *     url: req.url,
 *     componentPath: './dist/App.js',
 *     context: { user: req.user },
 *   });
 *   res.send(result.html);
 * });
 *
 * // Shutdown when done
 * await pool.shutdown();
 * ```
 */

import { Worker, type WorkerOptions } from 'worker_threads';
import { availableParallelism } from 'os';
import { fileURLToPath, pathToFileURL } from 'url';
import { dirname, join, isAbsolute, resolve as resolvePath } from 'path';
import type { RenderRouteResult } from './render-route.js';
import type {
  WorkerRenderOptions,
  WorkerRequest,
  WorkerResponse,
} from './worker-protocol.js';

// Re-export for public API (consumed via @pithyjs/ssr/server)
export type { WorkerRenderOptions } from './worker-protocol.js';

// =============================================================================
// Types
// =============================================================================

/**
 * Extended WorkerOptions that includes the 'type' field for ESM workers.
 * Note: 'type: module' requires Node.js 18.18+ / 20.8+
 * The @types/node package may not include this field yet.
 */
interface ESMWorkerOptions extends WorkerOptions {
  type?: 'module' | 'commonjs';
}

/**
 * Options for creating an SSR worker pool
 */
export interface SSRWorkerPoolOptions {
  /** Number of workers in the pool (default: os.availableParallelism()) */
  poolSize?: number;

  /** Maximum time to wait for a worker to complete a render (ms, default: 30000) */
  renderTimeout?: number;

  /** Maximum number of renders before a worker is recycled (default: 1000) */
  maxRendersPerWorker?: number;
}

/**
 * Pending render request
 */
interface PendingRender {
  resolve: (result: RenderRouteResult) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
}

// =============================================================================
// Node.js Version Check
// =============================================================================

/**
 * Check if the current Node.js version supports ESM workers.
 * ESM workers require Node.js 18.18.0+ or 20.8.0+.
 */
function checkNodeVersion(): void {
  const version = process.versions.node;
  const [major, minor] = version.split('.').map(Number);

  const isSupported =
    (major === 18 && minor >= 18) || (major === 20 && minor >= 8) || major > 20;

  if (!isSupported) {
    throw new Error(
      `SSRWorkerPool requires Node.js 18.18.0+ or 20.8.0+ for ESM worker support. ` +
        `Current version: ${version}. Please upgrade Node.js.`
    );
  }
}

// =============================================================================
// Worker Pool Implementation
// =============================================================================

/** @codexApi {"parent":"pithy.ssr.server.worker-pool","name":"SSRWorkerPool","stability":"experimental","signature":"class SSRWorkerPool"} */
/**
 * Worker pool for concurrent SSR rendering
 *
 * Each worker runs in isolation with its own DOM environment,
 * enabling true parallel rendering without global state conflicts.
 */
export class SSRWorkerPool {
  private workers: Worker[] = [];
  private availableWorkers: Worker[] = [];
  private pendingRequests: Map<number, PendingRender> = new Map();
  /** Maps each worker to the set of request IDs it's currently processing */
  private workerPendingRequests: Map<Worker, Set<number>> = new Map();
  private requestQueue: Array<{
    options: WorkerRenderOptions;
    resolve: (result: RenderRouteResult) => void;
    reject: (error: Error) => void;
  }> = [];
  private requestIdCounter = 0;
  private workerRenderCounts: Map<Worker, number> = new Map();
  private isShutdown = false;
  /** Tracks workers being intentionally terminated to prevent double-replacement */
  private terminatingWorkers: Set<Worker> = new Set();

  private readonly poolSize: number;
  private readonly renderTimeout: number;
  private readonly maxRendersPerWorker: number;

  constructor(options: SSRWorkerPoolOptions = {}) {
    // Verify Node.js version supports ESM workers before initialization
    checkNodeVersion();

    const poolSize = options.poolSize ?? availableParallelism();
    if (!Number.isInteger(poolSize) || poolSize < 1) {
      throw new Error(
        `Invalid poolSize "${poolSize}". Expected an integer >= 1.`
      );
    }

    this.poolSize = poolSize;
    this.renderTimeout = options.renderTimeout ?? 30000;
    this.maxRendersPerWorker = options.maxRendersPerWorker ?? 1000;

    this.initializeWorkers();
  }

  /**
   * Initialize the worker pool
   */
  private initializeWorkers(): void {
    const workerPath = join(
      dirname(fileURLToPath(import.meta.url)),
      'ssr-worker.js'
    );

    for (let i = 0; i < this.poolSize; i++) {
      this.createWorker(workerPath);
    }
  }

  /**
   * Create a new worker
   */
  private createWorker(workerPath: string): Worker {
    // Use file URL and type: 'module' for ESM compatibility
    const workerUrl = pathToFileURL(workerPath);
    const workerOptions: ESMWorkerOptions = { type: 'module' };
    const worker = new Worker(workerUrl, workerOptions);

    worker.on('message', (response: WorkerResponse) => {
      this.handleWorkerResponse(worker, response);
    });

    worker.on('error', error => {
      console.error('[SSR Worker Pool] Worker error:', error);
      this.handleWorkerError(worker, error);
    });

    worker.on('exit', code => {
      // Skip if worker is being intentionally terminated (recycleWorker/shutdown)
      // to prevent double-replacement that could grow pool beyond poolSize
      if (this.terminatingWorkers.has(worker)) {
        this.terminatingWorkers.delete(worker);
        return;
      }

      // Replace any worker that exits unexpectedly (regardless of exit code)
      // to prevent the pool from silently shrinking
      if (!this.isShutdown) {
        if (code !== 0) {
          console.warn(
            `[SSR Worker Pool] Worker exited with code ${code}, replacing...`
          );
        } else {
          console.warn(
            '[SSR Worker Pool] Worker exited unexpectedly with code 0, replacing...'
          );
        }
        // Reject any in-flight requests for this worker before replacing
        this.rejectWorkerPendingRequests(
          worker,
          new Error(`Worker exited unexpectedly with code ${code}`)
        );
        this.replaceWorker(worker, workerPath);
      }
    });

    this.workers.push(worker);
    this.availableWorkers.push(worker);
    this.workerRenderCounts.set(worker, 0);
    this.workerPendingRequests.set(worker, new Set());

    return worker;
  }

  /**
   * Replace a failed worker
   */
  private replaceWorker(oldWorker: Worker, workerPath: string): void {
    const index = this.workers.indexOf(oldWorker);
    if (index !== -1) {
      this.workers.splice(index, 1);
    }

    const availableIndex = this.availableWorkers.indexOf(oldWorker);
    if (availableIndex !== -1) {
      this.availableWorkers.splice(availableIndex, 1);
    }

    this.workerRenderCounts.delete(oldWorker);
    this.workerPendingRequests.delete(oldWorker);

    if (!this.isShutdown) {
      this.createWorker(workerPath);
      this.processQueue();
    }
  }

  /**
   * Handle a response from a worker
   */
  private handleWorkerResponse(worker: Worker, response: WorkerResponse): void {
    const pending = this.pendingRequests.get(response.id);
    if (!pending) return;

    clearTimeout(pending.timeout);
    this.pendingRequests.delete(response.id);

    // Remove request from worker's pending set
    this.workerPendingRequests.get(worker)?.delete(response.id);

    // Guard: Don't recycle or return worker to pool during shutdown
    // to prevent race conditions where workers are re-dispatched after shutdown began
    if (!this.isShutdown) {
      // Update render count and check if worker needs recycling
      const renderCount = (this.workerRenderCounts.get(worker) ?? 0) + 1;
      this.workerRenderCounts.set(worker, renderCount);

      if (renderCount >= this.maxRendersPerWorker) {
        this.recycleWorker(worker);
      } else {
        this.availableWorkers.push(worker);
        this.processQueue();
      }
    }

    // Always resolve/reject the pending request
    if (response.type === 'error') {
      pending.reject(new Error(response.error ?? 'Unknown worker error'));
    } else if (response.result) {
      pending.resolve(response.result);
    } else {
      pending.reject(new Error('Invalid worker response'));
    }
  }

  /**
   * Handle a worker error
   */
  private handleWorkerError(worker: Worker, error: Error): void {
    // Reject pending requests that belong to this specific worker
    this.rejectWorkerPendingRequests(worker, error);

    // Recycle the failed worker
    this.recycleWorker(worker);
  }

  /**
   * Recycle a worker that has reached its render limit or encountered an error
   */
  private recycleWorker(worker: Worker): void {
    const workerPath = join(
      dirname(fileURLToPath(import.meta.url)),
      'ssr-worker.js'
    );

    // Remove from availableWorkers immediately to prevent reuse
    const availableIndex = this.availableWorkers.indexOf(worker);
    if (availableIndex !== -1) {
      this.availableWorkers.splice(availableIndex, 1);
    }

    // Mark as intentionally terminating to prevent exit handler from also replacing
    this.terminatingWorkers.add(worker);

    worker
      .terminate()
      .then(() => {
        this.cleanupWorker(worker);

        if (!this.isShutdown) {
          this.createWorker(workerPath);
          this.processQueue();
        }
      })
      .catch(err => {
        // Handle terminate() failure - still clean up and replace the worker
        console.error('[SSR Worker Pool] Worker termination failed:', err);
        this.cleanupWorker(worker);

        if (!this.isShutdown) {
          this.createWorker(workerPath);
          this.processQueue();
        }
      });
  }

  /**
   * Reject all pending requests for a specific worker
   */
  private rejectWorkerPendingRequests(worker: Worker, error: Error): void {
    const workerRequests = this.workerPendingRequests.get(worker);
    if (workerRequests) {
      for (const id of workerRequests) {
        const pending = this.pendingRequests.get(id);
        if (pending) {
          clearTimeout(pending.timeout);
          pending.reject(error);
          this.pendingRequests.delete(id);
        }
      }
      workerRequests.clear();
    }
  }

  /**
   * Clean up worker tracking data
   */
  private cleanupWorker(worker: Worker): void {
    const index = this.workers.indexOf(worker);
    if (index !== -1) {
      this.workers.splice(index, 1);
    }
    this.workerRenderCounts.delete(worker);
    this.workerPendingRequests.delete(worker);
  }

  /**
   * Process queued render requests
   */
  private processQueue(): void {
    while (this.requestQueue.length > 0 && this.availableWorkers.length > 0) {
      const request = this.requestQueue.shift();
      const worker = this.availableWorkers.shift();

      if (request && worker) {
        this.executeRender(
          worker,
          request.options,
          request.resolve,
          request.reject
        );
      }
    }
  }

  /**
   * Execute a render on a specific worker
   */
  private executeRender(
    worker: Worker,
    options: WorkerRenderOptions,
    resolve: (result: RenderRouteResult) => void,
    reject: (error: Error) => void
  ): void {
    const requestId = ++this.requestIdCounter;

    const timeout = setTimeout(() => {
      this.pendingRequests.delete(requestId);
      this.workerPendingRequests.get(worker)?.delete(requestId);
      reject(new Error(`SSR render timeout after ${this.renderTimeout}ms`));

      // Worker might be stuck, recycle it
      this.recycleWorker(worker);
    }, this.renderTimeout);

    this.pendingRequests.set(requestId, { resolve, reject, timeout });

    // Track which worker owns this request
    this.workerPendingRequests.get(worker)?.add(requestId);

    // Resolve component path to file:// URL for worker-side import
    // Both relative and absolute paths need conversion (Windows absolute paths like C:\... are not valid ESM specifiers)
    let resolvedPath = options.componentPath;
    if (!options.componentPath.startsWith('file://')) {
      const absolutePath = isAbsolute(options.componentPath)
        ? options.componentPath
        : resolvePath(process.cwd(), options.componentPath);
      resolvedPath = pathToFileURL(absolutePath).href;
    }

    // Resolve route manifest path the same way
    let resolvedManifestPath = options.routeManifestPath;
    if (resolvedManifestPath && !resolvedManifestPath.startsWith('file://')) {
      const absoluteManifest = isAbsolute(resolvedManifestPath)
        ? resolvedManifestPath
        : resolvePath(process.cwd(), resolvedManifestPath);
      resolvedManifestPath = pathToFileURL(absoluteManifest).href;
    }

    const request: WorkerRequest = {
      id: requestId,
      type: 'render',
      options: {
        ...options,
        componentPath: resolvedPath,
        routeManifestPath: resolvedManifestPath,
      },
    };

    try {
      worker.postMessage(request);
    } catch (err) {
      // postMessage can throw synchronously (e.g., DataCloneError for non-serializable context)
      clearTimeout(timeout);
      this.pendingRequests.delete(requestId);
      this.workerPendingRequests.get(worker)?.delete(requestId);
      this.availableWorkers.push(worker);
      this.processQueue(); // Process any queued requests with the returned worker
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  }

  /** @codexApi {"parent":"pithy.ssr.server.worker-pool","name":"render","stability":"experimental","signature":"(options: WorkerRenderOptions) => Promise<RenderRouteResult>"} */
  /**
   * Render a component using the worker pool
   *
   * When `routeManifestPath` is provided, the worker uses `renderRoute()` for
   * full pipeline rendering (route matching, loaders, head merging). Without it,
   * falls back to `renderToString()` for simple component rendering.
   *
   * @param options - Render options including URL and component path
   * @returns Promise resolving to the render result (with route metadata when using renderRoute)
   *
   * @example
   * ```typescript
   * // Full pipeline with route matching + loaders
   * const result = await pool.render({
   *   url: '/dashboard',
   *   componentPath: './dist/App.js',
   *   routeManifestPath: './dist/route-manifest.js',
   *   context: { user: currentUser },
   * });
   *
   * // Simple render (no route matching)
   * const result = await pool.render({
   *   url: '/page',
   *   componentPath: './dist/App.js',
   * });
   * ```
   */
  render(options: WorkerRenderOptions): Promise<RenderRouteResult> {
    if (this.isShutdown) {
      return Promise.reject(new Error('Worker pool is shutdown'));
    }

    return new Promise((resolve, reject) => {
      const worker = this.availableWorkers.shift();

      if (worker) {
        this.executeRender(worker, options, resolve, reject);
      } else {
        // Queue the request
        this.requestQueue.push({ options, resolve, reject });
      }
    });
  }

  /** @codexApi {"parent":"pithy.ssr.server.worker-pool","name":"shutdown","stability":"experimental","signature":"() => Promise<void>"} */
  /**
   * Shutdown the worker pool
   *
   * Terminates all workers and rejects any pending requests.
   *
   * @example
   * ```typescript
   * await pool.shutdown();
   * ```
   */
  async shutdown(): Promise<void> {
    this.isShutdown = true;

    // Reject all pending requests
    for (const [, pending] of this.pendingRequests) {
      clearTimeout(pending.timeout);
      pending.reject(new Error('Worker pool shutdown'));
    }
    this.pendingRequests.clear();

    // Reject all queued requests
    for (const request of this.requestQueue) {
      request.reject(new Error('Worker pool shutdown'));
    }
    this.requestQueue.length = 0;

    // Mark all workers as terminating to prevent exit handler from replacing
    for (const worker of this.workers) {
      this.terminatingWorkers.add(worker);
    }

    // Terminate all workers (use allSettled to ensure cleanup runs even if some fail)
    await Promise.allSettled(this.workers.map(worker => worker.terminate()));
    this.workers.length = 0;
    this.availableWorkers.length = 0;

    // Clear per-worker tracking maps to avoid retaining terminated worker references
    this.workerRenderCounts.clear();
    this.workerPendingRequests.clear();
    this.terminatingWorkers.clear();
  }

  /** @codexApi {"parent":"pithy.ssr.server.worker-pool","name":"getStats","stability":"experimental","signature":"() => WorkerPoolStats"} */
  /**
   * Get current pool statistics
   *
   * @returns Pool statistics including worker counts and queue length
   */
  getStats(): {
    totalWorkers: number;
    availableWorkers: number;
    pendingRequests: number;
    queuedRequests: number;
  } {
    return {
      totalWorkers: this.workers.length,
      availableWorkers: this.availableWorkers.length,
      pendingRequests: this.pendingRequests.size,
      queuedRequests: this.requestQueue.length,
    };
  }
}

/** @codexApi {"parent":"pithy.ssr.server.worker-pool","name":"createSSRWorkerPool","stability":"experimental","signature":"(options?: SSRWorkerPoolOptions) => SSRWorkerPool"} */
/**
 * Create an SSR worker pool
 *
 * @param options - Pool configuration options
 * @returns A new SSR worker pool instance
 *
 * @example
 * ```typescript
 * // Uses os.availableParallelism() workers by default
 * const pool = createSSRWorkerPool();
 * ```
 */
export function createSSRWorkerPool(
  options?: SSRWorkerPoolOptions
): SSRWorkerPool {
  return new SSRWorkerPool(options);
}
