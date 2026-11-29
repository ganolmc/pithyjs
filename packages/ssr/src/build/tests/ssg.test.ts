/**
 * @pithyjs/ssr - SSG Build Pipeline Tests
 *
 * Comprehensive tests for static site generation following TDD approach.
 * Tests are organized by feature area to cover all use cases and edge cases.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { RouteNode } from '@pithyjs/router';
import type { Component } from '@pithyjs/core';
import { getSSRContext } from '../../server/context.js';
import {
  generateStaticSite,
  collectStaticPaths,
  findRootCatchAllRoute,
  pathToFilePath,
} from '../ssg.js';

// =============================================================================
// Test Helpers
// =============================================================================

/**
 * Create a minimal route node for testing
 */
function createRouteNode(
  id: string,
  pattern: string,
  options: {
    isDynamic?: boolean;
    isCatchAll?: boolean;
    children?: RouteNode[];
    hasLoader?: boolean;
    prerender?: boolean;
    page?: () => Promise<Record<string, unknown>>;
  } = {}
): RouteNode {
  const {
    isDynamic = false,
    isCatchAll = false,
    children = [],
    hasLoader = false,
    prerender,
    page,
  } = options;

  return {
    id,
    pattern,
    path: `${pattern}/page.ts`,
    segments: pattern === '/' ? [] : pattern.split('/').filter(Boolean),
    params: isDynamic ? ['id'] : [],
    imports: {
      page:
        page ??
        (() =>
          Promise.resolve({
            default: () => ({ el: document.createElement('div') }),
          })),
      ...(hasLoader && {
        loader: () =>
          Promise.resolve({
            default: vi.fn().mockResolvedValue({ data: `loader-${id}` }),
          }),
      }),
      ...(prerender !== undefined && {
        config: () =>
          Promise.resolve({
            prerender,
          }),
      }),
    },
    children,
    metadata: {
      isStatic: !isDynamic && !isCatchAll,
      isDynamic,
      isCatchAll,
      isGroup: false,
      hasLayout: false,
      hasError: false,
      hasLoading: false,
      hasLoader,
    },
  };
}

/**
 * Create a simple test component that renders HTML
 */
function createTestComponent(content: string): Component {
  return () => {
    const el = document.createElement('div');
    el.innerHTML = content;
    return { el };
  };
}

/**
 * Create a temporary directory for test output
 */
function createTempDir(): string {
  return fs.mkdtempSync(path.join(process.env.TEMP || '/tmp', 'ssg-test-'));
}

/**
 * Clean up a temporary directory
 */
function cleanupTempDir(dir: string): void {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors
  }
}

// =============================================================================
// collectStaticPaths Tests
// =============================================================================

