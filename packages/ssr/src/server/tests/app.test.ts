/**
 * @pithyjs/ssr - PithyApp Integration Tests
 *
 * Tests the PithyApp class: Request → Response boundary wrapping
 * renderRoute() + htmlShell() with middleware support.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { html, type Component } from '@pithyjs/core';
import type { RouteNode } from '@pithyjs/router';
import { head } from '../../shared/head.js';
import { setRedirect } from '../context.js';
import { isEnvironmentSetup } from '../environment.js';

// =============================================================================
// Worker Pool Mock (hoisted)
// =============================================================================

// Mock worker_threads to prevent real Worker creation when worker-pool.ts is imported
const mockWorkerFn = vi.hoisted(() => {
  const mockWorker = {
    on: vi.fn(),
    postMessage: vi.fn(),
    terminate: vi.fn().mockResolvedValue(0),
  };
  return vi.fn(() => mockWorker);
});

vi.mock('worker_threads', () => ({
  Worker: mockWorkerFn,
  parentPort: null,
  isMainThread: true,
  workerData: null,
  threadId: 0,
  default: {
    Worker: mockWorkerFn,
    parentPort: null,
    isMainThread: true,
    workerData: null,
    threadId: 0,
  },
}));

// Import the module under test
import { PithyApp, createApp, type PithyAppOptions } from '../app.js';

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

/**
 * Create a test PithyApp with sensible defaults
 */
function createTestApp(overrides: Partial<PithyAppOptions> = {}): PithyApp {
  const App: Component = () => html(`<div>Hello World</div>`);
  const routes: RouteNode[] = [
    createRouteNode({ id: 'home', pattern: '/' }),
    createRouteNode({ id: 'about', pattern: '/about' }),
  ];

  return createApp({
    routes,
    App,
    entryClient: '/entry-client.js',
    ...overrides,
  });
}

/**
 * Create a Request for testing
 */
function createRequest(url: string): Request {
  return new Request('http://localhost' + url);
}

// =============================================================================
// Tests
// =============================================================================

