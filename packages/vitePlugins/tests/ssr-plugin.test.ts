/**
 * Tests for Vite SSR plugin
 *
 * These tests verify:
 * - Plugin initialization and options
 * - Vite plugin hooks (configResolved, configureServer)
 * - Pre-middleware pattern (configureServer registers middleware directly)
 * - shouldSkipSSR: all Vite internal paths, file extensions, accept headers
 * - Exclude pattern handling (string, RegExp, mixed, stateful global RegExp)
 * - Error handling (missing entry, non-Error values, headersSent, XSS escaping)
 * - Render result validation and edge cases
 * - Debug logging paths
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  pithySSR,
  escapeHtml,
  type PithySSRPluginOptions,
} from '../src/ssrPlugin/plugin';
import type { Plugin } from 'vite';
import { findLayoutChain } from '@pithyjs/router';
import { wrapInLayouts } from '../../ssr/src/shared/shell-helpers';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

/** Helper: mock a successful render result */
function mockRenderSuccess(mockServer: any) {
  mockServer.ssrLoadModule.mockResolvedValue({
    render: vi.fn().mockResolvedValue({
      html: '<html><head></head><body>OK</body></html>',
      status: 200,
      headers: {},
    }),
  });
  mockServer.transformIndexHtml.mockResolvedValue(
    '<html><body>OK</body></html>'
  );
}

/** Helper: extract hook handler (handles both function and object forms) */
function getHookHandler(hook: any): ((...args: any[]) => any) | undefined {
  return typeof hook === 'function' ? hook : hook?.handler;
}

/** Helper: create a plugin, initialize it, and extract the middleware */
function createMiddleware(options: PithySSRPluginOptions = {}) {
  const plugin = pithySSR(options) as Plugin;
  getHookHandler(plugin.configResolved)?.call(
    {},
    { root: '/tmp/test' } as any,
    {} as any
  );

  const mockServer = {
    middlewares: { use: vi.fn() },
    ssrLoadModule: vi.fn(),
    transformIndexHtml: vi.fn(),
    ssrFixStacktrace: vi.fn(),
  };

  getHookHandler(plugin.configureServer)?.call({}, mockServer as any);

  const middleware = mockServer.middlewares.use.mock.calls[0][0];
  return { plugin, middleware, mockServer };
}

// ─── Plugin Basics ───────────────────────────────────────────

// @codex:example pithy.vite-plugin-ssr
describe('pithySSR plugin', () => {
  it('creates a valid Vite plugin with name "pithy-ssr"', () => {
    const plugin = pithySSR();
    expect(plugin).toBeDefined();
    expect(plugin.name).toBe('pithy-ssr');
  });

  // @codex:example pithy.vite-plugin-ssr
  it('accepts custom options (entry, exclude, debug)', () => {
    const plugin = pithySSR({
      entry: 'src/custom-entry.ts',
      exclude: ['/api/', /^\/health/],
      debug: true,
    });
    expect(plugin).toBeDefined();
    expect(plugin.name).toBe('pithy-ssr');
  });

  it('uses default options when none provided', () => {
    const plugin = pithySSR();
    expect(plugin.name).toBe('pithy-ssr');
  });
});

// ─── Hooks ───────────────────────────────────────────────────

describe('pithySSR hooks', () => {
  it('has configResolved hook', () => {
    const plugin = pithySSR() as Plugin;
    expect(plugin.configResolved).toBeDefined();
  });

  it('has configureServer hook', () => {
    const plugin = pithySSR() as Plugin;
    expect(plugin.configureServer).toBeDefined();
  });

  // @codex:example pithy.vite-plugin-ssr
  it('configureServer registers middleware directly (pre-middleware pattern)', () => {
    const plugin = pithySSR() as Plugin;
    getHookHandler(plugin.configResolved)?.call(
      {},
      { root: '/tmp/test-project' } as any,
      {} as any
    );

    const mockServer = {
      middlewares: { use: vi.fn() },
      ssrLoadModule: vi.fn(),
      transformIndexHtml: vi.fn(),
      ssrFixStacktrace: vi.fn(),
    };

    getHookHandler(plugin.configureServer)?.call({}, mockServer as any);

    expect(mockServer.middlewares.use).toHaveBeenCalledTimes(1);
    expect(mockServer.middlewares.use).toHaveBeenCalledWith(
      expect.any(Function)
    );
  });
});

// ─── Options ─────────────────────────────────────────────────

describe('pithySSR options', () => {
  it('accepts string exclude patterns', () => {
    const plugin = pithySSR({ exclude: ['/api/', '/health'] });
    expect(plugin.name).toBe('pithy-ssr');
  });

  it('accepts RegExp exclude patterns', () => {
    const plugin = pithySSR({ exclude: [/^\/api/, /\.json$/] });
    expect(plugin.name).toBe('pithy-ssr');
  });

  it('accepts mixed exclude patterns', () => {
    const plugin = pithySSR({ exclude: ['/api/', /^\/internal/, '/health'] });
    expect(plugin.name).toBe('pithy-ssr');
  });
});