describe('collectStaticPaths', () => {
  it('should collect paths from static routes', async () => {
    const routes: RouteNode[] = [
      createRouteNode('home', '/'),
      createRouteNode('about', '/about'),
      createRouteNode('contact', '/contact'),
    ];

    const paths = await collectStaticPaths(routes);

    expect(paths).toContain('/');
    expect(paths).toContain('/about');
    expect(paths).toContain('/contact');
    expect(paths).toHaveLength(3);
  });

  it('should skip dynamic routes (e.g., /blog/[id])', async () => {
    const routes: RouteNode[] = [
      createRouteNode('home', '/'),
      createRouteNode('blog-post', '/blog/:id', { isDynamic: true }),
      createRouteNode('about', '/about'),
    ];

    const paths = await collectStaticPaths(routes);

    expect(paths).toContain('/');
    expect(paths).toContain('/about');
    expect(paths).not.toContain('/blog/:id');
    expect(paths).toHaveLength(2);
  });

  it('should skip catch-all routes (e.g., /admin/[...slug])', async () => {
    const routes: RouteNode[] = [
      createRouteNode('home', '/'),
      createRouteNode('admin-catch', '/admin/*', { isCatchAll: true }),
    ];

    const paths = await collectStaticPaths(routes);

    expect(paths).toContain('/');
    expect(paths).not.toContain('/admin/*');
    expect(paths).toHaveLength(1);
  });

  it('should NOT auto-collect dynamic routes even with prerender=true', async () => {
    const routes: RouteNode[] = [
      createRouteNode('home', '/'),
      createRouteNode('blog-post', '/blog/:id', {
        isDynamic: true,
        prerender: true,
      }),
    ];

    // Dynamic routes with prerender=true only signal intent — they cannot be
    // auto-collected because we can't know what :id values exist.
    // Users must provide explicit paths via GenerateStaticSiteOptions.paths.
    const paths = await collectStaticPaths(routes);

    expect(paths).not.toContain('/blog/:id');
    expect(paths).toContain('/');
  });

  it('should handle nested routes and collect from children', async () => {
    const routes: RouteNode[] = [
      createRouteNode('products', '/products', {
        children: [
          createRouteNode('electronics', '/products/electronics'),
          createRouteNode('clothing', '/products/clothing'),
        ],
      }),
    ];

    const paths = await collectStaticPaths(routes);

    expect(paths).toContain('/products');
    expect(paths).toContain('/products/electronics');
    expect(paths).toContain('/products/clothing');
    expect(paths).toHaveLength(3);
  });

  it('should handle deeply nested routes', async () => {
    const routes: RouteNode[] = [
      createRouteNode('docs', '/docs', {
        children: [
          createRouteNode('api', '/docs/api', {
            children: [
              createRouteNode('signals', '/docs/api/signals'),
              createRouteNode('router', '/docs/api/router'),
            ],
          }),
        ],
      }),
    ];

    const paths = await collectStaticPaths(routes);

    expect(paths).toContain('/docs');
    expect(paths).toContain('/docs/api');
    expect(paths).toContain('/docs/api/signals');
    expect(paths).toContain('/docs/api/router');
    expect(paths).toHaveLength(4);
  });

  it('should skip routes without a page import', async () => {
    const routeWithoutPage: RouteNode = {
      id: 'layout-only',
      pattern: '/layout-only',
      path: '/layout-only/layout.ts',
      segments: ['layout-only'],
      params: [],
      imports: {
        // No page import - layout-only route
        layout: () =>
          Promise.resolve({
            default: () => ({ el: document.createElement('div') }),
          }),
      },
      children: [],
      metadata: {
        isStatic: true,
        isDynamic: false,
        isCatchAll: false,
        isGroup: false,
        hasLayout: true,
        hasError: false,
        hasLoading: false,
        hasLoader: false,
      },
    };

    const routes = [createRouteNode('home', '/'), routeWithoutPage];

    const paths = await collectStaticPaths(routes);
    expect(paths).toContain('/');
    expect(paths).not.toContain('/layout-only');
  });

  it('should return empty array for empty route list', async () => {
    const paths = await collectStaticPaths([]);
    expect(paths).toEqual([]);
  });

  it('should deduplicate paths', async () => {
    // If a route appears in both flat and nested structure
    const routes: RouteNode[] = [
      createRouteNode('home', '/'),
      createRouteNode('home-dup', '/'), // duplicate
    ];

    const paths = await collectStaticPaths(routes);
    const uniquePaths = [...new Set(paths)];
    expect(paths.length).toBe(uniquePaths.length);
  });

  it('should skip catch-all routes even with prerender=true', async () => {
    const routes: RouteNode[] = [
      createRouteNode('home', '/'),
      createRouteNode('catch', '/docs/*', {
        isCatchAll: true,
        prerender: true,
      }),
    ];

    const paths = await collectStaticPaths(routes);

    expect(paths).toContain('/');
    expect(paths).not.toContain('/docs/*');
    expect(paths).toHaveLength(1);
  });

  it('should use default behavior when config import throws', async () => {
    const route: RouteNode = {
      id: 'broken-config',
      pattern: '/broken',
      path: '/broken/page.ts',
      segments: ['broken'],
      params: [],
      imports: {
        page: () =>
          Promise.resolve({
            default: () => ({ el: document.createElement('div') }),
          }),
        config: () => {
          throw new Error('Config failed to load');
        },
      },
      children: [],
      metadata: {
        isStatic: true,
        isDynamic: false,
        isCatchAll: false,
        isGroup: false,
        hasLayout: false,
        hasError: false,
        hasLoading: false,
        hasLoader: false,
      },
    };

    const paths = await collectStaticPaths([route]);

    // Config threw, falls back to default: static route → include
    expect(paths).toContain('/broken');
  });

  it('should use default behavior when config has non-boolean prerender', async () => {
    const route: RouteNode = {
      id: 'non-bool',
      pattern: '/non-bool',
      path: '/non-bool/page.ts',
      segments: ['non-bool'],
      params: [],
      imports: {
        page: () =>
          Promise.resolve({
            default: () => ({ el: document.createElement('div') }),
          }),
        config: () => Promise.resolve({ prerender: 'yes' }), // not a boolean
      },
      children: [],
      metadata: {
        isStatic: true,
        isDynamic: false,
        isCatchAll: false,
        isGroup: false,
        hasLayout: false,
        hasError: false,
        hasLoading: false,
        hasLoader: false,
      },
    };

    const paths = await collectStaticPaths([route]);

    // Non-boolean prerender ignored, falls back to default: static → include
    expect(paths).toContain('/non-bool');
  });

  it('should collect children of layout-only routes (no page)', async () => {
    const layoutRoute: RouteNode = {
      id: 'dashboard',
      pattern: '/dashboard',
      path: '/dashboard/layout.ts',
      segments: ['dashboard'],
      params: [],
      imports: {
        // No page import - layout-only
        layout: () =>
          Promise.resolve({
            default: () => ({ el: document.createElement('div') }),
          }),
      },
      children: [
        createRouteNode('overview', '/dashboard/overview'),
        createRouteNode('settings', '/dashboard/settings'),
      ],
      metadata: {
        isStatic: true,
        isDynamic: false,
        isCatchAll: false,
        isGroup: false,
        hasLayout: true,
        hasError: false,
        hasLoading: false,
        hasLoader: false,
      },
    };

    const paths = await collectStaticPaths([layoutRoute]);

    // Layout route itself skipped (no page), but children collected
    expect(paths).not.toContain('/dashboard');
    expect(paths).toContain('/dashboard/overview');
    expect(paths).toContain('/dashboard/settings');
    expect(paths).toHaveLength(2);
  });

  it('should exclude routes with prerender=false in config', async () => {
    const routes: RouteNode[] = [
      createRouteNode('home', '/'),
      createRouteNode('admin', '/admin', { prerender: false }),
      createRouteNode('about', '/about'),
    ];

    const paths = await collectStaticPaths(routes);

    expect(paths).toContain('/');
    expect(paths).toContain('/about');
    expect(paths).not.toContain('/admin');
    expect(paths).toHaveLength(2);
  });
});

