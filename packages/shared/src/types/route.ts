/** @codex
{
  "id": "pithy.shared.types.route",
  "title": "Route Node Type Definition",
  "category": "types"
}
*/

/**
 * Route node in the generated manifest tree.
 *
 * Defined in @pithyjs/shared so both @pithyjs/core and @pithyjs/router can
 * reference the same type without a circular tsc project-reference.
 */
export interface RouteNode {
  /** Route ID for identification */
  id: string;
  /** Route pattern (e.g., /blog/[id]) */
  pattern: string;
  /** Full file path */
  path: string;
  /** Route segments */
  segments: string[];
  /** Parameter names for dynamic segments */
  params: string[];
  /** Dynamic imports for lazy loading */
  imports: {
    page?: () => Promise<Record<string, unknown>>;
    layout?: () => Promise<Record<string, unknown>>;
    error?: () => Promise<Record<string, unknown>>;
    loading?: () => Promise<Record<string, unknown>>;
    loader?: () => Promise<Record<string, unknown>>;
    config?: () => Promise<Record<string, unknown>>;
  };
  /** Child routes */
  children: RouteNode[];
  /** Route metadata */
  metadata: {
    isStatic: boolean;
    isDynamic: boolean;
    isCatchAll: boolean;
    isGroup: boolean;
    groupName?: string;
    hasLayout?: boolean;
    hasError?: boolean;
    hasLoading?: boolean;
    hasLoader?: boolean;
  };
}

/**
 * Minimal contract for a router instance that `bootstrap()` can mount.
 *
 * Declared in @pithyjs/shared (dependency-free) so @pithyjs/core can accept an
 * injected router factory without importing @pithyjs/router — breaking the
 * core ↔ router circular dependency.
 */
export type MountableRouter = { mount(el: HTMLElement): void };

/**
 * Factory that builds a {@link MountableRouter} from a route tree.
 *
 * Apps pass `createRouter` from @pithyjs/router into `bootstrap()`; core never
 * imports the router package itself.
 */
export type RouterFactory = (
  routes: RouteNode[],
  opts?: Record<string, unknown>
) => MountableRouter;
