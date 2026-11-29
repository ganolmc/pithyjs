/**
 * Tests for route scanner module
 *
 * These tests verify:
 * - Route file parsing
 * - Pattern building from directory structure
 * - Route tree construction
 * - Route validation
 */

import { describe, it, expect } from 'vitest';
import {
  parseRouteFile,
  buildRoutePattern,
  buildRouteTree,
  validateRoutes,
} from '../src/routerPlugin/scanner';

describe('parseRouteFile', () => {
  // @codex:example pithy.vite-plugin-router.scanner
  it('should parse a basic page file', () => {
    const result = parseRouteFile('page.ts', '/routes');

    expect(result).toMatchObject({
      path: 'page.ts',
      type: 'page',
      pattern: '/',
      segments: [],
    });
  });

  it('should parse nested route files', () => {
    const result = parseRouteFile('about/page.ts', '/routes');

    expect(result).toMatchObject({
      path: 'about/page.ts',
      type: 'page',
      pattern: '/about',
      segments: ['about'],
    });
  });

  // @codex:example pithy.vite-plugin-router.scanner
  it('should parse dynamic route segments', () => {
    const result = parseRouteFile('posts/[id]/page.ts', '/routes');

    expect(result).toMatchObject({
      path: 'posts/[id]/page.ts',
      type: 'page',
      pattern: '/posts/:id',
      segments: ['posts', '[id]'],
    });
  });

  // @codex:example pithy.vite-plugin-router.scanner
  it('should parse catch-all route segments', () => {
    const result = parseRouteFile('docs/[...slug]/page.ts', '/routes');

    expect(result).toMatchObject({
      path: 'docs/[...slug]/page.ts',
      type: 'page',
      pattern: '/docs/*',
      segments: ['docs', '[...slug]'],
    });
  });

  it('should parse route groups', () => {
    const result = parseRouteFile('(auth)/login/page.ts', '/routes');

    expect(result).toMatchObject({
      path: '(auth)/login/page.ts',
      type: 'page',
      pattern: '/login',
      segments: ['(auth)', 'login'],
    });
  });

  it('should parse layout files', () => {
    const result = parseRouteFile('about/layout.ts', '/routes');

    expect(result).toMatchObject({
      type: 'layout',
      pattern: '/about',
    });
  });

  it('should parse error files', () => {
    const result = parseRouteFile('about/error.ts', '/routes');

    expect(result).toMatchObject({
      type: 'error',
      pattern: '/about',
    });
  });

  it('should parse loading files', () => {
    const result = parseRouteFile('about/loading.ts', '/routes');

    expect(result).toMatchObject({
      type: 'loading',
      pattern: '/about',
    });
  });

  it('should parse loader files', () => {
    const result = parseRouteFile('about/loader.ts', '/routes');

    expect(result).toMatchObject({
      type: 'loader',
      pattern: '/about',
    });
  });

  it('should parse config files', () => {
    const result = parseRouteFile('about/config.ts', '/routes');

    expect(result).toMatchObject({
      type: 'config',
      pattern: '/about',
    });
  });

  it('should handle Windows-style paths', () => {
    const result = parseRouteFile('about\\page.ts', '/routes');

    expect(result).toMatchObject({
      path: 'about/page.ts',
      type: 'page',
      pattern: '/about',
    });
  });

  it('should return null for non-route files', () => {
    const result = parseRouteFile('utils.ts', '/routes');

    expect(result).toBeNull();
  });
});

describe('buildRoutePattern', () => {
  it('should return "/" for empty directory', () => {
    expect(buildRoutePattern('')).toBe('/');
  });

  it('should build pattern for static segments', () => {
    expect(buildRoutePattern('about')).toBe('/about');
    expect(buildRoutePattern('about/team')).toBe('/about/team');
  });

  it('should exclude route groups from pattern', () => {
    expect(buildRoutePattern('(auth)/login')).toBe('/login');
    expect(buildRoutePattern('(marketing)/about')).toBe('/about');
    expect(buildRoutePattern('(auth)/(dashboard)/settings')).toBe('/settings');
  });

  it('should convert dynamic segments to :param', () => {
    expect(buildRoutePattern('posts/[id]')).toBe('/posts/:id');
    expect(buildRoutePattern('users/[userId]/posts/[postId]')).toBe(
      '/users/:userId/posts/:postId'
    );
  });

  it('should convert catch-all segments to *', () => {
    expect(buildRoutePattern('docs/[...slug]')).toBe('/docs/*');
  });

  it('should handle mixed segment types', () => {
    expect(buildRoutePattern('(app)/posts/[id]/comments')).toBe(
      '/posts/:id/comments'
    );
    expect(buildRoutePattern('(marketing)/blog/[...slug]')).toBe('/blog/*');
  });

  it('should not have trailing slash except for root', () => {
    expect(buildRoutePattern('about/')).toBe('/about');
    expect(buildRoutePattern('')).toBe('/');
  });
});

