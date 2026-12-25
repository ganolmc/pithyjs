/** @codex
{
  "id": "pithy.router.matcher",
  "title": "Route Path Matching Engine",
  "category": "runtime"
}
*/

import {
  RouteMatch,
  RouteParams,
  RouteSegment,
  SegmentType,
  RouterConfig,
  TrailingSlashPolicy,
} from './types';
import { MATCHER_SCORES } from './constants';
import { decodeParam } from './params';

/** @codexApi {"parent":"pithy.router.matcher","name":"parseRoutePattern","stability":"stable","signature":"(pattern: string) => RouteSegment[]","description":"Parse a route pattern into typed segments (static, dynamic, catch-all, group)"} */
/**
 * Parse a route pattern into segments with type information
 * Handles static, dynamic [id], catch-all [...slug], and groups (group)
 */
export function parseRoutePattern(pattern: string): RouteSegment[] {
  // Normalize pattern - remove leading/trailing slashes, handle root
  const normalizedPattern =
    pattern === '/' ? '' : pattern.replace(/^\/+|\/+$/g, '');

  if (!normalizedPattern) {
    return []; // Root route
  }

  const segments = normalizedPattern.split('/');
  return segments.map((segment): RouteSegment => {
    // Route group: (group) - excluded from URL but affects nesting
    if (segment.startsWith('(') && segment.endsWith(')')) {
      return {
        raw: segment,
        type: SegmentType.Static, // Groups don't affect URL matching precedence
        isGroup: true,
      };
    }

    // Catch-all: * (new syntax)
    if (segment === '*') {
      return {
        raw: segment,
        type: SegmentType.CatchAll,
        paramName: 'slug',
        isCatchAll: true,
      };
    }

    // Dynamic: :id (new syntax)
    if (segment.startsWith(':')) {
      const paramName = segment.slice(1);
      return {
        raw: segment,
        type: SegmentType.Dynamic,
        paramName,
      };
    }

    // Catch-all: [...slug] (existing syntax)
    if (segment.startsWith('[...') && segment.endsWith(']')) {
      const paramName = segment.slice(4, -1); // Remove [...] wrapper
      return {
        raw: segment,
        type: SegmentType.CatchAll,
        paramName,
        isCatchAll: true,
      };
    }

    // Dynamic: [id] (existing syntax)
    if (segment.startsWith('[') && segment.endsWith(']')) {
      const paramName = segment.slice(1, -1); // Remove [] wrapper
      return {
        raw: segment,
        type: SegmentType.Dynamic,
        paramName,
      };
    }

    // Static segment
    return {
      raw: segment,
      type: SegmentType.Static,
    };
  });
}

/** @codexApi {"parent":"pithy.router.matcher","name":"calculateRouteScore","stability":"stable","signature":"(segments: RouteSegment[]) => number","description":"Calculate route precedence score for conflict resolution"} */
/**
 * Calculate route precedence score for conflict resolution
 * Higher score = higher precedence
 * Rules: Static > Dynamic > CatchAll, Longer > Shorter
 */
export function calculateRouteScore(segments: RouteSegment[]): number {
  let score = 0;
  let segmentCount = 0;

  for (const segment of segments) {
    // Skip groups for URL matching but count for nesting depth
    if (segment.isGroup) {
      score += 0.1; // Small bonus for nesting depth
      continue;
    }

    segmentCount++;

    // Base score by segment type
    score += segment.type * MATCHER_SCORES.SCORE_MULTIPLIER;

    // Length bonus - longer routes are more specific
    score += segmentCount * 10;
  }

  return score;
}

/** @codexApi {"parent":"pithy.router.matcher","name":"normalizePath","stability":"stable","signature":"(path: string, policy?: TrailingSlashPolicy) => string","description":"Normalize path according to trailing slash policy"} */
/**
 * Normalize path according to trailing slash policy
 */
export function normalizePath(
  path: string,
  policy: TrailingSlashPolicy = 'never'
): string {
  // Always preserve root
  if (path === '/' || path === '') {
    return '/';
  }

  switch (policy) {
    case 'never':
      return path.replace(/\/+$/, '') || '/';
    case 'always':
      return path.replace(/\/+$/, '') + '/';
    case 'preserve':
    default:
      return path;
  }
}

/** @codexApi {"parent":"pithy.router.matcher","name":"extractParams","stability":"stable","signature":"(pathSegments: string[], routeSegments: RouteSegment[], decodeParams?: boolean) => RouteParams","description":"Extract parameters from a matched path using route segments"} */
/**
 * Extract parameters from a matched path using route segments
 */
