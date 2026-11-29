/**
 * Test Helper Functions
 *
 * Reusable utilities for router testing
 */

import type { RouteNode, RouterConfig } from '../../src/router/core/types';
import { createRouter, type Router } from '../../src/router/core/router';

/**
 * Test router context with cleanup
 */
export interface TestRouterContext {
  router: Router;
  container: HTMLElement;
  cleanup: () => void;
}

/**
 * Create a test router instance with automatic cleanup
 *
 * @example
 * const { router, container, cleanup } = createTestRouter(routes);
 * // ... run tests
 * cleanup();
 */
export function createTestRouter(
  routes: RouteNode[],
  config?: RouterConfig
): TestRouterContext {
  // Create container element
  const container = document.createElement('div');
  container.id = 'test-root';

  // Add outlet element (required by new mount() behavior)
  const outlet = document.createElement('div');
  outlet.setAttribute('data-router-outlet', '');
  container.appendChild(outlet);

  document.body.appendChild(container);

  // Create router instance
  const router = createRouter(routes, config);
  router.mount(container);

  return {
    router,
    container,
    cleanup: () => {
      // Cleanup router using dispose method
      if ('dispose' in router && typeof router.dispose === 'function') {
        router.dispose();
      }

      // Remove container from DOM
      container.remove();
    },
  };
}

/**
 * Wait for a condition to be true with timeout
 *
 * @example
 * await waitFor(() => {
 *   expect(router.state()().path).toBe('/about');
 * });
 */
async function waitFor(
  assertion: () => void | Promise<void>,
  options: { timeout?: number; interval?: number } = {}
): Promise<void> {
  const { timeout = 1000, interval = 16 } = options;
  const start = Date.now();

  while (Date.now() - start < timeout) {
    try {
      await assertion();
      return; // Assertion passed
    } catch {
      // Assertion failed, wait and retry
      await new Promise(resolve => setTimeout(resolve, interval));
    }
  }

  // Timeout reached, run assertion one last time to get the error
  await assertion();
}

/**
 * Wait for router navigation to complete
 *
 * @example
 * await router.navigate('/about');
 * await waitForNavigation(router);
 */
export async function waitForNavigation(
  router: Router,
  options: { timeout?: number } = {}
): Promise<void> {
  await waitFor(() => {
    const state = router.state()();
    if (state.isNavigating) {
      throw new Error('Still navigating');
    }
  }, options);
}

/**
 * Simulate navigation via browser back button
 * Note: In happy-dom, we need to manually trigger popstate events
 */
export async function goBack(): Promise<void> {
  // Call history.back() - this changes the history state in happy-dom
  window.history.back();

  // Wait a tick for history state to update
  await new Promise(resolve => setTimeout(resolve, 0));

  // Manually trigger popstate event (happy-dom doesn't do this automatically)
  const event = new PopStateEvent('popstate', {
    state: window.history.state,
  });
  window.dispatchEvent(event);

  // Wait for router to process the popstate
  await new Promise(resolve => setTimeout(resolve, 0));
}

/**
 * Simulate navigation via browser forward button
 * Note: In happy-dom, we need to manually trigger popstate events
 */
export async function goForward(): Promise<void> {
  // Call history.forward() - this changes the history state in happy-dom
  window.history.forward();

  // Wait a tick for history state to update
  await new Promise(resolve => setTimeout(resolve, 0));

  // Manually trigger popstate event (happy-dom doesn't do this automatically)
  const event = new PopStateEvent('popstate', {
    state: window.history.state,
  });
  window.dispatchEvent(event);

  // Wait for router to process the popstate
  await new Promise(resolve => setTimeout(resolve, 0));
}
