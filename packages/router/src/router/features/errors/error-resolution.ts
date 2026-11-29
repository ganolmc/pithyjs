/** @codex
{
  "id": "pithy.router.error-resolution",
  "title": "Error Component Resolution",
  "category": "runtime"
}
*/

import type { RouteNode, RouteSegmentChain } from '../../core/types';

/** @codexApi {"parent":"pithy.router.error-resolution","name":"resolveErrorImport","stability":"internal","signature":"(node: RouteNode, getParent: (node: RouteNode) => RouteNode | undefined) => (() => Promise<unknown>) | null","description":"Resolve error component by walking parent chain"} */
/**
 * Resolve error component import function by walking parent chain
 * Returns the dynamic import function for the nearest error.ts in the route hierarchy.
 * Error boundaries follow the parent chain until an error component is found.
 *
 * @param node - Current route node where error occurred
 * @param getParent - Function to get parent node (from segment chain)
 * @returns Dynamic import function for error component, or null if none found
 * @internal Used internally by outlet manager for error boundary resolution
 */
export function resolveErrorImport(
  node: RouteNode,
  getParent: (node: RouteNode) => RouteNode | undefined
): (() => Promise<unknown>) | null {
  let current: RouteNode | undefined = node;
  const visited = new Set<RouteNode>();

  while (current) {
    // Prevent infinite loops from circular parent chains
    if (visited.has(current)) {
      return null;
    }
    visited.add(current);

    if (current.imports.error) {
      return current.imports.error;
    }
    current = getParent(current);
  }

  return null;
}

/** @codexApi {"parent":"pithy.router.error-resolution","name":"resolveSegmentErrorImport","stability":"internal","signature":"(segment: RouteSegmentChain) => (() => Promise<unknown>) | null","description":"Resolve the nearest error component for a segment through its route ancestry"} */
/**
 * The nearest `error.ts` for a segment, walking its ROUTE ancestry rather
 * than the rendered chain: an ancestor with a page but no layout renders no
 * segment, and its error boundary must still catch its descendants. A chain
 * built without `routeAncestors` falls back to the segment parents.
 *
 * @param segment - The segment whose build failed
 * @returns Dynamic import for the error component, or null if none found
 */
export function resolveSegmentErrorImport(
  segment: RouteSegmentChain
): (() => Promise<unknown>) | null {
  const parents = new Map<RouteNode, RouteNode | undefined>();
  if (segment.routeAncestors) {
    let above: RouteNode | undefined;
    for (const ancestor of [...segment.routeAncestors, segment.node]) {
      if (!parents.has(ancestor)) parents.set(ancestor, above);
      above = ancestor;
    }
  } else {
    // A node's layout and page are two segments: its parent is the nearest
    // segment above that belongs to another node.
    for (let s = segment; s.parent; s = s.parent) {
      if (s.parent.node !== s.node) parents.set(s.node, s.parent.node);
    }
  }
  return resolveErrorImport(segment.node, node => parents.get(node));
}

type ErrorModuleLoader = () => Promise<unknown>;
const errorModules = new WeakMap<ErrorModuleLoader, Promise<unknown>>();
const failedErrorModules = new WeakSet<ErrorModuleLoader>();

/** @codexApi {"parent":"pithy.router.error-resolution","name":"loadErrorModule","stability":"internal","signature":"(load: () => Promise<unknown>, retryFailed?: boolean) => Promise<unknown>","description":"Load an error component module once, so a mount never re-fetches it"} */
/**
 * Load an error component module through a shared cache. A failed load stays
 * failed (the error view falls back) until a caller outside the commit turn
 * asks to retry it.
 * @internal
 */
export function loadErrorModule(
  load: ErrorModuleLoader,
  retryFailed = false
): Promise<unknown> {
  let module = errorModules.get(load);
  if (!module || (retryFailed && failedErrorModules.has(load))) {
    failedErrorModules.delete(load);
    module = load();
    module.catch(() => failedErrorModules.add(load));
    errorModules.set(load, module);
  }
  return module;
}

/** @codexApi {"parent":"pithy.router.error-resolution","name":"hasErrorComponent","stability":"internal","signature":"(node: RouteNode) => boolean","description":"Check if a route node has an error component"} */
/**
 * Check if a route node has an error component
 * Useful for determining if error boundaries are available at a route level.
 *
 * @param node - Route node to check
 * @returns True if node has error.ts file
 * @internal Used internally for error boundary presence checks
 */
export function hasErrorComponent(node: RouteNode): boolean {
  return !!node.imports.error;
}