// =============================================================================
// pathToFilePath Tests
// =============================================================================

describe('pathToFilePath', () => {
  it('should convert root path to index.html', () => {
    expect(pathToFilePath('/')).toBe('index.html');
  });

  it('should convert simple path to directory/index.html', () => {
    expect(pathToFilePath('/about')).toBe('about/index.html');
  });

  it('should convert nested path to nested directory/index.html', () => {
    expect(pathToFilePath('/blog/post-1')).toBe('blog/post-1/index.html');
  });

  it('should handle deeply nested paths', () => {
    expect(pathToFilePath('/docs/api/signals')).toBe(
      'docs/api/signals/index.html'
    );
  });

  it('should handle trailing slashes', () => {
    expect(pathToFilePath('/about/')).toBe('about/index.html');
  });

  it('should normalize double slashes', () => {
    expect(pathToFilePath('/about//page')).toBe('about/page/index.html');
  });

  it('should handle paths without leading slash', () => {
    expect(pathToFilePath('about')).toBe('about/index.html');
  });

  it('should handle empty string', () => {
    expect(pathToFilePath('')).toBe('index.html');
  });

  it('should strip query strings', () => {
    expect(pathToFilePath('/search?page=1')).toBe('search/index.html');
    expect(pathToFilePath('/blog?tag=js&sort=date')).toBe('blog/index.html');
  });

  it('should strip hash fragments', () => {
    expect(pathToFilePath('/about#team')).toBe('about/index.html');
  });

  it('should strip both query and hash', () => {
    expect(pathToFilePath('/docs?v=2#api')).toBe('docs/index.html');
  });

  it('should name the file after the route verbatim, so links keep resolving', () => {
    expect(pathToFilePath('/日本語')).toBe('日本語/index.html');
    expect(pathToFilePath('/a:b')).toBe('a:b/index.html');
  });
});

// =============================================================================
// generateStaticSite Tests
// =============================================================================

