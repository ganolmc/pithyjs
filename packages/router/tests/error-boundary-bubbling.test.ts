/**
 * Error Boundary Bubbling Integration Tests
 * Tests that buildErrorUI properly resolves error components from parent chain
 */

import { describe, it, expect } from 'vitest';
import { buildErrorUI } from '../src/router/features/outlet/errors';
import { buildSegmentChain } from '../src/router/features/outlet/segment-chain';
import { resolveSegmentErrorImport } from '../src/router/features/errors/error-resolution';
import type { RouteSegmentChain, RouteNode } from '../src/router/core/types';

describe('Error Boundary Bubbling - buildErrorUI Integration', () => {
  // Mock import functions
  const mockPageImport = () =>
    Promise.resolve({ default: () => ({ el: document.createElement('div') }) });
  const mockLayoutImport = () =>
    Promise.resolve({ default: () => ({ el: document.createElement('div') }) });

  // Create mock error component that returns a recognizable element
  const createMockErrorImport = (id: string) => {
    return () =>
      Promise.resolve({
        default: (_props: any) => {
          const div = document.createElement('div');
          div.setAttribute('data-error-id', id);
          div.textContent = `Error from ${id}`;
          return { el: div };
        },
      });
  };

  // Helper to create RouteNode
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

  // ========== Test: Basic Parent Chain Resolution ==========

  it("should use parent's error component when child has none", async () => {
    // Create parent route with error component
    const parentNode = createRouteNode({
      id: 'dashboard',
      pattern: '/dashboard',
      path: '/dashboard',
      imports: {
        layout: mockLayoutImport,
        error: createMockErrorImport('dashboard-error'),
      },
    });

    // Create child route without error component
    const childNode = createRouteNode({
      id: 'dashboard-profile',
      pattern: '/dashboard/profile',
      path: '/dashboard/profile',
      imports: {
        page: mockPageImport,
      },
    });

    // Build parent-child segment chain
    const parentSegment: RouteSegmentChain = {
      node: parentNode,
      params: {},
      hasChanged: true,
      parent: undefined,
      children: [],
    };

    const childSegment: RouteSegmentChain = {
      node: childNode,
      params: {},
      hasChanged: true,
      parent: parentSegment,
      children: [],
    };

    // Link parent-child relationship
    parentSegment.children.push(childSegment);

    // Build error UI for child segment
    const error = new Error('Test error in child');
    const { el: errorElement } = await buildErrorUI(
      childSegment,
      123,
      error,
      () => {}
    );

    // Should use parent's error component
    expect(errorElement.getAttribute('data-error-id')).toBe('dashboard-error');
    expect(errorElement.textContent).toContain('dashboard-error');
  });

  it("should use child's own error component when available", async () => {
    // Create parent route with error component
    const parentNode = createRouteNode({
      id: 'dashboard',
      pattern: '/dashboard',
      path: '/dashboard',
      imports: {
        layout: mockLayoutImport,
        error: createMockErrorImport('dashboard-error'),
      },
    });

    // Create child route WITH error component
    const childNode = createRouteNode({
      id: 'dashboard-profile',
      pattern: '/dashboard/profile',
      path: '/dashboard/profile',
      imports: {
        page: mockPageImport,
        error: createMockErrorImport('profile-error'),
      },
    });

    // Build parent-child segment chain
    const parentSegment: RouteSegmentChain = {
      node: parentNode,
      params: {},
      hasChanged: true,
      parent: undefined,
      children: [],
    };

    const childSegment: RouteSegmentChain = {
      node: childNode,
      params: {},
      hasChanged: true,
      parent: parentSegment,
      children: [],
    };

    parentSegment.children.push(childSegment);

    // Build error UI for child segment
    const error = new Error('Test error in child');
    const { el: errorElement } = await buildErrorUI(
      childSegment,
      123,
      error,
      () => {}
    );

    // Should use child's own error component, NOT parent's
    expect(errorElement.getAttribute('data-error-id')).toBe('profile-error');
    expect(errorElement.textContent).toContain('profile-error');
  });

  // ========== Test: Multi-Level Bubbling ==========

  it('should bubble up multiple levels to find error component', async () => {
    // Create root with error component
    const rootNode = createRouteNode({
      id: 'root',
      pattern: '/',
      path: '/',
      imports: {
        layout: mockLayoutImport,
        error: createMockErrorImport('root-error'),
      },
    });

    // Create middle level without error component
    const dashboardNode = createRouteNode({
      id: 'dashboard',
      pattern: '/dashboard',
      path: '/dashboard',
      imports: {
        layout: mockLayoutImport,
      },
    });

    // Create deep child without error component
    const profileNode = createRouteNode({
      id: 'dashboard-profile',
      pattern: '/dashboard/profile',
      path: '/dashboard/profile',
      imports: {
        page: mockPageImport,
      },
    });

    // Build 3-level chain: root -> dashboard -> profile
    const rootSegment: RouteSegmentChain = {
      node: rootNode,
      params: {},
      hasChanged: true,
      parent: undefined,
      children: [],
    };

    const dashboardSegment: RouteSegmentChain = {
      node: dashboardNode,
      params: {},
      hasChanged: true,
      parent: rootSegment,
      children: [],
    };

    const profileSegment: RouteSegmentChain = {
      node: profileNode,
      params: {},
      hasChanged: true,
      parent: dashboardSegment,
      children: [],
    };

    rootSegment.children.push(dashboardSegment);
    dashboardSegment.children.push(profileSegment);

    // Build error UI for deepest segment
    const error = new Error('Test error in profile');
    const { el: errorElement } = await buildErrorUI(
      profileSegment,
      123,
      error,
      () => {}
    );

    // Should bubble all the way to root error component
    expect(errorElement.getAttribute('data-error-id')).toBe('root-error');
    expect(errorElement.textContent).toContain('root-error');
  });

  it('should stop at first error component in parent chain', async () => {
    // Create root with error component
    const rootNode = createRouteNode({
      id: 'root',
      pattern: '/',
      path: '/',
      imports: {
        layout: mockLayoutImport,
        error: createMockErrorImport('root-error'),
      },
    });

    // Create middle level WITH error component
    const dashboardNode = createRouteNode({
      id: 'dashboard',
      pattern: '/dashboard',
      path: '/dashboard',
      imports: {
        layout: mockLayoutImport,
        error: createMockErrorImport('dashboard-error'),
      },
    });

    // Create deep child without error component
    const profileNode = createRouteNode({
      id: 'dashboard-profile',
      pattern: '/dashboard/profile',
      path: '/dashboard/profile',
      imports: {
        page: mockPageImport,
      },
    });

    // Build 3-level chain: root -> dashboard -> profile
    const rootSegment: RouteSegmentChain = {
      node: rootNode,
      params: {},
      hasChanged: true,
      parent: undefined,
      children: [],
    };

    const dashboardSegment: RouteSegmentChain = {
      node: dashboardNode,
      params: {},
      hasChanged: true,
      parent: rootSegment,
      children: [],
    };

    const profileSegment: RouteSegmentChain = {
      node: profileNode,
      params: {},
      hasChanged: true,
      parent: dashboardSegment,
      children: [],
    };

    rootSegment.children.push(dashboardSegment);
    dashboardSegment.children.push(profileSegment);

    // Build error UI for deepest segment
    const error = new Error('Test error in profile');
    const { el: errorElement } = await buildErrorUI(
      profileSegment,
      123,
      error,
      () => {}
    );

    // Should stop at dashboard error component, NOT continue to root
    expect(errorElement.getAttribute('data-error-id')).toBe('dashboard-error');
    expect(errorElement.textContent).toContain('dashboard-error');
  });

  // ========== Test: Deep Nesting (4+ levels) ==========

  it('should handle deep nesting with error component at root', async () => {
    // Create 5-level hierarchy: root -> app -> dashboard -> users -> [id]
    const rootNode = createRouteNode({
      id: 'root',
      pattern: '/',
      path: '/',
      imports: {
        layout: mockLayoutImport,
        error: createMockErrorImport('root-error'),
      },
    });

    const appNode = createRouteNode({
      id: 'app',
      pattern: '/app',
      path: '/app',
      imports: {
        layout: mockLayoutImport,
      },
    });

    const dashboardNode = createRouteNode({
      id: 'app-dashboard',
      pattern: '/app/dashboard',
      path: '/app/dashboard',
      imports: {
        layout: mockLayoutImport,
      },
    });

    const usersNode = createRouteNode({
      id: 'app-dashboard-users',
      pattern: '/app/dashboard/users',
      path: '/app/dashboard/users',
      imports: {
        layout: mockLayoutImport,
      },
    });

    const userIdNode = createRouteNode({
      id: 'app-dashboard-users-id',
      pattern: '/app/dashboard/users/:id',
      path: '/app/dashboard/users/:id',
      imports: {
        page: mockPageImport,
      },
    });

    // Build 5-level chain
    const rootSegment: RouteSegmentChain = {
      node: rootNode,
      params: {},
      hasChanged: true,
      parent: undefined,
      children: [],
    };

    const appSegment: RouteSegmentChain = {
      node: appNode,
      params: {},
      hasChanged: true,
      parent: rootSegment,
      children: [],
    };

    const dashboardSegment: RouteSegmentChain = {
      node: dashboardNode,
      params: {},
      hasChanged: true,
      parent: appSegment,
      children: [],
    };

    const usersSegment: RouteSegmentChain = {
      node: usersNode,
      params: {},
      hasChanged: true,
      parent: dashboardSegment,
      children: [],
    };

    const userIdSegment: RouteSegmentChain = {
      node: userIdNode,
      params: { id: '123' },
      hasChanged: true,
      parent: usersSegment,
      children: [],
    };

    rootSegment.children.push(appSegment);
    appSegment.children.push(dashboardSegment);
    dashboardSegment.children.push(usersSegment);
    usersSegment.children.push(userIdSegment);

    // Build error UI for deepest segment
    const error = new Error('Test error in user detail');
    const { el: errorElement } = await buildErrorUI(
      userIdSegment,
      123,
      error,
      () => {}
    );

    // Should bubble all the way to root (4 levels up)
    expect(errorElement.getAttribute('data-error-id')).toBe('root-error');
    expect(errorElement.textContent).toContain('root-error');
  });

  // ========== Test: No Error Component in Chain ==========

  it('should use global fallback when no error component in entire chain', async () => {
    // Create parent without error component
    const parentNode = createRouteNode({
      id: 'dashboard',
      pattern: '/dashboard',
      path: '/dashboard',
      imports: {
        layout: mockLayoutImport,
      },
    });

    // Create child without error component
    const childNode = createRouteNode({
      id: 'dashboard-profile',
      pattern: '/dashboard/profile',
      path: '/dashboard/profile',
      imports: {
        page: mockPageImport,
      },
    });

    // Build parent-child segment chain
    const parentSegment: RouteSegmentChain = {
      node: parentNode,
      params: {},
      hasChanged: true,
      parent: undefined,
      children: [],
    };

    const childSegment: RouteSegmentChain = {
      node: childNode,
      params: {},
      hasChanged: true,
      parent: parentSegment,
      children: [],
    };

    parentSegment.children.push(childSegment);

    // Build error UI for child segment
    const error = new Error('Test error with no error boundary');
    const { el: errorElement } = await buildErrorUI(
      childSegment,
      123,
      error,
      () => {}
    );

    // Should NOT have data-error-id (using global fallback instead)
    expect(errorElement.getAttribute('data-error-id')).toBe(null);

    // Should have some error content from global fallback
    expect(errorElement.textContent).toBeTruthy();
  });

  it('should use global fallback when segment has no parent', async () => {
    // Create standalone segment without error component
    const node = createRouteNode({
      id: 'about',
      pattern: '/about',
      path: '/about',
      imports: {
        page: mockPageImport,
      },
    });

    const segment: RouteSegmentChain = {
      node,
      params: {},
      hasChanged: true,
      parent: undefined,
      children: [],
    };

    // Build error UI
    const error = new Error('Test error with no parent');
    const { el: errorElement } = await buildErrorUI(
      segment,
      123,
      error,
      () => {}
    );

    // Should NOT have data-error-id (using global fallback)
    expect(errorElement.getAttribute('data-error-id')).toBe(null);

    // Should have some error content
    expect(errorElement.textContent).toBeTruthy();
  });

  // An ancestor with a page but no layout renders no segment of a child's
  // chain, yet its error.ts is still the nearest boundary for that child.
  it('uses the boundary of an ancestor that renders no segment', async () => {
    const leaf = createRouteNode({
      id: 'root.middle.leaf',
      pattern: '/middle/leaf',
      imports: { page: mockPageImport },
    });
    const middle = createRouteNode({
      id: 'root.middle',
      pattern: '/middle',
      imports: {
        page: mockPageImport,
        error: createMockErrorImport('middle-error'),
      },
      children: [leaf],
    });
    const root = createRouteNode({
      id: 'root',
      pattern: '/',
      imports: {
        layout: mockLayoutImport,
        page: mockPageImport,
        error: createMockErrorImport('root-error'),
      },
      children: [middle],
    });

    const chain = buildSegmentChain([root], '/middle/leaf', {});
    expect(chain.map(s => s.node.id)).toEqual(['root', 'root.middle.leaf']);

    const { el } = await buildErrorUI(
      chain[chain.length - 1]!,
      1,
      new Error('leaf failed'),
      () => {}
    );
    expect(el.getAttribute('data-error-id')).toBe('middle-error');
    expect(resolveSegmentErrorImport(chain[0]!)).toBe(root.imports.error);
  });
});
