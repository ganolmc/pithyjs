/** @codex
{
  "id": "pithy.router.prefetch",
  "title": "Enhanced Prefetch System with Intelligent Heuristics",
  "category": "runtime"
}
*/

import { PREFETCH_DEFAULTS } from '../../core/constants';
import { resolveUrl } from '../../core/resolve-url';
import {
  DEFAULT_VISIBILITY_MARGIN,
  observeVisibilityOnce,
} from '@pithyjs/shared';

interface PrefetchRouterRef {
  state?: () => { path?: string } | undefined;
  prefetchRoute?: (href: string, signal: AbortSignal) => Promise<unknown>;
  prefetchLoader?: (href: string, signal: AbortSignal) => Promise<unknown>;
  getRouteCacheTTL?: (href: string) => Promise<number | undefined>;
}

type PrefetchCleanupTarget = HTMLElement & { __prefetchCleanup?: () => void };

/** @codexApi {"parent":"pithy.router.prefetch","name":"PrefetchStrategy","stability":"stable","signature":"type PrefetchStrategy","description":"Strategy options controlling when routes are prefetched"} */
/**
 * Prefetch strategy options for intelligent resource loading
 * Controls when and how routes are prefetched before user navigation
 */
export type PrefetchStrategy = 'none' | 'hover' | 'visible' | 'intent';

/** @codexApi {"parent":"pithy.router.prefetch","name":"PREFETCH_STRATEGIES","stability":"stable","signature":"readonly PrefetchStrategy[]","description":"Runtime list of valid PrefetchStrategy values for enum validation"} */
export const PREFETCH_STRATEGIES: readonly PrefetchStrategy[] = [
  'none',
  'hover',
  'visible',
  'intent',
] as const;

/** @codexApi {"parent":"pithy.router.prefetch","name":"PrefetchConfig","stability":"stable","signature":"interface PrefetchConfig","description":"Fine-tune prefetch behavior with delays, thresholds, and caching"} */
/**
 * Prefetch configuration options
 * Fine-tune prefetch behavior with delays, thresholds, and caching settings
 */
export interface PrefetchConfig {
  /** Hover intent delay in milliseconds */
  hoverDelay?: number;
  /** Intersection observer margin for visible strategy */
  visibleMargin?: string;
  /** Cache TTL for prefetched resources */
  cacheTTL?: number;
  /** Pointer velocity threshold for intent detection */
  intentVelocityThreshold?: number;
  /** Pointer direction consistency required for intent */
  intentDirectionSamples?: number;
}

/** @codexApi {"parent":"pithy.router.prefetch","name":"PrefetchManager","stability":"stable","signature":"class PrefetchManager","description":"Intelligent resource prefetching with enhanced heuristics"} */
/**
 * Prefetch manager for intelligent resource prefetching
 * Implements enhanced prefetch policy & cache layer from architectural improvements
 */
export class PrefetchManager {
  private config: Required<PrefetchConfig>;
  private activeRequests = new Map<string, AbortController>();
  private hoverTimers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
  private intentTracking = new Map<HTMLElement, PointerTracker>();
  /** Track when each route was last prefetched with its TTL to avoid repeated prefetches */
  private prefetchedAt = new Map<string, { timestamp: number; ttl: number }>();
  private linkKeys = new WeakMap<HTMLElement, string>();

  constructor(config: PrefetchConfig = {}) {
    this.config = {
      hoverDelay: config.hoverDelay ?? PREFETCH_DEFAULTS.HOVER_DELAY,
      visibleMargin: config.visibleMargin ?? DEFAULT_VISIBILITY_MARGIN,
      cacheTTL: config.cacheTTL ?? PREFETCH_DEFAULTS.CACHE_TTL,
      intentVelocityThreshold:
        config.intentVelocityThreshold ??
        PREFETCH_DEFAULTS.INTENT_VELOCITY_THRESHOLD,
      intentDirectionSamples:
        config.intentDirectionSamples ??
        PREFETCH_DEFAULTS.INTENT_DIRECTION_SAMPLES,
    };
  }

