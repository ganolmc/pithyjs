/** @codex
{
  "id": "pithy.router.types",
  "title": "Router Type Definitions",
  "category": "types"
}
*/

import type { ViewTransitionConfig } from '../features/ux/transitions';
import type { RouteNode } from '@pithyjs/shared';
export type { RouteNode } from '@pithyjs/shared';

/**
 * Symbol to mark loader failure in navigation system
 * Used to distinguish failed loaders from successful undefined returns
 */
export const LOADER_FAILED = Symbol('pithy.loader.failed');

/**
 * Navigation transaction ID for tracking async operations
 * Monotonically increasing to prevent race conditions
 */
export type NavigationId = number;

/**
 * Trailing slash handling policy
 * - "never": Remove trailing slashes
 * - "always": Ensure trailing slashes
 * - "preserve": Keep as-is
 */
export type TrailingSlashPolicy = 'never' | 'always' | 'preserve';

/**
 * Route parameter extracted from dynamic segments
 */
export interface RouteParams {
  [key: string]: string | string[];
}

/**
 * Query parameters from URL search string
 */
export interface QueryParams {
  [key: string]: string | string[];
}

/**
 * Route matching result with extracted parameters
 */
export interface RouteMatch {
  /** Matched route pattern */
  pattern: string;
  /** Full matched path */
  path: string;
  /** Extracted route parameters */
  params: RouteParams;
  /** Route segments for nested matching */
  segments: string[];
  /** Route precedence score (higher = more specific) */
  score: number;
}

/**
 * Route segment types for precedence calculation
 */
export enum SegmentType {
  Static = 3, // /about
  Dynamic = 2, // /[id]
  CatchAll = 1, // /[...slug]
}

/**
 * Parsed route segment information
 */
export interface RouteSegment {
  /** Original segment string */
  raw: string;
  /** Segment type for precedence */
  type: SegmentType;
  /** Parameter name for dynamic segments */
  paramName?: string;
  /** Whether this is a catch-all segment */
  isCatchAll?: boolean;
  /** Whether this segment is from a route group (excluded from URL) */
  isGroup?: boolean;
}

/**
 * Navigation transaction state for preventing race conditions
 */
export interface NavigationTransaction {
  /** Unique navigation ID */
  id: NavigationId;
  /** Target path being navigated to */
  path: string;
  /** Abort controller for canceling async operations */
  abortController: AbortController;
  /** Whether this navigation is still active */
  isActive: boolean;
  /** Timestamp when navigation started */
  startTime: number;
}

/**
 * Loading policy for forward navigations
 */
export type LoadingPolicy = 'replace' | 'overlay' | 'progress-only';

/**
 * Loading policy for popstate navigations
 */
export type PopstateLoadingPolicy = 'none' | 'overlay' | 'replace';

/**
 * Navigation source discriminator
 */
export type NavigationSource = 'programmatic' | 'intercept' | 'pop';

/**
 * Router configuration options
 */
export interface RouterConfig {
  /** Base path for the application */
  basePath?: string;
  /** Trailing slash handling */
  trailingSlash?: TrailingSlashPolicy;
  /** Whether to decode route parameters */
  decodeParams?: boolean;
  /** Enable view transitions - boolean for simple enable/disable, or config object for advanced options */
  viewTransitions?: boolean | ViewTransitionConfig;
  /** A11y configuration */
  a11y?: boolean;
  /** Intercept in-app anchor clicks and route via guards (default: true) */
  interceptLinks?: boolean;
  /** Attribute to opt-out a link from interception (default: data-router-ignore) */
  linkIgnoreAttr?: string;
  /** Loading policy for forward navigations (default: "replace") */
  loadingPolicy?: LoadingPolicy;
  /** Loading policy for popstate navigations (default: "none") */
  popstateLoading?: PopstateLoadingPolicy;
  /** Prefetch configuration */
  prefetch?: {
    hoverDelay?: number;
    visibleMargin?: string;
    cacheTTL?: number;
  };
  /** Custom history adapter (default: BrowserHistoryAdapter) - enables SSR and testing */
  historyAdapter?: HistoryAdapter;
  /** Set router as global instance for directive binding (default: true) */
  setAsGlobal?: boolean;
  /** Expose router to window for debugging (default: true in dev, false in prod) */
  exposeToWindow?: boolean;
  /** Window key for exposed router (default: "router") */
  windowKey?: string;
  /** CSS selector for outlet element (default: "[data-router-outlet]") */
  outletSelector?: string;
}

