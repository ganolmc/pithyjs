/** @codex
{
  "id": "pithy.vite-plugin-router.scanner",
  "title": "Route File System Scanner",
  "category": "compiler",
  "description": "Scans the file system for route files and builds a route tree with dynamic segments, catch-all routes, and route groups.",
  "since": "0.0.1",
  "stability": "stable",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "scanner.test.ts" },
    "integration": { "required": false, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import glob from 'fast-glob';
import type { RouteNode } from '@pithyjs/router';
import { join } from 'path';

/**
 * Route file types that can be discovered
 */
export interface RouteFile {
  /** File path relative to routes directory */
  path: string;
  /** Absolute file path */
  absolutePath: string;
  /** Route type (page, layout, error, loading, loader, config) */
  type: 'page' | 'layout' | 'error' | 'loading' | 'loader' | 'config';
  /** Route pattern derived from file path */
  pattern: string;
  /** Route segments */
  segments: string[];
}

/**
 * Scanner configuration options
 */
export interface ScannerConfig {
  /** Routes directory path */
  routesDir: string;
  /** File extensions to scan */
  extensions?: string[];
  /** Whether to include TypeScript files */
  typescript?: boolean;
}

/**
 * Scan the routes directory and discover route files
 */
/** @codexApi {"parent":"pithy.vite-plugin-router.scanner","name":"scanRoutes","stability":"stable","signature":"(config: ScannerConfig) => Promise<RouteFile[]>"} */
export async function scanRoutes(config: ScannerConfig): Promise<RouteFile[]> {
  const { routesDir, extensions = ['ts', 'js'], typescript = true } = config;

  // Build glob patterns for route files
  const fileExtensions = typescript ? [...extensions, 'ts'] : extensions;
  const patterns = [
    `**/{page,layout,error,loading,loader,config}.{${fileExtensions.join(',')}}`,
  ];

  try {
    // Scan for route files
    const files = await glob(patterns, {
      cwd: routesDir,
      absolute: false,
      onlyFiles: true,
    });

    // Process discovered files
    const routeFiles: RouteFile[] = [];

    for (const file of files) {
      const routeFile = parseRouteFile(file, routesDir);
      if (routeFile) {
        routeFiles.push(routeFile);
      }
    }

    return routeFiles;
  } catch (error) {
    console.error('Failed to scan routes directory:', error);
    return [];
  }
}

/**
 * Parse a route file path into route information
 */
/** @codexApi {"parent":"pithy.vite-plugin-router.scanner","name":"parseRouteFile","stability":"stable","signature":"(filePath: string, routesDir: string) => RouteFile | null"} */
export function parseRouteFile(
  filePath: string,
  routesDir: string
): RouteFile | null {
  // Normalize path separators
  const normalizedPath = filePath.replace(/\\/g, '/');

  // Extract file name and directory
  const pathParts = normalizedPath.split('/');
  const fileName = pathParts[pathParts.length - 1];
  const dirPath = pathParts.slice(0, -1).join('/');

  // Determine route type from filename
  const routeType = getRouteType(fileName);
  if (!routeType) {
    return null;
  }

  // Build route pattern from directory structure
  const pattern = buildRoutePattern(dirPath);

  // Extract route segments
  const segments = dirPath ? dirPath.split('/') : [];

  return {
    path: normalizedPath,
    absolutePath: join(routesDir, filePath),
    type: routeType,
    pattern,
    segments,
  };
}

/**
 * Determine route type from filename
 */
function getRouteType(fileName: string): RouteFile['type'] | null {
  // Remove extension
  const baseName = fileName.replace(/\.(ts|js)$/, '');

  switch (baseName) {
    case 'page':
      return 'page';
    case 'layout':
      return 'layout';
    case 'error':
      return 'error';
    case 'loading':
      return 'loading';
    case 'loader':
      return 'loader';
    case 'config':
      return 'config';
    default:
      return null;
  }
}

/**
 * Build route pattern from directory path
 * Converts file system path to URL pattern
 */