describe('buildRouteTree', () => {
  it('should build tree from single route', () => {
    const routeFiles = [
      {
        path: 'page.ts',
        absolutePath: '/routes/page.ts',
        type: 'page' as const,
        pattern: '/',
        segments: [],
      },
    ];

    const tree = buildRouteTree(routeFiles);

    expect(tree).toHaveLength(1);
    expect(tree[0]).toMatchObject({
      id: 'root',
      pattern: '/',
      params: [],
    });
  });

  it('should group files by route pattern', () => {
    const routeFiles = [
      {
        path: 'about/page.ts',
        absolutePath: '/routes/about/page.ts',
        type: 'page' as const,
        pattern: '/about',
        segments: ['about'],
      },
      {
        path: 'about/layout.ts',
        absolutePath: '/routes/about/layout.ts',
        type: 'layout' as const,
        pattern: '/about',
        segments: ['about'],
      },
      {
        path: 'about/error.ts',
        absolutePath: '/routes/about/error.ts',
        type: 'error' as const,
        pattern: '/about',
        segments: ['about'],
      },
    ];

    const tree = buildRouteTree(routeFiles);

    expect(tree).toHaveLength(1);
    expect(tree[0].imports).toHaveProperty('page');
    expect(tree[0].imports).toHaveProperty('layout');
    expect(tree[0].imports).toHaveProperty('error');
  });

  it('should extract params from dynamic segments', () => {
    const routeFiles = [
      {
        path: 'posts/[id]/page.ts',
        absolutePath: '/routes/posts/[id]/page.ts',
        type: 'page' as const,
        pattern: '/posts/:id',
        segments: ['posts', '[id]'],
      },
    ];

    const tree = buildRouteTree(routeFiles);

    expect(tree[0].params).toEqual(['id']);
  });

  it('should set metadata correctly', () => {
    const routeFiles = [
      {
        path: 'posts/[id]/page.ts',
        absolutePath: '/routes/posts/[id]/page.ts',
        type: 'page' as const,
        pattern: '/posts/:id',
        segments: ['posts', '[id]'],
      },
      {
        path: 'posts/[id]/loader.ts',
        absolutePath: '/routes/posts/[id]/loader.ts',
        type: 'loader' as const,
        pattern: '/posts/:id',
        segments: ['posts', '[id]'],
      },
    ];

    const tree = buildRouteTree(routeFiles);

    expect(tree[0].metadata).toMatchObject({
      isStatic: false,
      isDynamic: true,
      isCatchAll: false,
      hasLoader: true,
    });
  });

  it('should detect route groups', () => {
    const routeFiles = [
      {
        path: '(auth)/login/page.ts',
        absolutePath: '/routes/(auth)/login/page.ts',
        type: 'page' as const,
        pattern: '/login',
        segments: ['(auth)', 'login'],
      },
    ];

    const tree = buildRouteTree(routeFiles);

    expect(tree[0].metadata?.isGroup).toBe(true);
    expect(tree[0].metadata?.groupName).toBe('auth');
  });

  it('should sort routes by pattern', () => {
    const routeFiles = [
      {
        path: 'users/page.ts',
        absolutePath: '/routes/users/page.ts',
        type: 'page' as const,
        pattern: '/users',
        segments: ['users'],
      },
      {
        path: 'about/page.ts',
        absolutePath: '/routes/about/page.ts',
        type: 'page' as const,
        pattern: '/about',
        segments: ['about'],
      },
      {
        path: 'page.ts',
        absolutePath: '/routes/page.ts',
        type: 'page' as const,
        pattern: '/',
        segments: [],
      },
    ];

    const tree = buildRouteTree(routeFiles);

    expect(tree[0].pattern).toBe('/');
    expect(tree[1].pattern).toBe('/about');
    expect(tree[2].pattern).toBe('/users');
  });

  it('should skip routes without page file', () => {
    const routeFiles = [
      {
        path: 'about/layout.ts',
        absolutePath: '/routes/about/layout.ts',
        type: 'layout' as const,
        pattern: '/about',
        segments: ['about'],
      },
    ];

    const tree = buildRouteTree(routeFiles);

    expect(tree).toHaveLength(0);
  });
});

describe('validateRoutes', () => {
  it('should pass validation for valid routes', () => {
    const routes = [
      {
        id: 'root',
        pattern: '/',
        path: 'page.ts',
        segments: [],
        params: [],
        imports: { page: (() => {}) as any },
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
      },
    ];

    const errors = validateRoutes(routes);

    expect(errors).toHaveLength(0);
  });

  it('should detect duplicate route patterns', () => {
    const routes = [
      {
        id: 'about-1',
        pattern: '/about',
        path: 'about/page.ts',
        segments: ['about'],
        params: [],
        imports: { page: (() => {}) as any },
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
      },
      {
        id: 'about-2',
        pattern: '/about',
        path: 'about2/page.ts',
        segments: ['about2'],
        params: [],
        imports: { page: (() => {}) as any },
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
      },
    ];

    const errors = validateRoutes(routes);

    expect(errors).toContain('Duplicate route pattern: /about');
  });

  it('should detect invalid dynamic segments', () => {
    const routes = [
      {
        id: 'invalid',
        pattern: '/posts/[id',
        path: 'posts/[id/page.ts',
        segments: ['posts', '[id'],
        params: [],
        imports: { page: (() => {}) as any },
        children: [],
        metadata: {
          isStatic: false,
          isDynamic: true,
          isCatchAll: false,
          isGroup: false,
          hasLayout: false,
          hasError: false,
          hasLoading: false,
          hasLoader: false,
        },
      },
    ];

    const errors = validateRoutes(routes);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]).toContain('Invalid dynamic segment');
  });
});
