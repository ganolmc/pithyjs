/**
 * Route Tree Utilities Tests
 *
 * Tests findRouteByPattern() and collectPatterns() — the two stable
 * helpers used by the SSR plugin and SSG build to resolve routes.
 */

import { describe, it, expect } from 'vitest';
import {
  findRouteByPattern,
  collectPatterns,
} from '../src/router/core/route-tree';
import type { RouteNode } from '../src/router/core/types';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeRoute(
  overrides: Partial<RouteNode> & { id: string; pattern: string }
): RouteNode {
  return {
    path: `/src/routes${overrides.pattern === '/' ? '' : overrides.pattern}/page.ts`,
    segments: [],
    params: [],
    imports: {},
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
    },
    ...overrides,
  };
}

const flatRoutes: RouteNode[] = [
  makeRoute({ id: 'home', pattern: '/' }),
  makeRoute({ id: 'about', pattern: '/about' }),
  makeRoute({ id: 'contact', pattern: '/contact' }),
];

const nestedRoutes: RouteNode[] = [
  makeRoute({
    id: 'root',
    pattern: '/',
    children: [
      makeRoute({
        id: 'dashboard',
        pattern: '/dashboard',
        children: [
          makeRoute({ id: 'settings', pattern: '/dashboard/settings' }),
          makeRoute({ id: 'profile', pattern: '/dashboard/profile' }),
        ],
      }),
      makeRoute({ id: 'about', pattern: '/about' }),
    ],
  }),
];

// ---------------------------------------------------------------------------
// findRouteByPattern
// ---------------------------------------------------------------------------

describe('findRouteByPattern()', () => {
  // @codex:example pithy.router.route-tree
  it('finds a top-level route by pattern', () => {
    const result = findRouteByPattern(flatRoutes, '/about');
    expect(result).not.toBeNull();
    expect(result!.id).toBe('about');
  });

  it('returns null when pattern does not exist', () => {
    expect(findRouteByPattern(flatRoutes, '/nonexistent')).toBeNull();
  });

  // @codex:example pithy.router.route-tree
  it('finds a deeply nested child route', () => {
    const result = findRouteByPattern(nestedRoutes, '/dashboard/settings');
    expect(result).not.toBeNull();
    expect(result!.id).toBe('settings');
  });

  it('finds the root route', () => {
    const result = findRouteByPattern(nestedRoutes, '/');
    expect(result).not.toBeNull();
    expect(result!.id).toBe('root');
  });

  it('returns null for empty route array', () => {
    expect(findRouteByPattern([], '/about')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// collectPatterns
// ---------------------------------------------------------------------------

describe('collectPatterns()', () => {
  // @codex:example pithy.router.route-tree
  it('collects patterns from flat routes', () => {
    const patterns = collectPatterns(flatRoutes);
    expect(patterns).toEqual(['/', '/about', '/contact']);
  });

  it('collects patterns from nested routes depth-first', () => {
    const patterns = collectPatterns(nestedRoutes);
    expect(patterns).toEqual([
      '/',
      '/dashboard',
      '/dashboard/settings',
      '/dashboard/profile',
      '/about',
    ]);
  });

  it('returns empty array for empty input', () => {
    expect(collectPatterns([])).toEqual([]);
  });

  it('skips nodes with empty/falsy pattern', () => {
    const routes: RouteNode[] = [
      makeRoute({ id: 'layout', pattern: '' }),
      makeRoute({ id: 'home', pattern: '/' }),
    ];
    const patterns = collectPatterns(routes);
    expect(patterns).toEqual(['/']);
  });
});
