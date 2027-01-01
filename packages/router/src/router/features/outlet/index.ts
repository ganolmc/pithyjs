/** @codex
{
  "id": "pithy.router.outlet",
  "title": "Router Outlet Mounting System",
  "category": "runtime"
}
*/

import type {
  RouteSegmentChain,
  RouteLoadingState,
  NavigationId,
  ResourceState,
} from '../../core/types';
import {
  buildSegmentsOffDOM,
  commitSegmentsToDOM,
  releaseIds,
  isNavigationActive,
  preloadSegments,
  getSegmentKey,
  replacedFromFor,
  routeErrorSegment,
  runAll,
  type RouterInstance,
} from './mount';
import { routeErrors } from '../errors/router-errors';
import { untrack } from '@pithyjs/signals';

/** @codexApi {"parent":"pithy.router.outlet","name":"OutletManager","stability":"experimental","signature":"class OutletManager"} */
/**
 * Enhanced outlet mounting system
 * Implements segment diff mounting with robust outlet resolution
 * Fixed memory leak with proper two-phase mounting and cleanup
 */
export class OutletManager {
  private loadingStates = new Map<string, RouteLoadingState>();
  /** Per root: the outlet of each mounted layout segment, by segment key. */
  private outletElements = new Map<string, Map<string, HTMLElement>>();
  private router: RouterInstance | null = null;
  private disposers = new Map<string, Array<(() => void) | undefined>>();
  private mountedChains = new Map<string, RouteSegmentChain[]>();
  private commitQueue: Promise<void> = Promise.resolve();
  private disposals = 0;
  private forgets = 0;