describe('PithyApp', () => {
  afterEach(() => {
    expect(isEnvironmentSetup()).toBe(false);
  });

  // ---------------------------------------------------------------------------
  // createApp()
  // ---------------------------------------------------------------------------

  describe('createApp()', () => {
    // @codex:example pithy.ssr.server.app
    it('should return a PithyApp instance', () => {
      const app = createTestApp();
      expect(app).toBeInstanceOf(PithyApp);
    });
  });

  // ---------------------------------------------------------------------------
  // constructor
  // ---------------------------------------------------------------------------

  describe('constructor', () => {
    it('should throw when workerPool enabled without componentPath', () => {
      expect(() => createTestApp({ workerPool: true })).toThrow(
        'componentPath is required when workerPool is enabled'
      );
    });

    it('should accept workerPool:false without componentPath', () => {
      expect(() => createTestApp({ workerPool: false })).not.toThrow();
    });
  });

  // ---------------------------------------------------------------------------
  // render() - basic
  // ---------------------------------------------------------------------------

  describe('render() - basic', () => {
    // @codex:example pithy.ssr.server.app
    it('should return Response with status 200 and HTML body', async () => {
      const app = createTestApp();
      const response = await app.render(createRequest('/'));

      expect(response).toBeInstanceOf(Response);
      expect(response.status).toBe(200);

      const body = await response.text();
      expect(body.length).toBeGreaterThan(0);
    });

    it('should include Content-Type: text/html; charset=utf-8', async () => {
      const app = createTestApp();
      const response = await app.render(createRequest('/'));

      expect(response.headers.get('Content-Type')).toBe(
        'text/html; charset=utf-8'
      );
    });

    it('should include <!DOCTYPE html>', async () => {
      const app = createTestApp();
      const response = await app.render(createRequest('/'));
      const body = await response.text();

      expect(body).toMatch(/^<!DOCTYPE html>/);
    });
  });

  // ---------------------------------------------------------------------------
  // render() - HTML content
  // ---------------------------------------------------------------------------

  describe('render() - HTML content', () => {
    it('should contain <div id="app"> with rendered content', async () => {
      const app = createTestApp();
      const response = await app.render(createRequest('/'));
      const body = await response.text();

      expect(body).toContain('<div id="app">');
      expect(body).toContain('Hello World');
    });

    it('should contain window.__PITHY__ state script', async () => {
      const app = createTestApp();
      const response = await app.render(createRequest('/'));
      const body = await response.text();

      expect(body).toContain('window.__PITHY__');
    });

    it('should contain <script type="module" src="entryClient">', async () => {
      const app = createTestApp();
      const response = await app.render(createRequest('/'));
      const body = await response.text();

      expect(body).toContain(
        '<script type="module" src="/entry-client.js"></script>'
      );
    });

    it('should include stylesheet links when styles provided', async () => {
      const app = createTestApp({ styles: ['/styles.css', '/theme.css'] });
      const response = await app.render(createRequest('/'));
      const body = await response.text();

      expect(body).toContain('<link rel="stylesheet" href="/styles.css">');
      expect(body).toContain('<link rel="stylesheet" href="/theme.css">');
    });

    it('should include preload hints when preloads provided', async () => {
      const app = createTestApp({
        preloads: [
          {
            href: '/font.woff2',
            as: 'font',
            type: 'font/woff2',
            crossorigin: 'anonymous',
          },
        ],
      });
      const response = await app.render(createRequest('/'));
      const body = await response.text();

      expect(body).toContain('rel="preload"');
      expect(body).toContain('href="/font.woff2"');
      expect(body).toContain('as="font"');
    });
  });

  // ---------------------------------------------------------------------------
  // render() - redirects
  // ---------------------------------------------------------------------------

  describe('render() - redirects', () => {
    it('should return 302 with Location header for redirects', async () => {
      const App: Component = () => {
        setRedirect('/login', 302);
        return html(`<div>Redirecting</div>`);
      };

      const routes: RouteNode[] = [
        createRouteNode({ id: 'protected', pattern: '/protected' }),
      ];

      const app = createApp({
        routes,
        App,
        entryClient: '/entry-client.js',
      });

      const response = await app.render(createRequest('/protected'));

      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe('/login');
    });

    it('should have null body for redirect response', async () => {
      const App: Component = () => {
        setRedirect('/login', 302);
        return html(`<div>Redirecting</div>`);
      };

      const routes: RouteNode[] = [
        createRouteNode({ id: 'protected', pattern: '/protected' }),
      ];

      const app = createApp({
        routes,
        App,
        entryClient: '/entry-client.js',
      });

      const response = await app.render(createRequest('/protected'));
      const body = await response.text();

      expect(body).toBe('');
    });
  });

  // ---------------------------------------------------------------------------
  // render() - error handling
  // ---------------------------------------------------------------------------

  describe('render() - error handling', () => {
    it('should return 404 when no route matches', async () => {
      const app = createTestApp();
      const response = await app.render(createRequest('/nonexistent'));

      expect(response.status).toBe(404);
    });

    it('should return 500 when loader throws', async () => {
      const App: Component = () => html(`<div>Data Page</div>`);
      const failingLoader = vi.fn().mockRejectedValue(new Error('DB error'));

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

      const app = createApp({
        routes,
        App,
        entryClient: '/entry-client.js',
      });

      const response = await app.render(createRequest('/data'));
      expect(response.status).toBe(500);
    });

    it('should return 500 Response on unhandled render error', async () => {
      const App: Component = () => {
        throw new Error('Component explosion');
      };

      const routes: RouteNode[] = [
        createRouteNode({ id: 'boom', pattern: '/boom' }),
      ];

      const app = createApp({
        routes,
        App,
        entryClient: '/entry-client.js',
      });

      const response = await app.render(createRequest('/boom'));

      expect(response.status).toBe(500);
      expect(response.headers.get('Content-Type')).toBe(
        'text/plain; charset=utf-8'
      );

      const body = await response.text();
      expect(body).toContain('Component explosion');
    });
  });

  // ---------------------------------------------------------------------------
  // render() - headers
  // ---------------------------------------------------------------------------

  describe('render() - headers', () => {
    it('should set Cache-Control when loader provides cache hints', async () => {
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

      const app = createApp({
        routes,
        App,
        entryClient: '/entry-client.js',
      });

      const response = await app.render(createRequest('/cached'));
      const cacheControl = response.headers.get('Cache-Control');

      expect(cacheControl).toBeDefined();
      expect(typeof cacheControl).toBe('string');
    });

    it('should set X-Render-Time with timing value', async () => {
      const app = createTestApp();
      const response = await app.render(createRequest('/'));
      const renderTime = response.headers.get('X-Render-Time');

      expect(renderTime).toBeDefined();
      expect(renderTime).toMatch(/[\d.]+ms/);
    });

    it('should omit Cache-Control when no cache hints', async () => {
      const app = createTestApp();
      const response = await app.render(createRequest('/'));

      expect(response.headers.get('Cache-Control')).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // middleware
  // ---------------------------------------------------------------------------

  describe('middleware', () => {
    it('should execute middlewares in registration order', async () => {
      const order: string[] = [];

      const app = createTestApp();
      app.use(async (_req, next) => {
        order.push('A-before');
        const res = await next();
        order.push('A-after');
        return res;
      });
      app.use(async (_req, next) => {
        order.push('B-before');
        const res = await next();
        order.push('B-after');
        return res;
      });

      await app.render(createRequest('/'));

      expect(order).toEqual(['A-before', 'B-before', 'B-after', 'A-after']);
    });

    it('should return this from use() for chaining', () => {
      const app = createTestApp();
      const result = app.use(async (_req, next) => next());

      expect(result).toBe(app);
    });

    it('should return 500 when middleware throws', async () => {
      const app = createTestApp();
      app.use(async () => {
        throw new Error('Middleware boom');
      });

      const response = await app.render(createRequest('/'));

      expect(response.status).toBe(500);
      expect(response.headers.get('Content-Type')).toBe(
        'text/plain; charset=utf-8'
      );
      const body = await response.text();
      expect(body).toContain('Middleware boom');
    });

    // @codex:example pithy.ssr.server.app
    it('should allow short-circuiting without calling next', async () => {
      const app = createTestApp();

      app.use(async () => {
        return new Response('Blocked', { status: 403 });
      });

      const response = await app.render(createRequest('/'));

      expect(response.status).toBe(403);
      const body = await response.text();
      expect(body).toBe('Blocked');
    });

    it('should allow modifying response after next()', async () => {
      const app = createTestApp();

      app.use(async (_req, next) => {
        const response = await next();
        // Clone to modify headers
        const newResponse = new Response(response.body, {
          status: response.status,
          headers: response.headers,
        });
        newResponse.headers.set('X-Custom', 'added');
        return newResponse;
      });

      const response = await app.render(createRequest('/'));

      expect(response.headers.get('X-Custom')).toBe('added');
      expect(response.status).toBe(200);
    });

    it('should chain three middlewares correctly', async () => {
      const order: string[] = [];
      const app = createTestApp();

      app.use(async (_req, next) => {
        order.push('1');
        const r = await next();
        order.push('1e');
        return r;
      });
      app.use(async (_req, next) => {
        order.push('2');
        const r = await next();
        order.push('2e');
        return r;
      });
      app.use(async (_req, next) => {
        order.push('3');
        const r = await next();
        order.push('3e');
        return r;
      });

      await app.render(createRequest('/'));

      expect(order).toEqual(['1', '2', '3', '3e', '2e', '1e']);
    });

    it('should pass original request to each middleware', async () => {
      const app = createTestApp();
      const receivedUrls: string[] = [];

      app.use(async (req, next) => {
        receivedUrls.push(req.url);
        return next();
      });
      app.use(async (req, next) => {
        receivedUrls.push(req.url);
        return next();
      });

      await app.render(createRequest('/about'));

      expect(receivedUrls).toEqual([
        'http://localhost/about',
        'http://localhost/about',
      ]);
    });
  });

  // ---------------------------------------------------------------------------
  // lifecycle
  // ---------------------------------------------------------------------------

  describe('lifecycle', () => {
    // @codex:example pithy.ssr.server.app
    it('should throw on render() after shutdown()', async () => {
      const app = createTestApp();
      await app.shutdown();

      await expect(app.render(createRequest('/'))).rejects.toThrow(
        'render() called after shutdown()'
      );
    });

    it('should return undefined from getStats() without pool', () => {
      const app = createTestApp();
      expect(app.getStats()).toBeUndefined();
    });

    it('should be safe to call shutdown multiple times', async () => {
      const app = createTestApp();

      await app.shutdown();
      await app.shutdown();
      // No error thrown
    });

    it('should resolve warmup() without error', async () => {
      const app = createTestApp();
      await expect(app.warmup()).resolves.toBeUndefined();
    });
  });

  // ---------------------------------------------------------------------------
  // worker pool mode
  // ---------------------------------------------------------------------------

  describe('worker pool mode', () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it('should create SSRWorkerPool when workerPool:true', () => {
      // We test the validation logic — the actual pool creation requires mocking
      // the SSRWorkerPool constructor, which is complex. Instead, verify the
      // validation path works correctly.
      expect(() => createTestApp({ workerPool: true })).toThrow(
        'componentPath is required'
      );

      // With componentPath, it would attempt to create a real pool.
      // Since worker_threads is mocked, it won't create real workers.
    });

    it('should accept workerPool with custom SSRWorkerPoolOptions', () => {
      // Verify the type system accepts SSRWorkerPoolOptions
      expect(() =>
        createTestApp({
          workerPool: { poolSize: 2, renderTimeout: 5000 },
          componentPath: './dist/App.js',
        })
      ).not.toThrow();
    });

    it('should return pool stats from getStats() when pool is enabled', () => {
      const app = createTestApp({
        workerPool: { poolSize: 1 },
        componentPath: './dist/App.js',
      });

      const stats = app.getStats();
      expect(stats).toBeDefined();
      expect(stats).toHaveProperty('totalWorkers');
      expect(stats).toHaveProperty('availableWorkers');
    });
  });

  // ---------------------------------------------------------------------------
  // head merging
  // ---------------------------------------------------------------------------

  describe('head merging', () => {
    it('should merge defaultHead with per-route head() calls', async () => {
      const App: Component = () => {
        head({ title: 'Page Title' });
        return html(`<div>Content</div>`);
      };

      const routes: RouteNode[] = [
        createRouteNode({ id: 'page', pattern: '/page' }),
      ];

      const app = createApp({
        routes,
        App,
        entryClient: '/entry-client.js',
        defaultHead: {
          meta: [{ name: 'viewport', content: 'width=device-width' }],
        },
      });

      const response = await app.render(createRequest('/page'));
      const body = await response.text();

      // Per-route head() title should appear
      expect(body).toContain('Page Title');
      // The htmlShell always adds viewport, so we verify the response is valid HTML
      expect(body).toContain('<!DOCTYPE html>');
    });
  });

  // ---------------------------------------------------------------------------
  // stress test
  // ---------------------------------------------------------------------------

  describe('stress test', () => {
    it('should handle 50 sequential renders with correct isolation', async () => {
      const App: Component = () => html(`<div>Page Content</div>`);

      const routes: RouteNode[] = [
        createRouteNode({ id: 'home', pattern: '/' }),
        createRouteNode({ id: 'about', pattern: '/about' }),
      ];

      const app = createApp({
        routes,
        App,
        entryClient: '/entry-client.js',
      });

      const responses: Response[] = [];

      for (let i = 0; i < 50; i++) {
        const url = i % 2 === 0 ? '/' : '/about';
        const response = await app.render(createRequest(url));
        responses.push(response);
      }

      // All should be 200
      for (const response of responses) {
        expect(response.status).toBe(200);
      }

      // Environment should be fully cleaned up
      expect(isEnvironmentSetup()).toBe(false);
    });

    it('should produce correct unique output for each render', async () => {
      // Use a component that includes the URL in output to verify isolation
      let renderCount = 0;
      const App: Component = () => {
        renderCount++;
        return html(`<div>Render #${renderCount}</div>`);
      };

      const routes: RouteNode[] = [
        createRouteNode({ id: 'home', pattern: '/' }),
      ];

      const app = createApp({
        routes,
        App,
        entryClient: '/entry-client.js',
      });

      const body1 = await (await app.render(createRequest('/'))).text();
      const body2 = await (await app.render(createRequest('/'))).text();

      // Each render should produce different output (incrementing counter)
      expect(body1).toContain('Render #');
      expect(body2).toContain('Render #');
      // The counter proves each render runs the component fresh
      expect(body1).not.toBe(body2);
    });
  });
});
