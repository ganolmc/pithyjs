/** @codex
{
  "id": "pithy.vite-plugin-router.manifest",
  "title": "Route Manifest Generator",
  "category": "compiler",
  "description": "Generates typed TypeScript route manifests and CLI-formatted route tables from a route tree.",
  "since": "0.0.1",
  "stability": "stable",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "manifest.test.ts" },
    "integration": { "required": false, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import type { RouteNode } from '@pithyjs/router';
import { allRouteNodes } from './scanner';

/**
 * Helper function to get correct filename for route file types
 */
function filenameFor(type: string): string {
  return `${type}.ts`;
}

/**
 * Generate TypeScript code for the route manifest
 * Creates virtual:pithy/routes.gen module with typed RouteNode tree
 */
/** @codexApi {"parent":"pithy.vite-plugin-router.manifest","name":"generateManifest","stability":"stable","signature":"(routes: RouteNode[]) => string"} */
export function generateManifest(routes: RouteNode[]): string {
  const importMap = buildImportMap(routes);
  const imports = [...importMap]
    .map(([fullPath, name]) => `const ${name} = () => import("${fullPath}");`)
    .join('\n');

  const routeTree = generateRouteList(routes, importMap, '  ');

  const manifest = `// Auto-generated route manifest - do not edit manually
// Generated at: ${new Date().toISOString()}

${imports || '// No imports needed'}

/** @typedef {import("../../router/src/types").RouteNode} RouteNode */
/** @type {Array<RouteNode>} */
export const routes = ${routeTree};

// For TS consumers that import types:
export {};
`;

  return manifest;
}

/**
 * Module path of one of a route's files, relative to the virtual module
 * (route groups and bracketed segments are kept: they are directory names).
 */
function importPathFor(route: RouteNode, type: string): string {
  const fileSegments = route.segments.map((segment: string) => {
    if (segment.startsWith(':')) {
      return `[${segment.slice(1)}]`; // :id -> [id]
    }
    if (segment === '*') {
      return '[...slug]'; // * -> [...slug]
    }
    return segment;
  });
  const dir = ['/src/routes', ...fileSegments].join('/');
  return `${dir}/${filenameFor(type)}`;
}

/** One import name per route file, in tree order. */
function buildImportMap(routes: RouteNode[]): Map<string, string> {
  const importMap = new Map<string, string>();
  for (const route of allRouteNodes(routes)) {
    for (const type of Object.keys(route.imports)) {
      const fullPath = importPathFor(route, type);
      if (!importMap.has(fullPath)) {
        importMap.set(fullPath, `route_${importMap.size}_${type}`);
      }
    }
  }
  return importMap;
}

function generateRouteList(
  routes: RouteNode[],
  importMap: Map<string, string>,
  indent: string
): string {
  if (routes.length === 0) return '[]';
  const routeObjects = routes.map(
    route => `${indent}${generateRouteObject(route, importMap, indent)}`
  );
  return `[\n${routeObjects.join(',\n')}\n${indent.slice(2)}]`;
}

/**
 * Generate a single route object
 */
function generateRouteObject(
  route: RouteNode,
  importMap: Map<string, string>,
  indent: string
): string {
  const imports = generateRouteImports(route, importMap);
  const metadata = route.metadata
    ? JSON.stringify(route.metadata, null, 2)
    : '{}';
  const children = generateRouteList(
    route.children ?? [],
    importMap,
    `${indent}    `
  );

  return `{
    id: ${JSON.stringify(route.id)},
    pattern: ${JSON.stringify(route.pattern)},
    path: ${JSON.stringify(route.path)},
    segments: ${JSON.stringify(route.segments)},
    params: ${JSON.stringify(route.params)},
    imports: ${imports},
    children: ${children},
    metadata: ${metadata}
  }`;
}

/**
 * Generate imports object for a route
 */
function generateRouteImports(
  route: RouteNode,
  importMap: Map<string, string>
): string {
  const importEntries = Object.keys(route.imports).map(type => {
    const fullPath = importPathFor(route, type);
    const importName = importMap.get(fullPath);
    return importName
      ? `${type}: ${importName}`
      : `${type}: () => import("${fullPath}")`;
  });

  return `{\n    ${importEntries.join(',\n    ')}\n  }`;
}

/**
 * Generate CLI command output for route tree inspection
 */
/** @codexApi {"parent":"pithy.vite-plugin-router.manifest","name":"generateCliOutput","stability":"stable","signature":"(routes: RouteNode[]) => string"} */
export function generateCliOutput(routes: RouteNode[]): string {
  const lines: string[] = [];
  lines.push('📁 Route Tree:');
  lines.push('');

  for (const route of allRouteNodes(routes)) {
    lines.push(`🔗 ${route.pattern}${route.imports.page ? '' : ' (layout)'}`);
    lines.push(`   ID: ${route.id}`);
    lines.push(`   Files: ${Object.keys(route.imports).join(', ')}`);

    if (route.metadata?.isGroup) {
      lines.push('   🏷️  Uses route groups');
    }

    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Validate generated manifest for common issues
 */
/** @codexApi {"parent":"pithy.vite-plugin-router.manifest","name":"validateManifest","stability":"stable","signature":"(routes: RouteNode[]) => string[]"} */
export function validateManifest(routes: RouteNode[]): string[] {
  const errors: string[] = [];
  const patterns = new Set<string>();
  const ids = new Set<string>();

  for (const route of allRouteNodes(routes)) {
    // Check for duplicate IDs
    if (ids.has(route.id)) {
      errors.push(`Duplicate route ID: ${route.id}`);
    }
    ids.add(route.id);

    // A layout-only node shares its URL with the routes it wraps
    if (route.imports.layout && !route.imports.page && route.children.length) {
      continue;
    }

    // Check for duplicate patterns
    if (patterns.has(route.pattern)) {
      errors.push(`Duplicate route pattern: ${route.pattern}`);
    }
    patterns.add(route.pattern);

    // Validate required page import
    if (!route.imports.page) {
      errors.push(`Route ${route.pattern} missing required page component`);
    }

    // Validate file paths exist (basic check)
    if (!route.path) {
      errors.push(`Route ${route.pattern} missing file path`);
    }
  }

  return errors;
}