  /** @codexApi {"parent":"pithy.router.outlet","name":"mountSegments","stability":"experimental","signature":"(segmentChain: RouteSegmentChain[], navId: NavigationId, rootElement: HTMLElement, options?: { loaderData?: ResourceState | null; onQueued?: () => void; beforeBuild?: () => void; onCommit?: () => void; onUnchanged?: () => void }) => Promise<boolean>"} */
  /**
   * Mount a route's segments: preload them (abortable, nothing on screen is
   * touched), then tear down what changed, build and commit as one turn that
   * a newer navigation cannot interrupt; that navigation replaces it next.
   * `onQueued` runs before it waits for that turn: from then on it may commit
   * even if a newer navigation starts.
   * `onCommit` runs when this mount's DOM is on screen, even if a newer
   * navigation is already pending. Returns whether this navigation is still
   * the active one.
   */
  async mountSegments(
    segmentChain: RouteSegmentChain[],
    navId: NavigationId,
    rootElement: HTMLElement,
    options: {
      loaderData?: ResourceState | null;
      onQueued?: () => void;
      beforeBuild?: () => void;
      onCommit?: () => void;
      onUnchanged?: () => void;
    } = {}
  ): Promise<boolean> {
    const outletKey = this.getOutletKey(rootElement);
    try {
      const estimate = firstToBuild(
        segmentChain,
        this.mountedChains.get(outletKey) ?? []
      );
      if (
        estimate !== -1 &&
        !(await preloadSegments(segmentChain, estimate, navId, this.router))
      ) {
        return false;
      }
    } catch (error) {
      console.error('[Router] Failed to preload segments:', error);
      return false;
    }

    options.onQueued?.();
    const release = await this.takeCommitTurn();
    const disposals = this.disposals;
    const forgets = this.forgets;
    try {
      const changed = firstToBuild(
        segmentChain,
        this.mountedChains.get(outletKey) ?? []
      );
      if (changed === -1) {
        options.onUnchanged?.();
        return isNavigationActive(navId, this.router);
      }
      if (!isNavigationActive(navId, this.router)) return false;

      const outlets = this.outletsFor(outletKey);
      const from = replacedFromFor(changed, segmentChain, outlets);

      const loaderData =
        options.loaderData !== undefined
          ? options.loaderData
          : (this.router?.loaderData()() ?? null);

      // Past this teardown the mount always commits something: the outgoing
      // segments are gone, so aborting would leave their destroyed DOM.
      const mounted = this.disposers.get(outletKey) ?? [];
      runAll(mounted.splice(from).reverse());
      this.disposers.set(outletKey, mounted);
      forgetOutlets(outlets, from, this.mountedChains.get(outletKey) ?? []);
      this.mountedChains.set(outletKey, segmentChain.slice(0, from));

      let restoreIds = () => {};
      let built = false;
      let view: {
        fragment: DocumentFragment;
        disposers: Array<(() => void) | undefined>;
        outlets?: Array<HTMLElement | undefined>;
      };
      try {
        options.beforeBuild?.();
        restoreIds = releaseIds(from, segmentChain, rootElement, outlets);
        // No router: the build must not abort when a newer navigation starts.
        const buildResult = await buildSegmentsOffDOM(
          segmentChain,
          from,
          navId,
          null,
          loaderData
        );
        // An error view is not recorded as mounted, so navigating to the same
        // route again rebuilds it.
        built = buildResult.success && !buildResult.errorRendered;
        view = buildResult;
        if (!built && !buildResult.errorRendered) {
          runAll([...buildResult.disposers].reverse());
          view = await errorView(
            segmentChain[from]!,
            navId,
            new Error(buildResult.reason ?? 'build failed')
          );
        }
      } catch (error) {
        console.error('[Router] Failed to build segments:', error);
        view = await errorView(segmentChain[from]!, navId, error);
      }

      if (this.disposals !== disposals) {
        restoreIds();
        runAll([...view.disposers].reverse());
        return false;
      }

      const commitResult = commitSegmentsToDOM(
        view.fragment,
        from,
        segmentChain,
        rootElement,
        outlets
      );
      restoreIds();
      if (!commitResult.success) {
        runAll([...view.disposers].reverse());
        runAll([...mounted].reverse());
        rootElement.replaceChildren(navigationFailedElement());
        this.disposers.set(outletKey, []);
        this.mountedChains.set(outletKey, []);
        outlets.clear();
        return false;
      }

      view.disposers.forEach((dispose, k) => {
        mounted[from + k] = dispose;
      });
      // Layouts that built stay mounted even when one below them failed and
      // rendered its error view: the next navigation keeps them.
      let kept = from;
      for (const outlet of view.outlets ?? []) {
        const segment = segmentChain[kept];
        if (!outlet || !segment) break;
        outlets.set(getSegmentKey(segment), outlet);
        kept++;
      }
      if (this.forgets === forgets) {
        this.mountedChains.set(
          outletKey,
          built ? segmentChain : segmentChain.slice(0, kept)
        );
      }
      options.onCommit?.();

      return isNavigationActive(navId, this.router);
    } catch (error) {
      console.error('[Router] Failed to mount segments:', error);
      return false;
    } finally {
      release();
    }
  }

  /** @codexApi {"parent":"pithy.router.outlet","name":"outletFor","stability":"internal","signature":"(segmentChain: RouteSegmentChain[], rootElement: HTMLElement) => HTMLElement"} */
  /**
   * Where mounting `segmentChain` will put its new segments: the outlet of
   * the deepest mounted layout the chain keeps, else `rootElement`. A loading
   * view shown there leaves the kept layouts on screen.
   */
  outletFor(
    segmentChain: RouteSegmentChain[],
    rootElement: HTMLElement
  ): HTMLElement {
    const outletKey = this.getOutletKey(rootElement);
    const changed = firstDifference(
      segmentChain,
      this.mountedChains.get(outletKey) ?? []
    );
    const outlets = this.outletElements.get(outletKey);
    if (changed !== -1) {
      // The commit replaces from `changed`, inside its parent's outlet — or
      // from the root when that parent recorded none (`replacedFromFor`).
      const kept = segmentChain[changed - 1];
      return (kept && outlets?.get(getSegmentKey(kept))) || rootElement;
    }
    // Nothing changes (a query-only navigation): only the page reloads, so
    // the view belongs in the deepest layout that recorded an outlet. The
    // terminal page itself has none unless it is also a layout.
    for (const segment of [...segmentChain].reverse()) {
      const outlet = outlets?.get(getSegmentKey(segment));
      if (outlet) return outlet;
    }
    return rootElement;
  }

