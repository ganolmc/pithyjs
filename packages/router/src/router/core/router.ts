/** @codex
{
  "id": "pithy.router.core",
  "title": "Router Core with Navigation Transaction State Machine",
  "category": "runtime"
}
*/

import { signal, computed, createRoot, type Signal } from '@pithyjs/signals';
import {
  type NavigationId,
  type RouteParams,
  type QueryParams,
  type RouteMatch,
  type RouterConfig,
  type RouteNode,
  type RouteSegmentChain,
  type RouterState,
  type NavigationOptions,
  type Snapshot,
  type GuardFunction,
  type GuardContext,
  type LoaderContext,
  type LoadingPolicy,
  type PopstateLoadingPolicy,
} from './types';
import { parseQueryParams } from './params';
import { findBestMatch, normalizePath } from './matcher';
import { findNavigableRoute, navigablePatterns } from './route-tree';
import { initializeScrollRestoration } from './config';
import { ROUTER_CONFIG } from './constants';
import {
  NavigationPipeline,
  type CommittedEntry,
  type NavigationContext,
} from './pipeline';
import { HistoryManager } from './history';
import { resolveUrl } from './resolve-url';
import {
  FeatureCoordinator,
  type RouterStateUpdates,
} from '../features/coordinator';
import { OutletManager, runAll } from '../features/outlet';
import { buildSegmentChain } from '../features/outlet/segment-chain';
import { type ResourceState } from '../features/loaders';
import { scrollFocusManager } from '../features/ux/scroll-focus';
import { viewTransitionManager } from '../features/ux/transitions';
import { hmrManager } from '../integration/hmr';
import { LinkInterceptor } from '../integration/link-interceptor';
import { BrowserHistoryAdapter } from '../integration/history-adapter';
import {
  releaseRouter,
  setGlobalRouter,
} from '../integration/directive-binder';
import { setMountRoot } from '../integration/directives';

/** Every router not yet disposed, oldest first. */
const liveRouters: Router[] = [];

/** @codexApi {"parent":"pithy.router.core","name":"Router","stability":"stable","signature":"class Router","description":"Core router class with navigation transaction state machine"} */
/**
 * Core router class with navigation transaction state machine
 * Implements enhanced architectural improvements for production-ready routing
 */
export class Router {
  private config: RouterConfig;
  private routes: RouteNode[];
  private routePatterns: string[];

  // Navigation pipeline
  private pipeline: NavigationPipeline;

  // History manager
  private historyManager: HistoryManager;

  // Feature coordinator
  private features: FeatureCoordinator;

  // Link interceptor
  private linkInterceptor: LinkInterceptor;

  // Outlet management
  private outletManager: OutletManager;
  private previousSegmentChain: RouteSegmentChain[] = [];
  private mountedElement: HTMLElement | null = null;
  private isMounted = false;
  private markReady!: (live: boolean) => void;
  private readonly firstNavigation = new Promise<boolean>(
    resolve => (this.markReady = resolve)
  );
  private isReady = false;
  private reopens = 0;
  private lastSource: NavigationOptions['source'];

  // Cleanup references for dispose()
  private popstateListener: ((event: PopStateEvent) => void) | null = null;
  private hmrCleanup: (() => void) | null = null;

  // Memoized computed accessors (created once to avoid leaking effects)
  private _path: (() => string) | null = null;
  private _params: (() => RouteParams) | null = null;
  private _query: (() => QueryParams) | null = null;
  private _loaderData: (() => ResourceState | null) | null = null;
  private accessorDisposers: Array<() => void> = [];

  // Router signals
  private routerState = signal<RouterState>({
    path: '/',
    params: {},
    query: {},
    match: null,
    loaderData: null,
    isNavigating: false,
    activeNavigation: null,
  });

  // DOM snapshot for safety belt
  private outletSnapshot: Snapshot = null;

