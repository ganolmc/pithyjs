/**
 * Nested layouts in the file-based route tree: a directory's layout.ts becomes
 * the parent of every route below it, in the scanned tree and in the emitted
 * manifest alike.
 */

import { describe, it, expect } from 'vitest';
import { buildSegmentChain, type RouteNode } from '@pithyjs/router';
import { resolveSegmentErrorImport } from '@pithyjs/router/router/features/errors/error-resolution';
import {
  buildRouteTree,
  parseRouteFile,
  routeWarnings,
  validateRoutes,
} from '../src/routerPlugin/scanner';
import {
  generateManifest,
  validateManifest,
} from '../src/routerPlugin/manifest';

function tree(files: string[]): RouteNode[] {
  return buildRouteTree(
    files.map(file => parseRouteFile(file, '/routes')!).filter(Boolean)
  );
}

function flatten(nodes: RouteNode[]): RouteNode[] {
  return nodes.flatMap(node => [node, ...flatten(node.children)]);
}

function shape(nodes: RouteNode[]): unknown[] {
  return nodes.map(node => ({
    id: node.id,
    pattern: node.pattern,
    files: Object.keys(node.imports).sort(),
    children: shape(node.children),
  }));
}

/** Evaluate an emitted manifest without resolving its lazy imports. */
function evaluateManifest(source: string): RouteNode[] {
  const body = source
    .replace('export const routes =', 'return')
    .replace('export {};', '');
  // eslint-disable-next-line no-new-func -- generated source; its lazy imports never run
  return new Function(body)() as RouteNode[];
}

const DASHBOARD = [
  'page.ts',
  'login/page.ts',
  'app/layout.ts',
  'app/page.ts',
  'app/graph/page.ts',
  'app/atoms/page.ts',
  'app/atoms/[id]/page.ts',
  'app/atoms/[id]/layout.ts',
  'app/atoms/[id]/edit/page.ts',
  '(marketing)/layout.ts',
  '(marketing)/pricing/page.ts',
  'docs/layout.ts',
  'docs/guide/page.ts',
];

