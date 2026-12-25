/** @codex
{
  "id": "pithy.router.features.coordinator",
  "title": "Feature Coordinator - Orchestrates Guards, Loaders, Loading UI, and UX Features",
  "category": "runtime"
}
*/

import {
  LOADER_FAILED,
  type RouteNode,
  type RouteMatch,
  type NavigationId,
  type RouterConfig,
  type CacheStrategy,
  type GuardContext as BaseGuardContext,
  type LoaderContext as BaseLoaderContext,
  type GuardExecutionResult,
  type ResourceState,
} from '../core/types';
import { LOADER_DEFAULTS } from '../core/constants';
import { findNavigableRoute } from '../core/route-tree';
import { GuardManager, type GuardFunction } from './guards';
import {
  executeRouteLoader,
  type LoaderFunction,
  type RouteCacheOptions,
} from './loaders';
import { LoadingUIManager } from './loading-ui-manager';
import {
  RouterError,
  RouterErrorCode,
  setRouteError,
  clearRouteError,
} from './errors';

// Re-export base types from core/types
export type GuardContext = BaseGuardContext;

/**
 * Router state updates type
 * Partial type to avoid circular dependency with RouterState from router.ts
 */
export interface RouterStateUpdates {
  loaderData?: ResourceState;
}

/**
 * Loader context for loader execution (extends base with router state update)
 */
export interface LoaderContext extends BaseLoaderContext {
  updateRouterState?: (updates: RouterStateUpdates) => void;
  /** No page is waiting for this run, so it must not touch route errors. */
  prefetch?: boolean;
}

/**
 * Feature Coordinator
 * Orchestrates guards, loaders, loading UI, scroll, focus, HMR, and history
 *
 * @codexApi {"parent":"pithy.router.features.coordinator","name":"FeatureCoordinator","stability":"stable","signature":"class FeatureCoordinator"}
 */
export class FeatureCoordinator {
  private guardManager: GuardManager;
  private loadingUI: LoadingUIManager;

  constructor(_config: RouterConfig) {
    this.guardManager = new GuardManager();
    this.loadingUI = new LoadingUIManager();
  }

  /**
   * Get the loading UI manager
   * Allows external access for router to set mounted element
   */
  getLoadingUI(): LoadingUIManager {
    return this.loadingUI;
  }

  /**
   * Load guards for a specific route pattern
   * Dynamically imports the route config and extracts guards
   *
   * @codexApi {"parent":"pithy.router.features.coordinator","name":"loadGuards","stability":"stable","signature":"async loadGuards(pattern: string, routes: RouteNode[]): Promise<GuardFunction[]>"}
   */
  async loadGuards(
    pattern: string,
    routes: RouteNode[]
  ): Promise<GuardFunction[]> {
    // Find the route node for this pattern
    const route = findNavigableRoute(routes, pattern);

    if (!route || !route.imports.config) {
      return []; // No config file, no guards
    }

    try {
      // Dynamically import the route config
      const configModule = await route.imports.config();

      // Extract guards from the config module
      if (
        configModule &&
        configModule.guards &&
        Array.isArray(configModule.guards)
      ) {
        return configModule.guards as GuardFunction[];
      }

      return [];
    } catch (error) {
      console.error(`[Router] Failed to load guards for ${pattern}:`, error);
      return [];
    }
  }

  /**
   * Execute guards for a route
   * Returns guard result with allowed status and optional redirect
   *
   * @codexApi {"parent":"pithy.router.features.coordinator","name":"executeGuards","stability":"stable","signature":"async executeGuards(guards: GuardFunction[], context: GuardContext): Promise<GuardExecutionResult>"}
   */
  async executeGuards(
    guards: GuardFunction[],
    context: GuardContext
  ): Promise<GuardExecutionResult> {
    return this.guardManager.executeGuards(guards, context);
  }