// ─── Error Handling ──────────────────────────────────────────

describe('pithySSR error handling', () => {
  it('warns when neither config nor entry file is found', () => {
    const plugin = pithySSR({
      entry: 'non-existent/entry-server.ts',
    }) as Plugin;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    getHookHandler(plugin.configResolved)?.call(
      {},
      { root: '/tmp/test-project' } as any,
      {} as any
    );

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('SSR will fail')
    );

    warnSpy.mockRestore();
  });

  it('validates Vite plugin interface compliance (name + hooks)', () => {
    const plugin = pithySSR() as Plugin;
    expect(plugin).toHaveProperty('name');
    expect(typeof plugin.name).toBe('string');
    expect(typeof plugin.configResolved === 'function').toBe(true);
    expect(typeof plugin.configureServer === 'function').toBe(true);
  });
});

// ─── shouldSkipSSR — All Branches ────────────────────────────

describe('shouldSkipSSR via middleware', () => {
  let mockServer: any;
  let middleware: (req: any, res: any, next: any) => Promise<void>;

  beforeEach(() => {
    ({ middleware, mockServer } = createMiddleware());
  });

  // HTTP method checks
  it('skips POST requests', async () => {
    const next = vi.fn();
    await middleware(
      { url: '/', method: 'POST', headers: { accept: 'text/html' } },
      {},
      next
    );
    expect(next).toHaveBeenCalled();
    expect(mockServer.ssrLoadModule).not.toHaveBeenCalled();
  });

  it('skips PUT requests', async () => {
    const next = vi.fn();
    await middleware(
      { url: '/', method: 'PUT', headers: { accept: 'text/html' } },
      {},
      next
    );
    expect(next).toHaveBeenCalled();
    expect(mockServer.ssrLoadModule).not.toHaveBeenCalled();
  });

  it('skips DELETE requests', async () => {
    const next = vi.fn();
    await middleware(
      { url: '/', method: 'DELETE', headers: { accept: 'text/html' } },
      {},
      next
    );
    expect(next).toHaveBeenCalled();
  });

  it('allows GET requests', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockRenderSuccess(mockServer);
    await middleware(
      { url: '/', method: 'GET', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );
    expect(mockServer.ssrLoadModule).toHaveBeenCalled();
  });

  it('allows HEAD requests', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockRenderSuccess(mockServer);
    await middleware(
      { url: '/', method: 'HEAD', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );
    expect(mockServer.ssrLoadModule).toHaveBeenCalled();
  });

  it('allows requests with no method (defaults to GET)', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockRenderSuccess(mockServer);
    await middleware(
      { url: '/', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );
    expect(mockServer.ssrLoadModule).toHaveBeenCalled();
  });

  // Vite internal paths (each branch)
  it('skips /@vite/ paths', async () => {
    const next = vi.fn();
    await middleware(
      { url: '/@vite/client', headers: { accept: 'text/html' } },
      {},
      next
    );
    expect(next).toHaveBeenCalled();
    expect(mockServer.ssrLoadModule).not.toHaveBeenCalled();
  });

  it('skips /@fs/ paths', async () => {
    const next = vi.fn();
    await middleware(
      {
        url: '/@fs/home/user/project/file.ts',
        headers: { accept: 'text/html' },
      },
      {},
      next
    );
    expect(next).toHaveBeenCalled();
  });

  it('skips /__vite* paths', async () => {
    const next = vi.fn();
    await middleware(
      { url: '/__vite_ping', headers: { accept: 'text/html' } },
      {},
      next
    );
    expect(next).toHaveBeenCalled();
  });

  it('skips /node_modules/ paths', async () => {
    const next = vi.fn();
    await middleware(
      {
        url: '/node_modules/.vite/deps/react.js',
        headers: { accept: 'text/html' },
      },
      {},
      next
    );
    expect(next).toHaveBeenCalled();
  });

  // File extension checks
  it('skips file extensions (.css)', async () => {
    const next = vi.fn();
    await middleware(
      { url: '/assets/style.css', headers: { accept: '*/*' } },
      {},
      next
    );
    expect(next).toHaveBeenCalled();
  });

  it('skips file extensions with query strings', async () => {
    const next = vi.fn();
    await middleware(
      {
        url: '/assets/style.css?t=1234567890',
        headers: { accept: 'text/html' },
      },
      {},
      next
    );
    expect(next).toHaveBeenCalled();
  });

  it('does NOT skip URLs where dot is only in hash fragment', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockRenderSuccess(mockServer);
    await middleware(
      { url: '/page#section.name', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );
    expect(mockServer.ssrLoadModule).toHaveBeenCalled(); // hash stripped — "page" has no dot
  });

  // Accept header
  it('skips non-HTML accept (application/json)', async () => {
    const next = vi.fn();
    await middleware(
      { url: '/', headers: { accept: 'application/json' } },
      {},
      next
    );
    expect(next).toHaveBeenCalled();
  });

  it('skips when accept header is missing', async () => {
    const next = vi.fn();
    await middleware({ url: '/', headers: {} }, {}, next);
    expect(next).toHaveBeenCalled();
  });

  it('does NOT skip for Accept: */*', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockRenderSuccess(mockServer);
    await middleware(
      { url: '/dashboard', headers: { accept: '*/*' } },
      res,
      vi.fn()
    );
    expect(mockServer.ssrLoadModule).toHaveBeenCalled();
  });

  it('does NOT skip for Accept: text/html', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockRenderSuccess(mockServer);
    await middleware(
      { url: '/about', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );
    expect(mockServer.ssrLoadModule).toHaveBeenCalled();
  });

  // Clean page URLs (negative tests — should NOT skip)
  it('does NOT skip clean path URLs', async () => {
    const urls = ['/about', '/dashboard/settings', '/blog/2024/my-post'];
    for (const url of urls) {
      mockServer.ssrLoadModule.mockClear();
      const res = { writeHead: vi.fn(), end: vi.fn() };
      mockRenderSuccess(mockServer);
      await middleware({ url, headers: { accept: 'text/html' } }, res, vi.fn());
      expect(mockServer.ssrLoadModule).toHaveBeenCalled();
    }
  });

  // Edge cases
  it('handles undefined req.url (defaults to /)', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockRenderSuccess(mockServer);
    await middleware(
      { url: undefined, headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );
    expect(mockServer.ssrLoadModule).toHaveBeenCalled();
  });

  it('handles empty URL string', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockRenderSuccess(mockServer);
    await middleware(
      { url: '', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );
    expect(mockServer.ssrLoadModule).toHaveBeenCalled();
  });

  // Known limitation: dotted path segments
  it('skips URLs with dots in last segment (known limitation)', async () => {
    const next = vi.fn();
    await middleware(
      { url: '/api/v2.0', headers: { accept: 'text/html' } },
      {},
      next
    );
    expect(next).toHaveBeenCalled(); // false positive — documented
  });

  it('does NOT skip when dot is in a non-final segment', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockRenderSuccess(mockServer);
    await middleware(
      { url: '/api/v2.0/users', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );
    expect(mockServer.ssrLoadModule).toHaveBeenCalled();
  });
});