/**
 * Route segment chain for nested rendering
 */
export interface RouteSegmentChain {
  /** Route node for this segment */
  node: RouteNode;
  /** Matched parameters for this segment */
  params: RouteParams;
  /**
   * What the segment renders: `'layout'` only the node's layout (its outlet
   * receives the next segment), `'page'` only the node's page. Absent: the
   * node's page, wrapped in the node's layout when it has one.
   */
  kind?: 'layout' | 'page' | undefined;
  /** Whether this segment has changed from previous navigation */
  hasChanged: boolean;
  /** Parent segment in the chain */
  parent?: RouteSegmentChain | undefined;
  /**
   * Every route node above `node`, outermost first — including ancestors that
   * render no segment (a page without a layout). Error boundaries resolve
   * through these, so an ancestor's `error.ts` still catches its descendants.
   */
  routeAncestors?: RouteNode[] | undefined;
  /** Child segments */
  children: RouteSegmentChain[];
}

/**
 * Outlet mount result from appendNodeSet
 */
export interface OutletMountResult {
  /** Successfully inserted nodes */
  inserted: Node[];
  /** Found outlet element (or null if layout-as-outlet) */
  outlet: HTMLElement | null;
  /** Root nodes of the mounted component */
  roots: Node[];
}

/**
 * Route component instance for lifecycle management
 */
export interface RouteComponentInstance {
  /** Component root element */
  element: HTMLElement;
  /** Component cleanup function */
  cleanup?: (() => void) | undefined;
  /** Navigation ID this component was mounted for */
  navId: NavigationId;
  /** Route node this component represents */
  route: RouteNode;
  /** The element is the route's error view, not its page */
  failed?: boolean | undefined;
}

/**
 * Loading state for route segments
 */
export interface RouteLoadingState {
  /** Whether component is loading */
  isLoading: boolean;
  /** Whether loader is running */
  isLoaderRunning: boolean;
  /** Loading error if any */
  error?: Error;
  /** Navigation ID for this loading state */
  navId: NavigationId;
}

// ============================================================================
// Small, Stable Interfaces for Feature Integration
// ============================================================================

/**
 * History adapter interface - pure abstraction over browser history API
 * Enables testing and alternative implementations (e.g., memory history, SSR)
 */
export interface HistoryAdapter {
  /** Push a new URL to history */
  push(url: string, state?: unknown): void;
  /** Replace current history entry */
  replace(url: string, state?: unknown): void;
  /** Subscribe to popstate events, returns unsubscribe function */
  onPop(callback: (url: string, state?: unknown) => void): () => void;
  /** Get current location */
  getLocation(): { path: string; hash: string; search: string };
  /** Save scroll position to current history state */
  saveScrollPosition(data: ScrollPositionData): void;
  /** Go back in history (triggers popstate) */
  back(): void;
  /** Go forward in history (triggers popstate) */
  forward(): void;
}

/**
 * Scroll position data stored in history state
 */
export interface ScrollPositionData {
  /** Window scroll position */
  window: { x: number; y: number };
  /** Scroll positions for scrollable containers */
  containers: Array<{
    sel: string; // CSS selector for the container
    x: number;
    y: number;
  }>;
  /** Timestamp when scroll was saved */
  ts: number;
}

/**
 * Navigation transaction context passed to guards, loaders, and hooks
 * Provides all information needed for async operations during navigation
 */
