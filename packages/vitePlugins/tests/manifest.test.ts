/**
 * Tests for route manifest generator
 *
 * These tests verify:
 * - Manifest generation from route tree
 * - Import statement generation
 * - Route object serialization
 * - Manifest validation
 * - CLI output formatting
 */

import { describe, it, expect } from 'vitest';
import {
  generateManifest,
  generateCliOutput,
  validateManifest,
} from '../src/routerPlugin/manifest';
import type { RouteNode } from '@pithyjs/router';

describe('generateManifest', () => {
  // @codex:example pithy.vite-plugin-router.manifest
  it('should generate manifest for single route', () => {
    const routes: RouteNode[] = [
      {
        id: 'root',
        pattern: '/',
        path: 'page.ts',
        segments: [],
        params: [],
        imports: {
          page: (() => {}) as any,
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
      },
    ];

    const manifest = generateManifest(routes);

    expect(manifest).toContain('export const routes');
    expect(manifest).toContain('id: "root"');
    expect(manifest).toContain('pattern: "/"');
  });

  // @codex:example pithy.vite-plugin-router.manifest
  it('should generate import statements for route files', () => {
    const routes: RouteNode[] = [
      {
        id: 'about',
        pattern: '/about',
        path: 'about/page.ts',
        segments: ['about'],
        params: [],
        imports: {
          page: (() => {}) as any,
          layout: (() => {}) as any,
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
      },
    ];

    const manifest = generateManifest(routes);

    expect(manifest).toContain('import("/src/routes/about/page.ts")');
    expect(manifest).toContain('import("/src/routes/about/layout.ts")');
  });

  it('should handle dynamic segments in import paths', () => {
    const routes: RouteNode[] = [
      {
        id: 'posts.id',
        pattern: '/posts/:id',
        path: 'posts/[id]/page.ts',
        segments: ['posts', '[id]'],
        params: ['id'],
        imports: {
          page: (() => {}) as any,
        },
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

    const manifest = generateManifest(routes);

    expect(manifest).toContain('import("/src/routes/posts/[id]/page.ts")');
  });

  it('should handle route groups in import paths', () => {
    const routes: RouteNode[] = [
      {
        id: 'login',
        pattern: '/login',
        path: '(auth)/login/page.ts',
        segments: ['(auth)', 'login'],
        params: [],
        imports: {
          page: (() => {}) as any,
        },
        children: [],
        metadata: {
          isStatic: true,
          isDynamic: false,
          isCatchAll: false,
          isGroup: true,
          groupName: 'auth',
          hasLayout: false,
          hasError: false,
          hasLoading: false,
          hasLoader: false,
        },
      },
    ];

    const manifest = generateManifest(routes);

    expect(manifest).toContain('import("/src/routes/(auth)/login/page.ts")');
  });

  it('should handle catch-all segments in import paths', () => {
    const routes: RouteNode[] = [
      {
        id: 'docs',
        pattern: '/docs/*',
        path: 'docs/[...slug]/page.ts',
        segments: ['docs', '[...slug]'],
        params: [],
        imports: {
          page: (() => {}) as any,
        },
        children: [],
        metadata: {
          isStatic: false,
          isDynamic: false,
          isCatchAll: true,
          isGroup: false,
          hasLayout: false,
          hasError: false,
          hasLoading: false,
          hasLoader: false,
        },
      },
    ];

    const manifest = generateManifest(routes);

    expect(manifest).toContain('import("/src/routes/docs/[...slug]/page.ts")');
  });

  it('should include metadata in route objects', () => {
    const routes: RouteNode[] = [
      {
        id: 'about',
        pattern: '/about',
        path: 'about/page.ts',
        segments: ['about'],
        params: [],
        imports: {
          page: (() => {}) as any,
          loader: (() => {}) as any,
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
          hasLoader: true,
        },
      },
    ];

    const manifest = generateManifest(routes);

    expect(manifest).toContain('"isStatic": true');
    expect(manifest).toContain('"hasLoader": true');
  });

  it('should include generation timestamp', () => {
    const routes: RouteNode[] = [
      {
        id: 'root',
        pattern: '/',
        path: 'page.ts',
        segments: [],
        params: [],
        imports: {
          page: (() => {}) as any,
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
      },
    ];

    const manifest = generateManifest(routes);

    expect(manifest).toContain('Generated at:');
    expect(manifest).toMatch(/\d{4}-\d{2}-\d{2}/); // Date format
  });

  it('should handle config.ts files', () => {
    const routes: RouteNode[] = [
      {
        id: 'about',
        pattern: '/about',
        path: 'about/page.ts',
        segments: ['about'],
        params: [],
        imports: {
          page: (() => {}) as any,
          config: (() => {}) as any,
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
      },
    ];

    const manifest = generateManifest(routes);

    expect(manifest).toContain('import("/src/routes/about/config.ts")');
  });

  it('should generate valid TypeScript code', () => {
    const routes: RouteNode[] = [
      {
        id: 'root',
        pattern: '/',
        path: 'page.ts',
        segments: [],
        params: [],
        imports: {
          page: (() => {}) as any,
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
      },
    ];

    const manifest = generateManifest(routes);

    // Check for proper export syntax
    expect(manifest).toContain('export const routes');
    expect(manifest).toContain('export {};');
  });
});

describe('generateCliOutput', () => {
  it('should generate formatted CLI output', () => {
    const routes: RouteNode[] = [
      {
        id: 'root',
        pattern: '/',
        path: 'page.ts',
        segments: [],
        params: [],
        imports: {
          page: (() => {}) as any,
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
      },
    ];

    const output = generateCliOutput(routes);

    expect(output).toContain('Route Tree');
    expect(output).toContain('/');
    expect(output).toContain('ID: root');
  });

  it('should list all file types for each route', () => {
    const routes: RouteNode[] = [
      {
        id: 'about',
        pattern: '/about',
        path: 'about/page.ts',
        segments: ['about'],
        params: [],
        imports: {
          page: (() => {}) as any,
          layout: (() => {}) as any,
          loader: (() => {}) as any,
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
          hasLoader: true,
        },
      },
    ];

    const output = generateCliOutput(routes);

    expect(output).toContain('page');
    expect(output).toContain('layout');
    expect(output).toContain('loader');
  });

  it('should indicate route groups', () => {
    const routes: RouteNode[] = [
      {
        id: 'login',
        pattern: '/login',
        path: '(auth)/login/page.ts',
        segments: ['(auth)', 'login'],
        params: [],
        imports: {
          page: (() => {}) as any,
        },
        children: [],
        metadata: {
          isStatic: true,
          isDynamic: false,
          isCatchAll: false,
          isGroup: true,
          groupName: 'auth',
          hasLayout: false,
          hasError: false,
          hasLoading: false,
          hasLoader: false,
        },
      },
    ];

    const output = generateCliOutput(routes);

    expect(output).toContain('Uses route groups');
  });
});

describe('validateManifest', () => {
  it('should pass for valid manifest', () => {
    const routes: RouteNode[] = [
      {
        id: 'root',
        pattern: '/',
        path: 'page.ts',
        segments: [],
        params: [],
        imports: {
          page: (() => {}) as any,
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
      },
    ];

    const errors = validateManifest(routes);

    expect(errors).toHaveLength(0);
  });

  it('should detect duplicate route patterns', () => {
    const routes: RouteNode[] = [
      {
        id: 'about-1',
        pattern: '/about',
        path: 'about/page.ts',
        segments: ['about'],
        params: [],
        imports: {
          page: (() => {}) as any,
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
      },
      {
        id: 'about-2',
        pattern: '/about',
        path: 'about2/page.ts',
        segments: ['about2'],
        params: [],
        imports: {
          page: (() => {}) as any,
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
      },
    ];

    const errors = validateManifest(routes);

    expect(errors).toContain('Duplicate route pattern: /about');
  });

  it('should detect duplicate route IDs', () => {
    const routes: RouteNode[] = [
      {
        id: 'about',
        pattern: '/about',
        path: 'about/page.ts',
        segments: ['about'],
        params: [],
        imports: {
          page: (() => {}) as any,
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
      },
      {
        id: 'about',
        pattern: '/about-us',
        path: 'about-us/page.ts',
        segments: ['about-us'],
        params: [],
        imports: {
          page: (() => {}) as any,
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
      },
    ];

    const errors = validateManifest(routes);

    expect(errors).toContain('Duplicate route ID: about');
  });

  it('should detect missing page import', () => {
    const routes: RouteNode[] = [
      {
        id: 'about',
        pattern: '/about',
        path: 'about/page.ts',
        segments: ['about'],
        params: [],
        imports: {
          layout: (() => {}) as any,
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
      },
    ];

    const errors = validateManifest(routes);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]).toContain('missing required page component');
  });

  it('should detect missing file path', () => {
    const routes: RouteNode[] = [
      {
        id: 'about',
        pattern: '/about',
        path: '',
        segments: ['about'],
        params: [],
        imports: {
          page: (() => {}) as any,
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
      },
    ];

    const errors = validateManifest(routes);

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]).toContain('missing file path');
  });

  it('should collect all validation errors', () => {
    const routes: RouteNode[] = [
      {
        id: 'about',
        pattern: '/about',
        path: '',
        segments: ['about'],
        params: [],
        imports: {
          layout: (() => {}) as any, // Missing page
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
      },
      {
        id: 'about',
        pattern: '/about',
        path: 'about2/page.ts',
        segments: ['about2'],
        params: [],
        imports: {
          page: (() => {}) as any,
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
      },
    ];

    const errors = validateManifest(routes);

    expect(errors.length).toBeGreaterThanOrEqual(3); // Duplicate pattern, duplicate ID, missing page, missing path
  });
});
