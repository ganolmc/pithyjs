/** @codex
{
  "id": "pithy.router.outlet.segment-chain",
  "title": "Route Segment Chain Builder",
  "category": "runtime"
}
*/

import type {
  RouteNode,
  RouteSegmentChain,
  RouteParams,
} from '../../core/types';
import { flattenRouteTree, findMatchingEntry } from '../../core/route-tree';
import { matchRoute, parseRoutePattern } from '../../core/matcher';

/** @codexApi {"parent":"pithy.router.outlet.segment-chain","name":"buildSegmentChain","stability":"experimental","signature":"(routes: RouteNode[], matchedPath: string, params: RouteParams, previousChain?: RouteSegmentChain[]) => RouteSegmentChain[]"} */
/**
 * Build the segments a route renders, outermost first: the layout of every
 * ancestor that has one, then the route's own layout, then its page. Each
 * layout gets the params its own pattern declares, so it is unchanged (and
 * stays mounted) across navigations that keep those params.
 * `hasChanged` marks segments that differ from `previousChain` at the same
 * position.
 */
export function buildSegmentChain(
  routes: RouteNode[],
  matchedPath: string,
  _params: RouteParams,
  previousChain?: RouteSegmentChain[]
): RouteSegmentChain[] {
  // Match only routes the router can navigate to, so a page-less pattern
  // never outranks the page-bearing route the router matched
  const matchingEntry = findMatchingEntry(
    matchedPath,
    flattenRouteTree(routes).filter(entry => entry.node.imports.page)
  );

  if (!matchingEntry) {
    return [];
  }

  const leaf = matchingEntry.node;
  const leafParams = matchRoute(matchedPath, leaf.pattern)?.params ?? {};
  const parts: Array<
    Pick<RouteSegmentChain, 'node' | 'kind' | 'params' | 'routeAncestors'>
  > = [];
  const lineage = [...matchingEntry.ancestors, leaf];
  // Ancestors without a layout render nothing, but they stay in each
  // segment's `routeAncestors`: their error boundaries still apply.
  lineage.forEach((node, depth) => {
    if (node.imports.layout) {
      parts.push({
        node,
        kind: 'layout',
        params: paramsDeclaredBy(node.pattern, leafParams),
        routeAncestors: lineage.slice(0, depth),
      });
    }
  });
  parts.push({
    node: leaf,
    kind: 'page',
    params: { ...leafParams },
    routeAncestors: matchingEntry.ancestors.slice(),
  });

  const segments: RouteSegmentChain[] = [];
  let previousSegment: RouteSegmentChain | undefined;
  parts.forEach((part, i) => {
    const prev = previousChain?.[i];
    const segment: RouteSegmentChain = {
      ...part,
      hasChanged:
        !prev ||
        prev.node.id !== part.node.id ||
        prev.kind !== part.kind ||
        JSON.stringify(prev.params) !== JSON.stringify(part.params),
      parent: previousSegment,
      children: [],
    };
    previousSegment?.children.push(segment);
    segments.push(segment);
    previousSegment = segment;
  });

  return segments;
}

function paramsDeclaredBy(pattern: string, params: RouteParams): RouteParams {
  const own: RouteParams = {};
  for (const { paramName } of parseRoutePattern(pattern)) {
    const value = paramName === undefined ? undefined : params[paramName];
    if (paramName !== undefined && value !== undefined) own[paramName] = value;
  }
  return own;
}
