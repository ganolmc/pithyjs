/** @codex
{
  "id": "pithy.ssr.build.ssg",
  "title": "Static Site Generation Pipeline",
  "category": "runtime"
}
*/

/**
 * @pithyjs/ssr - Static Site Generation (SSG)
 *
 * Pre-renders routes to static HTML files at build time.
 * Uses renderToString + htmlShell to generate complete HTML documents.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import type { RouteNode } from '@pithyjs/router';
import type { Component } from '@pithyjs/core';
import type { SSGResult, ShellOptions } from '../shared/types.js';
import { renderToString } from '../server/render.js';
import { htmlShell } from '../server/html-shell.js';
import { pathToFilePath } from '../shared/shell-helpers.js';
import { entryCollisionKey } from '../shared/entry-path.js';
import { NOT_FOUND_OUTPUT } from './not-found.js';

// =============================================================================
// Types
// =============================================================================

/**
 * Options for static site generation
 */
export interface GenerateStaticSiteOptions {
  /** Output directory for generated HTML files */
  outDir: string;
  /** Root component to render */
  App: Component;
  /** Explicit paths to pre-render (takes priority over auto-detection) */
  paths?: string[];
  /** Route tree for auto-detecting static paths (used when paths not provided) */
  routes?: RouteNode[];
  /** Base URL to prepend to asset paths (e.g., '/my-app') */
  base?: string;
  /** Script URLs to include in generated HTML */
  scripts?: string[];
  /** Stylesheet URLs to include in generated HTML */
  styles?: string[];
  /** Callback for each successfully rendered page */
  onPage?: (path: string, html: string) => void;
  /** Callback on render error */
  onError?: (path: string, error: Error) => void;
}

// =============================================================================
// Path Collection
// =============================================================================

/** @codexApi {"parent":"pithy.ssr.build.ssg","name":"collectStaticPaths","stability":"internal","signature":"(routes: RouteNode[]) => Promise<string[]>"} */
/**
 * Collect paths from static routes for pre-rendering.
 *
 * Walks the route tree and collects paths for routes that:
 * - Are not dynamic (no :param segments)
 * - Are not catch-all (no * or [...] segments)
 * - Have a page import
 * - Do not have prerender=false in their config
 *
 * @param routes - Route node tree
 * @returns Array of static paths to pre-render
 */
export async function collectStaticPaths(
  routes: RouteNode[]
): Promise<string[]> {
  const paths: string[] = [];
  const seen = new Set<string>();

  async function walk(nodes: RouteNode[]): Promise<void> {
    for (const node of nodes) {
      // Only collect routes that have a page component
      if (node.imports.page) {
        // Check if route should be pre-rendered
        const shouldPrerender = await shouldPrerenderRoute(node);

        if (shouldPrerender && !seen.has(node.pattern)) {
          seen.add(node.pattern);
          paths.push(node.pattern);
        }
      }

      // Recurse into children
      if (node.children.length > 0) {
        await walk(node.children);
      }
    }
  }

  await walk(routes);
  return paths;
}

/**
 * Determine if a route should be pre-rendered
 *
 * Rules:
 * - Static routes (no dynamic params, no catch-all): yes by default
 * - Dynamic / catch-all routes: no (never auto-collected here)
 * - Config with prerender=false: no (override for static)
 * - Config with prerender=true: yes for static routes; for dynamic / catch-all routes
 *   it only signals intent and still requires explicit paths elsewhere
 *
 * **The catch-all exclusion is deliberate and stays.** The site-wide `404.html`
 * (see {@link findRootCatchAllRoute}) is emitted by a *separate* step, not by
 * widening this predicate. Letting a catch-all through here would also emit it
 * at its own literal pattern path — the `/*` route would land in a directory
 * literally named `*`, which no host will ever request.
 */
async function shouldPrerenderRoute(node: RouteNode): Promise<boolean> {
  const isStatic =
    node.metadata.isStatic &&
    !node.metadata.isDynamic &&
    !node.metadata.isCatchAll;

  // Check config for explicit prerender setting
  if (node.imports.config) {
    try {
      const config = await node.imports.config();
      if (typeof config.prerender === 'boolean') {
        // For dynamic routes, prerender=true only signals intent
        // The route still needs explicit paths (can't auto-generate param values)
        if (!isStatic && config.prerender) {
          return false; // Dynamic routes can't be auto-collected
        }
        return config.prerender;
      }
    } catch {
      // Config import failed, use default behavior
    }
  }

  return isStatic;
}

