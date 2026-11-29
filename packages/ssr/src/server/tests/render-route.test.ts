/**
 * @pithyjs/ssr - renderRoute() Integration Tests
 *
 * Tests the full SSR pipeline: URL → route match → loader execution → render → HTML.
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html, type Component } from '@pithyjs/core';
import type { RouteNode } from '@pithyjs/router';
import { renderRoute } from '../render-route.js';
import { head } from '../../shared/head.js';
import { setRedirect } from '../context.js';
import { isEnvironmentSetup } from '../environment.js';

// =============================================================================
// Test Helpers
// =============================================================================

/**
 * Create a minimal RouteNode for testing
 */
function createRouteNode(
  overrides: Partial<RouteNode> & { pattern: string; id: string }
): RouteNode {
  return {
    path: overrides.path ?? overrides.pattern,
    segments:
      overrides.segments ?? overrides.pattern.split('/').filter(Boolean),
    params: overrides.params ?? [],
    children: overrides.children ?? [],
    metadata: overrides.metadata ?? {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
    },
    imports: overrides.imports ?? {},
    ...overrides,
  };
}

// =============================================================================
// Basic Route Matching Tests
// =============================================================================

describe('renderRoute', () => {
  afterEach(() => {
    expect(isEnvironmentSetup()).toBe(false);
  });

  describe('route matching', () => {
    it('should match a static route and render the component', async () => {
      const App: Component = () => html(`<div>Home Page</div>`);

      const routes: RouteNode[] = [
        createRouteNode({ id: 'home', pattern: '/' }),
        createRouteNode({ id: 'about', pattern: '/about' }),
      ];

      const result = await renderRoute({
        url: '/',
        App,
        routes,
      });

      expect(result.html).toContain('Home Page');
      expect(result.status).toBe(200);
      expect(result.routeMatch).toBeDefined();
      expect(result.routeMatch?.pattern).toBe('/');
    });

    it('should match a nested static route', async () => {
      const App: Component = () => html(`<div>About Page</div>`);

      const routes: RouteNode[] = [
        createRouteNode({ id: 'home', pattern: '/' }),
        createRouteNode({ id: 'about', pattern: '/about' }),
        createRouteNode({ id: 'contact', pattern: '/contact' }),
      ];

      const result = await renderRoute({
        url: '/about',
        App,
        routes,
      });

      expect(result.html).toContain('About Page');
      expect(result.status).toBe(200);
      expect(result.routeMatch?.pattern).toBe('/about');
    });

    it('should return 404 when no route matches', async () => {
      const App: Component = () => html(`<div>Not Found</div>`);

      const routes: RouteNode[] = [
        createRouteNode({ id: 'home', pattern: '/' }),
      ];

      const result = await renderRoute({
        url: '/nonexistent',
        App,
        routes,
      });

      expect(result.html).toContain('Not Found');
      expect(result.status).toBe(404);
      expect(result.routeMatch).toBeUndefined();
    });

    it('should return 404 for empty route tree', async () => {
      const App: Component = () => html(`<div>Empty Routes</div>`);

      const result = await renderRoute({
        url: '/anything',
        App,
        routes: [],
      });

      expect(result.html).toContain('Empty Routes');
      expect(result.status).toBe(404);
      expect(result.routeMatch).toBeUndefined();
      expect(result.loaderResult).toBeUndefined();
    });

    it('should match a dynamic route and extract params', async () => {
      const App: Component = () => html(`<div>User Page</div>`);

      const routes: RouteNode[] = [
        createRouteNode({
          id: 'user',
          pattern: '/users/:id',
          params: ['id'],
          metadata: {
            isStatic: false,
            isDynamic: true,
            isCatchAll: false,
            isGroup: false,
          },
        }),
      ];

      const result = await renderRoute({
        url: '/users/123',
        App,
        routes,
      });

      expect(result.status).toBe(200);
      expect(result.routeMatch?.params).toEqual({ id: '123' });
      expect(result.state.params).toEqual({ id: '123' });
    });

    it('should extract multiple dynamic params', async () => {
      const App: Component = () => html(`<div>Post Page</div>`);

      const routes: RouteNode[] = [
        createRouteNode({
          id: 'post',
          pattern: '/users/:userId/posts/:postId',
          params: ['userId', 'postId'],
          metadata: {
            isStatic: false,
            isDynamic: true,
            isCatchAll: false,
            isGroup: false,
          },
        }),
      ];

      const result = await renderRoute({
        url: '/users/42/posts/99',
        App,
        routes,
      });

      expect(result.status).toBe(200);
      expect(result.routeMatch?.params).toEqual({ userId: '42', postId: '99' });
      expect(result.state.params).toEqual({ userId: '42', postId: '99' });
    });
  });

  // =============================================================================
  // Query Parameter Tests
  // =============================================================================

  describe('query parameters', () => {
    it('should parse query params from URL', async () => {
      const App: Component = () => html(`<div>Search</div>`);

      const routes: RouteNode[] = [
        createRouteNode({ id: 'search', pattern: '/search' }),
      ];

      const result = await renderRoute({
        url: '/search?q=pithy&page=2',
        App,
        routes,
      });

      expect(result.state.query).toEqual({ q: 'pithy', page: '2' });
    });

    it('should handle URLs without query params', async () => {
      const App: Component = () => html(`<div>Home</div>`);

      const routes: RouteNode[] = [
        createRouteNode({ id: 'home', pattern: '/' }),
      ];

      const result = await renderRoute({
        url: '/',
        App,
        routes,
      });

      expect(result.state.query).toEqual({});
    });

    it('should parse query params even for 404 routes', async () => {
      const App: Component = () => html(`<div>Not Found</div>`);

      const routes: RouteNode[] = [
        createRouteNode({ id: 'home', pattern: '/' }),
      ];

      const result = await renderRoute({
        url: '/missing?ref=test',
        App,
        routes,
      });

      expect(result.status).toBe(404);
      expect(result.state.query).toEqual({ ref: 'test' });
    });
  });

  // =============================================================================
  // Loader Execution Tests
  // =============================================================================

  describe('loader execution', () => {
    it('should execute route loaders and pass data to renderToString', async () => {
      const App: Component = () => html(`<div>Dashboard</div>`);

      const dashboardLoader = vi
        .fn()
        .mockResolvedValue({ stats: { views: 1000 } });

      const routes: RouteNode[] = [
        createRouteNode({
          id: 'dashboard',
          pattern: '/dashboard',
          imports: {
            loader: () => Promise.resolve({ default: dashboardLoader }),
          },
          metadata: {
            isStatic: true,
            isDynamic: false,
            isCatchAll: false,
            isGroup: false,
            hasLoader: true,
          },
        }),
      ];

      const result = await renderRoute({
        url: '/dashboard',
        App,
        routes,
      });

      expect(result.status).toBe(200);
      expect(dashboardLoader).toHaveBeenCalled();
      expect(result.loaderResult).toBeDefined();
      expect(result.loaderResult?.success).toBe(true);
      expect(result.state.loaderData).toHaveProperty('dashboard');
      expect(result.state.loaderData['dashboard']).toEqual({
        stats: { views: 1000 },
      });
    });

    it('should pass params and query to loaders', async () => {
      const App: Component = () => html(`<div>User</div>`);

      const userLoader = vi.fn().mockResolvedValue({ name: 'Alice' });

      const routes: RouteNode[] = [
        createRouteNode({
          id: 'user',
          pattern: '/users/:id',
          params: ['id'],
          imports: {
            loader: () => Promise.resolve({ default: userLoader }),
          },
          metadata: {
            isStatic: false,
            isDynamic: true,
            isCatchAll: false,
            isGroup: false,
            hasLoader: true,
          },
        }),
      ];

      const result = await renderRoute({
        url: '/users/42?tab=posts',
        App,
        routes,
      });

      expect(userLoader).toHaveBeenCalledWith(
        expect.objectContaining({
          params: { id: '42' },
          query: { tab: 'posts' },
        })
      );
      expect(result.state.loaderData['user']).toEqual({ name: 'Alice' });
    });

    it('should handle loader errors with 500 status', async () => {
      const App: Component = () => html(`<div>Error Page</div>`);

      const failingLoader = vi
        .fn()
        .mockRejectedValue(new Error('DB connection failed'));

      const routes: RouteNode[] = [
        createRouteNode({
          id: 'data',
          pattern: '/data',
          imports: {
            loader: () => Promise.resolve({ default: failingLoader }),
          },
          metadata: {
            isStatic: true,
            isDynamic: false,
            isCatchAll: false,
            isGroup: false,
            hasLoader: true,
          },
        }),
      ];

      const result = await renderRoute({
        url: '/data',
        App,
        routes,
      });

      expect(result.status).toBe(500);
      expect(result.loaderResult?.success).toBe(false);
      expect(result.loaderResult?.firstError?.message).toBe(
        'DB connection failed'
      );
    });

    it('should continue on loader error when continueOnError is true', async () => {
      const App: Component = () => html(`<div>Page</div>`);

      const failingLoader = vi.fn().mockRejectedValue(new Error('fail'));
      const successLoader = vi.fn().mockResolvedValue({ ok: true });

      const routes: RouteNode[] = [
        createRouteNode({
          id: 'root',
          pattern: '/',
          imports: {
            loader: () => Promise.resolve({ default: failingLoader }),
          },
          children: [
            createRouteNode({
              id: 'child',
              pattern: '/child',
              imports: {
                loader: () => Promise.resolve({ default: successLoader }),
              },
              metadata: {
                isStatic: true,
                isDynamic: false,
                isCatchAll: false,
                isGroup: false,
                hasLoader: true,
              },
            }),
          ],
          metadata: {
            isStatic: true,
            isDynamic: false,
            isCatchAll: false,
            isGroup: false,
            hasLoader: true,
          },
        }),
      ];

      const result = await renderRoute({
        url: '/child',
        App,
        routes,
        continueOnError: true,
      });

      // Both loaders should have been called despite first one failing
      expect(failingLoader).toHaveBeenCalled();
      expect(successLoader).toHaveBeenCalled();
      expect(result.loaderResult?.success).toBe(false);
    });

    it('should not have loaderResult when route has no loaders', async () => {
      const App: Component = () => html(`<div>Static Page</div>`);

      const routes: RouteNode[] = [
        createRouteNode({ id: 'static', pattern: '/static' }),
      ];

      const result = await renderRoute({
        url: '/static',
        App,
        routes,
      });

      expect(result.status).toBe(200);
      expect(result.loaderResult).toBeUndefined();
    });
  });

  // =============================================================================
  // Cache Control Tests
  // =============================================================================

  describe('cache control', () => {
    it('should generate cache control header from loader hints', async () => {
      const App: Component = () => html(`<div>Cached</div>`);

      const loader = vi.fn().mockResolvedValue({ data: 'cached' });

      const routes: RouteNode[] = [
        createRouteNode({
          id: 'cached',
          pattern: '/cached',
          imports: {
            loader: () => Promise.resolve({ default: loader }),
            config: () =>
              Promise.resolve({ cache: { strategy: 'swr', ttl: 60000 } }),
          },
          metadata: {
            isStatic: true,
            isDynamic: false,
            isCatchAll: false,
            isGroup: false,
            hasLoader: true,
          },
        }),
      ];

      const result = await renderRoute({
        url: '/cached',
        App,
        routes,
      });

      expect(result.cacheControl).toBeDefined();
      expect(typeof result.cacheControl).toBe('string');
    });

    it('should not have cache control when no loaders', async () => {
      const App: Component = () => html(`<div>No Cache</div>`);

      const routes: RouteNode[] = [
        createRouteNode({ id: 'page', pattern: '/page' }),
      ];

      const result = await renderRoute({
        url: '/page',
        App,
        routes,
      });

      expect(result.cacheControl).toBeUndefined();
    });
  });

  // =============================================================================
  // Head API Integration Tests
  // =============================================================================

  describe('head() integration', () => {
    it('should collect head() calls during route rendering', async () => {
      const App: Component = () => {
        head({
          title: 'Dashboard',
          meta: [
            { name: 'description', content: 'Dashboard overview' },
            { property: 'og:title', content: 'Dashboard' },
          ],
        });
        return html(`<div>Dashboard</div>`);
      };

      const routes: RouteNode[] = [
        createRouteNode({ id: 'dashboard', pattern: '/dashboard' }),
      ];

      const result = await renderRoute({
        url: '/dashboard',
        App,
        routes,
      });

      expect(result.head.title).toBe('Dashboard');
      expect(result.head.meta).toContainEqual({
        name: 'description',
        content: 'Dashboard overview',
      });
      expect(result.head.meta).toContainEqual({
        property: 'og:title',
        content: 'Dashboard',
      });
    });

    it('should allow initial head state to be overridden by head() calls', async () => {
      const App: Component = () => {
        head({ title: 'Route Title' });
        return html(`<div>Content</div>`);
      };

      const routes: RouteNode[] = [
        createRouteNode({ id: 'page', pattern: '/page' }),
      ];

      const result = await renderRoute({
        url: '/page',
        App,
        routes,
        head: { title: 'Initial Title' },
      });

      expect(result.head.title).toBe('Route Title');
    });
  });

  // =============================================================================
  // Redirect Tests
  // =============================================================================

  describe('redirects', () => {
    it('should capture redirects set during rendering', async () => {
      const App: Component = () => {
        setRedirect('/login', 302);
        return html(`<div>Redirecting</div>`);
      };

      const routes: RouteNode[] = [
        createRouteNode({ id: 'protected', pattern: '/protected' }),
      ];

      const result = await renderRoute({
        url: '/protected',
        App,
        routes,
      });

      expect(result.redirectTo).toBe('/login');
      expect(result.status).toBe(302);
    });
  });

  // =============================================================================
  // Signal Rendering in Route Context
  // =============================================================================

  describe('signal rendering in routes', () => {
    it('should render signals from loader data', async () => {
      const App: Component = () => {
        const username = signal('Alice');
        return html(`<div>User: {{ username() }}</div>`, { username });
      };

      const routes: RouteNode[] = [
        createRouteNode({ id: 'profile', pattern: '/profile' }),
      ];

      const result = await renderRoute({
        url: '/profile',
        App,
        routes,
      });

      expect(result.html).toMatch(/User:\s*(?:<!--t-->)?Alice(?:<!--\/t-->)?/);
    });

    it('should render structural directives in route context', async () => {
      const App: Component = () => {
        const items = signal(['React', 'Vue', 'PithyJS']);
        return html(
          `<ul>
            <li @for="item of items()" track="item">{{ item() }}</li>
          </ul>`,
          { items }
        );
      };

      const routes: RouteNode[] = [
        createRouteNode({ id: 'list', pattern: '/list' }),
      ];

      const result = await renderRoute({
        url: '/list',
        App,
        routes,
      });

      expect(result.html).toContain('React');
      expect(result.html).toContain('Vue');
      expect(result.html).toContain('PithyJS');
    });

    it('should render conditionals in route context', async () => {
      const App: Component = () => {
        const isAdmin = signal(true);
        return html(
          `<div>
            <span @if="isAdmin()">Admin Panel</span>
            <span @else>Access Denied</span>
          </div>`,
          { isAdmin }
        );
      };

      const routes: RouteNode[] = [
        createRouteNode({ id: 'admin', pattern: '/admin' }),
      ];

      const result = await renderRoute({
        url: '/admin',
        App,
        routes,
      });

      expect(result.html).toContain('Admin Panel');
      expect(result.html).not.toContain('Access Denied');
    });
  });

  // =============================================================================
  // Nested Route Tests
  // =============================================================================

  describe('nested routes', () => {
    it('should match nested routes in route tree', async () => {
      const App: Component = () => html(`<div>Settings</div>`);

      const routes: RouteNode[] = [
        createRouteNode({
          id: 'dashboard',
          pattern: '/dashboard',
          children: [
            createRouteNode({
              id: 'settings',
              pattern: '/dashboard/settings',
            }),
          ],
        }),
      ];

      const result = await renderRoute({
        url: '/dashboard/settings',
        App,
        routes,
      });

      expect(result.status).toBe(200);
      expect(result.routeMatch?.pattern).toBe('/dashboard/settings');
    });

    it('should execute parent and child loaders for nested routes', async () => {
      const App: Component = () => html(`<div>Content</div>`);

      const parentLoader = vi.fn().mockResolvedValue({ layout: 'main' });
      const childLoader = vi.fn().mockResolvedValue({ page: 'settings' });

      const routes: RouteNode[] = [
        createRouteNode({
          id: 'dashboard',
          pattern: '/dashboard',
          imports: {
            loader: () => Promise.resolve({ default: parentLoader }),
          },
          metadata: {
            isStatic: true,
            isDynamic: false,
            isCatchAll: false,
            isGroup: false,
            hasLoader: true,
          },
          children: [
            createRouteNode({
              id: 'settings',
              pattern: '/dashboard/settings',
              imports: {
                loader: () => Promise.resolve({ default: childLoader }),
              },
              metadata: {
                isStatic: true,
                isDynamic: false,
                isCatchAll: false,
                isGroup: false,
                hasLoader: true,
              },
            }),
          ],
        }),
      ];

      const result = await renderRoute({
        url: '/dashboard/settings',
        App,
        routes,
      });

      expect(parentLoader).toHaveBeenCalled();
      expect(childLoader).toHaveBeenCalled();
      expect(result.state.loaderData).toHaveProperty('dashboard');
      expect(result.state.loaderData).toHaveProperty('settings');
    });
  });

  // =============================================================================
  // Error Handling Tests
  // =============================================================================

  describe('error handling', () => {
    it('should propagate component render errors', async () => {
      const App: Component = () => {
        throw new Error('Render failed');
      };

      const routes: RouteNode[] = [
        createRouteNode({ id: 'home', pattern: '/' }),
      ];

      await expect(
        renderRoute({
          url: '/',
          App,
          routes,
        })
      ).rejects.toThrow('Render failed');
    });

    it('should clean up environment after error', async () => {
      const App: Component = () => {
        throw new Error('Cleanup test');
      };

      const routes: RouteNode[] = [
        createRouteNode({ id: 'home', pattern: '/' }),
      ];

      try {
        await renderRoute({ url: '/', App, routes });
      } catch {
        // Expected
      }

      expect(isEnvironmentSetup()).toBe(false);
    });

    it('should handle custom initial status code', async () => {
      const App: Component = () => html(`<div>Custom Status</div>`);

      const routes: RouteNode[] = [
        createRouteNode({ id: 'home', pattern: '/' }),
      ];

      const result = await renderRoute({
        url: '/',
        App,
        routes,
        status: 201,
      });

      expect(result.status).toBe(201);
    });

    it('should not override custom status with 404 when route matches', async () => {
      const App: Component = () => html(`<div>Page</div>`);

      const routes: RouteNode[] = [
        createRouteNode({ id: 'home', pattern: '/' }),
      ];

      const result = await renderRoute({
        url: '/',
        App,
        routes,
        status: 201,
      });

      expect(result.status).toBe(201);
    });
  });

  // =============================================================================
  // Result Structure Tests
  // =============================================================================

  describe('result structure', () => {
    it('should return complete RenderRouteResult for matched route', async () => {
      const App: Component = () => html(`<div>Page</div>`);

      const routes: RouteNode[] = [
        createRouteNode({ id: 'home', pattern: '/' }),
      ];

      const result = await renderRoute({
        url: '/',
        App,
        routes,
      });

      // Standard RenderResult fields
      expect(result).toHaveProperty('html');
      expect(result).toHaveProperty('head');
      expect(result).toHaveProperty('state');
      expect(result).toHaveProperty('status');
      expect(result).toHaveProperty('timing');

      // Route-specific fields
      expect(result).toHaveProperty('routeMatch');
      expect(result.routeMatch).toBeDefined();
    });

    it('should return complete RenderRouteResult for 404', async () => {
      const App: Component = () => html(`<div>Not Found</div>`);

      const routes: RouteNode[] = [
        createRouteNode({ id: 'home', pattern: '/' }),
      ];

      const result = await renderRoute({
        url: '/unknown',
        App,
        routes,
      });

      expect(result.html).toContain('Not Found');
      expect(result.status).toBe(404);
      expect(result.routeMatch).toBeUndefined();
      expect(result.loaderResult).toBeUndefined();
      expect(result.cacheControl).toBeUndefined();
    });

    it('should include timing information with routeMatch and loaders', async () => {
      const App: Component = () => html(`<div>Timed</div>`);

      const loader = vi.fn().mockResolvedValue({ data: 'timed' });

      const routes: RouteNode[] = [
        createRouteNode({
          id: 'home',
          pattern: '/',
          imports: {
            loader: () => Promise.resolve({ default: loader }),
          },
          metadata: {
            isStatic: true,
            isDynamic: false,
            isCatchAll: false,
            isGroup: false,
            hasLoader: true,
          },
        }),
      ];

      const result = await renderRoute({
        url: '/',
        App,
        routes,
      });

      expect(result.timing).toBeDefined();
      expect(result.timing?.total).toBeGreaterThanOrEqual(0);
      expect(result.timing?.render).toBeGreaterThanOrEqual(0);
      // P3: renderRoute now populates routeMatch and loaders timing
      expect(result.timing?.routeMatch).toBeGreaterThanOrEqual(0);
      expect(result.timing?.loaders).toBeGreaterThanOrEqual(0);
      // Total should include all phases: routeMatch + loaders + render
      expect(result.timing?.total).toBeGreaterThanOrEqual(
        (result.timing?.routeMatch ?? 0) +
          (result.timing?.loaders ?? 0) +
          (result.timing?.render ?? 0)
      );
    });

    it('should serialize URL in state', async () => {
      const App: Component = () => html(`<div>Page</div>`);

      const routes: RouteNode[] = [
        createRouteNode({ id: 'page', pattern: '/page' }),
      ];

      const result = await renderRoute({
        url: '/page?foo=bar',
        App,
        routes,
      });

      expect(result.state.url).toBe('/page?foo=bar');
    });
  });

  // =============================================================================
  // Pass-through Options Tests
  // =============================================================================

  describe('pass-through options', () => {
    it('should pass context to renderToString', async () => {
      // App reads a value from the component context (set via renderRoute's context option).
      // If context forwarding works, the rendered HTML will contain the context value.
      // If not, it will contain the fallback.
      const App: Component = () => {
        const ctx = (globalThis as Record<string, unknown>)
          .__getComponentContext
          ? (
              (globalThis as Record<string, unknown>)
                .__getComponentContext as () =>
                | Record<string, unknown>
                | undefined
            )()
          : undefined;
        const greeting = String(ctx?.greeting ?? 'no context');
        return html(`<div>${greeting}</div>`);
      };

      const routes: RouteNode[] = [
        createRouteNode({ id: 'home', pattern: '/' }),
      ];

      const result = await renderRoute({
        url: '/',
        App,
        routes,
        context: { greeting: 'Hello from context' },
      });

      expect(result.html).toContain('Hello from context');
      expect(result.html).not.toContain('no context');
      expect(result.status).toBe(200);
    });

    it('should pass appId to renderToString', async () => {
      const App: Component = () => html(`<div>Custom Container</div>`);

      const routes: RouteNode[] = [
        createRouteNode({ id: 'home', pattern: '/' }),
      ];

      const result = await renderRoute({
        url: '/',
        App,
        routes,
        appId: 'my-app',
      });

      // appId changes the container element ID; rendering should still work
      expect(result.html).toContain('Custom Container');
      expect(result.status).toBe(200);
    });

    it('should pass loaderTimeout to executeSSRLoaders', async () => {
      const App: Component = () => html(`<div>Timeout Test</div>`);

      // First loader takes 50ms (longer than 10ms timeout)
      const slowParentLoader = vi
        .fn()
        .mockImplementation(
          () =>
            new Promise(resolve =>
              setTimeout(() => resolve({ parent: true }), 50)
            )
        );
      // Second loader should be aborted because timeout fires during first loader
      const childLoader = vi.fn().mockResolvedValue({ child: true });

      const routes: RouteNode[] = [
        createRouteNode({
          id: 'parent',
          pattern: '/parent',
          imports: {
            loader: () => Promise.resolve({ default: slowParentLoader }),
          },
          metadata: {
            isStatic: true,
            isDynamic: false,
            isCatchAll: false,
            isGroup: false,
            hasLoader: true,
          },
          children: [
            createRouteNode({
              id: 'child',
              pattern: '/parent/child',
              imports: {
                loader: () => Promise.resolve({ default: childLoader }),
              },
              metadata: {
                isStatic: true,
                isDynamic: false,
                isCatchAll: false,
                isGroup: false,
                hasLoader: true,
              },
            }),
          ],
        }),
      ];

      const result = await renderRoute({
        url: '/parent/child',
        App,
        routes,
        loaderTimeout: 10, // 10ms timeout — parent loader takes 50ms
        continueOnError: true, // So we can see both results
      });

      // Parent loader takes 50ms but 10ms timeout fires during its execution, so the child loader is aborted before it starts
      expect(result.loaderResult).toBeDefined();
      expect(result.loaderResult?.success).toBe(false);
      expect(result.loaderResult?.firstError?.isTimeout).toBe(true);
      expect(result.loaderResult?.firstError?.isAborted).toBe(true);
    });

    it('should pass AbortSignal and abort loader execution', async () => {
      const App: Component = () => html(`<div>Aborted</div>`);

      const neverResolveLoader = vi.fn().mockImplementation(
        () => new Promise(() => {}) // Never resolves
      );

      const routes: RouteNode[] = [
        createRouteNode({
          id: 'abortable',
          pattern: '/abortable',
          imports: {
            loader: () => Promise.resolve({ default: neverResolveLoader }),
          },
          metadata: {
            isStatic: true,
            isDynamic: false,
            isCatchAll: false,
            isGroup: false,
            hasLoader: true,
          },
        }),
      ];

      // Create an already-aborted signal
      const controller = new AbortController();
      controller.abort();

      const result = await renderRoute({
        url: '/abortable',
        App,
        routes,
        signal: controller.signal,
      });

      expect(result.status).toBe(500);
      expect(result.loaderResult?.success).toBe(false);
      expect(result.loaderResult?.firstError?.isAborted).toBe(true);
    });
  });

  // =============================================================================
  // Catch-all Route Tests
  // =============================================================================

  describe('catch-all routes', () => {
    it('should match catch-all routes', async () => {
      const App: Component = () => html(`<div>Docs</div>`);

      const routes: RouteNode[] = [
        createRouteNode({ id: 'home', pattern: '/' }),
        createRouteNode({
          id: 'docs',
          pattern: '/docs/[...path]',
          params: ['path'],
          metadata: {
            isStatic: false,
            isDynamic: false,
            isCatchAll: true,
            isGroup: false,
          },
        }),
      ];

      const result = await renderRoute({
        url: '/docs/getting-started/install',
        App,
        routes,
      });

      expect(result.status).toBe(200);
      expect(result.routeMatch?.pattern).toBe('/docs/[...path]');
    });
  });
});
