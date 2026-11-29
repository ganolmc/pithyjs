/** @codex
{
  "id": "pithy.router.hmr",
  "title": "Hot Module Replacement Isolation Layer",
  "category": "runtime"
}
*/

import type { RouteNode, RouteMatch, NavigationOptions } from '../core/types';
import { navigablePatterns } from '../core/route-tree';

/**
 * HMR update callback function type
 * Receives new routes and should re-mount with same router state
 */
export type HMRUpdateCallback = (newRoutes: RouteNode[]) => Promise<void>;

/**
 * Scroll position snapshot for HMR restoration
 */
export interface ScrollSnapshot {
  x: number;
  y: number;
  path: string;
}

/** @codexApi {"parent":"pithy.router.hmr","name":"HMRManager","stability":"stable","signature":"class HMRManager"} */
/**
 * Thin HMR isolation layer
 *
 * This module provides a minimal integration point between Vite's HMR system
 * and the router. It subscribes to route module updates and triggers router
 * re-mounting while preserving state (path, params, scroll position).
 *
 * **Design Principles:**
 * - Thin layer: no business logic, just subscription and delegation
 * - Preserves router state during updates
 * - No full router re-creation, only outlet remounting
 * - Debounces rapid updates to prevent loops
 */
export class HMRManager {
  private updateCallback: HMRUpdateCallback | null = null;
  private pendingUpdate: number | undefined;
  private currentScrollSnapshot: ScrollSnapshot | null = null;

  /** @codexApi {"parent":"pithy.router.hmr","name":"enable","stability":"stable","signature":"(callback: HMRUpdateCallback) => () => void"} */
  /**
   * Enable HMR and subscribe to route module updates
   *
   * @param callback - Function to call when routes are updated (should re-mount outlets)
   * @returns Cleanup function to unsubscribe
   */
  enable(callback: HMRUpdateCallback): () => void {
    this.updateCallback = callback;

    // Only setup Vite HMR in browser with Vite
    if (
      typeof window !== 'undefined' &&
      (import.meta as { hot?: unknown }).hot
    ) {
      this.setupViteHMR();
    }

    // Return cleanup function
    return () => {
      this.updateCallback = null;
      if (this.pendingUpdate) {
        cancelAnimationFrame(this.pendingUpdate);
        this.pendingUpdate = undefined;
      }
    };
  }

  /** @codexApi {"parent":"pithy.router.hmr","name":"captureScrollSnapshot","stability":"stable","signature":"() => ScrollSnapshot | null"} */
  /**
   * Capture current scroll position before HMR update
   * This allows scroll restoration after route remounting
   */
  captureScrollSnapshot(): ScrollSnapshot | null {
    if (typeof window === 'undefined') return null;

    this.currentScrollSnapshot = {
      x: window.scrollX,
      y: window.scrollY,
      path:
        window.location.pathname +
        window.location.search +
        window.location.hash,
    };

    return this.currentScrollSnapshot;
  }

  /** @codexApi {"parent":"pithy.router.hmr","name":"consumeScrollSnapshot","stability":"stable","signature":"() => ScrollSnapshot | null"} */
  /**
   * Get and clear the captured scroll snapshot
   * Should be called after successful remount to restore scroll
   */
  consumeScrollSnapshot(): ScrollSnapshot | null {
    const snapshot = this.currentScrollSnapshot;
    this.currentScrollSnapshot = null;
    return snapshot;
  }

  /** @codexApi {"parent":"pithy.router.hmr","name":"handleRouteUpdate","stability":"stable","signature":"async handleRouteUpdate(newRoutes: RouteNode[], currentMatch: RouteMatch | null, navigate: (path: string, options?: NavigationOptions) => Promise<boolean>, clearLoadingUI: () => void): Promise<string[]>","description":"Handle route updates from HMR with state preservation"} */
  /**
   * Handle route updates from HMR
   * Updates route tree and navigates to refresh components
   *
   * @param newRoutes - New route tree from HMR
   * @param currentMatch - Current route match before update
   * @param navigate - Navigation function to trigger remount
   * @param clearLoadingUI - Function to clear loading UI
   * @returns Updated route patterns array
   */
  async handleRouteUpdate(
    newRoutes: RouteNode[],
    currentMatch: RouteMatch | null,
    navigate: (path: string, options?: NavigationOptions) => Promise<boolean>,
    clearLoadingUI: () => void
  ): Promise<string[]> {
    const currentPattern = currentMatch?.pattern;

    // Capture scroll position (will be restored after remount)
    this.captureScrollSnapshot();

    const routePatterns = navigablePatterns(newRoutes);

    // Check if current route still exists in new route tree
    const currentRouteStillExists = currentPattern
      ? routePatterns.includes(currentPattern)
      : false;

    if (!currentRouteStillExists && currentMatch) {
      // Clear any loading UI before HMR navigation
      clearLoadingUI();

      // Navigate to root (scroll will reset for new route)
      await navigate('/', { replace: true, source: 'hmr' });
    } else if (currentMatch) {
      // Current route still exists, re-navigate to refresh it with new code

      // Clear any loading UI before HMR navigation
      clearLoadingUI();

      const currentPath =
        window.location.pathname +
        window.location.search +
        window.location.hash;

      // Re-navigate to current path to load fresh components
      // Navigation is marked as "hmr" to skip scroll/focus management
      await navigate(currentPath, {
        replace: true,
        source: 'hmr',
      });
    }

    return routePatterns;
  }

  /**
   * Setup Vite HMR subscription
   * Listens for virtual route module updates and triggers callback
   */
  private setupViteHMR(): void {
    const hot = (
      import.meta as {
        hot?: {
          accept: (dep: string, cb: (mod: unknown) => void) => void;
        };
      }
    ).hot;
    if (!hot) return;

    // Accept updates to the virtual route manifest module
    hot.accept('virtual:pithy/routes.gen', (newModule: unknown) => {
      if (!newModule || !this.updateCallback) return;

      // Debounce rapid updates (prevents self-loops and multiple rapid changes)
      if (this.pendingUpdate) {
        cancelAnimationFrame(this.pendingUpdate);
      }

      this.pendingUpdate = requestAnimationFrame(async () => {
        this.pendingUpdate = undefined;

        try {
          // Extract new routes from module
          const mod = newModule as {
            routes?: RouteNode[];
            default?: RouteNode[];
          };
          const newRoutes = mod.routes || mod.default || [];

          // Trigger router re-mount via callback
          // Callback is responsible for preserving state
          await this.updateCallback!(newRoutes);
        } catch (error) {
          console.error('[HMR] Failed to update routes:', error);
        }
      });
    });
  }
}

/**
 * Global HMR manager instance
 * Singleton to ensure single subscription point
 */
export const hmrManager = new HMRManager();
