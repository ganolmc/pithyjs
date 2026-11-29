import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { computed, signal } from '@pithyjs/signals';
import { OutletManager } from '../src/router/features/outlet';
import { buildErrorUI } from '../src/router/features/outlet/errors';
import { buildSegmentChain } from '../src/router/features/outlet/segment-chain';
import type { RouteNode, RouteSegmentChain } from '../src/router/core/types';

/**
 * The router instantiates page and layout factories imperatively, so their
 * setup used to run with no owner: a `computed()` created there survived every
 * navigation away, still subscribed to its sources. Both factory calls now run
 * under a root disposed alongside the instance's own `destroy`.
 */
function ownershipProbe(id: string) {
  const source = signal(0);
  let recomputes = 0;

  const factory = () => {
    computed(() => {
      recomputes += 1;
      return source();
    }).subscribe(() => {});
    const el = document.createElement('div');
    el.id = id;
    return { el, destroy: undefined };
  };

  return { source, factory, recomputes: () => recomputes };
}

function routeNode(id: string, imports: RouteNode['imports']): RouteNode {
  return {
    id,
    pattern: `/${id}`,
    path: `/pages/${id}`,
    segments: [],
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
}

describe('route setup owns what it creates', () => {
  let outletManager: OutletManager;
  let container: HTMLElement;

  beforeEach(() => {
    outletManager = new OutletManager();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('disposes a page setup computed when the route unmounts', async () => {
    const probe = ownershipProbe('probe-page');
    const routes = [
      routeNode('probe', {
        page: async () => ({ default: probe.factory }),
      }),
    ];

    const mounted = await outletManager.mountSegments(
      buildSegmentChain(routes, routes[0].pattern, {}),
      1,
      container
    );
    expect(mounted).toBe(true);

    probe.source.set(1);
    const afterMount = probe.recomputes();
    expect(afterMount, 'the computed never recomputed at all').toBeGreaterThan(
      1
    );

    outletManager.dispose();
    probe.source.set(2);

    expect(
      probe.recomputes(),
      'the page setup computed outlived the route'
    ).toBe(afterMount);
  });

  it('disposes a layout setup computed when the route unmounts', async () => {
    const layout = ownershipProbe('probe-layout');
    const routes = [
      routeNode('probe-with-layout', {
        layout: async () => ({
          default: () => {
            const instance = layout.factory();
            instance.el.innerHTML = '<div data-router-outlet></div>';
            return instance;
          },
        }),
        page: async () => ({
          default: () => ({
            el: document.createElement('span'),
            destroy: undefined,
          }),
        }),
      }),
    ];

    const mounted = await outletManager.mountSegments(
      buildSegmentChain(routes, routes[0].pattern, {}),
      1,
      container
    );
    expect(mounted).toBe(true);

    layout.source.set(1);
    const afterMount = layout.recomputes();
    expect(afterMount, 'the computed never recomputed at all').toBeGreaterThan(
      1
    );

    outletManager.dispose();
    layout.source.set(2);

    expect(
      layout.recomputes(),
      'the layout setup computed outlived the route'
    ).toBe(afterMount);
  });
});

describe('route error UI is torn down like any other component', () => {
  let outletManager: OutletManager;
  let container: HTMLElement;

  beforeEach(() => {
    outletManager = new OutletManager();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('returns a destroy that runs the error component teardown and its setup root', async () => {
    const probe = ownershipProbe('probe-error');
    const errorDestroy = vi.fn();

    const node = routeNode('errored', {
      error: async () => ({
        default: () => {
          const instance = probe.factory();
          return { el: instance.el, destroy: errorDestroy };
        },
      }),
    });
    const segment: RouteSegmentChain = {
      node,
      params: {},
      hasChanged: true,
      parent: undefined,
      children: [],
    };

    const ui = await buildErrorUI(segment, 123, new Error('boom'), () => {});

    expect(ui.destroy, 'the error UI handed back no teardown').toBeTypeOf(
      'function'
    );

    probe.source.set(1);
    const afterBuild = probe.recomputes();
    expect(afterBuild, 'the computed never recomputed at all').toBeGreaterThan(
      1
    );

    ui.destroy!();

    expect(errorDestroy).toHaveBeenCalledTimes(1);
    probe.source.set(2);
    expect(
      probe.recomputes(),
      'the error component setup outlived the error UI'
    ).toBe(afterBuild);
  });

  it('disposes the error UI when the outlet that mounted it is disposed', async () => {
    const errorDestroy = vi.fn();
    const routes = [
      routeNode('crashing', {
        page: async () => ({
          default: () => {
            throw new Error('page factory blew up');
          },
        }),
        error: async () => ({
          default: () => ({
            el: document.createElement('div'),
            destroy: errorDestroy,
          }),
        }),
      }),
    ];

    await outletManager.mountSegments(
      buildSegmentChain(routes, routes[0].pattern, {}),
      1,
      container
    );

    outletManager.dispose();

    expect(
      errorDestroy,
      'the router dropped the error component without destroying it'
    ).toHaveBeenCalledTimes(1);
  });
});