/** @codexApi {"parent":"pithy.vite-plugin-router.scanner","name":"buildRoutePattern","stability":"stable","signature":"(dirPath: string) => string"} */
export function buildRoutePattern(dirPath: string): string {
  if (!dirPath) {
    return '/'; // Root route
  }

  // Split into segments and process each
  const segments = dirPath.split('/');
  const processedSegments: string[] = [];

  for (const segment of segments) {
    // Skip empty segments
    if (!segment) continue;

    // Route groups: (group) - excluded from URL
    if (segment.startsWith('(') && segment.endsWith(')')) {
      // Groups don't contribute to the URL pattern
      continue;
    }

    // Dynamic segments: [id] or [...slug]
    if (segment.startsWith('[') && segment.endsWith(']')) {
      if (segment.startsWith('[...')) {
        // Catch-all segment
        processedSegments.push('*');
      } else {
        // Dynamic segment
        processedSegments.push(`:${segment.slice(1, -1)}`);
      }
    } else {
      // Static segment
      processedSegments.push(segment);
    }
  }

  // Build final pattern
  const pattern = '/' + processedSegments.join('/');
  return pattern === '/' ? '/' : pattern.replace(/\/$/, ''); // Remove trailing slash except for root
}

/**
 * Build the route tree from discovered route files: one node per directory
 * holding a page or a layout. Below a layout, each node nests under its
 * nearest ancestor directory with a node, so a page-only ancestor stays in
 * the lineage its `error.ts` covers. Outside every layout the tree stays
 * flat. A layout that wraps no page is dropped.
 */
/** @codexApi {"parent":"pithy.vite-plugin-router.scanner","name":"buildRouteTree","stability":"stable","signature":"(routeFiles: RouteFile[]) => RouteNode[]"} */
export function buildRouteTree(routeFiles: RouteFile[]): RouteNode[] {
  const filesByDir = new Map<string, RouteFile[]>();
  for (const file of routeFiles) {
    const dir = file.segments.join('/');
    const files = filesByDir.get(dir) ?? [];
    files.push(file);
    filesByDir.set(dir, files);
  }

  const nodesByDir = new Map<string, RouteNode>();
  for (const [dir, files] of filesByDir) {
    const routeNode = files[0] && createRouteNode(files[0].pattern, files);
    if (routeNode) nodesByDir.set(dir, routeNode);
  }

  return buildNestedRoutes(nodesByDir);
}

/**
 * Create a route node from the files of one directory. A directory needs a
 * page (a navigable route) or a layout (a wrapper for the routes below it).
 */
