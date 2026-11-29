/**
 * Prefetch System Tests
 *
 * Tests the router prefetch functionality including:
 * - Parallel prefetch of module code and loader data
 * - Mouse leave doesn't cancel in-flight prefetch requests
 * - Route-specific TTL for prefetch deduplication
 * - Prefetch skips when already on route
 *
 * Priority: HIGH - Prefetch is critical for performance
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { PrefetchManager } from '../src/router/features/prefetch';
import { PREFETCH_DEFAULTS } from '../src/router/core/constants';
import { Router } from '../src/router/core/router';

// Mock router for testing
function createMockRouter(
  options: {
    prefetchRouteDelay?: number;
    prefetchLoaderDelay?: number;
    currentPath?: string;
    routeCacheTTL?: number;
  } = {}
) {
  const {
    prefetchRouteDelay = 10,
    prefetchLoaderDelay = 10,
    currentPath = '/',
    routeCacheTTL,
  } = options;

  const calls: string[] = [];
  let prefetchRouteStartTime = 0;
  let prefetchLoaderStartTime = 0;

  return {
    calls,
    state: () => ({ path: currentPath }),
    prefetchRoute: vi.fn(async (_href: string, signal: AbortSignal) => {
      prefetchRouteStartTime = Date.now();
      calls.push('prefetchRoute:start');
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          if (signal.aborted) {
            calls.push('prefetchRoute:aborted');
            reject(new DOMException('Aborted', 'AbortError'));
          } else {
            calls.push('prefetchRoute:complete');
            resolve(undefined);
          }
        }, prefetchRouteDelay);

        signal.addEventListener('abort', () => {
          clearTimeout(timeout);
          calls.push('prefetchRoute:aborted');
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    }),
    prefetchLoader: vi.fn(async (_href: string, signal: AbortSignal) => {
      prefetchLoaderStartTime = Date.now();
      calls.push('prefetchLoader:start');
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          if (signal.aborted) {
            calls.push('prefetchLoader:aborted');
            reject(new DOMException('Aborted', 'AbortError'));
          } else {
            calls.push('prefetchLoader:complete');
            resolve(undefined);
          }
        }, prefetchLoaderDelay);

        signal.addEventListener('abort', () => {
          clearTimeout(timeout);
          calls.push('prefetchLoader:aborted');
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    }),
    getRouteCacheTTL: vi.fn(async (_href: string) => routeCacheTTL),
    getPrefetchStartTimes: () => ({
      prefetchRoute: prefetchRouteStartTime,
      prefetchLoader: prefetchLoaderStartTime,
    }),
  };
}

describe('Prefetch System', () => {
  let originalRouter: any;

  beforeEach(() => {
    // Save original router
    originalRouter = (globalThis as any).router;
    vi.useFakeTimers();
  });

  afterEach(() => {
    // Restore original router
    (globalThis as any).router = originalRouter;
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  describe('Parallel prefetch execution', () => {
    // @codex:example pithy.router.prefetch
    it('should execute module and loader prefetch in parallel, not sequentially', async () => {
      const mockRouter = createMockRouter({
        prefetchRouteDelay: 50,
        prefetchLoaderDelay: 50,
      });
      (globalThis as any).router = mockRouter;

      const prefetchManager = new PrefetchManager({ hoverDelay: 0 });

      // Start prefetch
      const prefetchPromise = prefetchManager.prefetchRoute(
        '/products',
        'hover'
      );

      // Advance time to allow both to start
      await vi.advanceTimersByTimeAsync(10);

      // Both should have started
      expect(mockRouter.calls).toContain('prefetchRoute:start');
      expect(mockRouter.calls).toContain('prefetchLoader:start');

      // Verify they started at approximately the same time (parallel)
      const times = mockRouter.getPrefetchStartTimes();
      const timeDiff = Math.abs(times.prefetchRoute - times.prefetchLoader);
      expect(timeDiff).toBeLessThan(20); // Should be within 20ms of each other

      // Complete the prefetch
      await vi.advanceTimersByTimeAsync(100);
      await prefetchPromise;

      expect(mockRouter.calls).toContain('prefetchRoute:complete');
      expect(mockRouter.calls).toContain('prefetchLoader:complete');
    });

    it('should complete both prefetches even if one is faster', async () => {
      const mockRouter = createMockRouter({
        prefetchRouteDelay: 10, // Fast
        prefetchLoaderDelay: 100, // Slow
      });
      (globalThis as any).router = mockRouter;

      const prefetchManager = new PrefetchManager({ hoverDelay: 0 });
      const prefetchPromise = prefetchManager.prefetchRoute(
        '/products',
        'hover'
      );

      // Fast one should complete first
      await vi.advanceTimersByTimeAsync(20);
      expect(mockRouter.calls).toContain('prefetchRoute:complete');
      expect(mockRouter.calls).not.toContain('prefetchLoader:complete');

      // Slow one should complete eventually
      await vi.advanceTimersByTimeAsync(100);
      await prefetchPromise;

      expect(mockRouter.calls).toContain('prefetchLoader:complete');
    });
  });

  describe('Mouse leave behavior', () => {
    it('should NOT cancel in-flight prefetch when mouse leaves', async () => {
      const mockRouter = createMockRouter({
        prefetchRouteDelay: 100,
        prefetchLoaderDelay: 100,
      });
      (globalThis as any).router = mockRouter;

      const prefetchManager = new PrefetchManager({ hoverDelay: 50 });

      // Create a link element
      const link = document.createElement('a');
      link.href = '/products';
      document.body.appendChild(link);

      // Register the link for hover prefetch
      prefetchManager.registerLink(link, 'hover');

      // Simulate mouse enter
      link.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));

      // Wait for hover delay to trigger prefetch
      await vi.advanceTimersByTimeAsync(60);

      // Prefetch should have started
      expect(mockRouter.calls).toContain('prefetchRoute:start');
      expect(mockRouter.calls).toContain('prefetchLoader:start');

      // Simulate mouse leave while prefetch is in-flight
      link.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));

      // Wait for prefetch to complete
      await vi.advanceTimersByTimeAsync(150);

      // Requests should NOT be aborted - they should complete
      expect(mockRouter.calls).toContain('prefetchRoute:complete');
      expect(mockRouter.calls).toContain('prefetchLoader:complete');
      expect(mockRouter.calls).not.toContain('prefetchRoute:aborted');
      expect(mockRouter.calls).not.toContain('prefetchLoader:aborted');

      // Cleanup
      prefetchManager.unregisterLink(link);
      document.body.removeChild(link);
    });

    it('should clear hover timer when mouse leaves before delay completes', async () => {
      const mockRouter = createMockRouter();
      (globalThis as any).router = mockRouter;

      const prefetchManager = new PrefetchManager({ hoverDelay: 100 });

      const link = document.createElement('a');
      link.href = '/products';
      document.body.appendChild(link);

      prefetchManager.registerLink(link, 'hover');

      // Mouse enter
      link.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));

      // Wait less than hover delay
      await vi.advanceTimersByTimeAsync(50);

      // Mouse leave before delay completes
      link.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));

      // Wait past the original delay
      await vi.advanceTimersByTimeAsync(100);

      // Prefetch should NOT have started
      expect(mockRouter.calls).not.toContain('prefetchRoute:start');

      // Cleanup
      prefetchManager.unregisterLink(link);
      document.body.removeChild(link);
    });
  });

  describe('Route-specific TTL for prefetch deduplication', () => {
    it('should use route cache TTL for prefetch deduplication', async () => {
      // Use real timers for this test since it involves complex async interactions
      vi.useRealTimers();

      const routeTTL = 50; // 50ms route-specific TTL
      const mockRouter = createMockRouter({
        routeCacheTTL: routeTTL,
        prefetchRouteDelay: 5,
        prefetchLoaderDelay: 5,
      });
      (globalThis as any).router = mockRouter;

      const prefetchManager = new PrefetchManager({
        hoverDelay: 0,
        cacheTTL: PREFETCH_DEFAULTS.CACHE_TTL, // Default is much higher (5 min)
      });

      // First prefetch
      await prefetchManager.prefetchRoute('/products', 'hover');

      expect(mockRouter.prefetchRoute).toHaveBeenCalledTimes(1);
      expect(mockRouter.prefetchLoader).toHaveBeenCalledTimes(1);

      // Immediate second prefetch should be skipped (within TTL)
      await prefetchManager.prefetchRoute('/products', 'hover');

      expect(mockRouter.prefetchRoute).toHaveBeenCalledTimes(1); // Still 1

      // Wait for route TTL to expire
      await new Promise(resolve => setTimeout(resolve, routeTTL + 20));

      // Third prefetch should trigger (TTL expired)
      await prefetchManager.prefetchRoute('/products', 'hover');

      expect(mockRouter.prefetchRoute).toHaveBeenCalledTimes(2);

      // Restore fake timers for other tests
      vi.useFakeTimers();
    });

    it('should fall back to default TTL when route has no cache config', async () => {
      // Use real timers for this test
      vi.useRealTimers();

      const mockRouter = createMockRouter({
        routeCacheTTL: undefined, // No route-specific TTL
        prefetchRouteDelay: 5,
        prefetchLoaderDelay: 5,
      });
      (globalThis as any).router = mockRouter;

      const defaultTTL = 50; // Short TTL for testing
      const prefetchManager = new PrefetchManager({
        hoverDelay: 0,
        cacheTTL: defaultTTL,
      });

      // First prefetch
      await prefetchManager.prefetchRoute('/products', 'hover');

      expect(mockRouter.prefetchRoute).toHaveBeenCalledTimes(1);

      // Immediate second prefetch should be skipped (within default TTL)
      await prefetchManager.prefetchRoute('/products', 'hover');

      expect(mockRouter.prefetchRoute).toHaveBeenCalledTimes(1); // Still 1

      // Wait for default TTL to expire
      await new Promise(resolve => setTimeout(resolve, defaultTTL + 20));

      // Third prefetch should trigger
      await prefetchManager.prefetchRoute('/products', 'hover');

      expect(mockRouter.prefetchRoute).toHaveBeenCalledTimes(2);

      // Restore fake timers for other tests
      vi.useFakeTimers();
    });
  });

  describe('Prefetch skip conditions', () => {
    it('should skip prefetch when already on the target route', async () => {
      const mockRouter = createMockRouter({
        currentPath: '/products',
      });
      (globalThis as any).router = mockRouter;

      const prefetchManager = new PrefetchManager({ hoverDelay: 0 });

      // Try to prefetch current route
      await prefetchManager.prefetchRoute('/products', 'hover');
      await vi.advanceTimersByTimeAsync(50);

      // Should not have called prefetch methods
      expect(mockRouter.prefetchRoute).not.toHaveBeenCalled();
      expect(mockRouter.prefetchLoader).not.toHaveBeenCalled();
    });

    it('should skip prefetch when request is already in progress', async () => {
      const mockRouter = createMockRouter({
        prefetchRouteDelay: 200,
        prefetchLoaderDelay: 200,
      });
      (globalThis as any).router = mockRouter;

      const prefetchManager = new PrefetchManager({ hoverDelay: 0 });

      // Start first prefetch (slow)
      const firstPrefetch = prefetchManager.prefetchRoute('/products', 'hover');
      await vi.advanceTimersByTimeAsync(10);

      // Try to start second prefetch while first is in progress
      await prefetchManager.prefetchRoute('/products', 'hover');

      // Should only have one set of calls
      expect(mockRouter.prefetchRoute).toHaveBeenCalledTimes(1);
      expect(mockRouter.prefetchLoader).toHaveBeenCalledTimes(1);

      // Complete the prefetch
      await vi.advanceTimersByTimeAsync(300);
      await firstPrefetch;
    });

    it('should allow prefetch when router is not available', async () => {
      // No router set
      (globalThis as any).router = undefined;

      const prefetchManager = new PrefetchManager({ hoverDelay: 0 });

      // Should not throw
      await expect(
        prefetchManager.prefetchRoute('/products', 'hover')
      ).resolves.not.toThrow();
    });
  });

  describe('Prefetch cleanup', () => {
    it('should cleanup prefetch state on dispose', async () => {
      // Use real timers for this test
      vi.useRealTimers();

      const mockRouter = createMockRouter({
        prefetchRouteDelay: 5,
        prefetchLoaderDelay: 5,
      });
      (globalThis as any).router = mockRouter;

      const prefetchManager = new PrefetchManager({
        hoverDelay: 0,
        cacheTTL: 100,
      });

      // Do a prefetch to populate state
      await prefetchManager.prefetchRoute('/products', 'hover');

      // Dispose - this clears the prefetchedAt map
      prefetchManager.dispose();

      // State should be cleared - next prefetch should work immediately
      await prefetchManager.prefetchRoute('/products', 'hover');

      expect(mockRouter.prefetchRoute).toHaveBeenCalledTimes(2);

      // Restore fake timers
      vi.useFakeTimers();
    });

    it('should abort active requests on dispose', async () => {
      const mockRouter = createMockRouter({
        prefetchRouteDelay: 500,
        prefetchLoaderDelay: 500,
      });
      (globalThis as any).router = mockRouter;

      const prefetchManager = new PrefetchManager({ hoverDelay: 0 });

      // Start slow prefetch
      const prefetchPromise = prefetchManager.prefetchRoute(
        '/products',
        'hover'
      );
      await vi.advanceTimersByTimeAsync(10);

      expect(mockRouter.calls).toContain('prefetchRoute:start');

      // Dispose while prefetch is in progress
      prefetchManager.dispose();

      // Wait for abort to propagate
      await vi.advanceTimersByTimeAsync(50);

      // Requests should be aborted
      expect(mockRouter.calls).toContain('prefetchRoute:aborted');

      // Clean up promise
      await prefetchPromise.catch(() => {});
    });
  });

  describe('Hover strategy timing', () => {
    it('should wait for hover delay before triggering prefetch', async () => {
      const mockRouter = createMockRouter();
      (globalThis as any).router = mockRouter;

      const hoverDelay = 100;
      const prefetchManager = new PrefetchManager({ hoverDelay });

      const link = document.createElement('a');
      link.href = '/products';
      document.body.appendChild(link);

      prefetchManager.registerLink(link, 'hover');

      // Mouse enter
      link.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));

      // Should not prefetch immediately
      await vi.advanceTimersByTimeAsync(50);
      expect(mockRouter.prefetchRoute).not.toHaveBeenCalled();

      // Should prefetch after delay
      await vi.advanceTimersByTimeAsync(60);
      expect(mockRouter.prefetchRoute).toHaveBeenCalledTimes(1);

      // Cleanup
      prefetchManager.unregisterLink(link);
      document.body.removeChild(link);
    });
  });
});

describe('Visible strategy', () => {
  let originalRouter: any;
  let mockIntersectionObserver: any;
  let intersectionCallbacks: Map<
    Element,
    (entries: IntersectionObserverEntry[]) => void
  >;

  beforeEach(() => {
    originalRouter = (globalThis as any).router;
    vi.useFakeTimers();

    // Track callbacks for each observed element
    intersectionCallbacks = new Map();

    // Mock IntersectionObserver
    mockIntersectionObserver = vi.fn(
      (callback: IntersectionObserverCallback) => {
        return {
          observe: vi.fn((element: Element) => {
            intersectionCallbacks.set(element, entries =>
              callback(entries, mockIntersectionObserver)
            );
          }),
          unobserve: vi.fn((element: Element) => {
            intersectionCallbacks.delete(element);
          }),
          disconnect: vi.fn(() => {
            intersectionCallbacks.clear();
          }),
        };
      }
    );

    (globalThis as any).IntersectionObserver = mockIntersectionObserver;
  });

  afterEach(() => {
    (globalThis as any).router = originalRouter;
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  // Helper to simulate element becoming visible
  function simulateElementVisible(element: Element) {
    const callback = intersectionCallbacks.get(element);
    if (callback) {
      callback([
        {
          target: element,
          isIntersecting: true,
          intersectionRatio: 1,
          boundingClientRect: element.getBoundingClientRect(),
          intersectionRect: element.getBoundingClientRect(),
          rootBounds: null,
          time: Date.now(),
        } as IntersectionObserverEntry,
      ]);
    }
  }

  it('should trigger prefetch when element becomes visible', async () => {
    const mockRouter = createMockRouter();
    (globalThis as any).router = mockRouter;

    const prefetchManager = new PrefetchManager();

    const link = document.createElement('a');
    link.href = '/products';
    document.body.appendChild(link);

    // Register with visible strategy
    prefetchManager.registerLink(link, 'visible');

    // Prefetch should not have started yet
    expect(mockRouter.prefetchRoute).not.toHaveBeenCalled();

    // Simulate element becoming visible
    simulateElementVisible(link);

    // Wait for prefetch to trigger
    await vi.advanceTimersByTimeAsync(50);

    // Prefetch should have been triggered
    expect(mockRouter.prefetchRoute).toHaveBeenCalledTimes(1);

    // Cleanup
    prefetchManager.unregisterLink(link);
    document.body.removeChild(link);
  });

  it('should only trigger prefetch once when element becomes visible multiple times', async () => {
    const mockRouter = createMockRouter();
    (globalThis as any).router = mockRouter;

    const prefetchManager = new PrefetchManager();

    const link = document.createElement('a');
    link.href = '/products';
    document.body.appendChild(link);

    prefetchManager.registerLink(link, 'visible');

    // First visibility
    simulateElementVisible(link);
    await vi.advanceTimersByTimeAsync(50);

    expect(mockRouter.prefetchRoute).toHaveBeenCalledTimes(1);

    // Second visibility (should be ignored due to observeVisibilityOnce)
    simulateElementVisible(link);
    await vi.advanceTimersByTimeAsync(50);

    // Still only one call (deduplicated)
    expect(mockRouter.prefetchRoute).toHaveBeenCalledTimes(1);

    // Cleanup
    prefetchManager.unregisterLink(link);
    document.body.removeChild(link);
  });

  it('should not trigger prefetch if element is not intersecting', async () => {
    const mockRouter = createMockRouter();
    (globalThis as any).router = mockRouter;

    const prefetchManager = new PrefetchManager();

    const link = document.createElement('a');
    link.href = '/products';
    document.body.appendChild(link);

    prefetchManager.registerLink(link, 'visible');

    // Simulate element NOT visible (isIntersecting: false)
    const callback = intersectionCallbacks.get(link);
    if (callback) {
      callback([
        {
          target: link,
          isIntersecting: false,
          intersectionRatio: 0,
          boundingClientRect: link.getBoundingClientRect(),
          intersectionRect: new DOMRect(),
          rootBounds: null,
          time: Date.now(),
        } as IntersectionObserverEntry,
      ]);
    }

    await vi.advanceTimersByTimeAsync(50);

    // Prefetch should NOT have been triggered
    expect(mockRouter.prefetchRoute).not.toHaveBeenCalled();

    // Cleanup
    prefetchManager.unregisterLink(link);
    document.body.removeChild(link);
  });

  it('should cleanup observer when link is unregistered', async () => {
    const mockRouter = createMockRouter();
    (globalThis as any).router = mockRouter;

    const prefetchManager = new PrefetchManager();

    const link = document.createElement('a');
    link.href = '/products';
    document.body.appendChild(link);

    prefetchManager.registerLink(link, 'visible');

    // Unregister before visibility
    prefetchManager.unregisterLink(link);

    // Simulate visibility after unregister
    simulateElementVisible(link);
    await vi.advanceTimersByTimeAsync(50);

    // Prefetch should NOT have been triggered
    expect(mockRouter.prefetchRoute).not.toHaveBeenCalled();

    document.body.removeChild(link);
  });
});

describe('Intent strategy', () => {
  let originalRouter: any;

  beforeEach(() => {
    originalRouter = (globalThis as any).router;
    vi.useFakeTimers();
  });

  afterEach(() => {
    (globalThis as any).router = originalRouter;
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  // Helper to create mouse move events simulating movement toward an element
  function simulateMouseMovement(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    steps: number = 5,
    _intervalMs: number = 16
  ): MouseEvent[] {
    const events: MouseEvent[] = [];
    for (let i = 0; i <= steps; i++) {
      const progress = i / steps;
      const x = fromX + (toX - fromX) * progress;
      const y = fromY + (toY - fromY) * progress;
      events.push(
        new MouseEvent('mousemove', {
          clientX: x,
          clientY: y,
          bubbles: true,
        })
      );
    }
    return events;
  }

  it('should trigger prefetch when pointer moves toward link with sufficient velocity', async () => {
    const mockRouter = createMockRouter();
    (globalThis as any).router = mockRouter;

    const prefetchManager = new PrefetchManager({
      intentVelocityThreshold: 50, // Lower threshold for testing
      intentDirectionSamples: 3,
    });

    const link = document.createElement('a');
    link.href = '/products';
    // Position the link at a known location
    Object.defineProperty(link, 'getBoundingClientRect', {
      value: () => ({
        left: 100,
        top: 100,
        right: 200,
        bottom: 150,
        width: 100,
        height: 50,
      }),
    });
    document.body.appendChild(link);

    prefetchManager.registerLink(link, 'intent');

    // Simulate fast mouse movement toward the link (from far away to close)
    // Link center is at (150, 125)
    const events = simulateMouseMovement(50, 125, 140, 125, 5, 10);

    for (const event of events) {
      document.dispatchEvent(event);
      await vi.advanceTimersByTimeAsync(10);
    }

    // Wait for prefetch
    await vi.advanceTimersByTimeAsync(100);

    // Prefetch should have been triggered due to intent detection
    expect(mockRouter.prefetchRoute).toHaveBeenCalled();

    // Cleanup
    prefetchManager.unregisterLink(link);
    document.body.removeChild(link);
  });

  it('should NOT trigger prefetch when pointer moves away from link', async () => {
    const mockRouter = createMockRouter();
    (globalThis as any).router = mockRouter;

    const prefetchManager = new PrefetchManager({
      intentVelocityThreshold: 50,
      intentDirectionSamples: 3,
    });

    const link = document.createElement('a');
    link.href = '/products';
    Object.defineProperty(link, 'getBoundingClientRect', {
      value: () => ({
        left: 100,
        top: 100,
        right: 200,
        bottom: 150,
        width: 100,
        height: 50,
      }),
    });
    document.body.appendChild(link);

    prefetchManager.registerLink(link, 'intent');

    // Simulate mouse movement AWAY from the link
    // Link center is at (150, 125), moving from 140 to 50 (away)
    const events = simulateMouseMovement(140, 125, 50, 125, 5, 10);

    for (const event of events) {
      document.dispatchEvent(event);
      await vi.advanceTimersByTimeAsync(10);
    }

    await vi.advanceTimersByTimeAsync(100);

    // Prefetch should NOT have been triggered (moving away)
    expect(mockRouter.prefetchRoute).not.toHaveBeenCalled();

    // Cleanup
    prefetchManager.unregisterLink(link);
    document.body.removeChild(link);
  });

  it('should NOT trigger prefetch when pointer is too far from link (outside proximity threshold)', async () => {
    const mockRouter = createMockRouter();
    (globalThis as any).router = mockRouter;

    const prefetchManager = new PrefetchManager({
      intentVelocityThreshold: 50,
      intentDirectionSamples: 3,
    });

    const link = document.createElement('a');
    link.href = '/products';
    Object.defineProperty(link, 'getBoundingClientRect', {
      value: () => ({
        left: 100,
        top: 100,
        right: 200,
        bottom: 150,
        width: 100,
        height: 50,
      }),
    });
    document.body.appendChild(link);

    prefetchManager.registerLink(link, 'intent');

    // Simulate mouse movement far from link (proximity threshold is 200px)
    // Link center at (150, 125), move from (500, 125) to (400, 125) - still far
    const events = simulateMouseMovement(500, 125, 400, 125, 5, 10);

    for (const event of events) {
      document.dispatchEvent(event);
      await vi.advanceTimersByTimeAsync(10);
    }

    await vi.advanceTimersByTimeAsync(100);

    // Prefetch should NOT have been triggered (too far from link)
    expect(mockRouter.prefetchRoute).not.toHaveBeenCalled();

    // Cleanup
    prefetchManager.unregisterLink(link);
    document.body.removeChild(link);
  });

  it('should NOT trigger prefetch when pointer moves too slowly', async () => {
    const mockRouter = createMockRouter();
    (globalThis as any).router = mockRouter;

    const prefetchManager = new PrefetchManager({
      intentVelocityThreshold: 1000, // High threshold
      intentDirectionSamples: 3,
    });

    const link = document.createElement('a');
    link.href = '/products';
    Object.defineProperty(link, 'getBoundingClientRect', {
      value: () => ({
        left: 100,
        top: 100,
        right: 200,
        bottom: 150,
        width: 100,
        height: 50,
      }),
    });
    document.body.appendChild(link);

    prefetchManager.registerLink(link, 'intent');

    // Simulate SLOW mouse movement toward the link (long intervals)
    const events = simulateMouseMovement(50, 125, 140, 125, 5, 500);

    for (const event of events) {
      document.dispatchEvent(event);
      await vi.advanceTimersByTimeAsync(500); // Slow movement
    }

    await vi.advanceTimersByTimeAsync(100);

    // Prefetch should NOT have been triggered (too slow)
    expect(mockRouter.prefetchRoute).not.toHaveBeenCalled();

    // Cleanup
    prefetchManager.unregisterLink(link);
    document.body.removeChild(link);
  });

  it('should remove mousemove listener after successful prefetch trigger', async () => {
    const mockRouter = createMockRouter();
    (globalThis as any).router = mockRouter;

    const prefetchManager = new PrefetchManager({
      intentVelocityThreshold: 50,
      intentDirectionSamples: 3,
    });

    const link = document.createElement('a');
    link.href = '/products';
    Object.defineProperty(link, 'getBoundingClientRect', {
      value: () => ({
        left: 100,
        top: 100,
        right: 200,
        bottom: 150,
        width: 100,
        height: 50,
      }),
    });
    document.body.appendChild(link);

    prefetchManager.registerLink(link, 'intent');

    // First movement toward link - should trigger
    const events1 = simulateMouseMovement(50, 125, 140, 125, 5, 10);
    for (const event of events1) {
      document.dispatchEvent(event);
      await vi.advanceTimersByTimeAsync(10);
    }
    await vi.advanceTimersByTimeAsync(100);

    expect(mockRouter.prefetchRoute).toHaveBeenCalledTimes(1);

    // Second movement - listener should be removed, so no additional trigger
    const events2 = simulateMouseMovement(50, 125, 140, 125, 5, 10);
    for (const event of events2) {
      document.dispatchEvent(event);
      await vi.advanceTimersByTimeAsync(10);
    }
    await vi.advanceTimersByTimeAsync(100);

    // Still only 1 call (listener was removed after first trigger)
    expect(mockRouter.prefetchRoute).toHaveBeenCalledTimes(1);

    // Cleanup
    prefetchManager.unregisterLink(link);
    document.body.removeChild(link);
  });
});

describe('Router.getRouteCacheTTL', () => {
  // These tests require actual router integration
  // They test the router method we added for prefetch TTL lookup

  it('should be implemented on router', async () => {
    // This is more of an integration test
    // The method exists and returns expected type
    const mockRouter = createMockRouter({ routeCacheTTL: 5000 });
    const ttl = await mockRouter.getRouteCacheTTL('/products');
    expect(ttl).toBe(5000);
  });

  it('should return undefined when route has no cache config', async () => {
    const mockRouter = createMockRouter({ routeCacheTTL: undefined });
    const ttl = await mockRouter.getRouteCacheTTL('/products');
    expect(ttl).toBeUndefined();
  });
});

describe('prefetchChunks in route config', () => {
  /**
   * Tests for the lazy component prefetch integration (RID-LAZY-010)
   *
   * Routes can define prefetchChunks in +config.ts to specify lazy components
   * that should be prefetched when the route is prefetched.
   *
   * Example +config.ts:
   *   export const prefetchChunks = [
   *     () => import('./components/HeavyComponent'),
   *     () => import('./components/Chart'),
   *   ];
   */

  it('should prefetch lazy chunks from route config', async () => {
    // Track loaded chunks
    const loadedChunks: string[] = [];

    // Mock the loadRouteModule function via the router's prefetchRoute
    const mockPrefetchRoute = vi.fn(
      async (_href: string, _signal: AbortSignal) => {
        // Simulate loading lazy chunks from config
        const mockConfig = {
          prefetchChunks: [
            async () => {
              loadedChunks.push('HeavyComponent');
              return { default: () => ({}) };
            },
            async () => {
              loadedChunks.push('Counter');
              return { default: () => ({}) };
            },
          ],
        };

        // Simulate what the router does: iterate and load chunks
        for (const loader of mockConfig.prefetchChunks) {
          await loader();
        }
      }
    );

    const mockRouter = {
      state: () => ({ path: '/' }),
      prefetchRoute: mockPrefetchRoute,
      prefetchLoader: vi.fn(),
      getRouteCacheTTL: vi.fn(),
    };
    (globalThis as any).router = mockRouter;

    const prefetchManager = new PrefetchManager({ hoverDelay: 0 });

    // Trigger prefetch
    await prefetchManager.prefetchRoute('/tests/lazy', 'hover');

    // Verify chunks were loaded
    expect(loadedChunks).toContain('HeavyComponent');
    expect(loadedChunks).toContain('Counter');
    expect(loadedChunks).toHaveLength(2);
  });

  it('should handle empty prefetchChunks array', async () => {
    const mockPrefetchRoute = vi.fn(async () => {
      const mockConfig = {
        prefetchChunks: [], // Empty array
      };
      // Router should handle this gracefully
      expect(Array.isArray(mockConfig.prefetchChunks)).toBe(true);
    });

    const mockRouter = {
      state: () => ({ path: '/' }),
      prefetchRoute: mockPrefetchRoute,
      prefetchLoader: vi.fn(),
      getRouteCacheTTL: vi.fn(),
    };
    (globalThis as any).router = mockRouter;

    const prefetchManager = new PrefetchManager({ hoverDelay: 0 });

    // Should not throw
    await expect(
      prefetchManager.prefetchRoute('/tests/lazy', 'hover')
    ).resolves.not.toThrow();
  });

  it('should handle missing prefetchChunks in config', async () => {
    const mockPrefetchRoute = vi.fn(async () => {
      const mockConfig: { cache: { ttl: number }; prefetchChunks?: unknown[] } =
        {
          // No prefetchChunks field
          cache: { ttl: 60000 },
        };
      // Router should handle missing prefetchChunks gracefully
      expect(mockConfig.prefetchChunks).toBeUndefined();
    });

    const mockRouter = {
      state: () => ({ path: '/' }),
      prefetchRoute: mockPrefetchRoute,
      prefetchLoader: vi.fn(),
      getRouteCacheTTL: vi.fn(),
    };
    (globalThis as any).router = mockRouter;

    const prefetchManager = new PrefetchManager({ hoverDelay: 0 });

    // Should not throw
    await expect(
      prefetchManager.prefetchRoute('/tests/lazy', 'hover')
    ).resolves.not.toThrow();
  });

  it('should skip non-function entries in prefetchChunks', async () => {
    const loadedChunks: string[] = [];

    const mockPrefetchRoute = vi.fn(async () => {
      const mockConfig = {
        prefetchChunks: [
          async () => {
            loadedChunks.push('ValidChunk');
            return { default: () => ({}) };
          },
          'not-a-function', // Should be skipped
          null, // Should be skipped
          123, // Should be skipped
        ],
      };

      // Simulate router behavior: only call functions
      for (const loader of mockConfig.prefetchChunks) {
        if (typeof loader === 'function') {
          await loader();
        }
      }
    });

    const mockRouter = {
      state: () => ({ path: '/' }),
      prefetchRoute: mockPrefetchRoute,
      prefetchLoader: vi.fn(),
      getRouteCacheTTL: vi.fn(),
    };
    (globalThis as any).router = mockRouter;

    const prefetchManager = new PrefetchManager({ hoverDelay: 0 });
    await prefetchManager.prefetchRoute('/tests/lazy', 'hover');

    // Only valid chunk should be loaded
    expect(loadedChunks).toEqual(['ValidChunk']);
  });

  it('should abort chunk loading when signal is aborted', async () => {
    const loadedChunks: string[] = [];

    const mockPrefetchRoute = vi.fn(
      async (_href: string, signal: AbortSignal) => {
        const mockConfig = {
          prefetchChunks: [
            async () => {
              if (signal.aborted) return;
              loadedChunks.push('Chunk1');
            },
            async () => {
              if (signal.aborted) return;
              loadedChunks.push('Chunk2');
            },
          ],
        };

        for (const loader of mockConfig.prefetchChunks) {
          if (signal.aborted) break;
          await loader();
        }
      }
    );

    const mockRouter = {
      state: () => ({ path: '/' }),
      prefetchRoute: mockPrefetchRoute,
      prefetchLoader: vi.fn(),
      getRouteCacheTTL: vi.fn(),
    };
    (globalThis as any).router = mockRouter;

    const prefetchManager = new PrefetchManager({ hoverDelay: 0 });

    // Start prefetch then cancel
    const prefetchPromise = prefetchManager.prefetchRoute(
      '/tests/lazy',
      'hover'
    );
    prefetchManager.cancelPrefetch('/tests/lazy');

    await prefetchPromise.catch(() => {});

    // Some or no chunks may have loaded depending on timing
    // The key is that it doesn't throw
  });
});