  constructor(routes: RouteNode[], config: RouterConfig = {}) {
    this.routes = routes;

    // Detect if running in development mode
    const isDev =
      typeof import.meta !== 'undefined' &&
      (import.meta as { env?: { DEV?: boolean } }).env?.DEV === true;

    this.config = {
      basePath: '',
      trailingSlash: 'never',
      decodeParams: true,
      viewTransitions: false,
      a11y: true,
      interceptLinks: true,
      linkIgnoreAttr: 'data-router-ignore',
      loadingPolicy: 'replace',
      popstateLoading: 'none',
      setAsGlobal: true,
      exposeToWindow: isDev,
      windowKey: 'router',
      outletSelector: '[data-router-outlet]',
      ...config,
    };

    // Take control of scroll restoration - disable browser's automatic behavior
    initializeScrollRestoration();

    // Initialize history manager with adapter (defaults to browser adapter, enables SSR)
    const historyAdapter = config.historyAdapter || new BrowserHistoryAdapter();
    this.historyManager = new HistoryManager(historyAdapter);

    // Initialize navigation pipeline
    this.pipeline = new NavigationPipeline();

    // Initialize feature coordinator
    this.features = new FeatureCoordinator(this.config);

    // Initialize link interceptor
    this.linkInterceptor = new LinkInterceptor();

    // Initialize outlet manager
    this.outletManager = new OutletManager();
    this.outletManager.setRouter(this);

    // Managers are now handled by FeatureCoordinator

    // Configure view transition manager with router config
    // Handle both boolean (simple enable/disable) and object (advanced config)
    if (typeof this.config.viewTransitions === 'boolean') {
      viewTransitionManager.updateConfig({
        enabled: this.config.viewTransitions,
      });
    } else if (this.config.viewTransitions) {
      viewTransitionManager.updateConfig(this.config.viewTransitions);
    } else {
      viewTransitionManager.updateConfig({
        enabled: false,
      });
    }

    this.routePatterns = navigablePatterns(routes);

    // Install global link interception once (if enabled)
    if (this.config.interceptLinks) {
      this.setupLinkInterceptor();
    }

    // Initialize with current location
    this.initializeFromCurrentLocation();

    // Set up history listeners
    this.setupHistoryListeners();

    // Enable HMR integration (thin layer delegates to updateRoutes)
    this.setupHMR();

    // Expose router to window for debugging (in dev mode)
    if (this.config.exposeToWindow && typeof window !== 'undefined') {
      const key = this.config.windowKey || 'router';
      Reflect.set(window, key, this);
    }

    // Last: a router that fails to start is never disposed, so it would stay
    // in the list for ever.
    Router.configureLiveRegion(this);
    liveRouters.push(this);
  }

  /** @codexApi {"parent":"pithy.router.core","name":"state","stability":"stable","signature":"() => Signal<RouterState>","description":"Get current router state as a reactive signal"} */
  /**
   * Get current router state as reactive signal
   */
  public state(): Signal<RouterState> {
    return this.routerState;
  }

  /** @codexApi {"parent":"pithy.router.core","name":"path","stability":"stable","signature":"() => () => string","description":"Get current path as a computed reactive signal"} */
  /**
   * Get current path as reactive signal (memoized to avoid leaking effects)
   */
  public path(): () => string {
    return (this._path ??= this.accessor(() => this.routerState().path));
  }

  /** @codexApi {"parent":"pithy.router.core","name":"params","stability":"stable","signature":"() => () => RouteParams","description":"Get current route params as a computed reactive signal"} */
  /**
   * Get current params as reactive signal (memoized to avoid leaking effects)
   */
  public params(): () => RouteParams {
    return (this._params ??= this.accessor(() => this.routerState().params));
  }

  /** @codexApi {"parent":"pithy.router.core","name":"query","stability":"stable","signature":"() => () => QueryParams","description":"Get current query params as a computed reactive signal"} */
  /**
   * Get current query as reactive signal (memoized to avoid leaking effects)
   */
  public query(): () => QueryParams {
    return (this._query ??= this.accessor(() => this.routerState().query));
  }

  /** @codexApi {"parent":"pithy.router.core","name":"loaderData","stability":"stable","signature":"() => () => ResourceState | null","description":"Get current loader data as a computed reactive signal"} */
  /**
   * Get current loader data as reactive signal (memoized to avoid leaking effects)
   */
  public loaderData(): () => ResourceState | null {
    return (this._loaderData ??= this.accessor(
      () => this.routerState().loaderData
    ));
  }

  /** @codexApi {"parent":"pithy.router.core","name":"navigate","stability":"stable","signature":"(path: string, options?: NavigationOptions) => Promise<boolean>","description":"Navigate to a path with two-phase commit via the pipeline"} */
  /**
   * Navigate to a new path with two-phase commit and transactional navigation
   * Delegates to NavigationPipeline for orchestration
   */
  public async navigate(
    path: string,
    options: NavigationOptions = {}
  ): Promise<boolean> {
    this.historyManager.unsettle();
    this.lastSource = options.source;
    try {
      return await this.pipeline.execute(
        path,
        options,
        this.createNavigationContext()
      );
    } finally {
      if (this.pipeline.isIdle()) {
        this.historyManager.settle();
        this.endFirstNavigation();
      }
    }
  }

  private endFirstNavigation(): void {
    if (this.isReady) return;
    const shown = this.routerState().match !== null;
    // A navigation that replaced the first one and showed nothing (denied, or
    // no route) left no page. The cap is for a guard that keeps doing it.
    if (
      !shown &&
      this.lastSource !== 'initial' &&
      this.reopens < ROUTER_CONFIG.MAX_INITIAL_REOPENS
    ) {
      this.reopens++;
      this.initializeFromCurrentLocation();
      return;
    }
    this.isReady = true;
    // A URL no route matches, such as a static 404, has no page to wait for.
    const path = this.normalizePath(window.location.pathname);
    this.markReady(
      shown || !findBestMatch(path, this.routePatterns, this.config)
    );
  }

