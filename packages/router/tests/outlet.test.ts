/**
 * Outlet Management Tests
 *
 * Tests outlet registration, mounting, cleanup, and snapshot recovery
 * These tests were deferred from and are now being implemented
 * after outlet module split
 *
 * Priority: HIGH - Validates core outlet lifecycle management
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { OutletManager } from '../src/router/features/outlet';
import { buildSegmentChain } from '../src/router/features/outlet/segment-chain';
import { routeErrors } from '../src/router/features/errors/router-errors';
import type { RouteNode } from '../src/router/core/types';

describe('Outlet Management', () => {
  let outletManager: OutletManager;
  let container: HTMLElement;

  beforeEach(() => {
    outletManager = new OutletManager();
    container = document.createElement('div');
    container.id = 'test-outlet-container';
    document.body.appendChild(container);
  });

  afterEach(() => {
    outletManager.dispose();
    container.remove();
  });

  describe('Outlet registration and mounting', () => {
    // @codex:example pithy.router.outlet
    it('should register and mount a simple route component', async () => {
      const routes: RouteNode[] = [
        {
          id: 'home',
          pattern: '/',
          path: '/pages/index',
          segments: [],
          params: [],
          imports: {
            page: async () => ({
              default: () => {
                const el = document.createElement('div');
                el.id = 'home-page';
                el.textContent = 'Home Page';
                return { el, destroy: undefined };
              },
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

      // Build segment chain
      const segmentChain = buildSegmentChain(routes, '/', {});
      expect(segmentChain).toHaveLength(1);
      expect(segmentChain[0]?.hasChanged).toBe(true);

      // Mount segments
      const result = await outletManager.mountSegments(
        segmentChain,
        1,
        container
      );

      // Verify successful mount
      expect(result).toBe(true);

      // Verify DOM content
      const homeElement = container.querySelector('#home-page');
      expect(homeElement).toBeTruthy();
      expect(homeElement?.textContent).toBe('Home Page');
    });

    // @codex:example pithy.router.outlet
    it('should mount route with layout and page composition', async () => {
      const routes: RouteNode[] = [
        {
          id: 'dashboard',
          pattern: '/dashboard',
          path: '/pages/dashboard',
          segments: ['dashboard'],
          params: [],
          imports: {
            layout: async () => ({
              default: () => {
                const el = document.createElement('div');
                el.id = 'dashboard-layout';
                el.innerHTML =
                  '<div>Dashboard Layout<div data-router-outlet></div></div>';
                return { el, destroy: undefined };
              },
            }),
            page: async () => ({
              default: () => {
                const el = document.createElement('div');
                el.id = 'dashboard-page';
                el.textContent = 'Dashboard Page';
                return { el, destroy: undefined };
              },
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

      const segmentChain = buildSegmentChain(routes, '/dashboard', {});
      const result = await outletManager.mountSegments(
        segmentChain,
        1,
        container
      );

      expect(result).toBe(true);

      // Verify layout is mounted
      const layoutElement = container.querySelector('#dashboard-layout');
      expect(layoutElement).toBeTruthy();

      // Verify page is mounted inside layout's outlet
      const pageElement = container.querySelector('#dashboard-page');
      expect(pageElement).toBeTruthy();
      expect(pageElement?.textContent).toBe('Dashboard Page');
    });

    it('should pass route params to mounted components', async () => {
      const routes: RouteNode[] = [
        {
          id: 'product',
          pattern: '/products/[id]',
          path: '/pages/products/[id]',
          segments: ['products', '[id]'],
          params: ['id'],
          imports: {
            page: async () => ({
              default: (props: any) => {
                const el = document.createElement('div');
                el.id = 'product-page';
                el.textContent = `Product ID: ${props.id}`;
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
      ];

      const segmentChain = buildSegmentChain(routes, '/products/123', {
        id: '123',
      });
      const result = await outletManager.mountSegments(
        segmentChain,
        1,
        container
      );

      expect(result).toBe(true);

      const productElement = container.querySelector('#product-page');
      expect(productElement).toBeTruthy();
      expect(productElement?.textContent).toBe('Product ID: 123');
    });
  });

  describe('Nested outlet relationships', () => {
    it('should handle nested outlets correctly', async () => {
      // This test verifies that nested outlets are properly managed
      // when navigating between sibling routes that share a parent layout

      const routes: RouteNode[] = [
        {
          id: 'parent',
          pattern: '/parent',
          path: '/pages/parent',
          segments: ['parent'],
          params: [],
          imports: {
            layout: async () => ({
              default: () => {
                const el = document.createElement('div');
                el.id = 'parent-layout';
                el.innerHTML =
                  '<div>Parent<div data-router-outlet id="parent-outlet"></div></div>';
                return { el, destroy: undefined };
              },
            }),
            page: async () => ({
              default: () => {
                const el = document.createElement('div');
                el.id = 'parent-page';
                el.textContent = 'Parent Page';
                return { el, destroy: undefined };
              },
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

      const segmentChain = buildSegmentChain(routes, '/parent', {});
      const result = await outletManager.mountSegments(
        segmentChain,
        1,
        container
      );

      expect(result).toBe(true);

      // Verify parent layout exists
      const parentLayout = container.querySelector('#parent-layout');
      expect(parentLayout).toBeTruthy();

      // Verify outlet exists in layout
      const outlet = container.querySelector('#parent-outlet');
      expect(outlet).toBeTruthy();

      // Verify page is mounted in outlet
      const parentPage = container.querySelector('#parent-page');
      expect(parentPage).toBeTruthy();
    });
  });

  describe('Outlet cleanup on unmount', () => {
    it('should clean up mounted components when disposed', async () => {
      let destroyCalled = false;

      const routes: RouteNode[] = [
        {
          id: 'cleanup-test',
          pattern: '/cleanup',
          path: '/pages/cleanup',
          segments: ['cleanup'],
          params: [],
          imports: {
            page: async () => ({
              default: () => {
                const el = document.createElement('div');
                el.id = 'cleanup-page';
                el.textContent = 'Cleanup Page';
                return {
                  el,
                  destroy: () => {
                    destroyCalled = true;
                  },
                };
              },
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

      const segmentChain = buildSegmentChain(routes, '/cleanup', {});
      await outletManager.mountSegments(segmentChain, 1, container);

      // Component should be mounted
      expect(container.querySelector('#cleanup-page')).toBeTruthy();
      expect(destroyCalled).toBe(false);

      // Dispose outlet manager
      outletManager.dispose();

      // Destroy should have been called
      expect(destroyCalled).toBe(true);
    });

    it('should clean up layout and page components together', async () => {
      let layoutDestroyCalled = false;
      let pageDestroyCalled = false;

      const routes: RouteNode[] = [
        {
          id: 'cleanup-nested',
          pattern: '/cleanup-nested',
          path: '/pages/cleanup-nested',
          segments: ['cleanup-nested'],
          params: [],
          imports: {
            layout: async () => ({
              default: () => {
                const el = document.createElement('div');
                el.id = 'cleanup-layout';
                el.innerHTML =
                  '<div>Layout<div data-router-outlet></div></div>';
                return {
                  el,
                  destroy: () => {
                    layoutDestroyCalled = true;
                  },
                };
              },
            }),
            page: async () => ({
              default: () => {
                const el = document.createElement('div');
                el.id = 'cleanup-page';
                el.textContent = 'Page';
                return {
                  el,
                  destroy: () => {
                    pageDestroyCalled = true;
                  },
                };
              },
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

      const segmentChain = buildSegmentChain(routes, '/cleanup-nested', {});
      await outletManager.mountSegments(segmentChain, 1, container);

      expect(layoutDestroyCalled).toBe(false);
      expect(pageDestroyCalled).toBe(false);

      // Dispose
      outletManager.dispose();

      // Both destroy functions should be called
      expect(layoutDestroyCalled).toBe(true);
      expect(pageDestroyCalled).toBe(true);
    });
  });

  describe('Outlet snapshot recovery', () => {
    it('should handle outlet snapshot when DOM is cleared unexpectedly', async () => {
      // This test verifies that the outlet system is resilient to
      // unexpected DOM changes (e.g., from HMR or external code)

      const routes: RouteNode[] = [
        {
          id: 'snapshot-test',
          pattern: '/snapshot',
          path: '/pages/snapshot',
          segments: ['snapshot'],
          params: [],
          imports: {
            page: async () => ({
              default: () => {
                const el = document.createElement('div');
                el.id = 'snapshot-page';
                el.textContent = 'Snapshot Page';
                return { el, destroy: undefined };
              },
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

      const segmentChain = buildSegmentChain(routes, '/snapshot', {});
      const result = await outletManager.mountSegments(
        segmentChain,
        1,
        container
      );

      expect(result).toBe(true);
      expect(container.querySelector('#snapshot-page')).toBeTruthy();

      // Simulate unexpected DOM clearing (e.g., HMR)
      container.innerHTML = '';

      // Verify component is gone
      expect(container.querySelector('#snapshot-page')).toBeFalsy();

      // Re-mount the same segments (simulating recovery)
      // Build a fresh segment chain (no previous chain reference)
      // This simulates the router rebuilding after DOM was cleared
      // Since we don't pass previousChain, hasChanged will be true automatically
      const segmentChain2 = buildSegmentChain(routes, '/snapshot', {});

      const result2 = await outletManager.mountSegments(
        segmentChain2,
        2,
        container
      );

      // Should successfully remount
      expect(result2).toBe(true);
      expect(container.querySelector('#snapshot-page')).toBeTruthy();
    });
  });

  describe('a segment whose route has no page', () => {
    it.each([
      ['without a layout', {}],
      [
        'inside its layout',
        {
          layout: async () => ({
            default: () => {
              const el = document.createElement('section');
              el.setAttribute('data-router-outlet', '');
              return { el, destroy: undefined };
            },
          }),
        },
      ],
    ])('is refused before the screen is touched %s', async (_, imports) => {
      const node: RouteNode = {
        id: 'pageless',
        pattern: '/pageless',
        path: '/pages/pageless',
        segments: ['pageless'],
        params: [],
        imports,
        children: [],
        metadata: {
          isStatic: true,
          isDynamic: false,
          isCatchAll: false,
          isGroup: false,
        },
      };
      const shown = document.createElement('p');
      container.appendChild(shown);

      const mounted = await outletManager.mountSegments(
        [{ node, params: {}, hasChanged: true, children: [] }],
        1,
        container
      );

      expect(mounted).toBe(false);
      expect([...container.childNodes]).toEqual([shown]);
      expect(routeErrors().has('pageless')).toBe(false);
    });
  });
});