// =============================================================================
// Not-found (404) discovery
// =============================================================================

/**
 * The only route pattern that can back a site-wide not-found document.
 *
 * The route scanner turns a `src/routes/[...slug]/` folder into the single
 * wildcard segment `*`, so a ROOT catch-all's pattern is `/*` — never
 * `/[...slug]`. Local to this module: `buildSSG()` finds its catch-all through
 * `findRootCatchAllRoute()` below rather than by matching the pattern itself.
 */
const ROOT_CATCH_ALL_PATTERN = '/*';

/** @codexApi {"parent":"pithy.ssr.build.ssg","name":"findRootCatchAllRoute","stability":"internal","signature":"(routes: RouteNode[]) => RouteNode | undefined"} */
/**
 * Find the top-level catch-all route that backs the site-wide `404.html`.
 *
 * Netlify, Vercel, GitHub Pages and Cloudflare Pages serve a root `404.html`
 * for an unmatched path with no per-host configuration; S3 needs
 * `ErrorDocument: 404.html` on its static-website endpoint. So rendering
 * the app's own catch-all into that file is the one framework-side answer that
 * works everywhere. Emission is automatic when a top-level catch-all exists —
 * there is no config key to set.
 *
 * Semantics, all deliberate:
 *
 * - **Only a TOP-LEVEL catch-all qualifies.** A nested one (`/admin/*`) answers
 *   only for URLs beneath its own prefix, so it cannot stand in as the
 *   site-wide not-found document and is ignored.
 * - **No catch-all at all is a complete no-op.** The caller writes no file and
 *   reports no failure; a site without a not-found page is a valid site.
 * - **More than one top-level catch-all** cannot arise from the file scanner,
 *   but this takes an arbitrary array. The FIRST match in depth-first traversal
 *   order wins, deterministically. It does not throw — an ambiguous route tree
 *   is not a reason to fail an otherwise complete export.
 *
 * Children ARE walked, and that is load-bearing rather than defensive: an app
 * with a root `+layout` nests its catch-all under that layout node, and because
 * patterns are absolute the child's pattern is still `/*`. The pattern check is
 * what confines the result to the site-wide catch-all — a nested `/admin/*`
 * fails it at any depth — so recursion cannot promote a nested catch-all.
 *
 * @param routes - Route node tree.
 * @returns The top-level catch-all node, or `undefined` if the app has none.
 */
export function findRootCatchAllRoute(
  routes: RouteNode[]
): RouteNode | undefined {
  for (const node of routes) {
    const pattern = node.pattern.replace(/\/+$/, '') || '/';
    if (node.metadata.isCatchAll && pattern === ROOT_CATCH_ALL_PATTERN) {
      return node;
    }

    if (node.children.length > 0) {
      const nested = findRootCatchAllRoute(node.children);
      if (nested) return nested;
    }
  }

  return undefined;
}

// Re-export for backward compatibility (canonical in shell-helpers)
export { pathToFilePath } from '../shared/shell-helpers.js';

/**
 * Normalize a URL path for deduplication.
 * Collapses slashes, ensures leading /, strips trailing /, removes query/hash.
 */