  /** @codexApi {"parent":"pithy.router.core","name":"ready","stability":"experimental","signature":"() => Promise<boolean>","description":"Resolves when the first navigation has ended: false if its page never got to show"} */
  /**
   * Resolves when the first navigation has ended: the page is live, or no
   * route matches its URL. One that replaces it before it ends is waited for too,
   * and if that one shows no page, the first is opened again.
   * `false` means it never got to show: the router was disposed, a guard
   * denied it, or other navigations without a page kept replacing it.
   */
  public ready(): Promise<boolean> {
    return this.firstNavigation;
  }

  /** @codexApi {"parent":"pithy.router.core","name":"back","stability":"stable","signature":"() => void","description":"Go back one entry in browser history"} */
  /**
   * Go back in history
   */
  public back(): void {
    this.historyManager.back();
  }

  /** @codexApi {"parent":"pithy.router.core","name":"forward","stability":"stable","signature":"() => void","description":"Go forward one entry in browser history"} */
  /**
   * Go forward in history
   */
  public forward(): void {
    this.historyManager.forward();
  }

  /** @codexApi {"parent":"pithy.router.core","name":"mount","stability":"stable","signature":"(rootElement: HTMLElement) => void","description":"Mount router to a DOM element and activate outlet routing"} */
  /**
   * Mount router to DOM element with outlet management
   * Automatically finds outlet element and sets up routing
   *
   * @param rootElement - Root element containing the router outlet
   */
  public mount(rootElement: HTMLElement): void {
    // Make mount idempotent - calling multiple times is safe
    if (this.isMounted) {
      console.warn('[Router] Already mounted, ignoring duplicate mount call');
      return;
    }

    // Find the outlet element within the root element
    const outletSelector = this.config.outletSelector || '[data-router-outlet]';
    const outlet = rootElement.querySelector<HTMLElement>(outletSelector);

    if (!outlet) {
      throw new Error(
        `[Router] Outlet not found. Add <div @routerOutlet></div> to your app root. ` +
          `Searched for selector: ${outletSelector}`
      );
    }

    // Set the outlet as mounted element
    this.mountedElement = outlet;
    this.isMounted = true;
    setMountRoot(this, rootElement);

    // Set mounted element on LoadingUIManager
    this.features.getLoadingUI().setMountedElement(outlet);

    // Set router as global for directive binding (if configured)
    if (this.config.setAsGlobal) {
      setGlobalRouter(this);
    }

    // Initial mount of current route
    this.mountCurrentRoute();
  }

  /** @codexApi {"parent":"pithy.router.core","name":"getActiveNavId","stability":"experimental","signature":"() => NavigationId","description":"Get the active navigation ID for outlet manager integration"} */
  /**
   * Get the active navigation ID for outlet manager integration
   */
  public getActiveNavId(): NavigationId {
    return this.pipeline.getActiveNavId();
  }

  /** @codexApi {"parent":"pithy.router.core","name":"isNavActive","stability":"experimental","signature":"(navId: NavigationId) => boolean","description":"Check if a navigation ID is still active"} */
  /**
   * Check if a navigation ID is still active
   */
  public isNavActive(navId: NavigationId): boolean {
    return this.isNavigationActive(navId);
  }