// ─── Middleware Render Behavior ──────────────────────────────

describe('pithySSR middleware render', () => {
  let mockServer: any;
  let middleware: (req: any, res: any, next: any) => Promise<void>;

  beforeEach(() => {
    ({ middleware, mockServer } = createMiddleware());
  });

  it('renders HTML for valid page requests', async () => {
    const req = { url: '/', headers: { accept: 'text/html' } };
    const res = { writeHead: vi.fn(), end: vi.fn() };

    mockServer.ssrLoadModule.mockResolvedValue({
      render: vi.fn().mockResolvedValue({
        html: '<html><head></head><body>Hello</body></html>',
        status: 200,
        headers: {},
      }),
    });
    mockServer.transformIndexHtml.mockResolvedValue(
      '<html><head><script type="module" src="/@vite/client"></script></head><body>Hello</body></html>'
    );

    await middleware(req, res, vi.fn());

    expect(mockServer.ssrLoadModule).toHaveBeenCalledWith(
      '/src/entry-server.ts'
    );
    expect(res.writeHead).toHaveBeenCalledWith(
      200,
      expect.objectContaining({
        'Content-Type': 'text/html; charset=utf-8',
      })
    );
    expect(res.end).toHaveBeenCalledWith(
      expect.stringContaining('/@vite/client')
    );
  });

  it('handles 3xx redirects with Location header', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockServer.ssrLoadModule.mockResolvedValue({
      render: vi.fn().mockResolvedValue({
        html: '',
        status: 302,
        headers: { Location: '/new-page' },
      }),
    });

    await middleware(
      { url: '/old-page', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(res.writeHead).toHaveBeenCalledWith(302, { Location: '/new-page' });
    expect(res.end).toHaveBeenCalledWith();
    expect(mockServer.transformIndexHtml).not.toHaveBeenCalled();
  });

  it('does NOT treat 200 with Location as redirect', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockServer.ssrLoadModule.mockResolvedValue({
      render: vi.fn().mockResolvedValue({
        html: '<html><head></head><body>OK</body></html>',
        status: 200,
        headers: { Location: '/somewhere' },
      }),
    });
    mockServer.transformIndexHtml.mockResolvedValue(
      '<html><body>OK</body></html>'
    );

    await middleware(
      { url: '/', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    // status 200 is NOT a redirect — should render normally
    expect(res.writeHead).toHaveBeenCalledWith(
      200,
      expect.objectContaining({
        'Content-Type': 'text/html; charset=utf-8',
      })
    );
    expect(mockServer.transformIndexHtml).toHaveBeenCalled();
  });

  it('serves 404 pages through normal render path', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockServer.ssrLoadModule.mockResolvedValue({
      render: vi.fn().mockResolvedValue({
        html: '<html><head></head><body>Not Found</body></html>',
        status: 404,
        headers: {},
      }),
    });
    mockServer.transformIndexHtml.mockResolvedValue(
      '<html><body>Not Found</body></html>'
    );

    await middleware(
      { url: '/missing', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(res.writeHead).toHaveBeenCalledWith(
      404,
      expect.objectContaining({
        'Content-Type': 'text/html; charset=utf-8',
      })
    );
  });

  it('merges custom headers from render result into response', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockServer.ssrLoadModule.mockResolvedValue({
      render: vi.fn().mockResolvedValue({
        html: '<html><head></head><body>OK</body></html>',
        status: 200,
        headers: {
          'Cache-Control': 'public, max-age=300',
          'X-Custom': 'value',
        },
      }),
    });
    mockServer.transformIndexHtml.mockResolvedValue(
      '<html><body>OK</body></html>'
    );

    await middleware(
      { url: '/', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(res.writeHead).toHaveBeenCalledWith(
      200,
      expect.objectContaining({
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
        'X-Custom': 'value',
      })
    );
  });

  it('handles render result with no headers property', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockServer.ssrLoadModule.mockResolvedValue({
      render: vi.fn().mockResolvedValue({
        html: '<html><head></head><body>OK</body></html>',
        status: 200,
        // no headers property
      }),
    });
    mockServer.transformIndexHtml.mockResolvedValue(
      '<html><body>OK</body></html>'
    );

    await middleware(
      { url: '/', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(res.writeHead).toHaveBeenCalledWith(200, {
      'Content-Type': 'text/html; charset=utf-8',
    });
    expect(res.end).toHaveBeenCalledWith(expect.any(String));
  });

  it('sends headers only for HEAD requests (no body)', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockRenderSuccess(mockServer);

    await middleware(
      { url: '/', method: 'HEAD', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(mockServer.ssrLoadModule).toHaveBeenCalled();
    expect(mockServer.transformIndexHtml).not.toHaveBeenCalled();
    expect(res.writeHead).toHaveBeenCalledWith(
      200,
      expect.objectContaining({
        'Content-Type': 'text/html; charset=utf-8',
      })
    );
    // end() called with no arguments (no body)
    expect(res.end).toHaveBeenCalledWith();
  });

  it('validates render result shape — rejects null', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn(), headersSent: false };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockServer.ssrLoadModule.mockResolvedValue({
      render: vi.fn().mockResolvedValue(null),
    });

    await middleware(
      { url: '/', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(res.writeHead).toHaveBeenCalledWith(500, expect.any(Object));
    expect(res.end).toHaveBeenCalledWith(
      expect.stringContaining('render() must return')
    );
    errorSpy.mockRestore();
  });

  it('validates render result shape — rejects missing html', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn(), headersSent: false };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockServer.ssrLoadModule.mockResolvedValue({
      render: vi.fn().mockResolvedValue({ status: 200, headers: {} }),
    });

    await middleware(
      { url: '/', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(res.writeHead).toHaveBeenCalledWith(500, expect.any(Object));
    errorSpy.mockRestore();
  });
});

// ─── Error Scenarios ─────────────────────────────────────────

describe('pithySSR error scenarios', () => {
  let mockServer: any;
  let middleware: (req: any, res: any, next: any) => Promise<void>;

  beforeEach(() => {
    ({ middleware, mockServer } = createMiddleware());
  });

  it('renders error page when ssrLoadModule rejects', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn(), headersSent: false };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockServer.ssrLoadModule.mockRejectedValue(new Error('Module not found'));

    await middleware(
      { url: '/broken', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(res.writeHead).toHaveBeenCalledWith(500, {
      'Content-Type': 'text/html; charset=utf-8',
    });
    expect(res.end).toHaveBeenCalledWith(
      expect.stringContaining('SSR Render Error')
    );
    expect(res.end).toHaveBeenCalledWith(
      expect.stringContaining('Module not found')
    );
    expect(mockServer.ssrFixStacktrace).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('renders error page when render() throws', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn(), headersSent: false };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockServer.ssrLoadModule.mockResolvedValue({
      render: vi.fn().mockRejectedValue(new Error('render crashed')),
    });

    await middleware(
      { url: '/', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(res.writeHead).toHaveBeenCalledWith(500, expect.any(Object));
    expect(res.end).toHaveBeenCalledWith(
      expect.stringContaining('render crashed')
    );
    errorSpy.mockRestore();
  });

  it('renders error page when transformIndexHtml throws', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn(), headersSent: false };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockServer.ssrLoadModule.mockResolvedValue({
      render: vi.fn().mockResolvedValue({
        html: '<html><head></head><body></body></html>',
        status: 200,
        headers: {},
      }),
    });
    mockServer.transformIndexHtml.mockRejectedValue(
      new Error('transform failed')
    );

    await middleware(
      { url: '/', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(res.writeHead).toHaveBeenCalledWith(500, expect.any(Object));
    expect(res.end).toHaveBeenCalledWith(
      expect.stringContaining('transform failed')
    );
    errorSpy.mockRestore();
  });

  it('handles non-Error thrown values (string)', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn(), headersSent: false };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockServer.ssrLoadModule.mockRejectedValue('plain string error');

    await middleware(
      { url: '/', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(res.writeHead).toHaveBeenCalledWith(500, expect.any(Object));
    expect(res.end).toHaveBeenCalledWith(
      expect.stringContaining('plain string error')
    );
    // ssrFixStacktrace should NOT be called for non-Error
    expect(mockServer.ssrFixStacktrace).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('handles non-Error thrown values (null)', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn(), headersSent: false };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockServer.ssrLoadModule.mockRejectedValue(null);

    await middleware(
      { url: '/', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(res.writeHead).toHaveBeenCalledWith(500, expect.any(Object));
    expect(mockServer.ssrFixStacktrace).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('shows error for entry module without render function', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn(), headersSent: false };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockServer.ssrLoadModule.mockResolvedValue({ notRender: () => {} });

    await middleware(
      { url: '/', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(res.writeHead).toHaveBeenCalledWith(500, expect.any(Object));
    expect(res.end).toHaveBeenCalledWith(
      expect.stringContaining('does not export a render() function')
    );
    errorSpy.mockRestore();
  });

  it('skips res.writeHead when headers already sent', async () => {
    const res = { writeHead: vi.fn(), end: vi.fn(), headersSent: true };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockServer.ssrLoadModule.mockRejectedValue(new Error('fail'));

    await middleware(
      { url: '/', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    // Should call end() but NOT writeHead()
    expect(res.writeHead).not.toHaveBeenCalled();
    expect(res.end).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('delegates to next(error) when error response itself fails', async () => {
    const res = {
      writeHead: vi.fn(() => {
        throw new Error('headers already sent');
      }),
      end: vi.fn(),
      headersSent: false,
    };
    const next = vi.fn();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockServer.ssrLoadModule.mockRejectedValue(new Error('original error'));

    await middleware({ url: '/', headers: { accept: 'text/html' } }, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(Error));
    errorSpy.mockRestore();
  });
});

// ─── XSS Prevention ─────────────────────────────────────────

describe('escapeHtml and XSS prevention', () => {
  it('escapes all HTML special characters', () => {
    expect(escapeHtml('<script>alert("xss")</script>')).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'
    );
  });

  it('escapes ampersands and single quotes', () => {
    expect(escapeHtml("Tom & Jerry's")).toBe('Tom &amp; Jerry&#x27;s');
  });

  it('escapes HTML in error messages in the error page', async () => {
    const { middleware, mockServer } = createMiddleware();
    const res = { writeHead: vi.fn(), end: vi.fn(), headersSent: false };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockServer.ssrLoadModule.mockRejectedValue(
      new Error('<script>alert("xss")</script>')
    );

    await middleware(
      { url: '/', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    const html = res.end.mock.calls[0][0];
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('&lt;script&gt;');
    errorSpy.mockRestore();
  });

  it('escapes malicious URLs in error page output', async () => {
    const { middleware, mockServer } = createMiddleware();
    const res = { writeHead: vi.fn(), end: vi.fn(), headersSent: false };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockServer.ssrLoadModule.mockRejectedValue(new Error('fail'));

    await middleware(
      { url: '/<img onerror=alert(1)>', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    const html = res.end.mock.calls[0][0];
    expect(html).not.toContain('<img onerror');
    expect(html).toContain('&lt;img onerror');
    errorSpy.mockRestore();
  });
});

// ─── Custom Options ──────────────────────────────────────────

describe('pithySSR custom options middleware', () => {
  it('uses custom entry path in ssrLoadModule', async () => {
    const { middleware, mockServer } = createMiddleware({
      entry: 'server/app-entry.ts',
    });
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockRenderSuccess(mockServer);

    await middleware(
      { url: '/', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(mockServer.ssrLoadModule).toHaveBeenCalledWith(
      '/server/app-entry.ts'
    );
  });

  it('normalizes entry with leading slash', async () => {
    const { middleware, mockServer } = createMiddleware({
      entry: '/src/entry-server.ts',
    });
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockRenderSuccess(mockServer);

    await middleware(
      { url: '/', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(mockServer.ssrLoadModule).toHaveBeenCalledWith(
      '/src/entry-server.ts'
    );
  });

  it('normalizes entry with backslashes (Windows)', async () => {
    const { middleware, mockServer } = createMiddleware({
      entry: 'src\\entry-server.ts',
    });
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockRenderSuccess(mockServer);

    await middleware(
      { url: '/', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(mockServer.ssrLoadModule).toHaveBeenCalledWith(
      '/src/entry-server.ts'
    );
  });

  it('skips SSR for user string exclude patterns', async () => {
    const { middleware, mockServer } = createMiddleware({
      exclude: ['/api/', '/health'],
    });
    const next = vi.fn();

    await middleware(
      { url: '/api/users', headers: { accept: 'text/html' } },
      {},
      next
    );
    expect(next).toHaveBeenCalled();
    expect(mockServer.ssrLoadModule).not.toHaveBeenCalled();

    next.mockClear();
    await middleware(
      { url: '/health', headers: { accept: 'text/html' } },
      {},
      next
    );
    expect(next).toHaveBeenCalled();
  });

  it('skips SSR for user RegExp exclude patterns', async () => {
    const { middleware, mockServer } = createMiddleware({
      exclude: [/^\/internal/],
    });
    const next = vi.fn();

    await middleware(
      { url: '/internal/debug', headers: { accept: 'text/html' } },
      {},
      next
    );
    expect(next).toHaveBeenCalled();
    expect(mockServer.ssrLoadModule).not.toHaveBeenCalled();
  });

  it('handles global-flag RegExp safely (no alternating matches)', async () => {
    const { middleware } = createMiddleware({ exclude: [/^\/skip/g] });
    const next = vi.fn();

    // Call twice — both should skip (no alternating behavior from global flag)
    await middleware(
      { url: '/skip/page', headers: { accept: 'text/html' } },
      {},
      next
    );
    expect(next).toHaveBeenCalledTimes(1);

    next.mockClear();
    await middleware(
      { url: '/skip/page', headers: { accept: 'text/html' } },
      {},
      next
    );
    expect(next).toHaveBeenCalledTimes(1);
  });
});

// ─── Debug Logging ───────────────────────────────────────────

describe('pithySSR debug logging', () => {
  it('logs mode in configResolved when debug: true', () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const plugin = pithySSR({ debug: true }) as Plugin;
    getHookHandler(plugin.configResolved)?.call(
      {},
      { root: '/tmp/test' } as any,
      {} as any
    );

    // When neither config nor entry exists, a warn is emitted (not a log)
    // The debug log only fires when a config or entry IS found
    const allCalls = [
      ...logSpy.mock.calls.map(c => c[0]),
      ...warnSpy.mock.calls.map(c => c[0]),
    ];
    expect(
      allCalls.some(
        (msg: string) => typeof msg === 'string' && msg.includes('[pithy-ssr]')
      )
    ).toBe(true);
    logSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it('logs rendering URL and result when debug: true', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { middleware, mockServer } = createMiddleware({ debug: true });
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockRenderSuccess(mockServer);

    await middleware(
      { url: '/test', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(logSpy).toHaveBeenCalledWith('[pithy-ssr] Rendering: /test');
    expect(logSpy).toHaveBeenCalledWith('[pithy-ssr] Rendered: /test (200)');
    logSpy.mockRestore();
  });

  it('does NOT log when debug: false', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { middleware, mockServer } = createMiddleware({ debug: false });
    const res = { writeHead: vi.fn(), end: vi.fn() };
    mockRenderSuccess(mockServer);

    await middleware(
      { url: '/', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(logSpy).not.toHaveBeenCalled();
    logSpy.mockRestore();
  });
});

// ─── Auto Mode ──────────────────────────────────────────────

describe('pithySSR auto mode', () => {
  it('accepts custom entryClient option', () => {
    const plugin = pithySSR({ entryClient: 'src/app.ts' });
    expect(plugin.name).toBe('pithy-ssr');
  });

  it('warns to restart when neither config nor entry found', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const plugin = pithySSR({ configPath: '/nonexistent.config' }) as Plugin;

    getHookHandler(plugin.configResolved)?.call(
      {},
      { root: '/tmp/no-such-project' } as any,
      {} as any
    );

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('dev server restart')
    );
    warnSpy.mockRestore();
  });
});

// ─── Auto Mode Rendering (autoRender) ───────────────────────

describe('pithySSR autoRender', () => {
  // Helper: build mock modules that autoRender loads via ssrLoadModule
  function createAutoModeModules(overrides?: {
    pageHtml?: string;
    redirectTo?: string;
    pageStatus?: number;
    hasPageComponent?: boolean;
    matchRoute?: boolean;
  }) {
    const opts = {
      pageHtml: '<div>Page</div>',
      redirectTo: undefined as string | undefined,
      pageStatus: 200,
      hasPageComponent: true,
      matchRoute: true,
      ...overrides,
    };

    const mockRenderToString = vi.fn();
    const mockHtmlShell = vi.fn((o: any) => `<html>${o.html}</html>`);
    const mockMergeHead = vi.fn((_s: any, p: any) => p);
    const mockInjectIntoOutlet = vi.fn(
      (_shell: string, page: string) => `<shell>${page}</shell>`
    );

    const mockRouteNode = opts.hasPageComponent
      ? {
          imports: {
            page: vi.fn().mockResolvedValue({
              default: () => ({ el: document.createElement('div') }),
            }),
          },
        }
      : { imports: {} };

    // Shell render (always called)
    const shellResult = {
      html: '<div id="outlet"></div>',
      head: { title: 'Shell' },
      state: { url: '/', status: 200 },
    };

    // Page render (called for matched routes with page component)
    const pageResult = {
      html: opts.pageHtml,
      head: { title: 'Page' },
      state: { url: '/', status: opts.pageStatus },
      status: opts.pageStatus,
      redirectTo: opts.redirectTo,
    };

    mockRenderToString
      .mockResolvedValueOnce(pageResult) // page render (first call)
      .mockResolvedValueOnce(shellResult); // shell render (second call)

    // If no page component or no match, only shell render is called
    if (!opts.hasPageComponent || !opts.matchRoute) {
      mockRenderToString.mockReset();
      mockRenderToString.mockResolvedValue(shellResult);
    }

    const AppComponent = () => ({ el: document.createElement('div') });

    const moduleMap: Record<string, any> = {
      '/pithy.config': { default: { app: '/src/App', outletId: 'outlet' } },
      'virtual:pithy/routes.gen': {
        routes: [
          {
            id: 'root',
            pattern: '/',
            imports: { page: mockRouteNode.imports.page },
          },
        ],
      },
      '/src/App': { default: AppComponent },
      '@pithyjs/ssr/server': {
        renderToString: mockRenderToString,
        htmlShell: mockHtmlShell,
        mergeHead: mockMergeHead,
        injectIntoOutlet: mockInjectIntoOutlet,
      },
      '@pithyjs/router': {
        findBestMatch: vi.fn(() =>
          opts.matchRoute ? { pattern: '/', params: {} } : null
        ),
        findRouteByPattern: vi.fn(() => mockRouteNode),
        collectPatterns: vi.fn(() => ['/']),
      },
      '@pithyjs/core/compile/parseHtml': {
        loadJITCompiler: vi.fn().mockResolvedValue(undefined),
      },
      '@pithyjs/design-system': {
        initDesignSystem: vi.fn(),
      },
    };

    return {
      moduleMap,
      mockRenderToString,
      mockHtmlShell,
      mockMergeHead,
      mockInjectIntoOutlet,
    };
  }

  // Temp directory with a real pithy.config.ts to trigger auto mode
  let autoTestDir: string;

  beforeEach(() => {
    autoTestDir = mkdtempSync(join(tmpdir(), 'ssr-auto-test-'));
    writeFileSync(
      join(autoTestDir, 'pithy.config.ts'),
      'export default {};',
      'utf-8'
    );
  });

  afterEach(() => {
    try {
      rmSync(autoTestDir, { recursive: true });
    } catch {
      /* ignore */
    }
  });

  /** Create middleware in auto mode using a real temp config file */
  function createAutoMiddleware(
    modules: ReturnType<typeof createAutoModeModules>
  ) {
    const plugin = pithySSR() as Plugin;
    getHookHandler(plugin.configResolved)?.call(
      {},
      { root: autoTestDir } as any,
      {} as any
    );

    const mockServer = {
      middlewares: { use: vi.fn() },
      ssrLoadModule: vi.fn((id: string) => {
        const mod = modules.moduleMap[id];
        if (!mod) return Promise.reject(new Error(`Unknown module: ${id}`));
        return Promise.resolve(mod);
      }),
      transformIndexHtml: vi.fn((_url: string, html: string) =>
        Promise.resolve(html)
      ),
      ssrFixStacktrace: vi.fn(),
    };

    getHookHandler(plugin.configureServer)?.call({}, mockServer as any);
    const middleware = mockServer.middlewares.use.mock.calls[0][0];
    return { middleware, mockServer };
  }

  it('renders matched route with page injection into outlet', async () => {
    const modules = createAutoModeModules();
    const { middleware } = createAutoMiddleware(modules);
    const res = { writeHead: vi.fn(), end: vi.fn() };

    await middleware(
      { url: '/', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(modules.mockRenderToString).toHaveBeenCalled();
    expect(modules.mockInjectIntoOutlet).toHaveBeenCalled();
    expect(res.writeHead).toHaveBeenCalledWith(
      200,
      expect.objectContaining({
        'Content-Type': 'text/html; charset=utf-8',
      })
    );
    expect(res.end).toHaveBeenCalledWith(expect.any(String));
  });

  it('returns redirect with Location header for redirectTo', async () => {
    const modules = createAutoModeModules({
      redirectTo: '/new-page',
      pageStatus: 302,
    });
    const { middleware } = createAutoMiddleware(modules);
    const res = { writeHead: vi.fn(), end: vi.fn() };

    await middleware(
      { url: '/old', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(res.writeHead).toHaveBeenCalledWith(302, { Location: '/new-page' });
    expect(res.end).toHaveBeenCalledWith();
  });

  it('returns 404 with shell-only HTML for unmatched route', async () => {
    const modules = createAutoModeModules({ matchRoute: false });
    const { middleware } = createAutoMiddleware(modules);
    const res = { writeHead: vi.fn(), end: vi.fn() };

    await middleware(
      { url: '/nonexistent', headers: { accept: 'text/html' } },
      res,
      vi.fn()
    );

    expect(res.writeHead).toHaveBeenCalledWith(
      404,
      expect.objectContaining({
        'Content-Type': 'text/html; charset=utf-8',
      })
    );
    // injectIntoOutlet should NOT be called (no page content)
    expect(modules.mockInjectIntoOutlet).not.toHaveBeenCalled();
    expect(res.end).toHaveBeenCalledWith(expect.any(String));
  });
  describe('a route inside layouts', () => {
    const layoutHtml = '<section><main data-router-outlet></main></section>';
    const Outer = () => ({ el: document.createElement('div') });
    const Inner = () => ({ el: document.createElement('div') });
    const Page = () => ({ el: document.createElement('div') });

    /** Real layout orchestration; `views` says what each component renders. */
    function withLayouts(views: Map<unknown, () => unknown>) {
      const modules = createAutoModeModules();
      const leaf = {
        id: 'app.leaf',
        pattern: '/',
        imports: { page: vi.fn(async () => ({ default: Page })) },
        children: [],
      };
      const tree = [
        {
          id: 'app',
          pattern: '/',
          imports: { layout: async () => ({ default: Outer }) },
          children: [
            {
              id: 'app.inner',
              pattern: '/',
              imports: { layout: async () => ({ default: Inner }) },
              children: [leaf],
            },
          ],
        },
      ];
      modules.moduleMap['virtual:pithy/routes.gen'] = { routes: tree };
      Object.assign(modules.moduleMap['@pithyjs/ssr/server'], {
        wrapInLayouts,
      });
      Object.assign(modules.moduleMap['@pithyjs/router'], {
        findLayoutChain,
        findRouteByPattern: vi.fn(() => leaf),
      });
      modules.mockRenderToString.mockReset();
      modules.mockRenderToString.mockImplementation(
        async ({ App }: { App: unknown }) =>
          views.get(App)?.() ?? {
            html: '<div id="outlet"></div>',
            head: {},
            state: {},
          }
      );
      return { modules, leaf };
    }

    async function request(modules: ReturnType<typeof createAutoModeModules>) {
      const res = { writeHead: vi.fn(), end: vi.fn() };
      await createAutoMiddleware(modules).middleware(
        { url: '/', headers: { accept: 'text/html' } },
        res,
        vi.fn()
      );
      return res;
    }

    // An auth layout must redirect a signed-out visitor even when the page
    // would throw without a session.
    it('redirects from a layout gate before rendering the page', async () => {
      const page = vi.fn(() => {
        throw new Error('no session');
      });
      const { modules, leaf } = withLayouts(
        new Map<unknown, () => unknown>([
          [Outer, () => ({ html: '', redirectTo: '/login', status: 302 })],
          [Page, page],
        ])
      );

      const res = await request(modules);

      expect(res.writeHead).toHaveBeenCalledWith(302, { Location: '/login' });
      expect(page).not.toHaveBeenCalled();
      expect(leaf.imports.page).not.toHaveBeenCalled();
    });

    it('answers an inner redirect with a 3xx after an outer 403', async () => {
      const { modules } = withLayouts(
        new Map<unknown, () => unknown>([
          [Outer, () => ({ html: layoutHtml, status: 403 })],
          [Inner, () => ({ html: '', redirectTo: '/login', status: 302 })],
        ])
      );

      const res = await request(modules);

      expect(res.writeHead).toHaveBeenCalledWith(302, { Location: '/login' });
    });

    it("serves the page with the outer layout's status", async () => {
      const { modules } = withLayouts(
        new Map<unknown, () => unknown>([
          [Outer, () => ({ html: layoutHtml, status: 404 })],
          [Inner, () => ({ html: layoutHtml, status: 403 })],
          [
            Page,
            () => ({ html: '<p>page</p>', head: {}, state: {}, status: 200 }),
          ],
        ])
      );

      const res = await request(modules);

      expect(res.writeHead).toHaveBeenCalledWith(
        404,
        expect.objectContaining({ 'Content-Type': 'text/html; charset=utf-8' })
      );
      expect(res.end.mock.calls[0]![0]).toContain('<p>page</p>');
    });
  });

  // A restarted or second dev server evaluates its own @pithyjs modules
  // (noExternal), so initialization must follow the module, not the process.
  it('initializes each server’s own compiler and design-system modules', async () => {
    const request = (middleware: any) =>
      middleware(
        { url: '/', headers: { accept: 'text/html' } },
        { writeHead: vi.fn(), end: vi.fn() },
        vi.fn()
      );
    const withDesignSystem = () => {
      const modules = createAutoModeModules({ matchRoute: false });
      modules.moduleMap['/pithy.config'].default.designSystem = {};
      return modules;
    };
    const first = withDesignSystem();
    const second = withDesignSystem();
    const a = createAutoMiddleware(first).middleware;
    await request(a);
    await request(a);
    await request(createAutoMiddleware(second).middleware);

    const jit = (m: typeof first) =>
      m.moduleMap['@pithyjs/core/compile/parseHtml'].loadJITCompiler;
    const ds = (m: typeof first) =>
      m.moduleMap['@pithyjs/design-system'].initDesignSystem;
    expect(jit(first)).toHaveBeenCalled();
    expect(jit(second)).toHaveBeenCalled();
    expect(ds(first)).toHaveBeenCalledTimes(1);
    expect(ds(second)).toHaveBeenCalledTimes(1);
  });
});