function normalizePath(urlPath: string): string {
  const cleanPath = urlPath.split(/[?#]/)[0];
  const collapsed = cleanPath.replace(/\/+/g, '/').replace(/\/$/, '');
  return collapsed || '/';
}

// =============================================================================
// Main SSG Function
// =============================================================================

/** @codexApi {"parent":"pithy.ssr.build.ssg","name":"generateStaticSite","stability":"experimental","signature":"(options: GenerateStaticSiteOptions) => Promise<SSGResult>"} */
/**
 * Generate a static site by pre-rendering routes to HTML files.
 *
 * This function:
 * 1. Collects paths to render (from explicit list or auto-detected from routes)
 * 2. Renders each path using renderToString
 * 3. Wraps in htmlShell for complete HTML documents
 * 4. Writes files to the output directory
 *
 * @param options - SSG options
 * @returns Build result with rendered/failed paths and timing
 *
 * @example Basic usage with explicit paths
 * ```ts
 * const result = await generateStaticSite({
 *   outDir: './dist',
 *   App: MyApp,
 *   paths: ['/', '/about', '/blog/post-1'],
 *   scripts: ['/entry-client.js'],
 * });
 *
 * console.log(`Rendered ${result.rendered.length} pages`);
 * ```
 *
 * @example Auto-detect from route tree
 * ```ts
 * const result = await generateStaticSite({
 *   outDir: './dist',
 *   App: MyApp,
 *   routes: myRouteTree,
 * });
 * ```
 */
export async function generateStaticSite(
  options: GenerateStaticSiteOptions
): Promise<SSGResult> {
  const {
    outDir,
    App,
    paths: explicitPaths,
    routes,
    base,
    scripts,
    styles,
    onPage,
    onError,
  } = options;

  const startTime = performance.now();
  const rendered: string[] = [];
  const failed: Array<{ path: string; error: Error }> = [];
  const entryOwners = new Map<string, { path: string; entry: string }>();

  // 1. Collect paths to render
  let pathsToRender: string[];

  if (explicitPaths && explicitPaths.length > 0) {
    // Normalize and deduplicate: collapse slashes, ensure leading /, strip trailing /
    // so '/about' and '/about/' map to a single render
    const normalized = explicitPaths.map(normalizePath);
    pathsToRender = [...new Set(normalized)];
  } else if (routes) {
    // Auto-detect from route tree
    pathsToRender = await collectStaticPaths(routes);
  } else {
    // No paths and no routes - nothing to render
    pathsToRender = [];
  }

  // The route tree is the only thing that knows about a catch-all, so this is
  // driven by `routes` even when `paths` overrode the page list: the two are
  // separate concerns, and `paths` selects *pages*, not the fallback document.
  const notFoundRoute = routes ? findRootCatchAllRoute(routes) : undefined;

  if (pathsToRender.length === 0 && !notFoundRoute) {
    return {
      rendered,
      notFound: null,
      failed,
      totalTime: performance.now() - startTime,
    };
  }

  // 2. Ensure output directory exists
  fs.mkdirSync(outDir, { recursive: true });

  // 3. Prepare script/style paths with base URL
  const resolvedScripts = scripts?.map(s => prependBase(s, base)) ?? [];
  const resolvedStyles = styles?.map(s => prependBase(s, base)) ?? [];

  // 4. Render pages sequentially
  // Concurrent rendering requires isolated DOM environments per render.
  // Each renderToString() call sets up/tears down shared happy-dom globals,
  // so concurrent calls within the same thread would conflict.
  // Use SSRWorkerPool for concurrent SSR with isolated DOM per worker.
  const notFound: { entry: string | null } = { entry: null };
  const ctx: RenderPageContext = {
    outDir,
    App,
    scripts: resolvedScripts,
    styles: resolvedStyles,
    rendered,
    notFound,
    failed,
    entryOwners,
    onPage,
    onError,
  };

  for (const pagePath of pathsToRender) {
    await renderPage(pagePath, ctx);
  }

  // 5. Emit the site-wide not-found document, if the app has a top-level
  // catch-all. Written at the OUTPUT ROOT (`404.html`, not `404/index.html`),
  // because that is the filename every static host looks for.
  //
  // This engine and `buildSSG()` reach that document by different routes, and
  // the difference is visible to an app that defines BOTH a catch-all and a
  // literal `/404` page. `buildSSG()` renders the catch-all node it found;
  // here there is no node to render — the API takes an `App`, so the only
  // lever is the URL, and the app's own router resolves `/404` to the literal
  // page when one exists. Neither is wrong: both emit a full document with the
  // app's chrome, and an app with a literal `/404` has said what it wants that
  // URL to show. Worth knowing when comparing output between the two, and
  // worth collapsing when they are finally unified.
  //
  // The absolute-vs-relative link question that `buildSSG()` has to answer for
  // this document does not arise here: this engine never relativises links.
  if (notFoundRoute) {
    await renderPage(NOT_FOUND_OUTPUT.renderPath, ctx, NOT_FOUND_OUTPUT.entry);
  }

  return {
    rendered,
    notFound: notFound.entry,
    failed,
    totalTime: performance.now() - startTime,
  };
}

// =============================================================================
// Rendering Helpers
// =============================================================================

interface RenderPageContext {
  outDir: string;
  App: Component;
  scripts: string[];
  styles: string[];
  rendered: string[];
  /** Set to the entry when the not-found document is written. */
  notFound: { entry: string | null };
  failed: Array<{ path: string; error: Error }>;
  /** Collision key → the path that claimed it, so two routes cannot overwrite. */
  entryOwners: Map<string, { path: string; entry: string }>;
  onPage?: (path: string, html: string) => void;
  onError?: (path: string, error: Error) => void;
}

/**
 * Record one emitted document.
 *
 * The not-found document is reported separately from `rendered`: it has no
 * route path, so listing it as `/404` invents a route, and an app that really
 * does define `/404` would appear twice with no way to tell which entry was
 * which.
 */
function recordRendered(
  ctx: RenderPageContext,
  pagePath: string,
  outFile: string | undefined
): void {
  if (outFile === NOT_FOUND_OUTPUT.entry) {
    ctx.notFound.entry = outFile;
    return;
  }

  ctx.rendered.push(pagePath);
}

/**
 * Render a single page and write to disk.
 *
 * @param pagePath - URL to render at.
 * @param ctx - Shared render/write state.
 * @param outFile - Output path relative to `outDir`, overriding the usual
 *   `pathToFilePath(pagePath)` mapping. Used for the root `404.html`, which
 *   must NOT be nested as `404/index.html`.
 */
async function renderPage(
  pagePath: string,
  ctx: RenderPageContext,
  outFile?: string
): Promise<void> {
  try {
    // Reject paths containing traversal segments early — before rendering
    // (pathToFilePath strips ".." silently for defense-in-depth, but we
    // still want to report the attempt as an explicit error)
    const segments = pagePath.replace(/^\//, '').split('/');
    if (segments.some(s => s === '..' || s === '.')) {
      throw new Error(
        `Path traversal detected: "${pagePath}" contains ".." or "." segments`
      );
    }

    // Render component to HTML
    const result = await renderToString({
      url: pagePath,
      App: ctx.App,
    });

    // Handle redirects - skip writing, record as rendered
    if (result.redirectTo) {
      // An ordinary page still counts as rendered here; the not-found document
      // must NOT, because `notFound` names the entry a file was WRITTEN to and
      // a redirect writes none. Reporting it left callers with `notFound:
      // '404.html'` and no such file on disk.
      if (outFile !== NOT_FOUND_OUTPUT.entry) ctx.rendered.push(pagePath);
      ctx.onPage?.(pagePath, '');
      return;
    }

    // Generate complete HTML document
    const shellOptions: ShellOptions = {
      html: result.html,
      head: result.head,
      state: result.state,
      scripts: ctx.scripts,
      styles: ctx.styles,
    };

    const fullHtml = htmlShell(shellOptions);

    // Write to file
    const relPath = outFile ?? pathToFilePath(pagePath);

    // `/About` and `/about` are two names on ext4 and one file on APFS and
    // NTFS — writing both silently ships whichever rendered last.
    const collisionKey = entryCollisionKey(relPath);
    const owner = ctx.entryOwners.get(collisionKey);
    if (owner !== undefined) {
      const detail =
        owner.entry === relPath
          ? `both write to "${relPath}"`
          : `write to "${owner.entry}" and "${relPath}", which are one file on a filesystem that ignores case or Unicode normalization`;
      throw new Error(
        `Output collision: paths "${owner.path}" and "${pagePath}" ${detail}`
      );
    }
    ctx.entryOwners.set(collisionKey, { path: pagePath, entry: relPath });

    const filePath = path.resolve(ctx.outDir, relPath);
    const resolvedOutDir = path.resolve(ctx.outDir);

    // Prevent path traversal - ensure output stays within outDir
    const relative = path.relative(resolvedOutDir, filePath);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error(
        `Path traversal detected: "${pagePath}" resolves outside output directory`
      );
    }

    const fileDir = path.dirname(filePath);

    // Ensure directory exists
    fs.mkdirSync(fileDir, { recursive: true });
    fs.writeFileSync(filePath, fullHtml, 'utf-8');

    recordRendered(ctx, pagePath, outFile);
    ctx.onPage?.(pagePath, fullHtml);
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    ctx.failed.push({ path: pagePath, error });
    ctx.onError?.(pagePath, error);
  }
}

/**
 * Prepend base URL to a path
 */
function prependBase(assetPath: string, base?: string): string {
  if (!base) return assetPath;

  // Skip absolute URLs, protocol-relative URLs, and data URIs
  if (/^(?:https?:\/\/|\/\/|data:)/i.test(assetPath)) return assetPath;

  // Normalize base: remove trailing slash
  const normalizedBase = base.replace(/\/$/, '');

  // If asset already starts with base, don't double-prepend
  // Check segment boundary to avoid false positives (e.g., base="/my" matching "/my-app")
  if (
    assetPath === normalizedBase ||
    assetPath.startsWith(normalizedBase + '/')
  )
    return assetPath;

  // If asset starts with /, replace with base
  if (assetPath.startsWith('/')) {
    return normalizedBase + assetPath;
  }

  return normalizedBase + '/' + assetPath;
}