  /** @codexApi {"parent":"pithy.router.core","name":"prefetchRoute","stability":"experimental","signature":"(href: string, signal: AbortSignal) => Promise<void>","description":"Prefetch route components using shared module cache"} */
  /**
   * Prefetch route components (for PrefetchManager integration)
   * Uses shared module cache from @pithyjs/core for deduplication
   */
  public async prefetchRoute(href: string, signal: AbortSignal): Promise<void> {
    if (signal.aborted) return;

    const url = resolveUrl(href);
    const pathname = this.normalizePath(url.pathname);
    const match = findBestMatch(pathname, this.routePatterns, this.config);

    if (!match) {
      return;
    }

    const route = findNavigableRoute(this.routes, match.pattern);
    if (!route) return;

    try {
      // Import module loader utility for shared cache integration
      const { loadRouteModule, getRouteModuleKey, getLayoutModuleKey } =
        await import('../features/module-loader');

      // Prefetch page component
      if (route.imports.page && !signal.aborted) {
        await loadRouteModule(
          getRouteModuleKey(route.pattern, 'page'),
          route.imports.page
        );
      }

      // Prefetch layout component if exists
      if (route.imports.layout && !signal.aborted) {
        await loadRouteModule(getLayoutModuleKey(route), route.imports.layout);
      }

      // Prefetch loading component if exists
      if (route.imports.loading && !signal.aborted) {
        await loadRouteModule(
          getRouteModuleKey(route.pattern, 'loading'),
          route.imports.loading
        );
      }

      // Prefetch error component if exists
      if (route.imports.error && !signal.aborted) {
        await loadRouteModule(
          getRouteModuleKey(route.pattern, 'error'),
          route.imports.error
        );
      }

      // Prefetch config and execute prefetchChunks if defined
      if (route.imports.config && !signal.aborted) {
        const configModule = await loadRouteModule(
          getRouteModuleKey(route.pattern, 'config'),
          route.imports.config
        );

        // Execute prefetchChunks if defined in config
        if (
          configModule?.prefetchChunks &&
          Array.isArray(configModule.prefetchChunks)
        ) {
          const prefetchPromises: Promise<void>[] = [];

          for (const chunk of configModule.prefetchChunks) {
            if (signal.aborted) break;
            if (typeof chunk === 'function') {
              prefetchPromises.push(
                Promise.resolve(chunk()).catch(() => {
                  // Silently ignore prefetch chunk failures
                })
              );
            }
          }

          // Wait for all prefetch chunks to complete (in parallel)
          await Promise.all(prefetchPromises);
        }
      }
    } catch (error) {
      if (!signal.aborted) {
        console.warn('[Router] Prefetch failed:', error);
      }
    }
  }

  /** @codexApi {"parent":"pithy.router.core","name":"updateRoutes","stability":"stable","signature":"(newRoutes: RouteNode[], options?: { source?: string }) => Promise<void>","description":"Hot-update routes for HMR, preserving router state"} */
  /**
   * Update routes (for HMR support)
   * Called by HMR manager when route modules are updated
   * Preserves router state and only re-mounts outlets with new code
   *
   * @param newRoutes - Updated route tree from HMR
   * @param options - Optional configuration
   */
  public async updateRoutes(
    newRoutes: RouteNode[],
    _options?: { source?: string }
  ): Promise<void> {
    const currentMatch = this.routerState().match;

    // Capture scroll position for restoration after remount (uses singleton)
    hmrManager.captureScrollSnapshot();

    // Invalidate module cache for all routes (HMR needs fresh imports)
    // This ensures HMR'd components are actually re-imported
    try {
      const { invalidateAllRouteModules } = await import(
        '../features/module-loader'
      );
      await invalidateAllRouteModules(newRoutes);
    } catch {
      // Module loader not available, continue without cache invalidation
    }

    // Update router's internal state with new routes FIRST
    this.routes = newRoutes;

    // Force full remount: HMR swapped the modules behind unchanged segments
    this.previousSegmentChain = [];
    this.outletManager.forgetMounted();
    this.routePatterns = navigablePatterns(newRoutes);

    // Navigate to refresh routes using HMR manager singleton
    await hmrManager.handleRouteUpdate(
      newRoutes,
      currentMatch,
      (path: string, opts?: NavigationOptions) => this.navigate(path, opts),
      () => this.features.clearLoadingUI()
    );
  }

  /** @codexApi {"parent":"pithy.router.core","name":"prefetchLoader","stability":"experimental","signature":"(href: string, signal: AbortSignal) => Promise<void>","description":"Prefetch route loader data with guard checks"} */
  /**
   * Prefetch route loader data (for PrefetchManager integration)
   */
  public async prefetchLoader(
    href: string,
    signal: AbortSignal
  ): Promise<void> {
    if (signal.aborted) return;

    const url = resolveUrl(href);
    const pathname = this.normalizePath(url.pathname);
    const search = url.search;
    const match = findBestMatch(pathname, this.routePatterns, this.config);

    if (!match) {
      return;
    }

    const route = findNavigableRoute(this.routes, match.pattern);
    if (!route || !route.imports.loader) {
      // No loader to prefetch
      return;
    }

    try {
      const query = this.parseQueryParams(search);

      // Check guards before prefetching loader
      const guards = await this.features.loadGuards(match.pattern, this.routes);
      if (guards.length > 0) {
        const guardRes = await this.features.executeGuards(guards, {
          path: pathname,
          params: match.params,
          query,
          signal,
          navId: ROUTER_CONFIG.INITIAL_NAV_ID,
          from: this.routerState().path,
        });

        // If guards deny access, don't prefetch the loader
        if (!guardRes.allowed) {
          return;
        }
      }

      // Execute the loader and cache the result using FeatureCoordinator
      await this.features.executeLoaders(
        match.pattern,
        {
          params: match.params,
          query,
          signal,
          navId: ROUTER_CONFIG.INITIAL_NAV_ID, // Use special navId for prefetch
          prefetch: true,
        },
        this.routes
      );
    } catch (error) {
      if (!signal.aborted) {
        console.warn('[Router] Prefetch loader failed:', error);
      }
    }
  }

