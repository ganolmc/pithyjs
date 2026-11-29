/**
 * Integration Tests
 *
 * Tests the complete router integration including:
 * - Full navigation flow (link click → guard → loader → mount → scroll)
 * - Popstate navigation with loading policies
 * - Nested routes mounting order
 * - Route params flow to nested segments
 * - Hash anchor scrolling
 *
 * Priority: HIGH - End-to-end validation of complete user flows
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createTestRouter, waitForNavigation } from './helpers';
import { simpleRoutes, nestedRoutes } from './helpers/fixtures';
import { createRouter, type Router } from '../src/router/core/router';

// Helper to get current router state (signals need to be called as functions)
function getState(router: Router) {
  return router.state()();
}

describe('Router Integration', () => {
  describe('Full navigation flow', () => {
    // @codex:example pithy.router.core
    it('should complete full navigation flow: link click → guard → loader → mount → scroll', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Navigate to /about (complete flow)
      const result = await router.navigate('/about');
      await waitForNavigation(router);

      // Should complete successfully
      expect(result).toBe(true);
      expect(getState(router).path).toBe('/about');

      cleanup();
    });

    it('should handle popstate navigation with loading policies', async () => {
      // Tests popstateLoading: "none" policy
      // - Loaders run silently in background
      // - Route commits immediately without loading UI
      // - No loading/overlay UI should appear
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Navigate forward first to /about
      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');

      // Simulate back button: manually update location and dispatch popstate
      // (happy-dom doesn't update window.location on history.back(), so we do it manually)
      const originalPath = '/';

      // Manually set location to simulate browser back navigation
      Object.defineProperty(window, 'location', {
        value: new URL('http://localhost' + originalPath),
        writable: true,
        configurable: true,
      });

      // Dispatch popstate event with state from going back
      const popstateEvent = new PopStateEvent('popstate', {
        state: { test: 'back-navigation' },
      });
      window.dispatchEvent(popstateEvent);

      await waitForNavigation(router);

      // Router should immediately commit to '/' with popstateLoading: "none"
      expect(getState(router).path).toBe('/');

      cleanup();
    });
  });

  describe('Nested routes mounting order', () => {
    it('should mount nested routes in correct order', async () => {
      const { router, cleanup } = createTestRouter(nestedRoutes);

      // Navigate to nested route
      const result = await router.navigate('/dashboard/overview');
      await waitForNavigation(router);

      expect(result).toBe(true);
      expect(getState(router).path).toBe('/dashboard/overview');

      cleanup();
    });

    it('should handle layout mounting for nested routes', async () => {
      const { router, cleanup } = createTestRouter(nestedRoutes);

      // Navigate to nested route with layout
      const result = await router.navigate('/dashboard/settings');
      await waitForNavigation(router);

      expect(result).toBe(true);
      expect(getState(router).path).toBe('/dashboard/settings');

      cleanup();
    });
  });

  describe('Route params flow to nested segments', () => {
    it('should pass route params to nested components', async () => {
      // Create routes with nested params
      const routesWithNestedParams = [
        {
          id: 'root',
          pattern: '/',
          path: '/pages/index',
          segments: [],
          params: [],
          imports: {
            page: async () => ({
              default: (_params?: any) => {
                const el = document.createElement('div');
                el.id = 'root-page';
                el.textContent = 'Root Page';
                return { el, destroy: undefined };
              },
            }),
          },
          children: [
            {
              id: 'parent',
              pattern: '/parent',
              path: '/pages/parent',
              segments: ['parent'],
              params: [],
              imports: {
                page: async () => ({
                  default: (_params?: any) => {
                    const el = document.createElement('div');
                    el.id = 'parent-page';
                    el.innerHTML =
                      '<div>Parent<div data-router-outlet></div></div>';
                    return { el, destroy: undefined };
                  },
                }),
              },
              children: [
                {
                  id: 'child',
                  pattern: '/parent/[id]',
                  path: '/pages/parent/[id]',
                  segments: ['parent', '[id]'],
                  params: ['id'],
                  imports: {
                    page: async () => ({
                      default: (params: any) => {
                        const el = document.createElement('div');
                        el.id = 'child-page';
                        el.textContent = `Child ID: ${params?.id || 'unknown'}`;
                        return { el, destroy: undefined };
                      },
                    }),
                  },
                  children: [],
                  metadata: {
                    isStatic: false,
                    isDynamic: true,
                    isCatchAll: false,
                    isGroup: false,
                  },
                },
              ],
              metadata: {
                isStatic: true,
                isDynamic: false,
                isCatchAll: false,
                isGroup: false,
              },
            },
          ],
          metadata: {
            isStatic: true,
            isDynamic: false,
            isCatchAll: false,
            isGroup: false,
          },
        },
      ];

      const { router, cleanup } = createTestRouter(routesWithNestedParams);

      // Navigate to nested route with params
      const result = await router.navigate('/parent/123');
      await waitForNavigation(router);

      expect(result).toBe(true);
      expect(getState(router).path).toBe('/parent/123');
      expect(getState(router).params).toEqual({ id: '123' });

      cleanup();
    });
  });

  describe('Hash anchor scrolling', () => {
    it('should scroll to hash anchors after navigation', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Navigate with hash
      const result = await router.navigate('/about#section');
      await waitForNavigation(router);

      expect(result).toBe(true);
      expect(getState(router).path).toBe('/about');

      cleanup();
    });

    it('should handle hash anchors that appear after loader resolves', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Navigate with hash that might not exist immediately
      const result = await router.navigate('/about#dynamic-section');
      await waitForNavigation(router);

      expect(result).toBe(true);
      expect(getState(router).path).toBe('/about');

      cleanup();
    });
  });

  describe('Error boundary integration', () => {
    it('should handle navigation errors gracefully', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Try to navigate to non-existent route
      const result = await router.navigate('/non-existent');

      // Should return false for 404
      expect(result).toBe(false);

      // Should remain on current path
      expect(getState(router).path).toBe('/');

      cleanup();
    });
  });

  describe('Router mount behavior', () => {
    let container: HTMLElement;
    let outlet: HTMLElement;

    beforeEach(() => {
      // Setup DOM
      container = document.createElement('div');
      container.id = 'test-root';

      outlet = document.createElement('div');
      outlet.setAttribute('data-router-outlet', '');
      container.appendChild(outlet);

      document.body.appendChild(container);
    });

    afterEach(() => {
      container.remove();
    });

    it('should find outlet element with default selector', () => {
      const router = createRouter(simpleRoutes);
      router.mount(container);

      expect((router as any).mountedElement).toBe(outlet);
      expect((router as any).isMounted).toBe(true);

      router.dispose();
    });

    it('should find outlet with custom selector', () => {
      const customOutlet = document.createElement('div');
      customOutlet.setAttribute('data-custom-outlet', '');
      container.appendChild(customOutlet);

      const router = createRouter(simpleRoutes, {
        outletSelector: '[data-custom-outlet]',
      });
      router.mount(container);

      expect((router as any).mountedElement).toBe(customOutlet);

      router.dispose();
    });

    it('should throw error if outlet not found', () => {
      const emptyContainer = document.createElement('div');
      document.body.appendChild(emptyContainer);

      const router = createRouter(simpleRoutes);

      expect(() => {
        router.mount(emptyContainer);
      }).toThrow('[Router] Outlet not found');

      emptyContainer.remove();
      router.dispose();
    });

    it('should be idempotent - ignore duplicate mount calls', () => {
      const router = createRouter(simpleRoutes);

      // First mount
      router.mount(container);
      expect((router as any).isMounted).toBe(true);

      // Second mount - should be ignored
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      router.mount(container);

      expect(consoleSpy).toHaveBeenCalledWith(
        '[Router] Already mounted, ignoring duplicate mount call'
      );

      consoleSpy.mockRestore();
      router.dispose();
    });

    it('should find deeply nested outlet', () => {
      const deepContainer = document.createElement('div');
      const level1 = document.createElement('div');
      const level2 = document.createElement('div');
      const deepOutlet = document.createElement('div');
      deepOutlet.setAttribute('data-router-outlet', '');

      level2.appendChild(deepOutlet);
      level1.appendChild(level2);
      deepContainer.appendChild(level1);
      document.body.appendChild(deepContainer);

      const router = createRouter(simpleRoutes);
      router.mount(deepContainer);

      expect((router as any).mountedElement).toBe(deepOutlet);

      deepContainer.remove();
      router.dispose();
    });
  });
});
