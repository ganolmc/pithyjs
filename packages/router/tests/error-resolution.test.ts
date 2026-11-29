/**
 * Error Boundary Resolution Tests
 * Tests the deterministic error boundary resolution order
 */

import { describe, it, expect } from 'vitest';
import {
  resolveErrorImport,
  hasErrorComponent,
  loadErrorModule,
} from '../src/router/features/errors/error-resolution';
import type { RouteNode } from '../src/router/core/types';

describe('Error Boundary Resolution', () => {
  // Mock import functions (don't need actual files for resolution tests)
  const mockPageImport = () =>
    Promise.resolve({ default: () => ({ el: document.createElement('div') }) });
  const mockErrorImport = () =>
    Promise.resolve({ default: () => ({ el: document.createElement('div') }) });
  const mockLayoutImport = () =>
    Promise.resolve({ default: () => ({ el: document.createElement('div') }) });

  // Helper to create RouteNode with required properties
  const createRouteNode = (overrides: Partial<RouteNode>): RouteNode => ({
    id: '',
    pattern: '',
    path: '',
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
  });

  // ========== Test: Basic Error Resolution ==========

  // @codex:example pithy.router.error-resolution
  it("should use route's own error component when available", () => {
    const routeWithError = createRouteNode({
      id: 'dashboard',
      pattern: '/dashboard',
      path: '/dashboard',
      imports: {
        page: mockPageImport,
        error: mockErrorImport,
      },
    });

    const getParent = () => undefined;
    const errorImport = resolveErrorImport(routeWithError, getParent);

    expect(errorImport).toBe(routeWithError.imports.error);
    expect(hasErrorComponent(routeWithError)).toBe(true);
  });

  it('should return null when route has no error component and no parent', () => {
    const routeWithoutError = createRouteNode({
      id: 'about',
      pattern: '/about',
      path: '/about',
      imports: {
        page: mockPageImport,
      },
    });

    const getParent = () => undefined;
    const errorImport = resolveErrorImport(routeWithoutError, getParent);

    expect(errorImport).toBe(null);
    expect(hasErrorComponent(routeWithoutError)).toBe(false);
  });

  // ========== Test: Parent Chain Resolution ==========

  // @codex:example pithy.router.error-resolution
  it('should resolve error component from parent when route has none', () => {
    const parentRoute = createRouteNode({
      id: 'dashboard',
      pattern: '/dashboard',
      path: '/dashboard',
      imports: {
        layout: mockLayoutImport,
        error: mockErrorImport,
      },
    });

    const childRoute = createRouteNode({
      id: 'dashboard-profile',
      pattern: '/dashboard/profile',
      path: '/dashboard/profile',
      imports: {
        page: mockPageImport,
      },
    });

    const getParent = (node: RouteNode) => {
      return node.id === 'dashboard-profile' ? parentRoute : undefined;
    };

    const errorImport = resolveErrorImport(childRoute, getParent);

    expect(errorImport).toBe(parentRoute.imports.error);
  });

  it('should walk multiple parent levels to find error component', () => {
    const rootRoute = createRouteNode({
      id: 'root',
      pattern: '/',
      path: '/',
      imports: {
        error: mockErrorImport,
      },
    });

    const dashboardRoute = createRouteNode({
      id: 'dashboard',
      pattern: '/dashboard',
      path: '/dashboard',
      imports: {
        layout: mockLayoutImport,
        // No error component here
      },
    });

    const profileRoute = createRouteNode({
      id: 'dashboard-profile',
      pattern: '/dashboard/profile',
      path: '/dashboard/profile',
      imports: {
        page: mockPageImport,
        // No error component here
      },
    });

    const getParent = (node: RouteNode): RouteNode | undefined => {
      if (node.id === 'dashboard-profile') return dashboardRoute;
      if (node.id === 'dashboard') return rootRoute;
      return undefined;
    };

    const errorImport = resolveErrorImport(profileRoute, getParent);

    // Should walk: profile → dashboard → root (found error.ts)
    expect(errorImport).toBe(rootRoute.imports.error);
  });

  // ========== Test: Error Resolution Priority ==========

  it('should prioritize child error component over parent error component', () => {
    const parentErrorImport = () =>
      Promise.resolve({
        default: () => ({ el: document.createElement('div') }),
      });
    const childErrorImport = () =>
      Promise.resolve({
        default: () => ({ el: document.createElement('div') }),
      });

    const parentRoute = createRouteNode({
      id: 'dashboard',
      pattern: '/dashboard',
      path: '/dashboard',
      imports: {
        layout: mockLayoutImport,
        error: parentErrorImport, // Parent has error.ts
      },
    });

    const childRoute = createRouteNode({
      id: 'dashboard-settings',
      pattern: '/dashboard/settings',
      path: '/dashboard/settings',
      imports: {
        page: mockPageImport,
        error: childErrorImport, // Child also has error.ts
      },
    });

    const getParent = (node: RouteNode) => {
      return node.id === 'dashboard-settings' ? parentRoute : undefined;
    };

    const errorImport = resolveErrorImport(childRoute, getParent);

    // Should use child's error.ts, NOT parent's
    expect(errorImport).toBe(childRoute.imports.error);
    expect(errorImport).not.toBe(parentRoute.imports.error);
  });

  // ========== Test: Complex Hierarchies ==========

  it('should handle deep nesting (3+ levels)', () => {
    const rootRoute = createRouteNode({
      id: 'root',
      pattern: '/',
      path: '/',
      imports: {
        error: mockErrorImport,
      },
    });

    const dashboardRoute = createRouteNode({
      id: 'dashboard',
      pattern: '/dashboard',
      path: '/dashboard',
      imports: {
        layout: mockLayoutImport,
      },
    });

    const usersRoute = createRouteNode({
      id: 'dashboard-users',
      pattern: '/dashboard/users',
      path: '/dashboard/users',
      imports: {
        layout: mockLayoutImport,
      },
    });

    const userDetailRoute = createRouteNode({
      id: 'dashboard-users-id',
      pattern: '/dashboard/users/:id',
      path: '/dashboard/users/:id',
      imports: {
        page: mockPageImport,
      },
    });

    const getParent = (node: RouteNode): RouteNode | undefined => {
      if (node.id === 'dashboard-users-id') return usersRoute;
      if (node.id === 'dashboard-users') return dashboardRoute;
      if (node.id === 'dashboard') return rootRoute;
      return undefined;
    };

    const errorImport = resolveErrorImport(userDetailRoute, getParent);

    // Should walk: users/:id → users → dashboard → root (found error.ts)
    expect(errorImport).toBe(rootRoute.imports.error);
  });

  it('should stop at first error component in parent chain', () => {
    const rootErrorImport = () =>
      Promise.resolve({
        default: () => ({ el: document.createElement('div') }),
      });
    const dashboardErrorImport = () =>
      Promise.resolve({
        default: () => ({ el: document.createElement('div') }),
      });

    const rootRoute = createRouteNode({
      id: 'root',
      pattern: '/',
      path: '/',
      imports: {
        error: rootErrorImport, // Root has error.ts
      },
    });

    const dashboardRoute = createRouteNode({
      id: 'dashboard',
      pattern: '/dashboard',
      path: '/dashboard',
      imports: {
        layout: mockLayoutImport,
        error: dashboardErrorImport, // Dashboard has error.ts
      },
    });

    const profileRoute = createRouteNode({
      id: 'dashboard-profile',
      pattern: '/dashboard/profile',
      path: '/dashboard/profile',
      imports: {
        page: mockPageImport,
      },
    });

    const getParent = (node: RouteNode): RouteNode | undefined => {
      if (node.id === 'dashboard-profile') return dashboardRoute;
      if (node.id === 'dashboard') return rootRoute;
      return undefined;
    };

    const errorImport = resolveErrorImport(profileRoute, getParent);

    // Should stop at dashboard error.ts, NOT continue to root
    expect(errorImport).toBe(dashboardRoute.imports.error);
    expect(errorImport).not.toBe(rootRoute.imports.error);
  });

  // ========== Test: Edge Cases ==========

  it('should return null when no error component exists in entire chain', () => {
    const rootRoute = createRouteNode({
      id: 'root',
      pattern: '/',
      path: '/',
      imports: {
        layout: mockLayoutImport,
        // No error component
      },
    });

    const childRoute = createRouteNode({
      id: 'about',
      pattern: '/about',
      path: '/about',
      imports: {
        page: mockPageImport,
        // No error component
      },
    });

    const getParent = (node: RouteNode): RouteNode | undefined => {
      return node.id === 'about' ? rootRoute : undefined;
    };

    const errorImport = resolveErrorImport(childRoute, getParent);

    expect(errorImport).toBe(null);
  });

  it('should handle circular parent chain gracefully', () => {
    const route1 = createRouteNode({
      id: 'route1',
      pattern: '/route1',
      path: '/route1',
      imports: {
        page: mockPageImport,
      },
    });

    const route2 = createRouteNode({
      id: 'route2',
      pattern: '/route2',
      path: '/route2',
      imports: {
        page: mockPageImport,
      },
    });

    // Circular reference: route1 → route2 → route1 → ...
    const getParent = (node: RouteNode): RouteNode | undefined => {
      if (node.id === 'route1') return route2;
      if (node.id === 'route2') return route1;
      return undefined;
    };

    // Should not infinite loop - will eventually hit max depth or return null
    const errorImport = resolveErrorImport(route1, getParent);

    // With circular reference and no error component, should return null
    expect(errorImport).toBe(null);
  });

  // ========== Test: hasErrorComponent Utility ==========

  it('hasErrorComponent should return true when error import exists', () => {
    const route = createRouteNode({
      id: 'test',
      pattern: '/test',
      path: '/test',
      imports: {
        page: mockPageImport,
        error: mockErrorImport,
      },
    });

    expect(hasErrorComponent(route)).toBe(true);
  });

  it('hasErrorComponent should return false when error import is missing', () => {
    const route = createRouteNode({
      id: 'test',
      pattern: '/test',
      path: '/test',
      imports: {
        page: mockPageImport,
      },
    });

    expect(hasErrorComponent(route)).toBe(false);
  });

  it('hasErrorComponent should return false when error import is undefined', () => {
    const route = createRouteNode({
      id: 'test',
      pattern: '/test',
      path: '/test',
      imports: {
        page: mockPageImport,
        error: undefined,
      },
    });

    expect(hasErrorComponent(route)).toBe(false);
  });
});

describe('loadErrorModule', () => {
  it('loads a module once, and retries a failed one only when asked', async () => {
    let calls = 0;
    const load = () => {
      calls += 1;
      return calls === 1
        ? Promise.reject(new Error('chunk failed'))
        : Promise.resolve({ default: () => null });
    };

    await expect(loadErrorModule(load)).rejects.toThrow('chunk failed');
    await expect(loadErrorModule(load)).rejects.toThrow('chunk failed');
    expect(calls).toBe(1);

    await expect(loadErrorModule(load, true)).resolves.toBeDefined();
    await loadErrorModule(load, true);
    expect(calls).toBe(2);
  });
});