  /** @codexApi {"parent":"pithy.router.core","name":"getRouteCacheTTL","stability":"experimental","signature":"(href: string) => Promise<number | undefined>","description":"Get the configured cache TTL for a specific route"} */
  /**
   * Get the cache TTL for a specific route (for PrefetchManager integration)
   * Returns the route's configured cache TTL, or undefined if not configured
   */
  public async getRouteCacheTTL(href: string): Promise<number | undefined> {
    const url = resolveUrl(href);
    const pathname = this.normalizePath(url.pathname);
    const match = findBestMatch(pathname, this.routePatterns, this.config);

    if (!match) {
      return undefined;
    }

    const route = findNavigableRoute(this.routes, match.pattern);
    if (!route || !route.imports.config) {
      return undefined;
    }

    try {
      const configModule = await route.imports.config();
      const cache = configModule?.cache;
      if (
        cache &&
        typeof cache === 'object' &&
        typeof (cache as { ttl?: unknown }).ttl === 'number'
      ) {
        return (cache as { ttl: number }).ttl;
      }
    } catch {
      // Ignore config loading errors
    }

    return undefined;
  }

  /** @codexApi {"parent":"pithy.router.core","name":"dispose","stability":"stable","signature":"() => void","description":"Dispose router and clean up all listeners, outlets, and navigations"} */
  /**
   * Dispose of the router and clean up all resources
   *
   * This method should be called when unmounting the router or destroying the app.
   * It cleans up:
   * - Mounted components and their disposers
   * - Event listeners (popstate, click)
   * - HMR subscriptions
   * - Active navigation transactions
   *
   * Note: In typical SPA usage, the router lives for the entire page lifetime,
   * so dispose() is rarely needed. It's mainly useful for:
   * - Testing (to prevent memory leaks between tests)
   * - Multiple router instances
   * - Micro-frontends
   * - Server-side rendering cleanup
   */
  public dispose(): void {
    // 1. Clean up outlet manager (mounted components and disposers), and
    // then the links that are left outside it
    this.outletManager.dispose();
    releaseRouter(this);

    // 2. Remove popstate listener
    if (this.popstateListener) {
      window.removeEventListener('popstate', this.popstateListener);
      this.popstateListener = null;
    }
    this.historyManager.untrackScroll();

    // 3. Clean up HMR subscription
    if (this.hmrCleanup) {
      this.hmrCleanup();
      this.hmrCleanup = null;
    }

    // 4. Abort any active navigation
    this.pipeline.dispose();
    scrollFocusManager.cancelRestore();
    this.isReady = true;
    this.markReady(false);
    this.features.getLoadingUI().forgetReplaced();
    this.features.clearLoadingUI();

    // 5. Uninstall link interceptor
    this.linkInterceptor.uninstall();

    // 6. Clean up scroll/focus manager (including live region announcer)
    const index = liveRouters.indexOf(this);
    if (index !== -1) liveRouters.splice(index, 1);
    Router.configureLiveRegion();

    // 7. Clean up view transition manager (remove injected styles)
    viewTransitionManager.cleanup();

    // 8. Clear mounted element reference
    this.mountedElement = null;

    // 9. Clear previous segment chain
    this.previousSegmentChain = [];

    // 10. Clear outlet snapshot
    this.outletSnapshot = null;

    // 11. Clear memoized computed accessors (prevents retaining Router via closures)
    this._path = null;
    this._params = null;
    this._query = null;
    this._loaderData = null;
    runAll(this.accessorDisposers);
    this.accessorDisposers = [];
  }

  /** One live region serves every router: the newest one left decides. */
  private static configureLiveRegion(newest = liveRouters.at(-1)): void {
    scrollFocusManager.updateConfig({
      liveRegion: { enabled: !!newest && (newest.config.a11y ?? true) },
    });
  }

  // Memoized for every caller, so no caller's scope may own it: the first
  // page to read it would otherwise take it down when that page is destroyed.
  private accessor<T>(read: () => T): () => T {
    return createRoot(dispose => {
      this.accessorDisposers.push(dispose);
      return computed(read);
    });
  }

  // Private methods for navigation transaction state machine

  /**
   * Save current scroll position to history.state before navigation
   * Delegates to HistoryManager to avoid code duplication
   */
  private saveScrollToHistory(): void {
    this.historyManager.saveScrollPosition();
  }

  /**
   * Generate a stable selector for an element
   */