export function extractParams(
  pathSegments: string[],
  routeSegments: RouteSegment[],
  decodeParams = true
): RouteParams {
  const params: RouteParams = {};
  let pathIndex = 0;

  for (let routeIndex = 0; routeIndex < routeSegments.length; routeIndex++) {
    const routeSegment = routeSegments[routeIndex];
    if (!routeSegment) continue;

    // Skip groups - they don't consume path segments
    if (routeSegment.isGroup) {
      continue;
    }

    // Ensure we have path segments to match
    if (pathIndex >= pathSegments.length) {
      break;
    }

    const pathValue = pathSegments[pathIndex];
    if (!pathValue) break;

    if (routeSegment.type === SegmentType.Dynamic && routeSegment.paramName) {
      // Single dynamic parameter
      const value = decodeParams ? decodeParam(pathValue) : pathValue;
      params[routeSegment.paramName] = value;
      pathIndex++;
    } else if (
      routeSegment.type === SegmentType.CatchAll &&
      routeSegment.paramName
    ) {
      // Catch-all parameter - consume remaining segments
      const remainingSegments = pathSegments.slice(pathIndex);
      const values = decodeParams
        ? remainingSegments.map(s => decodeParam(s))
        : remainingSegments;
      params[routeSegment.paramName] = values;
      break; // Catch-all consumes everything
    } else if (routeSegment.type === SegmentType.Static) {
      // Static segment - just advance
      pathIndex++;
    }
  }

  return params;
}

/** @codexApi {"parent":"pithy.router.matcher","name":"matchRoute","stability":"stable","signature":"(path: string, pattern: string, config?: RouterConfig) => RouteMatch | null","description":"Check if a path matches a route pattern and return match details"} */
/**
 * Check if a path matches a route pattern
 */
export function matchRoute(
  path: string,
  pattern: string,
  config: RouterConfig = {}
): RouteMatch | null {
  // Normalize paths
  const normalizedPath = normalizePath(path, config.trailingSlash);
  const pathSegments =
    normalizedPath === '/' ? [] : normalizedPath.split('/').filter(Boolean);

  // Parse route pattern
  const routeSegments = parseRoutePattern(pattern);
  const urlSegments = routeSegments.filter(s => !s.isGroup); // Only non-group segments affect URL matching

  // Check if path can match this route
  if (!canPathMatchRoute(pathSegments, urlSegments)) {
    return null;
  }

  // Extract parameters
  const params = extractParams(
    pathSegments,
    routeSegments,
    config.decodeParams
  );

  // Calculate precedence score
  const score = calculateRouteScore(routeSegments);

  return {
    pattern,
    path: normalizedPath,
    params,
    segments: pathSegments,
    score,
  };
}

/**
 * Check if a path can potentially match a route pattern
 * Used for early filtering before expensive parameter extraction
 */
function canPathMatchRoute(
  pathSegments: string[],
  routeSegments: RouteSegment[]
): boolean {
  let pathIndex = 0;

  for (let i = 0; i < routeSegments.length; i++) {
    const seg = routeSegments[i];
    if (!seg) continue;

    if (seg.type === SegmentType.CatchAll) {
      // A catch-all needs ≥1 remaining segment, so bare `[...slug]` doesn't match
      // its parent path — otherwise a root catch-all outscores the zero-segment
      // index route and shadows `/`. Use `[[...slug]]` to include zero (Next.js).
      return pathIndex < pathSegments.length;
    }

    // If we still have a non-catch-all to match but no path left → no match.
    if (pathIndex >= pathSegments.length) {
      return false;
    }

    const currentPathSegment = pathSegments[pathIndex];
    if (seg.type === SegmentType.Static) {
      if (currentPathSegment !== seg.raw) {
        return false;
      }
    }
    // Dynamic always matches any single segment.

    pathIndex++;
  }

  // All route segments consumed; path must also be fully consumed.
  return pathIndex === pathSegments.length;
}

/** @codexApi {"parent":"pithy.router.matcher","name":"findBestMatch","stability":"stable","signature":"(path: string, patterns: string[], config?: RouterConfig) => RouteMatch | null","description":"Find the best matching route by highest precedence score"} */
/**
 * Find the best matching route from a list of patterns
 * Returns the route with the highest precedence score
 */
export function findBestMatch(
  path: string,
  patterns: string[],
  config: RouterConfig = {}
): RouteMatch | null {
  const matches: RouteMatch[] = [];

  // Find all matching routes
  for (const pattern of patterns) {
    const match = matchRoute(path, pattern, config);
    if (match) {
      matches.push(match);
    }
  }

  if (matches.length === 0) {
    return null;
  }

  // Sort by precedence score (highest first)
  matches.sort((a, b) => b.score - a.score);

  // Return the best match
  return matches[0] || null;
}