describe('generateStaticSite', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = createTempDir();
  });

  afterEach(() => {
    cleanupTempDir(tempDir);
  });

  // ---------------------------------------------------------------------------
  // Basic Functionality
  // ---------------------------------------------------------------------------

  describe('basic functionality', () => {
    it('should generate HTML files for static routes', async () => {
      const App = createTestComponent('<h1>Hello World</h1>');

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
      });

      expect(result.rendered).toContain('/');
      expect(result.failed).toHaveLength(0);
      expect(result.totalTime).toBeGreaterThan(0);

      // Verify file was created
      const filePath = path.join(tempDir, 'index.html');
      expect(fs.existsSync(filePath)).toBe(true);

      // Verify content is valid HTML
      const content = fs.readFileSync(filePath, 'utf-8');
      expect(content).toContain('<!DOCTYPE html>');
      expect(content).toContain('Hello World');
    });

    it('should generate files for multiple paths', async () => {
      const App = createTestComponent('<div>Page</div>');

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/', '/about', '/contact'],
      });

      expect(result.rendered).toHaveLength(3);
      expect(result.failed).toHaveLength(0);

      expect(fs.existsSync(path.join(tempDir, 'index.html'))).toBe(true);
      expect(fs.existsSync(path.join(tempDir, 'about/index.html'))).toBe(true);
      expect(fs.existsSync(path.join(tempDir, 'contact/index.html'))).toBe(
        true
      );
    });

    it('should create nested directory structure', async () => {
      const App = createTestComponent('<div>Blog</div>');

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/blog/post-1', '/blog/post-2'],
      });

      expect(fs.existsSync(path.join(tempDir, 'blog/post-1/index.html'))).toBe(
        true
      );
      expect(fs.existsSync(path.join(tempDir, 'blog/post-2/index.html'))).toBe(
        true
      );
    });

    it('should include state in generated HTML', async () => {
      const App = createTestComponent('<div>Test</div>');

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/about'],
      });

      const content = fs.readFileSync(
        path.join(tempDir, 'about/index.html'),
        'utf-8'
      );
      expect(content).toContain('__PITHY__');
    });
  });

  // ---------------------------------------------------------------------------
  // Route Auto-Detection
  // ---------------------------------------------------------------------------

  describe('route auto-detection', () => {
    it('should auto-detect static routes when no paths provided', async () => {
      const App = createTestComponent('<div>Home</div>');
      const routes: RouteNode[] = [
        createRouteNode('home', '/'),
        createRouteNode('about', '/about'),
      ];

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        routes,
      });

      expect(result.rendered).toContain('/');
      expect(result.rendered).toContain('/about');
      expect(result.rendered).toHaveLength(2);
    });

    it('should skip dynamic routes in auto-detection', async () => {
      const App = createTestComponent('<div>Content</div>');
      const routes: RouteNode[] = [
        createRouteNode('home', '/'),
        createRouteNode('post', '/blog/:id', { isDynamic: true }),
      ];

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        routes,
      });

      expect(result.rendered).toContain('/');
      expect(result.rendered).not.toContain('/blog/:id');
      expect(result.rendered).toHaveLength(1);
    });

    it('should prefer explicit paths over auto-detection', async () => {
      const App = createTestComponent('<div>Explicit</div>');
      const routes: RouteNode[] = [
        createRouteNode('home', '/'),
        createRouteNode('about', '/about'),
        createRouteNode('contact', '/contact'),
      ];

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        routes,
        paths: ['/', '/about'],
      });

      // Explicit paths should be used, not auto-detected
      expect(result.rendered).toHaveLength(2);
      expect(result.rendered).toContain('/');
      expect(result.rendered).toContain('/about');
    });
  });

  // ---------------------------------------------------------------------------
  // Redirect Handling
  // ---------------------------------------------------------------------------

  describe('redirect handling', () => {
    it('should record redirect pages as rendered but not write a file', async () => {
      const App: Component = () => {
        const ctx = getSSRContext();
        if (ctx) {
          ctx.redirectTo = '/login';
          ctx.status = 302;
        }
        const el = document.createElement('div');
        el.textContent = 'Redirecting...';
        return { el };
      };

      const onPage = vi.fn();

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/protected'],
        onPage,
      });

      // Should be recorded as rendered
      expect(result.rendered).toContain('/protected');
      expect(result.failed).toHaveLength(0);

      // onPage should be called with empty HTML for redirects
      expect(onPage).toHaveBeenCalledWith('/protected', '');

      // No file should be written for redirect pages
      expect(fs.existsSync(path.join(tempDir, 'protected/index.html'))).toBe(
        false
      );
    });

    it('should continue rendering other pages after a redirect', async () => {
      let callCount = 0;
      const App: Component = () => {
        callCount++;
        if (callCount === 1) {
          const ctx = getSSRContext();
          if (ctx) {
            ctx.redirectTo = '/login';
          }
        }
        const el = document.createElement('div');
        el.textContent = `Page ${callCount}`;
        return { el };
      };

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/protected', '/public'],
      });

      expect(result.rendered).toHaveLength(2);
      expect(result.rendered).toContain('/protected');
      expect(result.rendered).toContain('/public');

      // Only the non-redirect page should have a file
      expect(fs.existsSync(path.join(tempDir, 'protected/index.html'))).toBe(
        false
      );
      expect(fs.existsSync(path.join(tempDir, 'public/index.html'))).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------
  // Shell Options
  // ---------------------------------------------------------------------------

  describe('shell options', () => {
    it('should include scripts in generated HTML', async () => {
      const App = createTestComponent('<div>App</div>');

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
        scripts: ['/entry-client.js'],
      });

      const content = fs.readFileSync(
        path.join(tempDir, 'index.html'),
        'utf-8'
      );
      expect(content).toContain('entry-client.js');
      expect(content).toContain('type="module"');
    });

    it('should include styles in generated HTML', async () => {
      const App = createTestComponent('<div>Styled</div>');

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
        styles: ['/app.css'],
      });

      const content = fs.readFileSync(
        path.join(tempDir, 'index.html'),
        'utf-8'
      );
      expect(content).toContain('app.css');
      expect(content).toContain('stylesheet');
    });

    it('should respect base URL for asset paths', async () => {
      const App = createTestComponent('<div>Based</div>');

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
        base: '/my-app',
        scripts: ['/entry.js'],
      });

      const content = fs.readFileSync(
        path.join(tempDir, 'index.html'),
        'utf-8'
      );
      // Base should be prepended to script paths
      expect(content).toContain('/my-app/entry.js');
    });

    it('should normalize base URL with trailing slash', async () => {
      const App = createTestComponent('<div>Based</div>');

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
        base: '/my-app/',
        scripts: ['/entry.js'],
      });

      const content = fs.readFileSync(
        path.join(tempDir, 'index.html'),
        'utf-8'
      );
      // Should be /my-app/entry.js, not /my-app//entry.js
      expect(content).toContain('/my-app/entry.js');
      expect(content).not.toContain('/my-app//entry.js');
    });

    it('should not double-prepend base when asset already has it', async () => {
      const App = createTestComponent('<div>Based</div>');

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
        base: '/my-app',
        scripts: ['/my-app/entry.js'],
      });

      const content = fs.readFileSync(
        path.join(tempDir, 'index.html'),
        'utf-8'
      );
      expect(content).toContain('/my-app/entry.js');
      // Should NOT have /my-app/my-app/entry.js
      expect(content).not.toContain('/my-app/my-app/entry.js');
    });

    it('should handle relative asset paths with base', async () => {
      const App = createTestComponent('<div>Based</div>');

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
        base: '/my-app',
        scripts: ['entry.js'],
      });

      const content = fs.readFileSync(
        path.join(tempDir, 'index.html'),
        'utf-8'
      );
      expect(content).toContain('/my-app/entry.js');
    });

    it('should prepend base even when asset path starts with similar prefix', async () => {
      const App = createTestComponent('<div>Based</div>');

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
        base: '/my',
        scripts: ['/my-app/entry.js'],
      });

      const content = fs.readFileSync(
        path.join(tempDir, 'index.html'),
        'utf-8'
      );
      // /my-app is NOT the same as /my — should prepend base
      expect(content).toContain('/my/my-app/entry.js');
    });

    it('should not prepend base to absolute URLs', async () => {
      const App = createTestComponent('<div>CDN</div>');

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
        base: '/my-app',
        scripts: ['https://cdn.example.com/lib.js', '/app.js'],
        styles: ['https://cdn.example.com/reset.css'],
      });

      const content = fs.readFileSync(
        path.join(tempDir, 'index.html'),
        'utf-8'
      );
      // Absolute URLs should pass through unchanged
      expect(content).toContain('https://cdn.example.com/lib.js');
      expect(content).toContain('https://cdn.example.com/reset.css');
      // Relative paths still get base prepended
      expect(content).toContain('/my-app/app.js');
    });

    it('should not prepend base to protocol-relative URLs', async () => {
      const App = createTestComponent('<div>Proto</div>');

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
        base: '/my-app',
        scripts: ['//cdn.example.com/lib.js'],
      });

      const content = fs.readFileSync(
        path.join(tempDir, 'index.html'),
        'utf-8'
      );
      expect(content).toContain('//cdn.example.com/lib.js');
      expect(content).not.toContain('/my-app//cdn.example.com/lib.js');
    });

    it('should not prepend base to data URIs', async () => {
      const App = createTestComponent('<div>Data</div>');

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
        base: '/my-app',
        scripts: ['data:text/javascript,void(0)'],
      });

      const content = fs.readFileSync(
        path.join(tempDir, 'index.html'),
        'utf-8'
      );
      expect(content).toContain('data:text/javascript,void(0)');
      expect(content).not.toContain('/my-app/data:');
    });

    it('should include multiple scripts and styles', async () => {
      const App = createTestComponent('<div>Multi</div>');

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
        scripts: ['/vendor.js', '/app.js'],
        styles: ['/reset.css', '/app.css'],
      });

      const content = fs.readFileSync(
        path.join(tempDir, 'index.html'),
        'utf-8'
      );
      expect(content).toContain('vendor.js');
      expect(content).toContain('app.js');
      expect(content).toContain('reset.css');
      expect(content).toContain('app.css');
    });
  });

  // ---------------------------------------------------------------------------
  // Callbacks
  // ---------------------------------------------------------------------------

  describe('callbacks', () => {
    it('should call onPage for each successfully rendered page', async () => {
      const App = createTestComponent('<div>Page</div>');
      const onPage = vi.fn();

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/', '/about'],
        onPage,
      });

      expect(onPage).toHaveBeenCalledTimes(2);
      expect(onPage).toHaveBeenCalledWith('/', expect.any(String));
      expect(onPage).toHaveBeenCalledWith('/about', expect.any(String));
    });

    it('should call onError for failed renders', async () => {
      const App: Component = () => {
        throw new Error('Render failed');
      };
      const onError = vi.fn();

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
        onError,
      });

      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledWith('/', expect.any(Error));
      expect(result.failed).toHaveLength(1);
      expect(result.failed[0].path).toBe('/');
    });
  });

  // ---------------------------------------------------------------------------
  // Error Handling
  // ---------------------------------------------------------------------------

  describe('error handling', () => {
    it('should continue rendering other pages when one fails', async () => {
      let callCount = 0;
      const App: Component = () => {
        callCount++;
        if (callCount === 2) {
          throw new Error('Second page fails');
        }
        const el = document.createElement('div');
        el.textContent = `Page ${callCount}`;
        return { el };
      };

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/', '/about', '/contact'],
      });

      // One failed, two succeeded
      expect(result.rendered).toHaveLength(2);
      expect(result.failed).toHaveLength(1);
      expect(result.failed[0].path).toBe('/about');
    });

    it('should record error details in failed results', async () => {
      const App: Component = () => {
        throw new Error('Test error message');
      };

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
      });

      expect(result.failed).toHaveLength(1);
      expect(result.failed[0].error).toBeInstanceOf(Error);
      expect(result.failed[0].error.message).toBe('Test error message');
    });

    it('should handle non-Error throws', async () => {
      const App: Component = () => {
        throw 'string error';
      };

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
      });

      expect(result.failed).toHaveLength(1);
      expect(result.failed[0].error).toBeInstanceOf(Error);
    });

    it('should return empty rendered and failed arrays with no paths', async () => {
      const App = createTestComponent('<div>Empty</div>');

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: [],
      });

      expect(result.rendered).toHaveLength(0);
      expect(result.failed).toHaveLength(0);
      expect(result.totalTime).toBeGreaterThanOrEqual(0);
    });

    it('should return empty result when neither paths nor routes provided', async () => {
      const App = createTestComponent('<div>Nothing</div>');

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        // No paths, no routes
      });

      expect(result.rendered).toHaveLength(0);
      expect(result.failed).toHaveLength(0);
    });
  });

  // ---------------------------------------------------------------------------
  // Sequential Rendering
  // ---------------------------------------------------------------------------

  describe('sequential rendering', () => {
    it('should render pages in order', async () => {
      const renderOrder: string[] = [];
      const App: Component = () => {
        const el = document.createElement('div');
        return { el };
      };

      const onPage = vi.fn((pagePath: string) => {
        renderOrder.push(pagePath);
      });

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/', '/about', '/contact'],
        onPage,
      });

      expect(renderOrder).toEqual(['/', '/about', '/contact']);
    });
  });

  // ---------------------------------------------------------------------------
  // Result Structure
  // ---------------------------------------------------------------------------

  describe('result structure', () => {
    it('should return SSGResult with correct fields', async () => {
      const App = createTestComponent('<div>Test</div>');

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
      });

      expect(result).toHaveProperty('rendered');
      expect(result).toHaveProperty('failed');
      expect(result).toHaveProperty('totalTime');
      expect(Array.isArray(result.rendered)).toBe(true);
      expect(Array.isArray(result.failed)).toBe(true);
      expect(typeof result.totalTime).toBe('number');
    });

    it('should measure total build time', async () => {
      const App = createTestComponent('<div>Timed</div>');

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/', '/about'],
      });

      expect(result.totalTime).toBeGreaterThan(0);
    });
  });

  // ---------------------------------------------------------------------------
  // Edge Cases
  // ---------------------------------------------------------------------------

  describe('edge cases', () => {
    it('should handle paths with special characters', async () => {
      const App = createTestComponent('<div>Special</div>');

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/docs/getting-started'],
      });

      expect(result.rendered).toContain('/docs/getting-started');
      expect(
        fs.existsSync(path.join(tempDir, 'docs/getting-started/index.html'))
      ).toBe(true);
    });

    it('should handle root-only site', async () => {
      const App = createTestComponent('<div>Root Only</div>');

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
      });

      expect(result.rendered).toEqual(['/']);
      expect(fs.existsSync(path.join(tempDir, 'index.html'))).toBe(true);
    });

    it('should overwrite existing files', async () => {
      const filePath = path.join(tempDir, 'index.html');
      fs.writeFileSync(filePath, 'old content');

      const App = createTestComponent('<div>New Content</div>');

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
      });

      const content = fs.readFileSync(filePath, 'utf-8');
      expect(content).toContain('New Content');
      expect(content).not.toBe('old content');
    });

    it('should create output directory if it does not exist', async () => {
      const nestedOutDir = path.join(tempDir, 'nested', 'output', 'dir');

      const App = createTestComponent('<div>Nested</div>');

      await generateStaticSite({
        outDir: nestedOutDir,
        App,
        paths: ['/'],
      });

      expect(fs.existsSync(path.join(nestedOutDir, 'index.html'))).toBe(true);
    });

    it('should generate valid HTML5 documents', async () => {
      const App = createTestComponent('<main>Content</main>');

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
      });

      const content = fs.readFileSync(
        path.join(tempDir, 'index.html'),
        'utf-8'
      );

      expect(content).toMatch(/^<!DOCTYPE html>/);
      expect(content).toContain('<html');
      expect(content).toContain('</html>');
      expect(content).toContain('<head>');
      expect(content).toContain('</head>');
      expect(content).toContain('<body');
      expect(content).toContain('</body>');
      expect(content).toContain('<meta charset="UTF-8">');
    });

    it('should reject paths that escape the output directory', async () => {
      const App = createTestComponent('<div>Escape</div>');

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/../../../etc/passwd'],
      });

      // Path traversal should be caught and reported as a failure
      expect(result.failed).toHaveLength(1);
      expect(result.failed[0].error.message).toContain('Path traversal');
      expect(result.rendered).toHaveLength(0);
    });

    it('should handle duplicate paths by rendering only once', async () => {
      const App = createTestComponent('<div>Dedup</div>');
      const onPage = vi.fn();

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/', '/', '/about', '/about'],
        onPage,
      });

      // Should deduplicate and only render unique paths
      expect(result.rendered).toHaveLength(2);
      expect(onPage).toHaveBeenCalledTimes(2);
    });

    it('should report a collision instead of overwriting when two paths differ only by case', async () => {
      const App = createTestComponent('<div>Case</div>');

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/About', '/about'],
      });

      expect(result.rendered).toEqual(['/About']);
      expect(result.failed).toHaveLength(1);
      expect(result.failed[0].path).toBe('/about');
      expect(result.failed[0].error.message).toContain('Output collision');
    });

    it('should report a collision for a trailing dot, which Win32 drops', async () => {
      const App = createTestComponent('<div>Dot</div>');

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/docs', '/docs.'],
      });

      expect(result.rendered).toEqual(['/docs']);
      expect(result.failed).toHaveLength(1);
      expect(result.failed[0].path).toBe('/docs.');
      expect(result.failed[0].error.message).toContain('Output collision');
    });

    it('should report a collision when an all-dot segment vanishes on Win32', async () => {
      const App = createTestComponent('<div>Dots</div>');

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/', '/...'],
      });

      expect(result.rendered).toEqual(['/']);
      expect(result.failed).toHaveLength(1);
      expect(result.failed[0].path).toBe('/...');
      expect(result.failed[0].error.message).toContain('Output collision');
    });

    it('should deduplicate paths with trailing slash variants', async () => {
      const App = createTestComponent('<div>Norm</div>');
      const onPage = vi.fn();

      const result = await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/about', '/about/', '/about//'],
        onPage,
      });

      // All variants normalize to '/about' — render once
      expect(result.rendered).toHaveLength(1);
      expect(onPage).toHaveBeenCalledTimes(1);
    });
  });

  // ---------------------------------------------------------------------------
  // HTML Content Verification
  // ---------------------------------------------------------------------------

  describe('HTML content', () => {
    it('should include app container with rendered content', async () => {
      const App = createTestComponent('<h1>Hello SSG</h1>');

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/'],
      });

      const content = fs.readFileSync(
        path.join(tempDir, 'index.html'),
        'utf-8'
      );
      expect(content).toContain('<div id="app">');
      expect(content).toContain('Hello SSG');
    });

    it('should serialize page URL in state', async () => {
      const App = createTestComponent('<div>Page</div>');

      await generateStaticSite({
        outDir: tempDir,
        App,
        paths: ['/about'],
      });

      const content = fs.readFileSync(
        path.join(tempDir, 'about/index.html'),
        'utf-8'
      );
      // State should contain the URL
      expect(content).toContain('/about');
      expect(content).toContain('__PITHY__');
    });
  });
});