  /** @codexApi {"parent":"pithy.router.outlet","name":"forgetMounted","stability":"experimental","signature":"() => void"} */
  /**
   * Make the next mount rebuild every segment (HMR swaps the modules behind
   * segments that are otherwise unchanged).
   */
  forgetMounted(): void {
    this.forgets++;
    this.mountedChains.clear();
  }

  private outletsFor(outletKey: string): Map<string, HTMLElement> {
    let outlets = this.outletElements.get(outletKey);
    if (!outlets) {
      outlets = new Map();
      this.outletElements.set(outletKey, outlets);
    }
    return outlets;
  }

  private takeCommitTurn(): Promise<() => void> {
    let release!: () => void;
    const done = new Promise<void>(resolve => (release = resolve));
    const turn = this.commitQueue.then(() => release);
    this.commitQueue = this.commitQueue.then(() => done);
    return turn;
  }

  /** @codexApi {"parent":"pithy.router.outlet","name":"setRouter","stability":"experimental","signature":"(router: RouterInstance) => void"} */
  /**
   * Set router instance for navigation checking
   */
  setRouter(router: RouterInstance): void {
    this.router = router;
  }

  /** @codexApi {"parent":"pithy.router.outlet","name":"dispose","stability":"experimental","signature":"() => void"} */
  /**
   * Clean up all mounted components and state
   */
  dispose(): void {
    this.disposals++;
    for (const disposers of this.disposers.values()) {
      runAll([...disposers].reverse());
    }

    this.loadingStates.clear();
    this.outletElements.clear();
    this.disposers.clear();
    this.mountedChains.clear();
  }

  /**
   * Generate unique key for outlet element
   */
  private getOutletKey(element: HTMLElement): string {
    return element.id || element.className || element.tagName;
  }
}

async function errorView(
  segment: RouteSegmentChain,
  navId: NavigationId,
  cause: unknown
): Promise<{
  fragment: DocumentFragment;
  disposers: Array<(() => void) | undefined>;
}> {
  const fragment = document.createDocumentFragment();
  try {
    const view = await routeErrorSegment(segment, navId, 'Mount error', cause);
    fragment.appendChild(view.element);
    return { fragment, disposers: [view.dispose] };
  } catch {
    fragment.appendChild(navigationFailedElement());
    return { fragment, disposers: [] };
  }
}

// Never leave the outlet empty: the loading UI and the snapshot belt refill
// an empty outlet with the route that was just torn down.
function navigationFailedElement(): HTMLElement {
  const el = document.createElement('div');
  el.setAttribute('role', 'alert');
  el.setAttribute('data-router-navigation-failed', '');
  el.textContent = 'Navigation failed';
  return el;
}

/**
 * Drop the outlets of the segments a commit replaces (from `from` on). The
 * segments are only known when they are still recorded as mounted; when they
 * are not, a full replace (`from` 0) is the only commit that can follow.
 */
function forgetOutlets(
  outlets: Map<string, HTMLElement>,
  from: number,
  mounted: RouteSegmentChain[]
): void {
  if (from === 0) {
    outlets.clear();
    return;
  }
  for (const segment of mounted.slice(from)) {
    outlets.delete(getSegmentKey(segment));
  }
}

function firstDifference(
  chain: RouteSegmentChain[],
  mounted: RouteSegmentChain[]
): number {
  for (let i = 0; i < chain.length; i++) {
    const segment = chain[i]!;
    const live = mounted[i];
    if (
      segment.hasChanged ||
      !live ||
      getSegmentKey(live) !== getSegmentKey(segment)
    ) {
      return i;
    }
  }
  return mounted.length > chain.length ? chain.length - 1 : -1;
}

export { runAll };
export type { RouterInstance };

/**
 * The first segment a mount builds. A page whose loader failed is built again
 * even when it is already on screen, so that its error view shows.
 */
function firstToBuild(
  chain: RouteSegmentChain[],
  mounted: RouteSegmentChain[]
): number {
  const changed = firstDifference(chain, mounted);
  const page = chain[chain.length - 1];
  return changed === -1 && page && untrack(routeErrors).has(page.node.id)
    ? chain.length - 1
    : changed;
}