  private isNavigationActive(navId: NavigationId): boolean {
    // Special case: navId 0 is always considered active (initial mount)
    if (navId === ROUTER_CONFIG.INITIAL_NAV_ID) return true;

    // Delegate to pipeline for transaction check
    const txActive = this.pipeline.isActive(navId);

    // Fallback: commit already happened for this nav (match set),
    // so mount is still relevant even if tx was cleared.
    const committedForThisNav =
      this.pipeline.getActiveNavId() === navId && !!this.routerState().match;

    return txActive || committedForThisNav;
  }

  private initializeFromCurrentLocation(): void {
    const currentPath = window.location.pathname;
    const search = window.location.search;
    const fullPath = currentPath + search + window.location.hash;

    // Run initial navigation through the same guard system
    // Use replace: true to avoid adding to history
    this.navigate(fullPath, {
      replace: true,
      source: 'initial',
      state: window.history?.state,
    }).catch(error => {
      console.error('[Router] Initial navigation failed:', error);

      // Fallback to direct state update if navigation fails
      const normalizedPath = this.normalizePath(currentPath);
      const match = findBestMatch(
        normalizedPath,
        this.routePatterns,
        this.config
      );
      const queryParams = this.parseQueryParams(search);

      this.updateRouterState({
        path: normalizedPath,
        params: match?.params || {},
        query: queryParams,
        match,
        isNavigating: false,
        activeNavigation: null,
      });
    });
  }

  private setupHistoryListeners(): void {
    this.popstateListener = event => {
      const url = new URL(window.location.href);
      const pathname = this.normalizePath(url.pathname);
      const search = url.search;
      this.historyManager.unsettle();
      this.historyManager.recordPop();

      // Start a navigation sourced from POP; never push/replace during this flow
      this.navigate(pathname + search + url.hash, {
        state: event.state,
        source: 'pop',
      }).catch(err => console.warn('[Router] Popstate failed:', err));
    };

    window.addEventListener('popstate', this.popstateListener);
    this.historyManager.trackScroll();
  }

  /**
   * Set up HMR integration (thin layer pattern)
   * Delegates to HMRManager which handles Vite HMR subscription
   * Preserves router state and only re-mounts outlets
   */
  private setupHMR(): void {
    // Only enable in development with Vite HMR available
    if (
      typeof window !== 'undefined' &&
      (import.meta as { hot?: unknown }).hot
    ) {
      // Enable HMR manager singleton with callback to updateRoutes
      this.hmrCleanup = hmrManager.enable(async (newRoutes: RouteNode[]) => {
        await this.updateRoutes(newRoutes, { source: 'hmr' });
      });
    }
  }

  /**
   * Set up global link interceptor - delegates to LinkInterceptor class
   */
  private setupLinkInterceptor(): void {
    this.linkInterceptor.install(href => this.navigate(href), this.config);
  }

  private normalizePath(path: string): string {
    // Apply base path if configured
    let normalizedPath = path;
    if (this.config.basePath) {
      normalizedPath = normalizedPath.replace(
        new RegExp(`^${this.config.basePath}`),
        ''
      );
    }

    return normalizePath(normalizedPath, this.config.trailingSlash);
  }

  private parseQueryParams(search: string): QueryParams {
    return parseQueryParams(search);
  }

  private async updateRouterState(
    updates: Partial<RouterState>,
    entry?: CommittedEntry,
    onQueued?: () => void
  ): Promise<boolean> {
    if (!this.mountedElement || updates.match === undefined) {
      onQueued?.();
      this.routerState.set({ ...this.routerState(), ...updates });
      return true;
    }

    // A route reaches state only when its mount is past the point of no
    // return, so a mount that never lands leaves state on the page on screen.
    // The outgoing page stays subscribed until that point.
    const navId = this.pipeline.getActiveNavId();
    const { isNavigating, activeNavigation, ...route } = updates;
    const status: Partial<RouterState> = {};
    if (isNavigating !== undefined) status.isNavigating = isNavigating;
    if (activeNavigation !== undefined) {
      status.activeNavigation = activeNavigation;
    }
    const ownStatus = () =>
      this.pipeline.getActiveNavId() === navId ? status : {};
    let written = false;
    const write = () => {
      written = true;
      this.routerState.set({ ...this.routerState(), ...route, ...ownStatus() });
    };

    await this.mountCurrentRoute(
      'loaderData' in updates
        ? (updates.loaderData ?? null)
        : this.routerState().loaderData,
      write,
      entry,
      route,
      onQueued
    );
    const settledStatus = ownStatus();
    if (!written && Object.keys(settledStatus).length > 0) {
      this.routerState.set({ ...this.routerState(), ...settledStatus });
    }
    return written;
  }