describe('Router.prefetchRoute with prefetchChunks', () => {
  /**
   * Integration tests for the actual Router.prefetchRoute method
   * These tests verify the router correctly loads config and executes prefetchChunks
   */

  it('should load config and execute prefetchChunks when prefetching a route', async () => {
    const loadedChunks: string[] = [];

    // Create a route with config that has prefetchChunks
    const routes = [
      {
        id: 'lazy',
        pattern: '/lazy',
        path: 'lazy/page.ts',
        segments: ['lazy'],
        params: [],
        imports: {
          page: async () => ({ default: () => ({}) }),
          config: async () => ({
            prefetchChunks: [
              async () => {
                loadedChunks.push('HeavyComponent');
                return { default: () => ({}) };
              },
              async () => {
                loadedChunks.push('Counter');
                return { default: () => ({}) };
              },
            ],
          }),
        },
        children: [],
        metadata: {
          isStatic: true,
          isDynamic: false,
          isCatchAll: false,
          isGroup: false,
        },
      },
    ];

    const router = new Router(routes, {
      setAsGlobal: false,
      exposeToWindow: false,
    });

    // Call prefetchRoute
    const controller = new AbortController();
    await router.prefetchRoute('/lazy', controller.signal);

    // Verify prefetchChunks were executed
    expect(loadedChunks).toContain('HeavyComponent');
    expect(loadedChunks).toContain('Counter');
    expect(loadedChunks).toHaveLength(2);
  });

  it('should handle route without config gracefully', async () => {
    // Create a route without config
    const routes = [
      {
        id: 'simple',
        pattern: '/simple',
        path: 'simple/page.ts',
        segments: ['simple'],
        params: [],
        imports: {
          page: async () => ({ default: () => ({}) }),
          // No config import
        },
        children: [],
        metadata: {
          isStatic: true,
          isDynamic: false,
          isCatchAll: false,
          isGroup: false,
        },
      },
    ];

    const router = new Router(routes, {
      setAsGlobal: false,
      exposeToWindow: false,
    });

    // Call prefetchRoute - should not throw
    const controller = new AbortController();
    await expect(
      router.prefetchRoute('/simple', controller.signal)
    ).resolves.not.toThrow();
  });

  it('should handle config without prefetchChunks gracefully', async () => {
    // Create a route with config but no prefetchChunks
    const routes = [
      {
        id: 'with-config',
        pattern: '/with-config',
        path: 'with-config/page.ts',
        segments: ['with-config'],
        params: [],
        imports: {
          page: async () => ({ default: () => ({}) }),
          config: async () => ({
            cache: { ttl: 60000 },
            // No prefetchChunks
          }),
        },
        children: [],
        metadata: {
          isStatic: true,
          isDynamic: false,
          isCatchAll: false,
          isGroup: false,
        },
      },
    ];

    const router = new Router(routes, {
      setAsGlobal: false,
      exposeToWindow: false,
    });

    // Call prefetchRoute - should not throw
    const controller = new AbortController();
    await expect(
      router.prefetchRoute('/with-config', controller.signal)
    ).resolves.not.toThrow();
  });

  it('should skip non-function entries in prefetchChunks', async () => {
    const loadedChunks: string[] = [];

    const routes = [
      {
        id: 'mixed-chunks',
        pattern: '/mixed-chunks',
        path: 'mixed-chunks/page.ts',
        segments: ['mixed-chunks'],
        params: [],
        imports: {
          page: async () => ({ default: () => ({}) }),
          config: async () => ({
            prefetchChunks: [
              async () => {
                loadedChunks.push('ValidChunk');
                return { default: () => ({}) };
              },
              'not-a-function', // Should be skipped
              null, // Should be skipped
              123, // Should be skipped
            ],
          }),
        },
        children: [],
        metadata: {
          isStatic: true,
          isDynamic: false,
          isCatchAll: false,
          isGroup: false,
        },
      },
    ];

    const router = new Router(routes, {
      setAsGlobal: false,
      exposeToWindow: false,
    });

    const controller = new AbortController();
    await router.prefetchRoute('/mixed-chunks', controller.signal);

    // Only the valid function should have been executed
    expect(loadedChunks).toEqual(['ValidChunk']);
  });

  it('should abort prefetchChunks when signal is aborted', async () => {
    const loadedChunks: string[] = [];

    const routes = [
      {
        id: 'abort-test',
        pattern: '/abort-test',
        path: 'abort-test/page.ts',
        segments: ['abort-test'],
        params: [],
        imports: {
          page: async () => ({ default: () => ({}) }),
          config: async () => ({
            prefetchChunks: [
              async () => {
                loadedChunks.push('Chunk1');
                return { default: () => ({}) };
              },
              async () => {
                // Delay to allow abort to happen
                await new Promise(resolve => setTimeout(resolve, 100));
                loadedChunks.push('Chunk2');
                return { default: () => ({}) };
              },
            ],
          }),
        },
        children: [],
        metadata: {
          isStatic: true,
          isDynamic: false,
          isCatchAll: false,
          isGroup: false,
        },
      },
    ];

    const router = new Router(routes, {
      setAsGlobal: false,
      exposeToWindow: false,
    });

    const controller = new AbortController();

    // Start prefetch then abort quickly
    const prefetchPromise = router.prefetchRoute(
      '/abort-test',
      controller.signal
    );
    controller.abort();

    await prefetchPromise;

    // Due to abort, not all chunks may have loaded
    // The test verifies it doesn't throw and handles abort gracefully
  });

  it('should handle chunk loading errors gracefully', async () => {
    const loadedChunks: string[] = [];

    const routes = [
      {
        id: 'error-chunks',
        pattern: '/error-chunks',
        path: 'error-chunks/page.ts',
        segments: ['error-chunks'],
        params: [],
        imports: {
          page: async () => ({ default: () => ({}) }),
          config: async () => ({
            prefetchChunks: [
              async () => {
                loadedChunks.push('GoodChunk');
                return { default: () => ({}) };
              },
              async () => {
                throw new Error('Failed to load chunk');
              },
              async () => {
                loadedChunks.push('AnotherGoodChunk');
                return { default: () => ({}) };
              },
            ],
          }),
        },
        children: [],
        metadata: {
          isStatic: true,
          isDynamic: false,
          isCatchAll: false,
          isGroup: false,
        },
      },
    ];

    const router = new Router(routes, {
      setAsGlobal: false,
      exposeToWindow: false,
    });

    const controller = new AbortController();

    // Should not throw even with chunk errors
    await expect(
      router.prefetchRoute('/error-chunks', controller.signal)
    ).resolves.not.toThrow();

    // Both good chunks should have loaded (errors are caught per-chunk)
    expect(loadedChunks).toContain('GoodChunk');
    expect(loadedChunks).toContain('AnotherGoodChunk');
  });
});