  /**
   * Execute loaders for a route with caching, error handling, and state updates
   * This is the COMPLETE implementation that handles everything
   *
   * @codexApi {"parent":"pithy.router.features.coordinator","name":"executeLoaders","stability":"stable","signature":"async executeLoaders(pattern: string, context: LoaderContext, routes: RouteNode[]): Promise<boolean>"}
   */
  async executeLoaders(
    pattern: string,
    context: LoaderContext,
    routes: RouteNode[]
  ): Promise<boolean> {
    const route = findNavigableRoute(routes, pattern);

    if (!route || !route.imports.loader) {
      return true; // No loader file = success (nothing to fail)
    }

    try {
      // Dynamically import the loader module
      const loaderModule = await route.imports.loader();

      // Extract loader function from the module
      const loaderExport = loaderModule.loader || loaderModule.default;

      if (typeof loaderExport !== 'function') {
        return true; // No valid loader = success (nothing to fail)
      }

      const loaderFunction = loaderExport as LoaderFunction;

      // Load route config to get cache options
      let cacheOptions: RouteCacheOptions = {
        strategy: 'swr' as CacheStrategy,
        ttl: LOADER_DEFAULTS.CACHE_TTL,
      };

      if (route.imports.config) {
        try {
          const configModule = await route.imports.config();

          const routeCache = configModule?.cache;

          if (routeCache && typeof routeCache === 'object') {
            const cache = routeCache as Partial<RouteCacheOptions>;

            // Merge route cache config with defaults
            cacheOptions = {
              strategy: cache.strategy || cacheOptions.strategy,
              ttl: cache.ttl || cacheOptions.ttl,
            };
          }
        } catch {
          // Use defaults if config loading fails
        }
      }

      // Cancelled during the imports: running now would abort the loader of
      // the navigation that replaced this one.
      if (context.signal.aborted) return false;

      // Execute the loader with caching
      const result = await executeRouteLoader(
        route.id,
        loaderFunction,
        {
          params: context.params,
          query: context.query,
          signal: context.signal,
          navId: context.navId,
        },
        { ...cacheOptions, prefetch: context.prefetch === true }
      );

      // Don't treat abort as error
      if (context.signal.aborted) {
        return false;
      }

      // Check for LOADER_FAILED sentinel
      if (result === LOADER_FAILED) {
        const err = new RouterError(
          'Loader failed',
          {
            navId: String(context.navId),
            routeId: route.id,
            parentRouteId: undefined,
            routePath: route.pattern,
            ts: Date.now(),
          },
          undefined,
          RouterErrorCode.LOADER_FAILED_SENTINEL
        );
        if (!context.prefetch) setRouteError(route.id, err);
        return false;
      }

      // Success: clear any previous error
      if (!context.prefetch) clearRouteError(route.id);

      // Update router state with the loaded data (if callback provided)
      if (context.updateRouterState) {
        context.updateRouterState({
          loaderData: {
            status: 'ready',
            data: result,
            navId: context.navId,
            loadedAt: Date.now(),
          },
        });
      }

      return true;
    } catch (cause) {
      // Don't treat abort as error
      if (context.signal.aborted) {
        return false;
      }

      console.error('[Router] Loader failed:', cause);

      // Create and set error
      const err =
        cause instanceof RouterError
          ? cause
          : new RouterError(
              (cause as Error)?.message ?? 'Loader failed',
              {
                navId: String(context.navId),
                routeId: route.id,
                parentRouteId: undefined,
                routePath: route.pattern,
                ts: Date.now(),
              },
              cause,
              RouterErrorCode.LOADER_EXECUTION_ERROR
            );

      if (!context.prefetch) setRouteError(route.id, err);
      return false;
    }
  }

  /**
   * Show loading UI based on policy and route configuration
   * Encapsulates the loading policy logic (replace vs overlay) and checks if route has loader
   *
   * @codexApi {"parent":"pithy.router.features.coordinator","name":"showLoadingUI","stability":"stable","signature":"async showLoadingUI(route: RouteNode | undefined, match: RouteMatch, navId: NavigationId, mountedElement: HTMLElement | null, loadingPolicy: string, routes: RouteNode[], isCurrent: () => boolean): Promise<void>"}
   */
  async showLoadingUI(
    route: RouteNode | undefined,
    match: RouteMatch,
    navId: NavigationId,
    mountedElement: HTMLElement | null,
    loadingPolicy: string,
    routes: RouteNode[],
    isCurrent: () => boolean
  ): Promise<void> {
    if (!mountedElement) return;

    const hasLoader = !!route?.imports.loader;

    if (hasLoader) {
      if (loadingPolicy === 'replace') {
        await this.loadingUI.showAtomic(
          match.pattern,
          navId,
          mountedElement,
          routes,
          isCurrent
        );
      } else if (loadingPolicy === 'overlay') {
        await this.loadingUI.showCustomOverlay(
          match.pattern,
          navId,
          mountedElement,
          routes,
          isCurrent
        );
      }
    }
  }

  /**
   * Clear all loading UI
   *
   * @codexApi {"parent":"pithy.router.features.coordinator","name":"clearLoadingUI","stability":"stable","signature":"clearLoadingUI(): void"}
   */
  clearLoadingUI(): void {
    this.loadingUI.clearAll();
  }
}