  /**
   * Show route loading in outlet using atomic swap (no overlay, no blank)
   * Implements the core "replace" policy for forward navigations
   * NOTE: No View Transition here - loading UI should be plain swap to avoid
   * the spinner becoming the "transition target" and getting stuck
   */
  /**
   * Snapshot committed DOM for safety belt
   */
  private snapshotCommittedOutlet(): void {
    if (!this.mountedElement) return;
    const frag = document.createDocumentFragment();
    // Clone nodes to avoid moving them out
    this.mountedElement.childNodes.forEach(node => {
      frag.appendChild(node.cloneNode(true));
    });
    this.outletSnapshot = frag;
  }

  /**
   * Restore snapshot if outlet is empty (safety belt)
   */
  private restoreSnapshotIfEmpty(): void {
    if (!this.mountedElement) return;
    if (this.mountedElement.childNodes.length === 0 && this.outletSnapshot) {
      this.mountedElement.appendChild(this.outletSnapshot.cloneNode(true));
    }
  }

  /**
   * Mount the current route using the outlet manager
   */
  private async mountCurrentRoute(
    loaderData: ResourceState | null = this.routerState().loaderData,
    onLand?: () => void,
    entry?: CommittedEntry,
    target: Partial<RouterState> = this.routerState(),
    onQueued?: () => void
  ): Promise<boolean> {
    if (!this.mountedElement || !target.match) {
      return false;
    }

    try {
      const segmentChain = this.buildCurrentSegmentChain(
        target.path ?? this.routerState().path,
        target.params ?? this.routerState().params
      );
      if (!segmentChain) return false;

      const navId = this.pipeline.getActiveNavId();
      const onCommit = () => this.recordCommit(segmentChain);
      const success = await this.outletManager.mountSegments(
        segmentChain,
        navId,
        this.mountedElement,
        {
          loaderData,
          ...(onQueued && { onQueued }),
          beforeBuild: () => {
            if (entry) {
              this.historyManager.commitUrl(entry.href, entry.state, entry.seq);
            }
            this.features.getLoadingUI().forgetReplaced();
            onLand?.();
          },
          onCommit,
          onUnchanged: () => {
            if (
              !entry ||
              this.historyManager.commitUrl(entry.href, entry.state, entry.seq)
            ) {
              onLand?.();
            }
          },
        }
      );

      if (success) {
        this.handleMountSuccess(navId);
      } else {
        this.handleMountFailure(navId);
      }
      return success;
    } catch (error) {
      console.error('[Router] Mount error:', error);
      return false;
    }
  }

  /** The outlet a loading view for `match` replaces: inside its kept layouts. */
  private loadingOutletFor(match: RouteMatch): HTMLElement | null {
    if (!this.mountedElement) return null;
    const chain = buildSegmentChain(
      this.routes,
      match.path,
      match.params,
      this.previousSegmentChain
    );
    return this.outletManager.outletFor(chain, this.mountedElement);
  }

  /**
   * Build segment chain for the current route
   * @returns Segment chain or null if empty
   */
  private buildCurrentSegmentChain(
    path: string,
    params: RouteParams
  ): RouteSegmentChain[] | null {
    const segmentChain = buildSegmentChain(
      this.routes,
      path,
      params,
      this.previousSegmentChain
    );

    if (segmentChain.length === 0) {
      console.warn('[Router] Empty segment chain - no routes to mount');
      return null;
    }

    return segmentChain;
  }

  /**
   * Handle successful route mount
   * Updates state, snapshots DOM, and manages scroll/focus restoration
   */
  // Runs whenever a mount's DOM reaches the screen, including a mount a newer
  // navigation superseded: that route is what is on screen until it commits.
  private recordCommit(segmentChain: RouteSegmentChain[]): void {
    this.previousSegmentChain = segmentChain;
    this.snapshotCommittedOutlet();
  }

  private handleMountSuccess(navId: NavigationId): void {
    // Restore HMR scroll position if needed
    this.restoreHMRScrollIfNeeded();

    this.scheduleFocusManagement(navId);
  }

