/** @codex
{
  "id": "pithy.router.outlet.mount",
  "title": "Outlet Component Mounting System",
  "category": "runtime"
}
*/

import type {
  RouteSegmentChain,
  RouteComponentInstance,
  NavigationId,
  ResourceState,
} from '../../core/types';
import { ROUTER_CONFIG } from '../../core/constants';
import { routeErrors } from '../errors/router-errors';
import {
  loadErrorModule,
  resolveSegmentErrorImport,
} from '../errors/error-resolution';
import { buildErrorUI, createRetryHandler } from './errors';
import {
  loadRouteModule,
  getRouteModuleKey,
  getLayoutModuleKey,
} from '../module-loader';
import { createRoot } from '@pithyjs/signals';
import type { RouterErrorCode } from '../errors';

interface ComponentInstance {
  el?: HTMLElement;
  destroy?: () => void;
}

type ComponentFactory = (
  props?: Record<string, unknown>
) => ComponentInstance | undefined;

/**
 * Router interface for navigation checking
 */
export interface RouterInstance {
  getActiveNavId(): NavigationId;
  isNavActive(navId: NavigationId): boolean;
  loaderData(): () => ResourceState | null;
}

/** @codexApi {"parent":"pithy.router.outlet.mount","name":"preloadSegments","stability":"internal","signature":"(segmentChain: RouteSegmentChain[], firstChangedIndex: number, navId: NavigationId, router: RouterInstance | null) => Promise<boolean>","description":"Load the modules a mount needs before it touches the screen"} */
/**
 * Load every module the changed segments need, so that building them does not
 * wait on the network. Fails when the navigation is superseded meanwhile or a
 * segment has nothing to render (a page segment without a page, a layout
 * segment without a layout), before anything on screen has been touched. A
 * page or layout that fails to load is left to the build, which renders the
 * route's error view for it.
 */
export async function preloadSegments(
  segmentChain: RouteSegmentChain[],
  firstChangedIndex: number,
  navId: NavigationId,
  router: RouterInstance | null
): Promise<boolean> {
  const changed = segmentChain.slice(firstChangedIndex);
  if (
    changed.some(s =>
      s.kind === 'layout' ? !s.node.imports.layout : !s.node.imports.page
    )
  ) {
    return false;
  }

  // A failing build renders the route's error view inside the commit turn,
  // which must not wait on the network either.
  const errorImports = new Set<() => Promise<unknown>>();
  for (const segment of segmentChain.slice(firstChangedIndex)) {
    const errorImport = resolveSegmentErrorImport(segment);
    if (errorImport) errorImports.add(errorImport);
  }
  const errorModules = Promise.all([
    import('../errors'),
    import('../errors/router-errors'),
    ...[...errorImports].map(load =>
      loadErrorModule(load, true).catch(() => undefined)
    ),
  ]);

  const ignore = () => {};
  await Promise.all(
    changed.flatMap(({ node, kind }) => [
      kind !== 'layout'
        ? loadRouteModule(
            getRouteModuleKey(node.pattern, 'page'),
            node.imports.page as NonNullable<typeof node.imports.page>
          ).catch(ignore)
        : null,
      kind !== 'page' && node.imports.layout
        ? loadRouteModule(getLayoutModuleKey(node), node.imports.layout).catch(
            ignore
          )
        : null,
    ])
  );
  await errorModules;
  return isNavigationActive(navId, router);
}

/** @codexApi {"parent":"pithy.router.outlet.mount","name":"replacedFromFor","stability":"internal","signature":"(firstChangedIndex: number, segmentChain: RouteSegmentChain[], outletElements: Map<string, HTMLElement>) => number","description":"Index of the first segment whose DOM a commit replaces"} */
/**
 * Index of the first segment whose DOM a commit replaces: the first changed
 * one when its parent's outlet is known, otherwise 0, because the commit
 * falls back to the root and takes every segment with it.
 */
export function replacedFromFor(
  firstChangedIndex: number,
  segmentChain: RouteSegmentChain[],
  outletElements: Map<string, HTMLElement>
): number {
  const previousSegment = segmentChain[firstChangedIndex - 1];
  return previousSegment && outletElements.has(getSegmentKey(previousSegment))
    ? firstChangedIndex
    : 0;
}