  /** @codexApi {"parent":"pithy.router.prefetch","name":"registerLink","stability":"stable","signature":"(element: HTMLElement, strategy: PrefetchStrategy) => void","description":"Register a link element for prefetching with a given strategy"} */
  /**
   * Register a link for prefetching with specified strategy
   */
  public registerLink(element: HTMLElement, strategy: PrefetchStrategy): void {
    const href = element.getAttribute('href');
    if (!href || strategy === 'none') {
      return;
    }

    switch (strategy) {
      case 'hover':
        this.setupHoverPrefetch(element, href);
        break;
      case 'visible':
        this.setupVisiblePrefetch(element);
        break;
      case 'intent':
        this.setupIntentPrefetch(element, href);
        break;
    }
  }

  /** @codexApi {"parent":"pithy.router.prefetch","name":"unregisterLink","stability":"stable","signature":"(element: HTMLElement) => void","description":"Unregister a link and clean up its prefetch listeners"} */
  /**
   * Unregister a link from prefetching
   */
  public unregisterLink(element: HTMLElement): void {
    const key = this.linkKeys.get(element);
    if (key !== undefined) {
      this.abortPrefetch(key);
      this.linkKeys.delete(element);
    }

    // Clean up hover timer
    const timer = this.hoverTimers.get(element);
    if (timer) {
      clearTimeout(timer);
      this.hoverTimers.delete(element);
    }

    // Clean up intent tracking
    this.intentTracking.delete(element);

    // Call element-specific cleanup (removes event listeners and visibility observer)
    const target = element as PrefetchCleanupTarget;
    const cleanup = target.__prefetchCleanup;
    if (cleanup) {
      cleanup();
      delete target.__prefetchCleanup;
    }
  }

  /**
   * Setup hover-based prefetching with intent delay
   */
  private setupHoverPrefetch(element: HTMLElement, href: string): void {
    const handleMouseEnter = () => {
      const timer = setTimeout(() => {
        this.prefetchLink(element, href, 'hover');
        this.hoverTimers.delete(element);
      }, this.config.hoverDelay);

      this.hoverTimers.set(element, timer);
    };

    const handleMouseLeave = () => {
      // Only clear the hover timer, but DON'T cancel in-flight prefetch requests
      // This is important because mouseleave fires before click, so canceling
      // would abort requests that navigation needs
      const timer = this.hoverTimers.get(element);
      if (timer) {
        clearTimeout(timer);
        this.hoverTimers.delete(element);
      }
    };

    element.addEventListener('mouseenter', handleMouseEnter);
    element.addEventListener('mouseleave', handleMouseLeave);

    // Store cleanup functions
    (element as PrefetchCleanupTarget).__prefetchCleanup = () => {
      element.removeEventListener('mouseenter', handleMouseEnter);
      element.removeEventListener('mouseleave', handleMouseLeave);
    };
  }

  /**
   * Setup visibility-based prefetching using shared observer pool from @pithyjs/shared
   */
  private setupVisiblePrefetch(element: HTMLElement): void {
    const href = element.getAttribute('href');
    if (!href) return;

    // Use shared IntersectionObserver pool
    const cleanup = observeVisibilityOnce(
      element,
      () => this.prefetchLink(element, href, 'visible'),
      { rootMargin: this.config.visibleMargin }
    );

    // Store cleanup for unregisterLink
    (element as PrefetchCleanupTarget).__prefetchCleanup = cleanup;
  }

  /**
   * Setup intent-based prefetching with pointer tracking
   */
  private setupIntentPrefetch(element: HTMLElement, href: string): void {
    const tracker = new PointerTracker(
      this.config.intentVelocityThreshold,
      this.config.intentDirectionSamples
    );

    // Define proximity threshold (distance from link to start tracking)
    const proximityThreshold = 200; // pixels

    const handleMouseMove = (event: MouseEvent) => {
      const rect = element.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;

      // Calculate distance from cursor to link center
      const distanceToLink = Math.sqrt(
        Math.pow(event.clientX - centerX, 2) +
          Math.pow(event.clientY - centerY, 2)
      );

      // Only track intent if cursor is within proximity threshold
      if (distanceToLink > proximityThreshold) {
        return; // Too far away, ignore
      }

      const isMovingToward = tracker.update(
        event.clientX,
        event.clientY,
        centerX,
        centerY
      );

      if (isMovingToward) {
        this.prefetchLink(element, href, 'intent');

        // Remove listener after successful prefetch to avoid repeated triggers
        document.removeEventListener('mousemove', handleMouseMove);
      }
    };

    // Listen on document for global mouse movement
    document.addEventListener('mousemove', handleMouseMove);
    this.intentTracking.set(element, tracker);

    // Store cleanup function
    (element as PrefetchCleanupTarget).__prefetchCleanup = () => {
      document.removeEventListener('mousemove', handleMouseMove);
    };
  }

