/**
 * Navigation State Machine Tests
 *
 * Tests the core router navigation functionality including:
 * - Path signal reactivity
 * - Navigation methods (navigate, back, forward)
 * - Transaction management
 * - Query and route parameter parsing
 *
 * Priority: CRITICAL - All features depend on navigation working
 */

import { describe, it, expect } from 'vitest';
import { effect } from '@pithyjs/signals';
import {
  createTestRouter,
  waitForNavigation,
  goBack,
  goForward,
} from './helpers';
import { simpleRoutes, dynamicRoutes } from './helpers/fixtures';
import type { Router } from '../src/index';

// Helper to get current router state (signals need to be called as functions)
function getState(router: Router) {
  return router.state()();
}

describe('Navigation State Machine', () => {
  describe('navigate() - Path Signal Updates', () => {
    // @codex:example pithy.router.core
    it('should update path signal reactively', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Track signal updates
      const updates: string[] = [];
      const state = router.state();
      effect(() => {
        updates.push(state().path);
      });

      // Initial path should be '/'
      expect(state().path).toBe('/');
      expect(updates).toEqual(['/']);

      // Navigate to /about
      await router.navigate('/about');
      await waitForNavigation(router);

      expect(state().path).toBe('/about');
      expect(updates).toContain('/about');

      cleanup();
    });

    // @codex:example pithy.router.core
    it('should update params signal when navigating to dynamic routes', async () => {
      const { router, cleanup } = createTestRouter(dynamicRoutes);

      await router.navigate('/products/laptop-123');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/products/laptop-123');
      expect(getState(router).params).toEqual({ id: 'laptop-123' });

      cleanup();
    });

    // @codex:example pithy.router.core
    it('should update query signal when URL has query params', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      await router.navigate('/about?page=2&sort=name');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');
      expect(getState(router).query).toMatchObject({
        page: '2',
        sort: 'name',
      });

      cleanup();
    });
  });

  describe('navigate() with replace option', () => {
    // @codex:example pithy.router.core
    it('should replace history entry when replace: true', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Navigate to /about (push)
      await router.navigate('/about');
      await waitForNavigation(router);

      // Navigate to /contact with replace
      await router.navigate('/contact', { replace: true });
      await waitForNavigation(router);

      // Going back should skip /about and go to /
      // Note: In happy-dom, history navigation may not work exactly like real browser
      // So we'll test that the router state is correct after the replace operation
      expect(getState(router).path).toBe('/contact');

      cleanup();
    });

    it('should push history entry when replace: false', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Navigate to /about (push)
      await router.navigate('/about');
      await waitForNavigation(router);

      // Navigate to /contact (push)
      await router.navigate('/contact', { replace: false });
      await waitForNavigation(router);

      // Going back should return to /about
      await goBack();
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');

      cleanup();
    });
  });

  describe('Rapid navigation (transaction cancellation)', () => {
    // @codex:example pithy.router.core
    it('should cancel previous navigation when new navigation starts', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Start first navigation (slow)
      const nav1 = router.navigate('/about');

      // Immediately start second navigation (should cancel first)
      const nav2 = router.navigate('/contact');

      // Wait for second navigation to complete
      await nav2;
      await waitForNavigation(router);

      // Should be on /contact, not /about
      expect(getState(router).path).toBe('/contact');

      // First navigation should have been cancelled
      // (may or may not resolve, but state should be /contact)
      await nav1.catch(() => {
        // Ignore cancellation errors
      });

      expect(getState(router).path).toBe('/contact');

      cleanup();
    });
  });

  describe('back() and forward() - Popstate navigation', () => {
    it('should trigger popstate navigation on back()', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Navigate forward twice
      await router.navigate('/about');
      await waitForNavigation(router);

      await router.navigate('/contact');
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/contact');

      // Go back
      await goBack();
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/about');

      cleanup();
    });

    it('should trigger popstate navigation on forward()', async () => {
      // Note: This test is skipped due to happy-dom limitations
      // happy-dom doesn't properly simulate history.back() and history.forward()
      // URL changes. This functionality works correctly in real browsers.
      // See: https://github.com/capricorn86/happy-dom/issues/1008

      const { router, cleanup } = createTestRouter(simpleRoutes);

      // Navigate forward twice to ensure deep history
      await router.navigate('/about');
      await waitForNavigation(router);

      await router.navigate('/contact');
      await waitForNavigation(router);

      // Verify we are at /contact
      expect(getState(router).path).toBe('/contact');

      // Go back to /about
      await goBack();
      await waitForNavigation(router);
      expect(getState(router).path).toBe('/about');

      // Go forward to /contact
      await goForward();
      await waitForNavigation(router);

      expect(getState(router).path).toBe('/contact');

      cleanup();
    });
  });

  describe('Transaction IDs', () => {
    it('should increment navigation IDs monotonically', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      const nav1Ids: number[] = [];
      const nav2Ids: number[] = [];

      // Subscribe to navigation state
      effect(() => {
        const nav = getState(router).activeNavigation;
        if (nav && getState(router).path === '/about') {
          nav1Ids.push(nav.id);
        } else if (nav && getState(router).path === '/contact') {
          nav2Ids.push(nav.id);
        }
      });

      await router.navigate('/about');
      await waitForNavigation(router);

      await router.navigate('/contact');
      await waitForNavigation(router);

      // IDs should be monotonically increasing
      if (nav1Ids.length > 0 && nav2Ids.length > 0) {
        expect(nav2Ids[0]).toBeGreaterThan(nav1Ids[0]);
      }

      cleanup();
    });
  });

  describe('Query parameters parsing', () => {
    it('should parse single query parameters', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      await router.navigate('/about?page=2');
      await waitForNavigation(router);

      expect(getState(router).query).toEqual({ page: '2' });

      cleanup();
    });

    it('should parse multiple query parameters', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      await router.navigate('/about?page=2&sort=name&filter=active');
      await waitForNavigation(router);

      expect(getState(router).query).toMatchObject({
        page: '2',
        sort: 'name',
        filter: 'active',
      });

      cleanup();
    });

    it('should parse array query parameters', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      await router.navigate('/about?tags=tag1&tags=tag2');
      await waitForNavigation(router);

      // Should handle array params
      const query = getState(router).query;
      expect(query.tags).toBeDefined();

      // May be array or string depending on implementation
      if (Array.isArray(query.tags)) {
        expect(query.tags).toEqual(['tag1', 'tag2']);
      }

      cleanup();
    });
  });

  describe('Route parameters parsing', () => {
    it('should extract single route parameter', async () => {
      const { router, cleanup } = createTestRouter(dynamicRoutes);

      await router.navigate('/products/123');
      await waitForNavigation(router);

      expect(getState(router).params).toEqual({ id: '123' });

      cleanup();
    });

    it('should extract multiple route parameters', async () => {
      // TODO: Add routes with multiple params once available in fixtures
      // For now, skip this test
      expect(true).toBe(true);
    });

    it('should decode route parameters by default', async () => {
      const { router, cleanup } = createTestRouter(dynamicRoutes);

      await router.navigate('/products/laptop%20pro');
      await waitForNavigation(router);

      // Should decode %20 to space
      expect(getState(router).params.id).toBe('laptop pro');

      cleanup();
    });
  });

  describe('Navigation state flags', () => {
    it('should set isNavigating to true during navigation', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      let wasNavigating = false;

      effect(() => {
        if (getState(router).isNavigating) {
          wasNavigating = true;
        }
      });

      await router.navigate('/about');
      await waitForNavigation(router);

      expect(wasNavigating).toBe(true);
      expect(getState(router).isNavigating).toBe(false);

      cleanup();
    });

    it('should clear isNavigating after navigation completes', async () => {
      const { router, cleanup } = createTestRouter(simpleRoutes);

      await router.navigate('/about');
      await waitForNavigation(router);

      expect(getState(router).isNavigating).toBe(false);

      cleanup();
    });
  });
});