/** @codexApi {"parent":"pithy.router.outlet.mount","name":"buildSegmentsOffDOM","stability":"experimental","signature":"(segmentChain: RouteSegmentChain[], firstChangedIndex: number, navId: NavigationId, router: RouterInstance | null, loaderData?: ResourceState | null) => Promise<BuildResult>"} */
/**
 * Build segments off-DOM first (Phase 1 of two-phase mounting)
 * Returns a document fragment with all segments built, each one inside the
 * outlet of the layout segment before it, along with one disposer slot per
 * built segment (disposers[k] belongs to segment firstChangedIndex + k) and
 * the outlet of every layout segment built (outlets[k], same indexing)
 */
export async function buildSegmentsOffDOM(
  segmentChain: RouteSegmentChain[],
  firstChangedIndex: number,
  navId: NavigationId,
  router: RouterInstance | null,
  loaderData: ResourceState | null = router?.loaderData()() ?? null
): Promise<{
  success: boolean;
  reason?: string | undefined;
  /** The fragment already holds the failing segment's error view. */
  errorRendered?: boolean;
  fragment: DocumentFragment;
  firstChangedIndex: number;
  disposers: Array<(() => void) | undefined>;
  outlets: Array<HTMLElement | undefined>;
}> {
  const fragment = document.createDocumentFragment();
  const disposers: Array<(() => void) | undefined> = [];
  const outlets: Array<HTMLElement | undefined> = [];
  let container: DocumentFragment | HTMLElement = fragment;
  let errorRendered = false;

  for (let i = firstChangedIndex; i < segmentChain.length; i++) {
    const segment = segmentChain[i];
    if (!segment) {
      disposers.push(undefined);
      outlets.push(undefined);
      continue;
    }

    // Check if navigation is still active
    if (!isNavigationActive(navId, router)) {
      return {
        success: false,
        reason: 'superseded',
        fragment,
        firstChangedIndex,
        disposers,
        outlets,
      };
    }

    // Build this segment (pass null for outlet since we're building off-DOM)
    const buildResult = await buildSegmentOffDOM(
      segment,
      navId,
      router,
      loaderData
    );
    if (!buildResult.success) {
      disposers.push(buildResult.dispose);
      const result: {
        success: boolean;
        reason?: string | undefined;
        fragment: DocumentFragment;
        firstChangedIndex: number;
        disposers: Array<(() => void) | undefined>;
        outlets: Array<HTMLElement | undefined>;
      } = {
        success: false,
        fragment,
        firstChangedIndex,
        disposers,
        outlets,
      };
      if (buildResult.reason) {
        result.reason = buildResult.reason;
      }
      return result;
    }

    container.appendChild(buildResult.element);
    disposers.push(buildResult.dispose);
    outlets.push(buildResult.outlet);
    if (buildResult.failed) errorRendered = true;
    if (segment.kind === 'layout') {
      // A layout that rendered its error view has nowhere to put the rest;
      // that view is the final one, so the caller must not build another.
      if (!buildResult.outlet) {
        return {
          success: false,
          reason: 'layout error',
          errorRendered: true,
          fragment,
          firstChangedIndex,
          disposers,
          outlets,
        };
      }
      container = buildResult.outlet;
    }
  }

  return {
    success: true,
    errorRendered,
    fragment,
    firstChangedIndex,
    disposers,
    outlets,
  };
}

type SegmentBuild = {
  success: boolean;
  reason?: string | undefined;
  element: HTMLElement;
  dispose?: (() => void) | undefined;
  /** Where the next segment goes; set only for a layout segment. */
  outlet?: HTMLElement | undefined;
  /** The element holds an error view where the page or layout would be. */
  failed?: boolean | undefined;
};

/**
 * Build a single segment off-DOM: a layout segment renders the node's layout
 * alone, a page segment its page alone, and a segment without a kind the
 * page inside the node's layout (when it has one).
 */
