/** @codex
{
  "id": "pithy.ssr.server.worker-protocol",
  "title": "SSR Worker Protocol Types",
  "category": "types"
}
*/

/**
 * Worker Protocol Types
 *
 * Shared type definitions for communication between the worker pool
 * (main thread) and SSR workers (worker threads). Extracted to a
 * single source of truth to prevent type drift.
 */

import type { HeadState } from '../shared/types.js';
import type { RenderRouteResult } from './render-route.js';

/**
 * Options for a render request
 */
export interface WorkerRenderOptions {
  /** URL to render */
  url: string;

  /** Path to the App component module (will be dynamically imported in worker) */
  componentPath: string;

  /**
   * Path to the route manifest module (will be dynamically imported in worker).
   * The module must export `routes` or a default export of RouteNode[].
   * Cached per worker lifecycle — route changes require worker recycling.
   */
  routeManifestPath?: string;

  /** Additional context to pass to components */
  context?: Record<string, unknown>;

  /** Custom app container ID */
  appId?: string;

  /** Loader execution timeout in ms (default: 30000) */
  loaderTimeout?: number;

  /** Continue rendering after loader errors (default: false) */
  continueOnError?: boolean;

  /** Default head state merged with per-route head (site-wide meta tags, etc.) */
  defaultHead?: Partial<HeadState>;

  /** Initial HTTP status code */
  status?: number;
}

/**
 * Message sent from the pool to a worker
 */
export interface WorkerRequest {
  id: number;
  type: 'render';
  options: WorkerRenderOptions;
}

/**
 * Message sent from a worker back to the pool
 */
export interface WorkerResponse {
  id: number;
  type: 'result' | 'error';
  result?: RenderRouteResult;
  error?: string;
}
