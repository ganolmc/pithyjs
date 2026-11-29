/** @codex
{
  "id": "pithy.router.route-tree",
  "title": "Route Tree Utilities for Nested Routes",
  "category": "runtime"
}
*/

import type { RouteNode, RouteParams } from './types';
import { matchRoute, findBestMatch } from './matcher';

/**
 * Flattened route entry with parent reference for building ancestor chains
 * @internal Used internally by the router for nested route resolution
 */
export interface FlatRouteEntry {
  /** The route node */
  node: RouteNode;
  /** Parent route ID (null for root routes) */
  parentId: string | null;
  /** Full ancestor chain from root to this route */
  ancestors: RouteNode[];
}

/** @codexApi {"parent":"pithy.router.route-tree","name":"flattenRouteTree","stability":"experimental","signature":"(routes: RouteNode[], parent?: RouteNode, ancestors?: RouteNode[]) => FlatRouteEntry[]","description":"Flatten hierarchical route tree into flat list with parent references"} */
/**
 * Flatten a hierarchical route tree into a flat list with parent references
 * This enables efficient route matching while preserving parent-child relationships
 * for nested layouts and outlet chains
 * @internal Used internally by the router for building route lookup structures
 */
export function flattenRouteTree(
  routes: RouteNode[],
  parent: RouteNode | null = null,
  ancestors: RouteNode[] = []
): FlatRouteEntry[] {
  const flat: FlatRouteEntry[] = [];

  for (const route of routes) {
    // Add current route to flat list with parent reference
    const entry: FlatRouteEntry = {
      node: route,
      parentId: parent?.id || null,
      ancestors: [...ancestors],
    };
    flat.push(entry);

    // Recursively flatten children
    if (route.children && route.children.length > 0) {
      const childAncestors = [...ancestors, route];
      const childEntries = flattenRouteTree(
        route.children,
        route,
        childAncestors
      );
      flat.push(...childEntries);
    }
  }

  return flat;
}

/** @codexApi {"parent":"pithy.router.route-tree","name":"buildRouteMap","stability":"experimental","signature":"(flatRoutes: FlatRouteEntry[]) => Map<string, FlatRouteEntry>","description":"Build route map from flattened routes for quick lookup by ID"} */
/**
 * Build route map from flattened routes for quick lookup by ID
 * @internal Used internally by the router for efficient route lookup
 */
export function buildRouteMap(
  flatRoutes: FlatRouteEntry[]
): Map<string, FlatRouteEntry> {
  const map = new Map<string, FlatRouteEntry>();

  for (const entry of flatRoutes) {
    map.set(entry.node.id, entry);
  }

  return map;
}

/** @codexApi {"parent":"pithy.router.route-tree","name":"getAncestorChain","stability":"experimental","signature":"(routeId: string, routeMap: Map<string, FlatRouteEntry>) => RouteNode[]","description":"Get full ancestor chain for a route, ordered root to leaf"} */
/**
 * Get full ancestor chain for a route (including the route itself)
 * Returns routes in order from root to leaf
 * @internal Used internally for nested route resolution
 */
export function getAncestorChain(
  routeId: string,
  routeMap: Map<string, FlatRouteEntry>
): RouteNode[] {
  const entry = routeMap.get(routeId);

  if (!entry) {
    return [];
  }

  // Return ancestors plus the route itself
  return [...entry.ancestors, entry.node];
}

/** @codexApi {"parent":"pithy.router.route-tree","name":"findMatchingEntry","stability":"experimental","signature":"(path: string, flatRoutes: FlatRouteEntry[]) => FlatRouteEntry | null","description":"Find matching route entry from flattened routes for a given path"} */
/**
 * Find matching route entry from flattened routes for a given path
 * @internal Used internally by the router for route matching
 */
export function findMatchingEntry(
  path: string,
  flatRoutes: FlatRouteEntry[]
): FlatRouteEntry | null {
  // Extract patterns for matching
  const patterns = flatRoutes.map(entry => entry.node.pattern);

  // Use matcher to find best match
  const match = findBestMatch(path, patterns);

  if (!match) {
    return null;
  }

  // Find the entry with matching pattern
  return flatRoutes.find(entry => entry.node.pattern === match.pattern) || null;
}

/** @codexApi {"parent":"pithy.router.route-tree","name":"navigablePatterns","stability":"internal","signature":"(routes: RouteNode[]) => string[]","description":"Patterns a navigation can match: every route that has a page"} */
/**
 * Patterns a navigation can match: a route with no page has nothing to
 * mount, so it is never a destination (it can still be an ancestor).
 * @internal
 */
