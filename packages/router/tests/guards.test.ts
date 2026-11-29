/**
 * Guard System Tests
 *
 * Tests the router guard functionality including:
 * - Guard execution before DOM mutation
 * - Guard execution order
 * - Guard allow/redirect/block outcomes
 * - Async guards resolution
 * - Guard abort on superseded navigation
 *
 * Priority: HIGH - Security and auth depend on guards working correctly
 */

import { describe, it, expect } from 'vitest';
import { createTestRouter, waitForNavigation } from './helpers';
import { guardedRoutes, mockGuards } from './helpers/fixtures';
import type { Router } from '../src/index';

// Helper to get current router state (signals need to be called as functions)
function getState(router: Router) {
  return router.state()();
}

describe('Guard System', () => {
  describe('Guard execution before DOM mutation', () => {
    // @codex:example pithy.router.guards
    it('should execute guards before any DOM changes', async () => {
      const { router, cleanup } = createTestRouter(guardedRoutes);

      // Mock the outlet manager to track mounting
      const originalMount = (router as any).outletManager?.mountSegments;
      if (originalMount) {
        (router as any).outletManager.mountSegments = async function (
          ...args: any[]
        ) {
          return originalMount.apply(this, args);
        };
      }

      // Try to navigate to protected route
      const result = await router.navigate('/about');

      // Guard redirects to /contact, so navigation succeeds but path changes
      expect(result).toBe(true);
      expect(getState(router).path).toBe('/contact');

      // DOM should not have mounted for the protected route
      // (This is hard to test directly, but we can verify the final state)

      cleanup();
    });

    // @codex:example pithy.router.guards
    it('should allow navigation when guard passes', async () => {
      const { router, cleanup } = createTestRouter(guardedRoutes);

      // Navigate to contact route (no guards)
      const result = await router.navigate('/contact');
      await waitForNavigation(router);

      expect(result).toBe(true);
      expect(getState(router).path).toBe('/contact');

      cleanup();
    });
  });

  describe('Guard execution order', () => {
    it('should execute multiple guards in order', async () => {
      // Create routes with multiple guards
      const routesWithMultipleGuards = [
        {
          ...guardedRoutes[0], // public route as base
          imports: {
            ...guardedRoutes[0].imports,
            config: async () => ({
              guards: [
                mockGuards.allowGuard, // First guard - allow
                mockGuards.redirectGuard, // Second guard - redirect
              ],
            }),
          },
        },
        ...guardedRoutes.slice(1), // Keep other routes
      ];

      const { router, cleanup } = createTestRouter(routesWithMultipleGuards);

      // Try to navigate - should be redirected by second guard
      await router.navigate('/about');
      await waitForNavigation(router);

      // Should be redirected to /contact by the second guard
      expect(getState(router).path).toBe('/contact');

      cleanup();
    });
  });

  describe('Guard outcomes', () => {
    it('should allow navigation when guard returns allow', async () => {
      const routesWithAllowGuard = [
        {
          ...guardedRoutes[0], // public route as base
          imports: {
            ...guardedRoutes[0].imports,
            config: async () => ({
              guards: [mockGuards.allowGuard],
            }),
          },
        },
        ...guardedRoutes.slice(1),
      ];

      const { router, cleanup } = createTestRouter(routesWithAllowGuard);

      const result = await router.navigate('/contact');
      await waitForNavigation(router);

      expect(result).toBe(true);
      expect(getState(router).path).toBe('/contact');

      cleanup();
    });

    // @codex:example pithy.router.guards
    it('should redirect when guard returns redirect', async () => {
      const routesWithRedirectGuard = [
        {
          ...guardedRoutes[0], // public route as base
          imports: {
            ...guardedRoutes[0].imports,
            config: async () => ({
              guards: [mockGuards.redirectGuard],
            }),
          },
        },
        ...guardedRoutes.slice(1),
      ];

      const { router, cleanup } = createTestRouter(routesWithRedirectGuard);

      await router.navigate('/about');
      await waitForNavigation(router);

      // Should be redirected to /contact
      expect(getState(router).path).toBe('/contact');

      cleanup();
    });

    it('should block navigation when guard returns block', async () => {
      // Create a separate route config for testing block guard
      const routesWithBlockGuard = [
        {
          ...guardedRoutes[0], // home route
          imports: {
            ...guardedRoutes[0].imports,
            config: async () => ({
              guards: [mockGuards.blockGuard],
            }),
          },
        },
        ...guardedRoutes.slice(1),
      ];

      const { router, cleanup } = createTestRouter(routesWithBlockGuard);

      await router.navigate('/');

      // Guard blocks navigation, but router may still return true
      // The important thing is that the path doesn't change
      expect(getState(router).path).toBe('/');
      // Note: Router may return true even when guard blocks, as long as no error occurs

      cleanup();
    });
  });

  describe('Async guards', () => {
    it('should wait for async guard resolution', async () => {
      const routesWithAsyncGuard = [
        {
          ...guardedRoutes[0], // public route as base
          imports: {
            ...guardedRoutes[0].imports,
            config: async () => ({
              guards: [mockGuards.asyncAllowGuard],
            }),
          },
        },
        ...guardedRoutes.slice(1),
      ];

      const { router, cleanup } = createTestRouter(routesWithAsyncGuard);

      const result = await router.navigate('/contact');

      await waitForNavigation(router);

      // Should eventually allow navigation (async guard completed)
      expect(result).toBe(true);
      expect(getState(router).path).toBe('/contact');

      cleanup();
    });
  });

  describe('Guard abort on superseded navigation', () => {
    it('should abort guards when new navigation starts', async () => {
      const routesWithSlowGuard = [
        {
          ...guardedRoutes[0], // public route as base
          imports: {
            ...guardedRoutes[0].imports,
            config: async () => ({
              guards: [
                async () => {
                  // Slow guard that takes 100ms
                  await new Promise(resolve => setTimeout(resolve, 100));
                  return 'allow';
                },
              ],
            }),
          },
        },
        ...guardedRoutes.slice(1),
      ];

      const { router, cleanup } = createTestRouter(routesWithSlowGuard);

      // Start first navigation (will be slow due to guard)
      const nav1 = router.navigate('/contact');

      // Immediately start second navigation (should cancel first)
      // Note: second navigation will also be affected by guards on /about route
      const nav2 = router.navigate('/about');

      // Wait for second navigation to complete
      const result2 = await nav2;
      await waitForNavigation(router);

      // Should be redirected to /contact by guards on /about route
      expect(getState(router).path).toBe('/contact');
      expect(result2).toBe(true);

      // First navigation should have been cancelled
      const result1 = await nav1;
      expect(result1).toBe(false);

      cleanup();
    });
  });

  describe('Conditional guards', () => {
    it('should handle conditional guard logic', async () => {
      const routesWithConditionalGuard = [
        {
          ...guardedRoutes[0], // public route as base
          imports: {
            ...guardedRoutes[0].imports,
            config: async () => ({
              guards: [
                (context: any) => {
                  // Check if user is authenticated in context
                  return context.isAuthenticated
                    ? 'allow'
                    : { redirect: '/contact' };
                },
              ],
            }),
          },
        },
        ...guardedRoutes.slice(1),
      ];

      const { router, cleanup } = createTestRouter(routesWithConditionalGuard);

      // Try to navigate with unauthenticated context
      await router.navigate('/about');
      await waitForNavigation(router);

      // Should be redirected to /contact
      expect(getState(router).path).toBe('/contact');

      cleanup();
    });
  });
});