// =============================================================================
// findRootCatchAllRoute Tests
// =============================================================================

describe('findRootCatchAllRoute', () => {
  // @codex:example pithy.ssr.build.ssg
  it('should find a top-level catch-all route', () => {
    const routes: RouteNode[] = [
      createRouteNode('home', '/'),
      createRouteNode('not-found', '/*', { isCatchAll: true }),
    ];

    expect(findRootCatchAllRoute(routes)?.id).toBe('not-found');
  });

  it('should return undefined when the app has no catch-all at all', () => {
    const routes: RouteNode[] = [
      createRouteNode('home', '/'),
      createRouteNode('about', '/about'),
    ];

    expect(findRootCatchAllRoute(routes)).toBeUndefined();
  });

  it('should return undefined when only a nested catch-all exists', () => {
    // `/admin/*` only answers for URLs under /admin, so it cannot stand in as
    // the site-wide not-found document.
    const routes: RouteNode[] = [
      createRouteNode('home', '/'),
      createRouteNode('admin-catch', '/admin/*', { isCatchAll: true }),
    ];

    expect(findRootCatchAllRoute(routes)).toBeUndefined();
  });

  it('should pick the first top-level catch-all deterministically when several exist', () => {
    const routes: RouteNode[] = [
      createRouteNode('home', '/'),
      createRouteNode('first-catch', '/*', { isCatchAll: true }),
      createRouteNode('second-catch', '/*', { isCatchAll: true }),
    ];

    // Traversal order wins; duplicates are not an error.
    expect(findRootCatchAllRoute(routes)?.id).toBe('first-catch');
    expect(() => findRootCatchAllRoute(routes)).not.toThrow();
  });

  it('should recurse into children to find a top-level catch-all', () => {
    const routes: RouteNode[] = [
      createRouteNode('root-layout', '/', {
        children: [createRouteNode('not-found', '/*', { isCatchAll: true })],
      }),
    ];

    expect(findRootCatchAllRoute(routes)?.id).toBe('not-found');
  });

  it('should ignore a node patterned /* that is not flagged as a catch-all', () => {
    const routes: RouteNode[] = [createRouteNode('odd', '/*')];

    expect(findRootCatchAllRoute(routes)).toBeUndefined();
  });

  it('should return undefined for an empty route tree', () => {
    expect(findRootCatchAllRoute([])).toBeUndefined();
  });
});