  /** @codexApi {"parent":"pithy.router.prefetch","name":"prefetchRoute","stability":"stable","signature":"(href: string, strategy: PrefetchStrategy) => Promise<void>","description":"Prefetch a route with priority handling and deduplication"} */
  /**
   * Prefetch a route with priority handling
   */
  public async prefetchRoute(
    href: string,
    strategy: PrefetchStrategy
  ): Promise<void> {
    const key = prefetchKey(href);
    if (key === null) return;
    return this.startPrefetch(key, strategy);
  }

  // `href` is already a key: resolving it again against a cross-origin
  // `<base>` would turn this app's path into another site's URL.
  private async startPrefetch(
    href: string,
    _strategy: PrefetchStrategy
  ): Promise<void> {
    // Don't prefetch if already in progress
    if (this.activeRequests.has(href)) {
      return;
    }

    // Don't prefetch if we're already on this route
    const router = (globalThis as { router?: PrefetchRouterRef }).router;
    if (router) {
      const currentPath = router.state?.()?.path || window.location.pathname;
      const targetPath = new URL(href, window.location.origin).pathname;
      if (currentPath === targetPath) {
        return;
      }
    }

    // Don't prefetch if we've recently prefetched this route (within its cache TTL)
    const lastPrefetch = this.prefetchedAt.get(href);
    if (
      lastPrefetch &&
      Date.now() - lastPrefetch.timestamp < lastPrefetch.ttl
    ) {
      return;
    }

    try {
      const controller = new AbortController();
      this.activeRequests.set(href, controller);

      // Prefetch module code and loader data in parallel for faster loading
      await Promise.all([
        this.prefetchModuleCode(href, controller.signal),
        this.prefetchLoaderData(href, controller.signal),
      ]);

      // Record successful prefetch time with route-specific TTL
      if (!controller.signal.aborted) {
        // Get route's cache TTL if available, otherwise use default
        let ttl = this.config.cacheTTL;
        const router = (globalThis as { router?: PrefetchRouterRef }).router;
        if (router?.getRouteCacheTTL) {
          const routeTTL = await router.getRouteCacheTTL(href);
          if (routeTTL !== undefined) {
            ttl = routeTTL;
          }
        }

        this.prefetchedAt.set(href, { timestamp: Date.now(), ttl });
      }
    } catch (error) {
      if (error instanceof Error && error.name !== 'AbortError') {
        console.warn('[Router] Prefetch failed:', error);
      }
    } finally {
      this.activeRequests.delete(href);
    }
  }

  // The key is taken when the prefetch starts: the page, and so what a
  // relative href names, may have changed by the time the link goes away.
  private prefetchLink(
    element: HTMLElement,
    href: string,
    strategy: PrefetchStrategy
  ): Promise<void> {
    const key = prefetchKey(href);
    if (key === null) return Promise.resolve();
    this.linkKeys.set(element, key);
    return this.startPrefetch(key, strategy);
  }

  /** @codexApi {"parent":"pithy.router.prefetch","name":"cancelPrefetch","stability":"stable","signature":"(href: string) => void","description":"Cancel an in-flight prefetch for a specific route"} */
  /**
   * Cancel prefetch for a specific route
   */
  public cancelPrefetch(href: string): void {
    const key = prefetchKey(href);
    if (key !== null) this.abortPrefetch(key);
  }

  private abortPrefetch(key: string): void {
    const controller = this.activeRequests.get(key);
    if (controller) {
      controller.abort();
      this.activeRequests.delete(key);
    }
  }

  /**
   * Prefetch module code (dynamic imports)
   */
  private async prefetchModuleCode(
    href: string,
    signal: AbortSignal
  ): Promise<void> {
    if (signal.aborted) return;

    // Get the global router instance to access route manifest
    const router = (globalThis as { router?: PrefetchRouterRef }).router;
    if (!router || !router.prefetchRoute) {
      return; // No router or prefetch method available
    }

    try {
      await router.prefetchRoute(href, signal);
    } catch {
      // Silently fail - not critical
    }
  }