describe('buildRouteTree nesting', () => {
  it('nests every route below a layout under its nearest ancestor route', () => {
    expect(shape(tree(DASHBOARD))).toEqual([
      {
        id: '(marketing)',
        pattern: '/',
        files: ['layout'],
        children: [
          { id: 'pricing', pattern: '/pricing', files: ['page'], children: [] },
        ],
      },
      { id: 'root', pattern: '/', files: ['page'], children: [] },
      {
        id: 'app',
        pattern: '/app',
        files: ['layout', 'page'],
        children: [
          {
            id: 'app.atoms',
            pattern: '/app/atoms',
            files: ['page'],
            children: [
              {
                id: 'app.atoms.:id',
                pattern: '/app/atoms/:id',
                files: ['layout', 'page'],
                children: [
                  {
                    id: 'app.atoms.:id.edit',
                    pattern: '/app/atoms/:id/edit',
                    files: ['page'],
                    children: [],
                  },
                ],
              },
            ],
          },
          {
            id: 'app.graph',
            pattern: '/app/graph',
            files: ['page'],
            children: [],
          },
        ],
      },
      {
        id: 'docs',
        pattern: '/docs',
        files: ['layout'],
        children: [
          {
            id: 'docs.guide',
            pattern: '/docs/guide',
            files: ['page'],
            children: [],
          },
        ],
      },
      { id: 'login', pattern: '/login', files: ['page'], children: [] },
    ]);
  });

  it('leaves the navigable patterns exactly as a flat scan produced them', () => {
    const navigable = flatten(tree(DASHBOARD))
      .filter(node => node.imports.page)
      .map(node => node.pattern)
      .sort();
    expect(navigable).toEqual([
      '/',
      '/app',
      '/app/atoms',
      '/app/atoms/:id',
      '/app/atoms/:id/edit',
      '/app/graph',
      '/docs/guide',
      '/login',
      '/pricing',
    ]);
  });

  it('keeps a page-only ancestor in the lineage its error boundary covers', () => {
    const routes = tree([
      'app/layout.ts',
      'app/page.ts',
      'app/error.ts',
      'app/middle/page.ts',
      'app/middle/error.ts',
      'app/middle/leaf/page.ts',
    ]);
    const chain = buildSegmentChain(routes, '/app/middle/leaf', {});
    expect(chain.map(s => `${s.node.id}:${s.kind}`)).toEqual([
      'app:layout',
      'app.middle.leaf:page',
    ]);
    const page = chain[1]!;
    expect(page.routeAncestors?.map(n => n.id)).toEqual(['app', 'app.middle']);
    expect(resolveSegmentErrorImport(page)).toBe(
      routes[0]!.children[0]!.imports.error
    );
  });

  it('keeps the tree flat and unchanged when no route has a layout', () => {
    const files = ['page.ts', 'about/page.ts', 'users/[id]/page.ts'];
    expect(shape(tree(files))).toEqual([
      { id: 'root', pattern: '/', files: ['page'], children: [] },
      { id: 'about', pattern: '/about', files: ['page'], children: [] },
      { id: 'users.:id', pattern: '/users/:id', files: ['page'], children: [] },
    ]);
  });

  it('wraps every route in a root layout', () => {
    const roots = tree(['layout.ts', 'page.ts', 'about/page.ts']);
    expect(shape(roots)).toEqual([
      {
        id: 'root',
        pattern: '/',
        files: ['layout', 'page'],
        children: [
          { id: 'about', pattern: '/about', files: ['page'], children: [] },
        ],
      },
    ]);
  });

  it('gives a layout-only directory the files of its own directory', () => {
    const [docs] = tree(['docs/layout.ts', 'docs/error.ts', 'docs/a/page.ts']);
    expect(docs!.path).toBe('docs/layout.ts');
    expect(docs!.segments).toEqual(['docs']);
    expect(docs!.metadata).toMatchObject({ hasLayout: true, hasError: true });
  });

  it('keeps a layout-only group and a root layout apart', () => {
    const roots = tree([
      'layout.ts',
      'page.ts',
      '(app)/layout.ts',
      '(app)/settings/page.ts',
    ]);
    expect(shape(roots)).toEqual([
      {
        id: 'root',
        pattern: '/',
        files: ['layout', 'page'],
        children: [
          {
            id: '(app)',
            pattern: '/',
            files: ['layout'],
            children: [
              {
                id: 'settings',
                pattern: '/settings',
                files: ['page'],
                children: [],
              },
            ],
          },
        ],
      },
    ]);
  });

  it('drops a layout that wraps no page', () => {
    expect(tree(['about/layout.ts'])).toEqual([]);
    expect(tree(['a/layout.ts', 'a/b/layout.ts'])).toEqual([]);
  });

  it('validates nested routes too', () => {
    const nested = tree(['layout.ts', 'a/page.ts', '(g)/a/page.ts']);
    expect(validateRoutes(nested)).toContain('Duplicate route pattern: /a');
    expect(validateManifest(tree(DASHBOARD))).toEqual([]);
  });

  // Guards (config) and loaders run for the matched leaf route only.
  it('warns about a loader or config beside a layout with no page', () => {
    const warnings = routeWarnings(
      tree([
        'app/layout.ts',
        'app/loader.ts',
        'app/config.ts',
        'app/graph/page.ts',
        'docs/layout.ts',
        'docs/page.ts',
        'docs/loader.ts',
      ])
    );

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/app\/layout\.ts/);
    expect(warnings[0]).toMatch(/loader, config/);
    expect(warnings[0]).toMatch(/never run/);
  });

  it('has no warnings for the dashboard tree', () => {
    expect(routeWarnings(tree(DASHBOARD))).toEqual([]);
  });
});

describe('generateManifest nesting', () => {
  it('emits the nested tree with each node importing its own files', () => {
    const routes = evaluateManifest(generateManifest(tree(DASHBOARD)));

    expect(shape(routes)).toEqual(shape(tree(DASHBOARD)));
    const all = flatten(routes);
    const app = all.find(node => node.id === 'app')!;
    const marketing = all.find(node => node.id === '(marketing)')!;
    expect(String(app.imports.layout)).toContain('/src/routes/app/layout.ts');
    expect(String(marketing.imports.layout)).toContain(
      '/src/routes/(marketing)/layout.ts'
    );
    const edit = all.find(node => node.id === 'app.atoms.:id.edit')!;
    expect(String(edit.imports.page)).toContain(
      '/src/routes/app/atoms/[id]/edit/page.ts'
    );
  });

  it('emits one import per file', () => {
    const source = generateManifest(tree(DASHBOARD));
    const imports = source.match(/^const route_\d+_\w+ = /gm) ?? [];
    expect(imports).toHaveLength(DASHBOARD.length);
  });
});