  /**
   * Restore HMR scroll position after successful mount
   * Uses HMRManager singleton to consume the scroll snapshot
   */
  private restoreHMRScrollIfNeeded(): void {
    const state = this.routerState();

    // Consume scroll snapshot from HMR manager
    const scrollSnapshot = hmrManager.consumeScrollSnapshot();

    if (!scrollSnapshot || scrollSnapshot.path !== state.path) {
      return;
    }

    const { x, y } = scrollSnapshot;

    // Wait two frames to ensure layout is stable
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.scrollTo(x, y);
      });
    });
  }

  /**
   * Schedule focus management after route mount
   */
  private scheduleFocusManagement(navId: NavigationId): void {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (this.pipeline.isStale(navId)) return;
        if (this.pipeline.keepsAnchorFocus(navId)) return;
        if (this.config.a11y === false) return;
        scrollFocusManager.manageFocus({ preventScroll: true });
      });
    });
  }

  /**
   * Handle failed route mount
   * Clears loading UI but keeps old view
   */
  private handleMountFailure(navId: NavigationId): void {
    // A superseded mount must not clear the loading view of the navigation
    // that superseded it.
    if (this.pipeline.getActiveNavId() !== navId) return;
    // Mount failed: do not clear DOM; remove overlays, keep old view
    this.features.clearLoadingUI();
    // Transaction is managed by NavigationPipeline
  }

  /**
   * Create navigation context for pipeline
   * @private
   */
  private createNavigationContext(): NavigationContext {
    return {
      // State access
      getCurrentPath: () => this.routerState().path,
      getCurrentMatch: () => this.routerState().match,

      // State mutation
      updateState: async (
        updates: Partial<RouterState>,
        entry?: CommittedEntry,
        onQueued?: () => void
      ) => await this.updateRouterState(updates, entry, onQueued),

      // Router configuration
      config: this.config,
      routes: this.routes,
      routePatterns: this.routePatterns,

      // Feature hooks (delegating to FeatureCoordinator)
      onLoadGuards: (pattern: string) =>
        this.features.loadGuards(pattern, this.routes),
      onExecuteGuards: (guards: GuardFunction[], context: GuardContext) =>
        this.features.executeGuards(guards, context),
      onExecuteLoaders: (
        pattern: string,
        context: LoaderContext,
        onData: (data: ResourceState) => void
      ) =>
        this.features.executeLoaders(
          pattern,
          {
            ...context,
            updateRouterState: (updates: RouterStateUpdates) => {
              if (updates.loaderData) onData(updates.loaderData);
            },
          },
          this.routes
        ),
      onShowLoadingUI: async (
        route: RouteNode | undefined,
        match: RouteMatch,
        navId: NavigationId,
        loadingPolicy: LoadingPolicy | PopstateLoadingPolicy
      ) => {
        await this.features.showLoadingUI(
          route,
          match,
          navId,
          this.loadingOutletFor(match),
          loadingPolicy,
          this.routes,
          () => this.pipeline.isActive(navId)
        );
      },
      onClearLoadingUI: () => this.features.clearLoadingUI(),
      onSaveScrollToHistory: () => this.saveScrollToHistory(),
      onRestoreSnapshotIfEmpty: () => this.restoreSnapshotIfEmpty(),

      // History management hooks
      onHistoryPush: (state: unknown, url: string) =>
        this.historyManager.push(state, url),
      onHistoryReplace: (state: unknown, url: string) =>
        this.historyManager.replace(state, url),
      onHistorySnapBack: () => this.historyManager.snapBack(),
      onHistoryCommit: (entry: CommittedEntry) =>
        this.historyManager.commitUrl(entry.href, entry.state, entry.seq),
      getHistorySeq: () => this.historyManager.entrySeq(),
      hasPendingHistoryEntry: () => this.historyManager.hasPendingEntry(),

      // Path utilities
      normalizePath: (path: string) => this.normalizePath(path),
      parseQueryParams: (search: string) => this.parseQueryParams(search),
      findMatch: (pathname: string) =>
        findBestMatch(pathname, this.routePatterns, this.config),
    };
  }
}

/** @codexApi {"parent":"pithy.router.core","name":"createRouter","stability":"stable","signature":"(routes: RouteNode[], config?: RouterConfig) => Router","description":"Create a router instance with HMR hot-singleton reuse"} */
/**
 * Create a new router instance with HMR hot-singleton pattern
 *
 * In development with HMR enabled, this function reuses the same router instance
 * across module updates, preserving router state and avoiding duplicate instances.
 *
 * @param routes - Route tree from virtual:pithy/routes.gen
 * @param config - Router configuration options
 * @returns Router instance (may be existing instance if HMR is active)
 */
export function createRouter(
  routes: RouteNode[],
  config?: RouterConfig
): Router {
  const HOT_KEY = '__pithy_router_singleton__';

  // Check for existing router instance in HMR data (hot-singleton pattern)
  const hot = (
    import.meta as {
      hot?: {
        data?: Record<string, unknown>;
        dispose: (cb: (data: Record<string, unknown>) => void) => void;
      };
    }
  ).hot;
  if (typeof hot !== 'undefined') {
    const existingRouter = hot.data?.[HOT_KEY] as Router | undefined;

    if (existingRouter) {
      // Reuse existing router instance across HMR updates
      return existingRouter;
    }

    // Create new router and persist it for future HMR updates
    const router = new Router(routes, config);

    // Persist router instance across HMR updates
    hot.dispose((data: Record<string, unknown>) => {
      data[HOT_KEY] = router;
    });

    return router;
  }

  // No HMR available, create normal instance
  return new Router(routes, config);
}