async function buildSegmentOffDOM(
  segment: RouteSegmentChain,
  navId: NavigationId,
  router: RouterInstance | null,
  loaderData: ResourceState | null
): Promise<SegmentBuild> {
  const cleanups: Array<(() => void) | undefined> = [];
  try {
    const { node } = segment;

    if (segment.kind !== 'page' && node.imports.layout) {
      const layout = await createLayout(segment, navId);
      if ('failed' in layout) return layout.failed;
      cleanups.push(layout.dispose);
      const dispose = () => runAll([...cleanups].reverse());

      if (!layout.outlet) {
        dispose();
        return routeErrorSegment(
          segment,
          navId,
          'Layout error',
          new Error('Layout has no @routerOutlet element')
        );
      }
      if (segment.kind === 'layout') {
        return {
          success: true,
          element: layout.el,
          dispose,
          outlet: layout.outlet,
        };
      }

      const pageComponent = await loadComponent(
        segment,
        navId,
        layout.outlet,
        router,
        loaderData
      );

      if (!pageComponent) {
        return {
          success: false,
          reason: 'superseded',
          element: document.createElement('div'),
          dispose,
        };
      }

      cleanups.push(pageComponent.cleanup);
      layout.outlet.appendChild(pageComponent.element);

      // Return the layout element (which now contains the page)
      return {
        success: true,
        element: layout.el,
        dispose,
        failed: pageComponent.failed,
      };
    }

    // No layout - just load the page component
    const component = await loadComponent(
      segment,
      navId,
      null,
      router,
      loaderData
    );

    if (!component) {
      return {
        success: false,
        reason: 'superseded',
        element: document.createElement('div'),
      };
    }

    return {
      success: true,
      element: component.element,
      dispose: component.cleanup,
      failed: component.failed,
    };
  } catch (error) {
    console.error('[Router] Failed to build segment:', error);
    runAll([...cleanups].reverse());
    try {
      return await routeErrorSegment(segment, navId, 'Segment error', error);
    } catch {
      return {
        success: false,
        reason: 'build failed',
        element: document.createElement('div'),
      };
    }
  }
}

/**
 * Instantiate a node's layout and find its outlet: the first descendant
 * carrying `data-router-outlet`, else the layout element itself if it does.
 */
async function createLayout(
  segment: RouteSegmentChain,
  navId: NavigationId
): Promise<
  | { el: HTMLElement; outlet: HTMLElement | null; dispose: () => void }
  | { failed: SegmentBuild }
> {
  const { node } = segment;
  const layoutModule = await loadRouteModule(
    getLayoutModuleKey(node),
    node.imports.layout as NonNullable<typeof node.imports.layout>
  );
  const layoutCandidate = layoutModule.default || layoutModule;
  if (typeof layoutCandidate !== 'function') {
    return {
      failed: await routeErrorSegment(
        segment,
        navId,
        'Layout error',
        new Error('Layout module does not export a component')
      ),
    };
  }
  const layoutFactory = layoutCandidate as ComponentFactory;
  let disposeLayoutSetup: (() => void) | undefined;
  let layoutInstance: ComponentInstance | undefined;
  try {
    layoutInstance = createRoot(disposeRoot => {
      disposeLayoutSetup = disposeRoot;
      return layoutFactory();
    });
  } catch (layoutError) {
    return {
      failed: await routeErrorSegment(
        segment,
        navId,
        'Layout error',
        layoutError
      ),
    };
  }

  const el = layoutInstance?.el;
  if (!el) {
    disposeLayoutSetup?.();
    return {
      failed: await routeErrorSegment(
        segment,
        navId,
        'Layout error',
        new Error('Layout factory did not return an element')
      ),
    };
  }

  const destroy = layoutInstance?.destroy;
  return {
    el,
    outlet:
      el.querySelector<HTMLElement>('[data-router-outlet]') ??
      (el.hasAttribute('data-router-outlet') ? el : null),
    dispose: () => runAll([destroy, disposeLayoutSetup]),
  };
}