function createRouteNode(
  pattern: string,
  files: RouteFile[]
): RouteNode | null {
  const pageFile = files.find(f => f.type === 'page');
  const ownFile = pageFile ?? files.find(f => f.type === 'layout');
  if (!ownFile) {
    return null;
  }

  // A layout-only node is named after its directory: a route group shares
  // its URL pattern (and so the pattern-derived id) with other directories.
  const routeId = pageFile
    ? pattern === '/'
      ? 'root'
      : pattern.replace(/^\//, '').replace(/\//g, '.')
    : ownFile.segments.join('.') || 'root';
  // Build imports object
  const imports: RouteNode['imports'] = {};

  // Use the original file system segments (including route groups)
  const segments = ownFile.segments;
  const params: string[] = [];

  // Process pattern segments to extract parameter names
  const patternSegments =
    pattern === '/' ? [] : pattern.split('/').filter(Boolean);
  for (const segment of patternSegments) {
    if (segment.startsWith(':')) {
      params.push(segment.slice(1));
    }
  }

  // Build imports for each file type (store as placeholder functions)
  for (const file of files) {
    switch (file.type) {
      case 'page':
        imports.page = () => Promise.resolve({}); // Placeholder - will be replaced in manifest
        break;
      case 'layout':
        imports.layout = () => Promise.resolve({}); // Placeholder - will be replaced in manifest
        break;
      case 'error':
        imports.error = () => Promise.resolve({}); // Placeholder - will be replaced in manifest
        break;
      case 'loading':
        imports.loading = () => Promise.resolve({}); // Placeholder - will be replaced in manifest
        break;
      case 'loader':
        imports.loader = () => Promise.resolve({}); // Placeholder - will be replaced in manifest
        break;
      case 'config':
        imports.config = () => Promise.resolve({}); // Placeholder - will be replaced in manifest
        break;
    }
  }

  // Check if this route uses groups
  const isGroup = files.some(f =>
    f.segments.some(s => s.startsWith('(') && s.endsWith(')'))
  );

  // Extract group name if present
  let groupName: string | undefined;
  if (isGroup) {
    for (const file of files) {
      for (const segment of file.segments) {
        if (segment.startsWith('(') && segment.endsWith(')')) {
          groupName = segment.slice(1, -1);
          break;
        }
      }
      if (groupName) break;
    }
  }

  // Determine route characteristics
  const isDynamic = params.length > 0;
  const isCatchAll = pattern.includes('*');
  const isStatic = !isDynamic && !isCatchAll;

  return {
    id: routeId,
    pattern,
    path: ownFile.path,
    segments,
    params,
    imports,
    children: [],
    metadata: {
      isStatic,
      isDynamic,
      isCatchAll,
      isGroup,
      groupName,
      hasLayout: !!imports.layout,
      hasError: !!imports.error,
      hasLoading: !!imports.loading,
      hasLoader: !!imports.loader,
    },
  };
}

/**
 * Attach every node below a layout to its nearest ancestor node, then drop
 * layout-only nodes left with nothing to wrap.
 */
function buildNestedRoutes(nodesByDir: Map<string, RouteNode>): RouteNode[] {
  const pageIds = new Set(
    [...nodesByDir.values()].filter(n => n.imports.page).map(n => n.id)
  );
  for (const [dir, node] of nodesByDir) {
    if (!node.imports.page && pageIds.has(node.id)) {
      node.id = `layout:${dir || 'root'}`;
    }
  }

  const roots: RouteNode[] = [];
  for (const [dir, node] of nodesByDir) {
    const parent = nearestLayoutAncestor(dir, nodesByDir)
      ? nearestAncestor(dir, nodesByDir)
      : null;
    (parent ? parent.children : roots).push(node);
  }
  return pruneAndSort(roots);
}

function nearestLayoutAncestor(
  dir: string,
  nodesByDir: Map<string, RouteNode>
): RouteNode | null {
  const parts = dir ? dir.split('/') : [];
  while (parts.length > 0) {
    parts.pop();
    const ancestor = nodesByDir.get(parts.join('/'));
    if (ancestor?.imports.layout) return ancestor;
  }
  return null;
}

/**
 * The node of the nearest ancestor directory. A page-only ancestor renders no
 * segment, but its error boundary covers the routes below it.
 */
function nearestAncestor(
  dir: string,
  nodesByDir: Map<string, RouteNode>
): RouteNode | null {
  const parts = dir ? dir.split('/') : [];
  while (parts.length > 0) {
    parts.pop();
    const ancestor = nodesByDir.get(parts.join('/'));
    if (ancestor) return ancestor;
  }
  return null;
}

function pruneAndSort(nodes: RouteNode[]): RouteNode[] {
  const kept: RouteNode[] = [];
  for (const node of nodes) {
    node.children = pruneAndSort(node.children);
    if (node.imports.page || node.children.length > 0) kept.push(node);
  }
  return kept.sort(
    (a, b) => a.pattern.localeCompare(b.pattern) || a.id.localeCompare(b.id)
  );
}

/**
 * Every node of a route tree, parents before their children.
 * @internal
 */
export function allRouteNodes(routes: RouteNode[]): RouteNode[] {
  return routes.flatMap(route => [route, ...allRouteNodes(route.children)]);
}

/**
 * Files the router never runs: guards (`config`) and loaders run for the
 * matched leaf route only, so beside a layout with no page they are dead.
 */
/** @codexApi {"parent":"pithy.vite-plugin-router.scanner","name":"routeWarnings","stability":"experimental","signature":"(routes: RouteNode[]) => string[]"} */
export function routeWarnings(routes: RouteNode[]): string[] {
  const warnings: string[] = [];
  for (const route of allRouteNodes(routes)) {
    if (route.imports.page) continue;
    const dead = (['loader', 'config'] as const).filter(
      type => route.imports[type]
    );
    if (dead.length > 0) {
      warnings.push(
        `${route.path}: ${dead.join(', ')} beside a layout with no page never run (guards and loaders run for the matched page route only)`
      );
    }
  }
  return warnings;
}

/**
 * Validate route tree for conflicts and issues
 */
/** @codexApi {"parent":"pithy.vite-plugin-router.scanner","name":"validateRoutes","stability":"stable","signature":"(routes: RouteNode[]) => string[]"} */
export function validateRoutes(routes: RouteNode[]): string[] {
  const errors: string[] = [];
  const patterns = new Set<string>();

  for (const route of allRouteNodes(routes)) {
    // A layout-only node shares its URL with the routes it wraps
    if (!route.imports.page) continue;

    // Check for duplicate patterns
    if (patterns.has(route.pattern)) {
      errors.push(`Duplicate route pattern: ${route.pattern}`);
    }
    patterns.add(route.pattern);

    // Validate dynamic segments
    if (route.pattern.includes('[') || route.pattern.includes(']')) {
      const segments = route.pattern.split('/');
      for (const segment of segments) {
        if (
          segment.includes('[') &&
          !segment.match(/^\[[\w.]+\]$/) &&
          !segment.match(/^\[\.\.\.[\w.]+\]$/)
        ) {
          errors.push(
            `Invalid dynamic segment in ${route.pattern}: ${segment}`
          );
        }
      }
    }
  }

  return errors;
}