export function navigablePatterns(routes: RouteNode[]): string[] {
  return flattenRouteTree(routes)
    .filter(entry => entry.node.imports.page)
    .map(entry => entry.node.pattern);
}

/** @codexApi {"parent":"pithy.router.route-tree","name":"extractAncestorParams","stability":"experimental","signature":"(path: string, ancestors: RouteNode[]) => RouteParams[]","description":"Extract parameters for each ancestor by matching path progressively"} */
/**
 * Extract parameters for each ancestor by matching path progressively
 * @internal Used internally for nested route parameter extraction
 */
export function extractAncestorParams(
  path: string,
  ancestors: RouteNode[]
): RouteParams[] {
  const paramsByLevel: RouteParams[] = [];

  // Match path against each ancestor's pattern to extract params
  for (const ancestor of ancestors) {
    const match = matchRoute(path, ancestor.pattern);
    paramsByLevel.push(match?.params || {});
  }

  return paramsByLevel;
}

/** @codexApi {"parent":"pithy.router.route-tree","name":"findRouteByPattern","stability":"stable","signature":"(routes: RouteNode[], pattern: string) => RouteNode | null","description":"Find a route node by exact pattern match, searching recursively"} */
/**
 * Find a route node by exact pattern match in a nested route tree.
 * Searches recursively through children.
 *
 * @returns The matching RouteNode, or null if not found
 */
export function findRouteByPattern(
  routes: RouteNode[],
  pattern: string
): RouteNode | null {
  for (const node of routes) {
    if (node.pattern === pattern) return node;
    if (node.children && node.children.length > 0) {
      const found = findRouteByPattern(node.children, pattern);
      if (found) return found;
    }
  }
  return null;
}

/** @codexApi {"parent":"pithy.router.route-tree","name":"findNavigableRoute","stability":"internal","signature":"(routes: RouteNode[], pattern: string) => RouteNode | null","description":"Find the page-bearing route node for a pattern, searching recursively"} */
export function findNavigableRoute(
  routes: RouteNode[],
  pattern: string
): RouteNode | null {
  for (const node of routes) {
    if (node.pattern === pattern && node.imports.page) return node;
    if (node.children && node.children.length > 0) {
      const found = findNavigableRoute(node.children, pattern);
      if (found) return found;
    }
  }
  return null;
}

/** @codexApi {"parent":"pithy.router.route-tree","name":"findLayoutChain","stability":"experimental","signature":"(routes: RouteNode[], route: RouteNode) => RouteNode[]","description":"The layout-bearing nodes that wrap a route, outermost first"} */
/**
 * The nodes whose layouts wrap `route`, outermost first: every ancestor with
 * a layout, then `route` itself when it has one. Its page renders inside the
 * last one's outlet.
 */
export function findLayoutChain(
  routes: RouteNode[],
  route: RouteNode
): RouteNode[] {
  const entry = flattenRouteTree(routes).find(e => e.node === route);
  const chain = entry ? [...entry.ancestors, route] : [route];
  return chain.filter(node => node.imports.layout);
}

/** @codexApi {"parent":"pithy.router.route-tree","name":"collectPatterns","stability":"stable","signature":"(routes: RouteNode[]) => string[]","description":"Collect all route patterns from a nested tree into a flat array"} */
/**
 * Collect all route patterns from a nested route tree.
 * Returns a flat array of pattern strings.
 */
export function collectPatterns(routes: RouteNode[]): string[] {
  const patterns: string[] = [];
  for (const node of routes) {
    if (node.pattern) patterns.push(node.pattern);
    if (node.children && node.children.length > 0) {
      patterns.push(...collectPatterns(node.children));
    }
  }
  return patterns;
}

/** @codexApi {"parent":"pithy.router.route-tree","name":"mergeAncestorParams","stability":"experimental","signature":"(paramsByLevel: RouteParams[]) => RouteParams[]","description":"Merge ancestor params cumulatively; child params override parent"} */
/**
 * Merge parameters from all ancestors in the chain
 * Child params override parent params with same name
 * Returns merged params for each level (cumulative)
 * @internal Used internally for nested route parameter merging
 */
export function mergeAncestorParams(
  paramsByLevel: RouteParams[]
): RouteParams[] {
  const merged: RouteParams[] = [];
  let cumulative: RouteParams = {};

  // Build cumulative params at each level
  for (const levelParams of paramsByLevel) {
    cumulative = { ...cumulative, ...levelParams };
    merged.push({ ...cumulative });
  }

  return merged;
}