/** @codexApi {"parent":"pithy.router.outlet.mount","name":"routeErrorSegment","stability":"internal","signature":"(segment: RouteSegmentChain, navId: NavigationId, label: string, cause: unknown, code?: RouterErrorCode) => Promise<{ success: boolean; element: HTMLElement; dispose?: () => void }>","description":"Build the route error view for a segment that failed to build"} */
// The outgoing segments are already destroyed when a segment builds, so a
// failure here has to commit something live: the route's error view.
export async function routeErrorSegment(
  segment: RouteSegmentChain,
  navId: NavigationId,
  label: string,
  cause: unknown,
  code?: RouterErrorCode
): Promise<{
  success: boolean;
  element: HTMLElement;
  dispose?: (() => void) | undefined;
  failed: true;
}> {
  const { RouterError, RouterErrorCode: Codes } = await import('../errors');
  const { setRouteError } = await import('../errors/router-errors');
  const { node } = segment;
  const err = new RouterError(
    `${label}: ${cause instanceof Error ? cause.message : String(cause)}`,
    {
      navId: String(navId),
      routeId: node.id,
      parentRouteId: undefined,
      routePath: node.pattern,
      ts: Date.now(),
    },
    cause,
    code ?? Codes.COMPONENT_RENDER_ERROR
  );
  setRouteError(node.id, err);
  const errorUI = await buildErrorUI(segment, navId, err, createRetryHandler());
  return {
    success: true,
    element: errorUI.el,
    dispose: errorUI.destroy,
    failed: true,
  };
}

export function runAll(fns: Array<(() => void) | undefined>): void {
  for (const fn of fns) {
    try {
      fn?.();
    } catch (error) {
      console.error('[Router] Teardown failed:', error);
    }
  }
}

/**
 * Load component with error handling
 * Handles route errors, dynamic imports, component instantiation, and error UI
 */
async function loadComponent(
  segment: RouteSegmentChain,
  navId: NavigationId,
  outletElement: HTMLElement | null,
  router: RouterInstance | null,
  loaderState: ResourceState | null
): Promise<RouteComponentInstance | null> {
  const { node } = segment;
  if (!node.imports.page) {
    return null;
  }

  // Check for route errors first
  const errors = routeErrors();
  const routeError = errors.get(node.id);

  if (routeError) {
    // Show error UI
    const errorUI = await buildErrorUI(
      segment,
      navId,
      routeError,
      createRetryHandler()
    );
    return {
      element: errorUI.el,
      cleanup: errorUI.destroy,
      navId,
      route: node,
      failed: true,
    };
  }

  try {
    // Dynamic import through shared module cache
    const componentModule = await loadRouteModule(
      getRouteModuleKey(node.pattern, 'page'),
      node.imports.page
    );

    // Check if navigation is still active
    if (!isNavigationActive(navId, router)) {
      return null;
    }

    // Create component instance with error handling
    const componentCandidate = componentModule.default || componentModule;
    if (typeof componentCandidate !== 'function') {
      throw new Error('Component factory did not return valid instance');
    }
    const componentFactory = componentCandidate as ComponentFactory;

    const componentProps = {
      ...segment.params,
      loaderData: loaderState?.data,
    };

    let componentInstance;
    let disposeSetup: (() => void) | undefined;
    try {
      componentInstance = createRoot(disposeRoot => {
        disposeSetup = disposeRoot;
        return componentFactory(componentProps);
      });
    } catch (componentError) {
      console.error('[Router] Component instantiation failed:', componentError);
      return toComponent(
        await routeErrorSegment(
          segment,
          navId,
          'Component error',
          componentError
        )
      );
    }

    if (!componentInstance || !componentInstance.el) {
      disposeSetup?.();
      throw new Error('Component factory did not return valid instance');
    }

    const instanceDestroy = componentInstance.destroy;
    const disposeInstance = disposeSetup;

    return {
      element: componentInstance.el,
      cleanup: () => {
        try {
          instanceDestroy?.();
        } finally {
          disposeInstance?.();
        }
      },
      navId,
      route: node,
    };
  } catch (error) {
    console.error('[Router] Failed to load component:', error);
    const { RouterErrorCode: Codes } = await import('../errors');
    return toComponent(
      await routeErrorSegment(
        segment,
        navId,
        'Component load error',
        error,
        Codes.COMPONENT_LOAD_ERROR
      )
    );
  }

  function toComponent(view: {
    element: HTMLElement;
    dispose?: (() => void) | undefined;
  }): RouteComponentInstance {
    return {
      element: view.element,
      cleanup: view.dispose,
      navId,
      route: node,
      failed: true,
    };
  }
}