  /**
   * Prefetch loader data
   */
  private async prefetchLoaderData(
    href: string,
    signal: AbortSignal
  ): Promise<void> {
    if (signal.aborted) return;

    // Get the global router instance to access loader system
    const router = (globalThis as { router?: PrefetchRouterRef }).router;
    if (!router || !router.prefetchLoader) {
      return; // No router or prefetch loader method available
    }

    try {
      await router.prefetchLoader(href, signal);
    } catch {
      // Silently fail - not critical
    }
  }

  /** @codexApi {"parent":"pithy.router.prefetch","name":"dispose","stability":"stable","signature":"() => void","description":"Clean up all prefetch resources, requests, and timers"} */
  /**
   * Cleanup all prefetch resources
   */
  public dispose(): void {
    // Cancel all active requests
    for (const controller of this.activeRequests.values()) {
      controller.abort();
    }
    this.activeRequests.clear();

    // Clear all timers
    for (const timer of this.hoverTimers.values()) {
      clearTimeout(timer);
    }
    this.hoverTimers.clear();

    // Clear intent tracking
    this.intentTracking.clear();

    // Clear prefetch timestamps
    this.prefetchedAt.clear();

    // Note: Visibility observers are cleaned up via __prefetchCleanup when elements are unregistered
    // The shared observer pool in @pithyjs/core handles its own lifecycle
  }
}

/**
 * Pointer tracker for intent-based prefetching
 */
class PointerTracker {
  private positions: Array<{ x: number; y: number; time: number }> = [];
  private velocityThreshold: number;
  private sampleCount: number;

  constructor(velocityThreshold: number, sampleCount: number) {
    this.velocityThreshold = velocityThreshold;
    this.sampleCount = sampleCount;
  }

  /**
   * Update pointer position and check if moving toward target
   */
  public update(
    x: number,
    y: number,
    targetX: number,
    targetY: number
  ): boolean {
    const now = Date.now();

    // Add current position
    this.positions.push({ x, y, time: now });

    // Keep only recent samples
    if (this.positions.length > this.sampleCount) {
      this.positions.shift();
    }

    // Need at least 2 positions to calculate velocity
    if (this.positions.length < 2) {
      return false;
    }

    // Calculate velocity and direction
    const recent = this.positions[this.positions.length - 1];
    const previous = this.positions[this.positions.length - 2];

    if (!recent || !previous) return false;

    const deltaTime = recent.time - previous.time;
    if (deltaTime === 0) return false;

    const deltaX = recent.x - previous.x;
    const deltaY = recent.y - previous.y;
    const velocity =
      (Math.sqrt(deltaX * deltaX + deltaY * deltaY) / deltaTime) * 1000; // px/second

    // Check if velocity meets threshold
    if (velocity < this.velocityThreshold) {
      return false;
    }

    // Check if moving toward target
    const toTargetX = targetX - recent.x;
    const toTargetY = targetY - recent.y;
    const dotProduct = deltaX * toTargetX + deltaY * toTargetY;

    return dotProduct > 0; // Moving toward target
  }
}

/**
 * Global prefetch manager instance (lazy-initialized to avoid TDZ issues
 * with cross-chunk constants during bundled module evaluation).
 */
let globalPrefetchManager: PrefetchManager | null = null;

/** @codexApi {"parent":"pithy.router.prefetch","name":"getPrefetchManager","stability":"stable","signature":"() => PrefetchManager","description":"Get the lazy-initialized global prefetch manager"} */
/**
 * Get the global prefetch manager
 */
export function getPrefetchManager(): PrefetchManager {
  if (!globalPrefetchManager) {
    globalPrefetchManager = new PrefetchManager();
  }
  return globalPrefetchManager;
}

// The same href names another route on another page, so entries are keyed by
// what it resolves to here. Null for an href that is not a route of this app.
function prefetchKey(href: string): string | null {
  let url: URL;
  try {
    url = resolveUrl(href);
  } catch {
    return null;
  }
  return url.origin === window.location.origin
    ? url.pathname + url.search
    : null;
}