export interface TxContext {
  /** Unique navigation ID */
  id: NavigationId;
  /** Source route match (null on initial navigation) */
  from: RouteMatch | null;
  /** Target route match */
  to: RouteMatch;
  /** Route parameters for target route */
  params: RouteParams;
  /** Query parameters from URL */
  query: QueryParams;
  /** Abort signal for canceling async operations */
  signal: AbortSignal;
  /** Navigation source discriminator */
  source: NavigationSource;
}

/**
 * Guard context passed to individual guard functions
 */
export interface GuardContext {
  /** Target path */
  path: string;
  /** Route parameters */
  params: RouteParams;
  /** Query parameters */
  query: QueryParams;
  /** Abort signal */
  signal: AbortSignal;
  /** Navigation ID */
  navId: NavigationId;
  /** Source path (optional) */
  from?: string;
}

/**
 * Synchronous guard result types (user-facing API)
 */
export type SyncGuardResult =
  | boolean
  | string
  | { redirect: string; replace?: boolean };

/**
 * Guard result types (sync or async, user-facing API)
 */
export type GuardResult = SyncGuardResult | Promise<SyncGuardResult>;

/**
 * Guard function signature (user-facing API)
 */
export type GuardFunction = (ctx: GuardContext) => GuardResult;

/**
 * Guard execution result (internal router API)
 */
export interface GuardExecutionResult {
  /** Whether navigation is allowed */
  allowed: boolean;
  /** Redirect configuration if guard returned redirect */
  redirect?: { redirect: string; replace?: boolean };
  /** Error if guard execution failed */
  error?: Error;
}

/**
 * Loader function signature
 */
export type LoaderFunction<T = unknown> = (
  ctx: LoaderContext
) => Promise<T> | T;

/**
 * Loader context passed to loader functions
 */
export interface LoaderContext {
  /** Route parameters */
  params: RouteParams;
  /** Query parameters */
  query: QueryParams;
  /** Abort signal */
  signal: AbortSignal;
  /** Navigation ID */
  navId: NavigationId;
}

/**
 * Cache strategy options for route loaders
 */
export interface RouteCacheOptions {
  /** Cache strategy */
  strategy: CacheStrategy;
  /** Time-to-live in milliseconds */
  ttl: number;
}

/**
 * Cache strategy types for loader caching behavior
 */
export type CacheStrategy = 'no-store' | 'swr' | 'cache-first';

/**
 * Resource state for loader data
 */
export interface ResourceState {
  /** Loading status */
  status: 'idle' | 'loading' | 'ready' | 'error';
  /** Loaded data */
  data?: unknown;
  /** Error if loading failed */
  error?: Error;
  /** Navigation ID that loaded this data */
  navId: NavigationId;
  /** Timestamp when data was loaded */
  loadedAt: number;
}

/**
 * Router state interface
 * Represents the current state of the router including path, params, query, and loading status.
 * Exposed as a reactive signal via router.state()
 */
export interface RouterState {
  /** Current route path */
  path: string;
  /** Current route parameters */
  params: RouteParams;
  /** Current query parameters */
  query: QueryParams;
  /** Current route match */
  match: RouteMatch | null;
  /** Current loader data */
  loaderData: ResourceState | null;
  /** Navigation loading state */
  isNavigating: boolean;
  /** Active navigation transaction */
  activeNavigation: NavigationTransaction | null;
}

/**
 * Navigation options for router.navigate()
 * Controls navigation behavior such as history replacement and state preservation.
 */
export interface NavigationOptions {
  /** Replace current history entry instead of pushing new one */
  replace?: boolean | undefined;
  /** State object to associate with history entry */
  state?: unknown;
  /** Navigation source (programmatic, intercept, pop, hmr) */
  source?: 'programmatic' | 'intercept' | 'pop' | 'hmr' | 'initial' | undefined;
}

/**
 * DOM snapshot for outlet safety belt
 * Used by Router and LoadingUIManager to preserve outlet state
 */
export type Snapshot = DocumentFragment | null;