/** The outlet whose children a mount from `firstChangedIndex` replaces. */
function replacedContainer(
  firstChangedIndex: number,
  segmentChain: RouteSegmentChain[],
  rootElement: HTMLElement,
  outletElements: Map<string, HTMLElement>
): HTMLElement {
  const from = replacedFromFor(firstChangedIndex, segmentChain, outletElements);
  const parent = segmentChain[from - 1];
  return (parent && outletElements.get(getSegmentKey(parent))) || rootElement;
}

/** @codexApi {"parent":"pithy.router.outlet.mount","name":"releaseIds","stability":"internal","signature":"(firstChangedIndex: number, segmentChain: RouteSegmentChain[], rootElement: HTMLElement, outletElements: Map<string, HTMLElement>) => () => void"} */
/**
 * Take the ids off the content a mount is about to replace. It stays on screen
 * while the new page builds, and a page that looks an id up, or picks an unused
 * one, must not find the old page's. Returns what puts them back, for once the
 * content is off screen: a view may keep its elements and return them again.
 */
export function releaseIds(
  firstChangedIndex: number,
  segmentChain: RouteSegmentChain[],
  rootElement: HTMLElement,
  outletElements: Map<string, HTMLElement>
): () => void {
  const container = replacedContainer(
    firstChangedIndex,
    segmentChain,
    rootElement,
    outletElements
  );
  const released = Array.from(
    container.querySelectorAll('[id]'),
    // Not `el.id`: a form's field named "id" shadows it.
    el => [el, el.getAttribute('id') ?? ''] as const
  );
  for (const [el] of released) el.removeAttribute('id');
  return () => {
    for (const [el, id] of released) {
      if (!el.hasAttribute('id')) el.setAttribute('id', id);
    }
  };
}

/** @codexApi {"parent":"pithy.router.outlet.mount","name":"commitSegmentsToDOM","stability":"experimental","signature":"(fragment: DocumentFragment, firstChangedIndex: number, segmentChain: RouteSegmentChain[], rootElement: HTMLElement, outletElements: Map<string, HTMLElement>) => CommitResult"} */
/**
 * Commit segments to DOM atomically (Phase 2 of two-phase mounting)
 * Replaces the container's children with the new fragment in one operation
 */
export function commitSegmentsToDOM(
  fragment: DocumentFragment,
  firstChangedIndex: number,
  segmentChain: RouteSegmentChain[],
  rootElement: HTMLElement,
  outletElements: Map<string, HTMLElement>
): { success: boolean; reason?: string | undefined } {
  try {
    // Atomic replace: clear and append fragment in one operation
    replacedContainer(
      firstChangedIndex,
      segmentChain,
      rootElement,
      outletElements
    ).replaceChildren(fragment);

    return { success: true };
  } catch (error) {
    console.error('[Router] Atomic commit failed:', error);
    return { success: false, reason: 'commit failed' };
  }
}

/**
 * Check if navigation is still active
 * This is now integrated with the router's navigation transaction system
 */
export function isNavigationActive(
  navId: NavigationId,
  router: RouterInstance | null
): boolean {
  if (navId === ROUTER_CONFIG.INITIAL_NAV_ID) return true; // [OutletManager] initial mount has no transaction
  if (router) {
    return router.isNavActive(navId);
  }
  // Fallback: assume navigation is active if no router is set
  return true;
}

/**
 * Generate unique key for route segment
 */
export function getSegmentKey(segment: RouteSegmentChain): string {
  const kind = segment.kind === 'layout' ? 'layout:' : '';
  return `${kind}${segment.node.id}-${JSON.stringify(segment.params)}`;
}