// =============================================================================
// Root 404.html emission (generateStaticSite)
// =============================================================================

describe('generateStaticSite — root 404.html', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = createTempDir();
  });

  afterEach(() => {
    cleanupTempDir(tempDir);
  });

  it('reports the entry it wrote as `notFound`, and keeps it out of `rendered`', () => {
    // `rendered` lists ROUTE paths; the not-found document has none. Reporting
    // it as '/404' invented a route, and an app that really defines `/404`
    // listed it twice with no way to tell the two entries apart.
    const App = createTestComponent('<h1>Page not found</h1>');
    const routes: RouteNode[] = [
      createRouteNode('home', '/'),
      createRouteNode('not-found', '/*', { isCatchAll: true }),
    ];

    return generateStaticSite({ outDir: tempDir, App, routes }).then(result => {
      expect(result.notFound).toBe('404.html');
      expect(result.rendered).not.toContain('/404');
    });
  });

  it('reports `notFound: null` when the app has no catch-all', async () => {
    const App = createTestComponent('<h1>Home</h1>');
    const routes: RouteNode[] = [createRouteNode('home', '/')];

    const result = await generateStaticSite({ outDir: tempDir, App, routes });

    expect(result.notFound).toBeNull();
  });

  it('does not report a `notFound` entry when the render redirected', async () => {
    // A redirect writes no file, and `notFound` names the entry a file was
    // WRITTEN to -- so claiming '404.html' here pointed callers at a document
    // that is not on disk.
    const App: Component = () => {
      const ctx = getSSRContext();
      if (ctx) ctx.redirectTo = '/login';
      const el = document.createElement('div');
      el.textContent = 'Redirecting...';
      return { el };
    };
    const routes: RouteNode[] = [
      createRouteNode('not-found', '/*', { isCatchAll: true }),
    ];

    const result = await generateStaticSite({ outDir: tempDir, App, routes });

    expect(fs.existsSync(path.join(tempDir, '404.html'))).toBe(false);
    expect(result.notFound).toBeNull();
    // Nor may it leak into `rendered` under the synthetic render path.
    expect(result.rendered).not.toContain('/404');
  });

  it('should write a root 404.html when the tree has a top-level catch-all', async () => {
    const App = createTestComponent('<h1>Page not found</h1>');
    const routes: RouteNode[] = [
      createRouteNode('home', '/'),
      createRouteNode('not-found', '/*', { isCatchAll: true }),
    ];

    await generateStaticSite({ outDir: tempDir, App, routes });

    const notFound = path.join(tempDir, '404.html');
    expect(fs.existsSync(notFound)).toBe(true);

    const content = fs.readFileSync(notFound, 'utf-8');
    expect(content).toContain('<!DOCTYPE html>');
    expect(content).toContain('Page not found');
  });

  it('should write 404.html at the output root, never nested as 404/index.html', async () => {
    const App = createTestComponent('<h1>Nope</h1>');
    const routes: RouteNode[] = [
      createRouteNode('home', '/'),
      createRouteNode('not-found', '/*', { isCatchAll: true }),
    ];

    await generateStaticSite({ outDir: tempDir, App, routes });

    expect(fs.existsSync(path.join(tempDir, '404.html'))).toBe(true);
    expect(fs.existsSync(path.join(tempDir, '404/index.html'))).toBe(false);
  });

  it('should still emit 404.html when the catch-all is the only route', async () => {
    const App = createTestComponent('<h1>Nope</h1>');
    const routes: RouteNode[] = [
      createRouteNode('not-found', '/*', { isCatchAll: true }),
    ];

    await generateStaticSite({ outDir: tempDir, App, routes });

    expect(fs.existsSync(path.join(tempDir, '404.html'))).toBe(true);
  });

  it('should emit 404.html alongside explicitly listed paths', async () => {
    const App = createTestComponent('<h1>Content</h1>');
    const routes: RouteNode[] = [
      createRouteNode('home', '/'),
      createRouteNode('not-found', '/*', { isCatchAll: true }),
    ];

    await generateStaticSite({
      outDir: tempDir,
      App,
      routes,
      paths: ['/'],
    });

    expect(fs.existsSync(path.join(tempDir, 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(tempDir, '404.html'))).toBe(true);
  });

  it('should be a complete no-op when the app has no catch-all route', async () => {
    const App = createTestComponent('<h1>Home</h1>');
    const routes: RouteNode[] = [
      createRouteNode('home', '/'),
      createRouteNode('about', '/about'),
    ];

    const result = await generateStaticSite({ outDir: tempDir, App, routes });

    expect(fs.existsSync(path.join(tempDir, '404.html'))).toBe(false);
    expect(result.failed).toHaveLength(0);
    expect(result.rendered).toHaveLength(2);
  });

  it('should not emit 404.html for a nested-only catch-all', async () => {
    const App = createTestComponent('<h1>Home</h1>');
    const routes: RouteNode[] = [
      createRouteNode('home', '/'),
      createRouteNode('admin-catch', '/admin/*', { isCatchAll: true }),
    ];

    const result = await generateStaticSite({ outDir: tempDir, App, routes });

    expect(fs.existsSync(path.join(tempDir, '404.html'))).toBe(false);
    expect(result.failed).toHaveLength(0);
  });

  it('should not emit 404.html when no route tree is supplied', async () => {
    const App = createTestComponent('<h1>Home</h1>');

    await generateStaticSite({ outDir: tempDir, App, paths: ['/'] });

    expect(fs.existsSync(path.join(tempDir, '404.html'))).toBe(false);
  });
});
