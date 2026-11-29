/** @codex
{
  "id": "pithy.ssr.build.vite-ssg",
  "title": "Vite-integrated SSG Build Orchestrator",
  "category": "feature",
  "risk": "critical"
}
*/

/**
 * Vite-integrated SSG Build Orchestrator
 *
 * Provides `buildSSG()` — a single function that apps call to produce
 * a fully portable static site with optional client-side hydration.
 *
 * The framework handles everything internally:
 * - Loads pithy.config.ts for app configuration
 * - Auto-discovers routes from the virtual route manifest
 * - Renders the App shell and injects page content
 * - Collects CSS from the Vite module graph, and in static mode purges the
 *   rules no rendered page uses (see `css-purge.ts`)
 * - Registers the app's icon sprite and inlines the symbols each page uses
 *   (both modes — a prerendered document must stand on its own before any
 *   client JS runs)
 * - Builds the client JS bundle for hydration mode
 *
 * Apps need zero entry files — just `pithy.config.ts` at the root.
 *
 * Usage:
 *   pithy-ssg              — static HTML only (no JS)
 *   pithy-ssg --hydrate    — static HTML + client JS
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  inlineSpriteIntoHtml,
  type SpriteBundle,
} from '@pithyjs/shared/sprite';
import type { InlineConfig } from 'vite';
import type { RouteNode } from '@pithyjs/router';
import type { HeadState, ShellOptions } from '../shared/types.js';
import { collectCss } from './collect-css.js';
import { purgeCssForPages } from './css-purge.js';
import {
  purgeDeadCustomProps,
  collectHtmlSources,
  asSafelistArray,
} from './css-live-props.js';
import { makeLinksRelative } from './relative-links.js';
import { NOT_FOUND_OUTPUT, hasRenderedText } from './not-found.js';
import { loadSpriteForSsg, clearSpriteForSsg } from './sprite-ssg.js';
import { readShellHead, resolvePageHead } from './shell-head.js';
import {
  injectIntoOutlet,
  pathToFilePath,
  wrapInLayouts,
} from '../shared/shell-helpers.js';
import { entryCollisionKey } from '../shared/entry-path.js';

// =============================================================================
// Types
// =============================================================================

interface SSGBuildResult {
  /**
   * Successfully rendered ROUTE paths. Excludes the not-found document, which
   * has no route path of its own — see {@link SSGBuildResult.notFound}.
   */
  rendered: string[];
  /**
   * Entry the site-wide not-found document was written to (`404.html`), or
   * `null` when none was emitted — no top-level catch-all, a catch-all that
   * rendered no content, or a hand-authored `public/404.html` that won.
   */
  notFound: string | null;
  /** Entries written for `ssg.shells`, e.g. `app/index.html`. */
  shells: string[];
  failed: Array<{ path: string; error: Error }>;
  /**
   * Failures that belong to the export as a whole rather than to one route.
   *
   * Separate from {@link SSGBuildResult.failed} because the two deserve
   * different answers: a failed route costs one page and `--allow-partial` can
   * waive it, whereas a failed design-system stylesheet unstyles every page
   * that was written and nothing can. Both are reported; only the first is
   * waivable.
   *
   * Recorded here rather than thrown so the pages still get written —
   * `collectCss()` runs before the first file is written, so a throw would turn
   * a CSS problem into an empty output directory.
   */
  buildFailures: Array<{ stage: string; error: Error }>;
  totalTime: number;
}

export interface BuildSSGOptions {
  /** App root directory (default: process.cwd()) */
  root?: string;
  /** Output directory relative to root (default: 'out') */
  outDir?: string;
  /** Build client JS and enable hydration (default: false) */
  hydrate?: boolean;
  /** Path to pithy.config as Vite module ID (default: '/pithy.config') */
  configPath?: string;
  /** Path to client entry relative to root (default: 'src/main.ts') */
  entryClient?: string;
  /**
   * Convert absolute links to relative for portability (default: true).
   *
   * In static mode: all links (routes + assets) are rewritten to relative
   * paths, making the output fully file:// compatible.
   *
   * In hydrate mode: only asset URLs (.css, .js, etc.) are rewritten;
   * route links (/about, /dashboard) stay absolute so the client router
   * can match them. This means hydrate output requires a static file server
   * (e.g. `npx serve`) and is NOT file:// compatible.
   */
  relativeLinks?: boolean;
  /**
   * Document title for pages that set none.
   *
   * Overrides the `<title>` read from the app's HTML shell; a `head()` call in
   * a layout or page still wins over both.
   */
  title?: string;
}

/** What {@link buildClientBundle} found in the client build's Vite manifest. */
export interface ClientBuildResult {
  /** Relative path to client JS (e.g., 'assets/main-abc123.js') */
  script?: string;
  /** Relative paths to extracted CSS files */
  css?: string[];
  /** `base` as the client build resolved it (`/`, `/sub/`, a CDN URL, `./`). */
  base?: string;
  /** `publicDir` as the client build resolved it (`''` when disabled). */
  publicDir?: string;
  /** `build.copyPublicDir` as the client build resolved it. */
  copyPublicDir?: boolean;
}

/** Where a build's `public/` files came from, and whether they were copied. */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"PublicCopy","stability":"experimental","signature":"interface PublicCopy"} */
export interface PublicCopy {
  publicDir: string | false | undefined;
  copyPublicDir: boolean;
}

/**
 * The `public/` settings that produced the output. In hydrate mode the
 * production client build copied it, under its own config, which can differ
 * from the serve-mode config the prerender server resolved.
 *
 * @param hydrate - Whether a client build ran.
 * @param clientBuild - What it recorded.
 * @param serve - The prerender server's `publicDir` and `build.copyPublicDir`.
 */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"publicCopySource","stability":"experimental","signature":"(hydrate: boolean, clientBuild: ClientBuildResult, serve: PublicCopy) => PublicCopy"} */
export function publicCopySource(
  hydrate: boolean,
  clientBuild: ClientBuildResult,
  serve: PublicCopy
): PublicCopy {
  if (!hydrate) return serve;
  return {
    publicDir: clientBuild.publicDir || false,
    copyPublicDir: clientBuild.copyPublicDir ?? false,
  };
}

/** Whether `public/` supplied a file at `entry` in the output. */
function isAuthoredPublicFile(source: PublicCopy, entry: string): boolean {
  return (
    source.copyPublicDir &&
    typeof source.publicDir === 'string' &&
    fs.existsSync(path.join(source.publicDir, entry))
  );
}

// Re-export pathToFilePath for test access (canonical definition in shell-helpers)
export { pathToFilePath } from '../shared/shell-helpers.js';

// Canonical in `./not-found.js`, so `generateStaticSite()` and `buildSSG()`
// cannot drift apart. Re-exported here because this is the module the build
// entry point and the tests address.
export { NOT_FOUND_OUTPUT, hasRenderedText };

/** One route {@link buildSSG}'s render loop renders and writes. */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"RenderJob","stability":"experimental","signature":"interface RenderJob"} */
export interface RenderJob {
  /** URL to render the page at (a real route path, or the 404 job's synthetic {@link NOT_FOUND_OUTPUT.renderPath}). */
  routePath: string;
  /** Route matched for `routePath`, or absent if none was found. */
  routeNode: RouteNode | null | undefined;
  /** Output file relative to `outDir`. */
  entry: string;
  /**
   * Path `makeLinksRelative()` derives its `../` depth from, or `null` when the
   * document has no fixed depth and must keep ABSOLUTE URLs.
   *
   * A browser resolves relative URLs against the REQUEST url, not against where
   * the file sits in `outDir`. An ordinary page is served at exactly one URL, so
   * a relative base is correct for it. The 404 is served at EVERY unmatched URL,
   * at every depth, so no relative base can be — `assets/x.css` in a document
   * answered for `/docs/whatever` resolves to `/docs/assets/x.css` and 404s.
   */
  linkBase: string | null;
}

/**
 * Build the list of pages {@link buildSSG} renders and writes, in emission order.
 *
 * Extracted as a pure, side-effect-free seam because this is the exact wiring
 * BUG-015 got wrong three times before it shipped: the `linkBase` a job carries,
 * the `entry` filename it writes to, and whether a 404 job is appended at all
 * are three independent decisions that nothing but a real `pithy-ssg --hydrate`
 * run used to exercise. `findRouteByPattern` is injected rather than looked up
 * here so a fake tree can stand in for the real route module in a unit test —
 * no `ssrLoadModule`, no Vite server.
 *
 * The not-found job, when `notFoundRoute` is present, is always appended LAST.
 * Its `entry` lands at the output root rather than nested like every ordinary
 * page, so it must not shift collision-detection order for the paths ahead of
 * it. No `notFoundRoute` (the app has no top-level catch-all) is a complete
 * no-op — no job appended, nothing written, build still exits 0.
 *
 * @param staticPaths - Every literal path `collectStaticPaths()` found.
 * @param notFoundRoute - The app's top-level catch-all, or null/undefined if
 *   it has none. See {@link findRootCatchAllRoute} in `ssg.ts`.
 * @param findRouteByPattern - Resolves a route path to its `RouteNode`.
 */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"planRenderJobs","stability":"experimental","signature":"(staticPaths: string[], notFoundRoute: RouteNode | null | undefined, findRouteByPattern: (routePath: string) => RouteNode | null | undefined) => RenderJob[]"} */
export function planRenderJobs(
  staticPaths: string[],
  notFoundRoute: RouteNode | null | undefined,
  findRouteByPattern: (routePath: string) => RouteNode | null | undefined
): RenderJob[] {
  const renderJobs: RenderJob[] = staticPaths.map(routePath => ({
    routePath,
    routeNode: findRouteByPattern(routePath),
    entry: pathToFilePath(routePath),
    linkBase: routePath,
  }));

  if (notFoundRoute) {
    renderJobs.push({
      routePath: NOT_FOUND_OUTPUT.renderPath,
      routeNode: notFoundRoute,
      entry: NOT_FOUND_OUTPUT.entry,
      linkBase: NOT_FOUND_OUTPUT.linkBase,
    });
  }

  return renderJobs;
}

/** One SPA shell {@link buildSSG} writes: a document with no prerendered content. */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"ShellJob","stability":"experimental","signature":"interface ShellJob"} */
export interface ShellJob {
  /** URL path the shell is written for, normalised (`/app`). */
  path: string;
  /** Output file relative to `outDir` (`app/index.html`). */
  entry: string;
}

/** What {@link planShellJobs} made of `ssg.shells`. */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"ShellPlan","stability":"experimental","signature":"interface ShellPlan"} */
export interface ShellPlan {
  /** Shells to write, in config order, duplicates removed. */
  jobs: ShellJob[];
  /** Entries that cannot be written. The build reports them as build failures. */
  errors: string[];
  /** Non-fatal notes, e.g. shells configured for a static (no-JS) build. */
  warnings: string[];
}

/**
 * Plan the SPA shells listed in `pithy.config` `ssg.shells`.
 *
 * Each path must be a literal URL path: no parameter, wildcard, query, hash,
 * percent-escape, dot or empty segment, and no segment ending in `.` or a
 * space (Win32 trims those from file names). One trailing slash is dropped. A shell is only useful with a client bundle, so static
 * mode plans none and warns instead.
 *
 * @param shells - The raw `ssg.shells` value; not trusted to be well-typed.
 * @param hydrate - Whether the build emits a client bundle.
 * @returns The jobs to write plus any errors and warnings.
 */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"planShellJobs","stability":"experimental","signature":"(shells: unknown, hydrate: boolean) => ShellPlan"} */
export function planShellJobs(shells: unknown, hydrate: boolean): ShellPlan {
  const plan: ShellPlan = { jobs: [], errors: [], warnings: [] };
  if (shells === undefined) return plan;
  if (!Array.isArray(shells)) {
    plan.errors.push(
      `ssg.shells must be an array of URL paths; got ${describe(shells)}.`
    );
    return plan;
  }

  const seen = new Map<string, string>();
  for (const raw of shells) {
    // Strip ONE trailing slash, so `//` stays invalid rather than becoming `/`.
    const urlPath =
      typeof raw === 'string' && raw.length > 1 ? raw.replace(/\/$/, '') : raw;
    const segments =
      typeof urlPath === 'string' ? urlPath.split('/').slice(1) : [];
    const valid =
      typeof urlPath === 'string' &&
      urlPath.startsWith('/') &&
      !/[?#:*%\\]/.test(urlPath) &&
      (raw === '/' || segments.every(s => s !== '' && !/[. ]$/.test(s)));
    if (!valid) {
      plan.errors.push(
        `ssg.shells entry ${JSON.stringify(raw)} is not a literal URL path ` +
          `such as "/app".`
      );
      continue;
    }
    // `/app` and `/App` are one file on a case-insensitive filesystem.
    const key = entryCollisionKey(pathToFilePath(urlPath));
    const twin = seen.get(key);
    if (twin === urlPath) continue;
    if (twin !== undefined) {
      plan.errors.push(
        `ssg.shells entries "${twin}" and "${urlPath}" write the same file.`
      );
      continue;
    }
    seen.set(key, urlPath);
    plan.jobs.push({ path: urlPath, entry: pathToFilePath(urlPath) });
  }

  if (!hydrate && plan.jobs.length > 0) {
    plan.warnings.push(
      `ssg.shells (${plan.jobs.map(j => j.path).join(', ')}) ignored: a shell ` +
        `is empty until JavaScript runs, so it is written only with --hydrate.`
    );
    plan.jobs = [];
  }
  return plan;
}

/** Inputs to {@link renderShellDocument}. */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"ShellDocumentOptions","stability":"experimental","signature":"interface ShellDocumentOptions"} */
export interface ShellDocumentOptions {
  /** Head from the app's HTML shell file. */
  head: HeadState;
  /** Root-absolute client script URLs (`/assets/…`). */
  scripts: string[];
  /** Root-absolute client stylesheet URLs, linked in `<head>`. */
  styles: string[];
  /** The production build's `base` (default `/`): every URL is moved under it. */
  base?: string;
  /** The `base` the head was read with (default `/`), which its root-absolute URLs carry. */
  headBase?: string;
  /** App container id (default `app`). */
  appId?: string;
  /** The app's icon sprite, or the empty bundle. */
  sprite: SpriteBundle;
}

/**
 * Render one SPA shell: head, every stylesheet, the module script, an empty
 * app root and no hydration state, so `bootstrap()` mounts fresh.
 *
 * Links stay absolute (`linkBase: null`, as for the 404): one shell answers
 * every URL under its path, at any depth. Relative `href`/`src` in the head's
 * links and scripts are resolved against `base`, as the root `index.html` they
 * came from would; with a `<base>` in the head they are left alone, with a
 * warning. The head gets `robots: noindex` unless it sets robots itself: a
 * shell has no content and answers arbitrary URLs.
 *
 * @param htmlShellFn - `htmlShell` from `@pithyjs/ssr/server`.
 * @param options - See {@link ShellDocumentOptions}.
 * @returns The document as it will be written.
 */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"renderShellDocument","stability":"experimental","signature":"(htmlShellFn: (options: ShellOptions) => string, options: ShellDocumentOptions) => FinalizePageResult"} */
export function renderShellDocument(
  htmlShellFn: (options: ShellOptions) => string,
  options: ShellDocumentOptions
): FinalizePageResult {
  // A shell answers at any depth, so its URLs cannot be depth-relative like a
  // page's; they carry the deployment prefix instead.
  const base = options.base || '/';
  const underBase = (u: string): string => base + u.replace(/^\//, '');
  const html = htmlShellFn({
    html: '',
    head: withRobotsNoindex(
      absolutiseHeadUrls(options.head, base, options.headBase || '/')
    ),
    state: undefined,
    scripts: options.scripts.map(underBase),
    styles: options.styles.map(underBase),
    appId: options.appId,
  });
  return finalizeForOutput(
    html,
    { linkBase: null },
    { relativeLinks: false, hydrate: true, sprite: options.sprite }
  );
}

/** A URL a browser would resolve against the request rather than the origin. */
function isRelativeUrl(url: string): boolean {
  return !/^(?:[a-z][a-z\d+.-]*:|\/|#)/i.test(url);
}

function resolveAgainstBase(url: string, base: string): string {
  // A CDN base (`https://cdn.example/`) keeps its origin; a path base does not.
  if (/^[a-z][a-z\d+.-]*:/i.test(base)) return new URL(url, base).href;
  const resolved = new URL(url, new URL(base, 'http://shell.invalid/'));
  return resolved.pathname + resolved.search + resolved.hash;
}

/** Resolve the head's relative link/script URLs against `base`. */
function absolutiseHeadUrls(
  head: HeadState,
  base: string,
  headBase: string
): HeadState {
  const relative = [
    ...head.link.map(l => l.href),
    ...head.script.flatMap(sc => (sc.src ? [sc.src] : [])),
  ].filter(u => u !== '' && isRelativeUrl(u));
  const keepRelative = relative.length > 0 && head.base !== undefined;
  if (keepRelative) {
    console.warn(
      `  WARN      SPA shell: the head sets <base>, so relative URLs ` +
        `(${relative.join(', ')}) are left as written and resolve against it.`
    );
  }
  // Root-absolute URLs already carry `headBase`; move them onto `base`.
  const fix = (u: string): string => {
    if (!u) return u;
    if (isRelativeUrl(u)) return keepRelative ? u : resolveAgainstBase(u, base);
    if (u.startsWith(headBase) && !u.startsWith('//'))
      return base + u.slice(headBase.length);
    return u;
  };
  return {
    ...head,
    link: head.link.map(l => ({ ...l, href: fix(l.href) })),
    script: head.script.map(sc => (sc.src ? { ...sc, src: fix(sc.src) } : sc)),
  };
}

function withRobotsNoindex(head: HeadState): HeadState {
  if (head.meta.some(m => m.name?.toLowerCase() === 'robots')) return head;
  return {
    ...head,
    meta: [...head.meta, { name: 'robots', content: 'noindex' }],
  };
}

/** What {@link excludeShellPaths} made of the static paths. */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"ShellExclusion","stability":"experimental","signature":"interface ShellExclusion"} */
export interface ShellExclusion {
  /** Paths still prerendered. */
  kept: string[];
  /** Paths a shell serves instead, so they are not prerendered. */
  skipped: string[];
  /** One message per path that sets `prerender = true` under a shell. */
  errors: string[];
}

/**
 * Drop the static paths a shell serves: its own path and, unless it is the
 * root shell, every URL path below it, compared as written (one trailing slash
 * ignored). Such routes need no `prerender = false` of their own. A path that
 * only folds onto the shell's file (`/App`) is kept, and the entry check in
 * {@link claimShellEntries} reports it.
 * A path whose config says `prerender = true` contradicts the shell and is an
 * error.
 *
 * @param staticPaths - Every literal path `collectStaticPaths()` found.
 * @param shells - Planned shells, see {@link planShellJobs}.
 * @param forced - Paths whose route config sets `prerender = true`.
 */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"excludeShellPaths","stability":"experimental","signature":"(staticPaths: readonly string[], shells: readonly ShellJob[], forced: ReadonlySet<string>) => ShellExclusion"} */
export function excludeShellPaths(
  staticPaths: readonly string[],
  shells: readonly ShellJob[],
  forced: ReadonlySet<string>
): ShellExclusion {
  const result: ShellExclusion = { kept: [], skipped: [], errors: [] };
  const covers = (urlPath: string, shell: ShellJob): boolean =>
    urlPath === shell.path ||
    (shell.path !== '/' && urlPath.startsWith(`${shell.path}/`));

  for (const routePath of staticPaths) {
    const urlPath =
      routePath.length > 1 ? routePath.replace(/\/$/, '') : routePath;
    const cover = shells.find(shell => covers(urlPath, shell));
    if (!cover) {
      result.kept.push(routePath);
    } else if (forced.has(routePath)) {
      result.errors.push(
        `Page "${routePath}" sets \`prerender = true\` but SPA shell ` +
          `"${cover.path}" serves it. Drop one of the two.`
      );
    } else {
      result.skipped.push(routePath);
    }
  }
  return result;
}

/** Who wrote an output entry: a route path and the file it went to. */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"EntryOwner","stability":"experimental","signature":"interface EntryOwner"} */
export interface EntryOwner {
  path: string;
  entry: string;
}

/**
 * Decide which shells may be written, given the entries the pages already
 * wrote (keyed by `entryCollisionKey`). A shell is refused when a page owns its
 * file (`/App` against `/app` on a case-insensitive filesystem) or when the app
 * ships that file in `public/`, which the shell would overwrite. Claimed shells
 * are registered in `owners`, which this mutates.
 *
 * @param shells - Planned shells, see {@link planShellJobs}.
 * @param owners - Entries written so far.
 * @param isAuthored - Whether `public/` holds a file at an entry.
 */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"claimShellEntries","stability":"experimental","signature":"(shells: readonly ShellJob[], owners: Map<string, EntryOwner>, isAuthored: (entry: string) => boolean) => { claimed: ShellJob[]; errors: string[] }"} */
export function claimShellEntries(
  shells: readonly ShellJob[],
  owners: Map<string, EntryOwner>,
  isAuthored: (entry: string) => boolean
): { claimed: ShellJob[]; errors: string[] } {
  const claimed: ShellJob[] = [];
  const errors: string[] = [];
  for (const shell of shells) {
    const key = entryCollisionKey(shell.entry);
    const owner = owners.get(key);
    if (owner !== undefined) {
      errors.push(
        `SPA shell "${shell.path}" and page "${owner.path}" both write to ` +
          `"${owner.entry}".`
      );
    } else if (isAuthored(shell.entry)) {
      errors.push(
        `SPA shell "${shell.path}" would overwrite ${shell.entry}, which ` +
          `the client build copied from publicDir. Remove the file or drop the shell.`
      );
    } else {
      owners.set(key, { path: shell.path, entry: shell.entry });
      claimed.push(shell);
    }
  }
  return { claimed, errors };
}

/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"copyPublicAssets","stability":"experimental","signature":"(publicDir: string | false | undefined, outDir: string) => string[]"} */
/**
 * Copy the app's public directory into the output.
 *
 * Hydrate output gets this for free — the client `vite build` writes into the
 * same `outDir` and copies `publicDir` itself. Static mode runs no client
 * build, so it emitted a document referencing a favicon it never shipped.
 *
 * Call before the pages are written: a page and a public file that resolve to
 * the same path should end with the rendered page, not the raw asset.
 *
 * Walks with `statSync`, which follows symlinks as Vite's own `copyDir` does:
 * a `Dirent` reports a symlink as neither file nor directory, so a linked
 * asset would be dropped and its document reference would 404.
 *
 * Following them is what makes the two guards necessary. Directories are
 * compared by real path, so an `outDir` inside `publicDir` is skipped whether
 * it is reached directly or through a link, and the chain of real paths
 * already open is carried down so a cycle — `public/loop -> public` — ends the
 * branch instead of recursing until the filesystem refuses. The chain is per
 * branch, not global: the same directory linked from two places is legitimate
 * content and is copied to both.
 *
 * @param publicDir - Vite's resolved `publicDir` (`false` when disabled).
 * @param outDir - Directory the build writes into.
 * @returns Paths copied, relative to `publicDir`.
 */
export function copyPublicAssets(
  publicDir: string | false | undefined,
  outDir: string
): string[] {
  if (!publicDir || !fs.existsSync(publicDir)) return [];

  const outReal = fs.existsSync(outDir)
    ? fs.realpathSync(outDir)
    : path.resolve(outDir);
  const copied: string[] = [];
  const walk = (dir: string, rel: string, open: ReadonlySet<string>): void => {
    for (const name of fs.readdirSync(dir)) {
      const from = path.resolve(dir, name);
      const relPath = rel ? `${rel}/${name}` : name;
      if (fs.statSync(from).isDirectory()) {
        const real = fs.realpathSync(from);
        if (real === outReal || open.has(real)) continue;
        fs.mkdirSync(path.resolve(outDir, relPath), { recursive: true });
        walk(from, relPath, new Set(open).add(real));
      } else {
        const to = path.resolve(outDir, relPath);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(from, to);
        copied.push(relPath);
      }
    }
  };
  walk(publicDir, '', new Set([fs.realpathSync(publicDir)]));
  return copied;
}

// =============================================================================
// Page finalization
// =============================================================================

/** Inputs to {@link finalizePageHtml}. */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"FinalizePageOptions","stability":"experimental","signature":"interface FinalizePageOptions"} */
export interface FinalizePageOptions {
  /** Rewrite absolute links to relative (see {@link BuildSSGOptions.relativeLinks}). */
  relativeLinks: boolean;
  /**
   * Hydrate mode. Narrows the relative-link rewrite to assets only, so route
   * links stay absolute for the client router. It does **not** gate sprite
   * inlining — see {@link finalizePageHtml}.
   */
  hydrate: boolean;
  /** The app's icon sprite, or the empty bundle. */
  sprite: SpriteBundle;
}

/** Result of {@link finalizePageHtml}. */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"FinalizePageResult","stability":"experimental","signature":"interface FinalizePageResult"} */
export interface FinalizePageResult {
  /** The document as it will be written to disk. */
  html: string;
  /** Icon names referenced against the sprite that it does not define. */
  missingIcons: string[];
}

/**
 * Keep the generated not-found document out of search indexes.
 *
 * `404.html` is a real, crawlable URL — a host that serves it for unmatched
 * paths also serves it at `/404.html` — and it inherits the shell's `<title>`,
 * so left alone it gets indexed as a duplicate of the home page.
 *
 * Only the generated 404 is touched (`linkBase === null` identifies it), and
 * only when the page has said nothing about robots itself: an app that sets its
 * own directive has made a decision, and this is not the place to overrule it.
 *
 * The title is deliberately left alone. `noindex` removes the search-result
 * problem, and the tab title belongs to the catch-all page, which can set it.
 */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"withNotFoundRobots","stability":"internal","signature":"(head: HeadState, job: Pick<RenderJob, 'linkBase'>) => HeadState"} */
export function withNotFoundRobots(
  head: HeadState,
  job: Pick<RenderJob, 'linkBase'>
): HeadState {
  if (job.linkBase !== null) return head;
  return withRobotsNoindex(head);
}

/**
 * Finalize a rendered page for the URL(s) it will be SERVED at.
 *
 * Takes the JOB, not a path, and reads `linkBase` from it. That is deliberate:
 * an earlier shape took `{ path, linkPath }`, where `path` was never read and
 * existed only to be swapped in — so the mutation this seam was added to close
 * survived it, one token to the right, with 951 tests still green. Passing the
 * already-tested `planRenderJobs` output leaves nothing to swap.
 *
 * `linkBase: null` means the document has no fixed depth — the 404, served at
 * every unmatched URL — so relativisation is DISABLED for it regardless of the
 * caller's `relativeLinks`. Relative URLs resolve against the request, not the
 * file, so `assets/x.css` works for `/nope` and breaks for `/docs/whatever`.
 */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"finalizeForOutput","stability":"experimental","signature":"(html: string, job: Pick<RenderJob, 'linkBase'>, options: FinalizePageOptions) => FinalizePageResult"} */
export function finalizeForOutput(
  html: string,
  job: Pick<RenderJob, 'linkBase'>,
  options: FinalizePageOptions
): FinalizePageResult {
  if (job.linkBase === null) {
    return finalizePageHtml(html, '/', { ...options, relativeLinks: false });
  }

  return finalizePageHtml(html, job.linkBase, options);
}

/**
 * Apply the last two transforms before a page is written to disk.
 *
 * Extracted from {@link buildSSG} as a pure seam, because the two properties
 * that matter here are exactly the ones an end-to-end build cannot pin in CI:
 *
 * 1. **Ordering.** Sprite inlining must run *after* `makeLinksRelative`, since
 *    that is what the emitted file actually contains — `assets/icons-HASH.svg`,
 *    not `/assets/…`. Asserting against the pre-rebase URL is the false negative
 *    that once made this bug read as fixed.
 * 2. **Hydrate output is inlined too.** It used to be gated off, on the theory
 *    that the client build emits the hashed sprite and `virtual:pithy-icons`
 *    re-registers it at runtime. Both halves are true of the *client bundle*
 *    and neither is true of the *prerendered document*. The app registers its
 *    sprite from module scope (`registerIconSprite(SPRITE_URL, …)`), and during
 *    SSG that module is loaded through the Vite **dev** server — so `SPRITE_URL`
 *    is the dev virtual path `/@pithy-icons-sprite.svg`, a route that exists
 *    only under `vite dev` and is never emitted by a build. Hydrate pages
 *    therefore shipped `<use href="@pithy-icons-sprite.svg#name">`: a 404 per
 *    icon, a blank brand mark until `hydrate()` discards the DOM and re-renders,
 *    and permanently blank with JS off.
 *
 *    Inlining is the fix rather than rewriting the href at the hashed asset,
 *    because the icon has to paint *before* any request resolves — a prerendered
 *    document that needs a second round trip to show its logo has given up the
 *    thing prerendering is for. It is safe on the hydrate path: the symbol block
 *    is inserted at `<body>` level, outside the container `hydrate()` clears, and
 *    the client re-registers the real hashed `SPRITE_URL` on boot, so
 *    post-hydration `<use>` references resolve against the emitted asset.
 *
 * @param html - The assembled `htmlShell()` output for one route.
 * @param routePath - Route the page was rendered for (e.g. `/about`).
 * @param options - See {@link FinalizePageOptions}.
 * @returns The final document plus any unresolved icon names.
 */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"finalizePageHtml","stability":"experimental","signature":"(html: string, routePath: string, options: FinalizePageOptions) => FinalizePageResult"} */
export function finalizePageHtml(
  html: string,
  routePath: string,
  options: FinalizePageOptions
): FinalizePageResult {
  const relativized = options.relativeLinks
    ? makeLinksRelative(html, routePath, { assetsOnly: options.hydrate })
    : html;

  // Run the inliner even when the bundle carries no symbols for this page.
  // Returning early on an empty bundle would suppress the *reporting* too, and
  // a page whose `<use href>` references cannot be resolved is exactly the case
  // worth hearing about: bailing silently is how a dangling reference reaches a
  // published page looking like a successful build. `urlKeys` still gates it,
  // so an app with no sprite at all does no work.
  if (options.sprite.urlKeys.size === 0) {
    return { html: relativized, missingIcons: [] };
  }

  const inlined = inlineSpriteIntoHtml(relativized, options.sprite);
  return { html: inlined.html, missingIcons: inlined.missing };
}

// =============================================================================
// Client Bundle Build
// =============================================================================

/** Where the generated client config lives, relative to the app root. */
const CLIENT_CONFIG_DIRNAME = path.join('node_modules', '.pithy-ssg');

/**
 * Create the throwaway directory the generated client config is written into.
 *
 * It has to live **inside the app**, not in `os.tmpdir()`. The config file
 * `import`s from `'vite'`, and Node resolves a module's specifiers from that
 * file's own directory, walking up for `node_modules` — the cwd of the process
 * that spawned it is irrelevant. From the OS temp dir there is no
 * `node_modules/vite` anywhere up the chain, so `--hydrate` died with
 * `ERR_MODULE_NOT_FOUND` for every app (BUG-014). Vite compounds it by
 * rewriting the config into a `.timestamp-*.mjs` sidecar in the same directory.
 *
 * `<root>/node_modules/.pithy-ssg/` reaches `<root>/node_modules` on the second
 * hop of that walk, is already ignored by every VCS, and matches the `.vite` /
 * `.cache` convention.
 *
 * @throws If the directory cannot be created — a silent fallback to a location
 *   outside the project would just resurrect the original failure.
 */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"createClientConfigDir","stability":"internal","signature":"(root: string) => string"} */
export function createClientConfigDir(root: string): string {
  const base = path.resolve(root, CLIENT_CONFIG_DIRNAME);
  try {
    fs.mkdirSync(base, { recursive: true });
    return fs.mkdtempSync(path.join(base, 'build-'));
  } catch (error) {
    throw new Error(
      `Could not create the pithy-ssg client config directory at ${base}.\n` +
        `  The generated Vite config must live inside the project so Node can\n` +
        `  resolve 'vite' from it, so this cannot fall back elsewhere.\n` +
        `  Check that ${root}/node_modules/ exists and is writable — a\n` +
        `  read-only checkout, a permission-denied mount, or a plain file\n` +
        `  named node_modules all land here. If it is simply missing, run\n` +
        `  your package manager's install in the app workspace.\n` +
        `  Cause: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

/**
 * Remove a directory made by {@link createClientConfigDir}.
 *
 * Recursive so Vite's `client.config.mjs.timestamp-*.mjs` sidecars — written
 * next to the config — go with it. Never throws: this runs in a `finally` and
 * must not mask a build error.
 *
 * The shared `.pithy-ssg` PARENT is deliberately left in place. Removing it when
 * it looked empty raced with a concurrently starting build: that build can be
 * between its own `mkdirSync(base)` and `mkdtempSync(base/build-*)`, at which
 * point the parent really is empty, and deleting it makes the other build fail
 * with `ENOENT` — a cleanup step breaking an unrelated build. Retrying creation
 * would narrow that window rather than close it, so the parent simply stays.
 *
 * What it costs is one empty directory under `node_modules/`, which is neither
 * user-facing nor version-controlled. That is a better trade than a build that
 * fails once in a while for a reason nobody can reproduce.
 */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"removeClientConfigDir","stability":"internal","signature":"(dir: string) => void"} */
export function removeClientConfigDir(dir: string): void {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* ignore — cleanup must never mask the build result */
  }
}

/**
 * Build client JS/CSS bundle using Vite.
 *
 * Loads the app's vite.config.ts and overrides build options.
 * Uses subprocess to avoid sass resolution issues with programmatic API.
 *
 * Exported as a test seam. {@link createClientConfigDir} being correct is worth
 * nothing if this function stops calling it — a suite that only exercises the
 * helpers stays green through a revert to `mkdtemp(os.tmpdir())` right here,
 * which is the exact regression this file's header exists to prevent. The one
 * test that matters therefore drives `buildClientBundle` itself and inspects the
 * `--config` path handed to the vite binary.
 */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"buildClientBundle","stability":"internal","signature":"(root: string, outDir: string, entryClient: string) => Promise<ClientBuildResult>"} */
export async function buildClientBundle(
  root: string,
  outDir: string,
  entryClient: string
): Promise<ClientBuildResult> {
  console.log('Building client bundle...\n');

  // Vite's JavaScript ENTRY, run with this same Node — not the `.bin` shim.
  //
  // The shim looked simpler and is a cross-platform trap: on Windows it is
  // `vite.cmd`, and a batch file cannot be executed by `execFileSync` without
  // `shell: true` — Node refuses outright since the CVE-2024-27980 fix. So the
  // shim meant hydrate builds failed on Windows, while the alternative, turning
  // `shell: true` back on, reintroduces exactly the path-with-spaces quoting
  // problem that avoiding the shell was meant to solve.
  //
  // Running the entry with `process.execPath` needs neither: one code path, no
  // shell, no quoting, identical on every platform. It also pins the Node
  // already running this build rather than whatever a shim happens to resolve.
  //
  // Checked *before* the config directory is created, not after: this throw is
  // between the write and the `try`/`finally` that cleans it up, so a missing
  // install used to leave `node_modules/.pithy-ssg/build-XXXX/client.config.mjs`
  // sitting in the user's project. Failing first costs one `existsSync`.
  // Resolved through Node's OWN algorithm, not a hardcoded path.
  //
  // `<root>/node_modules/vite/bin/vite.js` only exists under a nested layout.
  // With pnpm's `node-linker=hoisted`, `shamefully-hoist`, or any hoisting
  // package manager, Vite is installed and importable while that exact directory
  // is absent — so probing it with `existsSync` aborts the build telling the
  // user to install something they already have. `createRequire` finds it
  // wherever the layout put it, and reading `bin.vite` from the manifest also
  // survives Vite renaming its own entry file.
  let viteEntry: string;
  try {
    const requireFromApp = createRequire(path.join(root, 'noop.js'));
    const pkgPath = requireFromApp.resolve('vite/package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as {
      bin?: string | Record<string, string>;
    };
    const binField =
      typeof pkg.bin === 'string' ? pkg.bin : (pkg.bin?.vite ?? 'bin/vite.js');
    viteEntry = path.resolve(path.dirname(pkgPath), binField);
  } catch (cause) {
    throw new Error(
      `Vite could not be resolved from ${root}.\n` +
        `  Install it in the app workspace: pnpm add -D vite\n` +
        `  Cause: ${cause instanceof Error ? cause.message : String(cause)}`
    );
  }

  if (!fs.existsSync(viteEntry)) {
    throw new Error(
      `Vite resolved to ${viteEntry}, which does not exist.\n` +
        `  This usually means a partial install — reinstall dependencies.`
    );
  }

  // Generate a temp config that extends the app's config with build overrides.
  // It must sit inside the project — see createClientConfigDir().
  const tempConfigDir = createClientConfigDir(root);

  const tempConfigPath = path.resolve(tempConfigDir, 'client.config.mjs');
  const resolvedPath = path.resolve(tempConfigDir, 'resolved.json');
  const entryClientAbs = path.resolve(root, entryClient).replace(/\\/g, '/');
  const outDirAbs = outDir.replace(/\\/g, '/');

  let resolved: Pick<
    ClientBuildResult,
    'base' | 'publicDir' | 'copyPublicDir'
  > = {};
  // Opened immediately after the directory exists, not just around the build:
  // anything that throws in between would otherwise strand the generated
  // config inside the user's project.
  try {
    // Write temp config that loads the app's config and overrides build section
    fs.writeFileSync(
      tempConfigPath,
      `
import { loadConfigFromFile, mergeConfig } from 'vite';

import { writeFileSync } from 'node:fs';

const root = ${JSON.stringify(root.replace(/\\/g, '/'))};
const loaded = await loadConfigFromFile(
  { command: 'build', mode: 'production' },
  undefined,
  root
);

const appConfig = loaded?.config ?? {};

// Take everything from app config, override build
export default mergeConfig(appConfig, {
  plugins: [
    {
      name: 'pithy-ssg:record-config',
      configResolved(config) {
        writeFileSync(${JSON.stringify(resolvedPath.replace(/\\/g, '/'))}, JSON.stringify({
          base: config.base,
          publicDir: config.publicDir,
          copyPublicDir: config.build.copyPublicDir,
        }));
      },
    },
  ],
  build: {
    outDir: ${JSON.stringify(outDirAbs)},
    emptyOutDir: true,
    manifest: true,
    rollupOptions: {
      input: ${JSON.stringify(entryClientAbs)},
    },
  },
});
`,
      'utf-8'
    );

    execFileSync(
      process.execPath,
      [viteEntry, 'build', '--config', tempConfigPath.replace(/\\/g, '/')],
      {
        cwd: root,
        stdio: 'inherit',
      }
    );
    if (fs.existsSync(resolvedPath)) {
      resolved = JSON.parse(fs.readFileSync(resolvedPath, 'utf-8'));
    }
  } finally {
    // Clean up the generated config and Vite's .timestamp-*.mjs sidecars
    removeClientConfigDir(tempConfigDir);
  }

  // Read Vite build manifest to locate entry chunk + CSS reliably,
  // regardless of custom rollup output naming in the app's vite.config.
  const manifestPath = path.resolve(outDir, '.vite', 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(
      'Client build did not produce .vite/manifest.json.\n' +
        '  Ensure build.manifest is not explicitly disabled in vite.config.'
    );
  }

  const manifest: Record<
    string,
    { file: string; css?: string[]; isEntry?: boolean; src?: string }
  > = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

  // Vite manifest keys are typically root-relative posix paths.
  // Try absolute path first, then relative, then fall back to isEntry lookup.
  const relativeKey = entryClient.replace(/\\/g, '/');
  const entry =
    manifest[entryClientAbs] ??
    manifest[relativeKey] ??
    Object.values(manifest).find(e => e.isEntry);
  if (!entry) {
    throw new Error(
      `Client build succeeded but entry not found in manifest.\n` +
        `  Tried keys: "${entryClientAbs}", "${relativeKey}", isEntry fallback\n` +
        `  Available keys: ${Object.keys(manifest).join(', ')}`
    );
  }

  const result: ClientBuildResult = { ...resolved };

  result.script = entry.file;
  const jsSize = (
    fs.statSync(path.resolve(outDir, entry.file)).size / 1024
  ).toFixed(1);
  console.log(`\n  Client JS:  ${result.script} (${jsSize} KB)`);

  // EVERY stylesheet the client build emitted, not only the entry's.
  //
  // `cssCodeSplit` is Vite's default, so a route's CSS lands in its own chunk
  // that `__vitePreload` fetches only AFTER the JS boots. A prerendered document
  // linking just the entry's CSS therefore paints unstyled until hydration — and
  // stays unstyled permanently with JS off, which is the exact reader the
  // prerender exists for. Static mode never had this gap because `collectCss()`
  // walked the whole module graph; switching an app to `--hydrate` silently lost
  // it, with browser checks hiding it because the chunk lands in milliseconds
  // when JS is on.
  //
  // Linking them all up front also matches what hydrate output does next: it is
  // a client-routed app after first paint, so the router would fetch these on
  // the first navigation regardless.
  //
  // Entry CSS first, so the base layer (design system, ui-kit, global styles)
  // precedes route rules in the cascade rather than depending on chunk order.
  const entryCss = entry.css ?? [];
  const routeCss = Object.values(manifest)
    .filter(chunk => chunk !== entry)
    .flatMap(chunk => chunk.css ?? []);
  const allCss = [...new Set([...entryCss, ...routeCss])];

  if (allCss.length > 0) {
    result.css = allCss;
    for (const cssFile of allCss) {
      const cssSize = (
        fs.statSync(path.resolve(outDir, cssFile)).size / 1024
      ).toFixed(1);
      console.log(`  Client CSS: ${cssFile} (${cssSize} KB)`);
    }
    console.log('');
  } else {
    console.log('  No extracted CSS file found\n');
  }

  return result;
}

// =============================================================================
// Main SSG Build
// =============================================================================

/**
 * Layout-taint findings across the whole export, aggregated.
 *
 * Aggregated rather than reported per page: the same declaration on a component
 * used site-wide would otherwise print once per route and bury the one-off that
 * actually needs looking at.
 */
interface LayoutDiagnosticsAccumulator {
  dropped: Map<string, number>;
  suspicious: Map<string, string[]>;
}

const layoutDiagnostics: LayoutDiagnosticsAccumulator = {
  dropped: new Map(),
  suspicious: new Map(),
};

function recordLayoutDiagnostics(
  routePath: string,
  diagnostics:
    | { droppedStyles: string[]; suspiciousGeometry: string[] }
    | undefined
): void {
  if (!diagnostics) return;

  for (const declaration of diagnostics.droppedStyles) {
    layoutDiagnostics.dropped.set(
      declaration,
      (layoutDiagnostics.dropped.get(declaration) ?? 0) + 1
    );
  }
  for (const declaration of diagnostics.suspiciousGeometry) {
    const routes = layoutDiagnostics.suspicious.get(declaration) ?? [];
    routes.push(routePath);
    layoutDiagnostics.suspicious.set(declaration, routes);
  }
}

/** Print the aggregated findings once, after every page has rendered. */
function reportLayoutDiagnostics(): void {
  if (layoutDiagnostics.dropped.size > 0) {
    const total = [...layoutDiagnostics.dropped.values()].reduce(
      (a, b) => a + b,
      0
    );
    const names = [...layoutDiagnostics.dropped.keys()]
      .map(d => d.split(':')[0]?.trim())
      .filter((v, i, all) => v && all.indexOf(v) === i);
    console.log(
      `  Layout:   dropped ${total} measurement-derived style declaration(s) ` +
        `(${names.join(', ')}) — no layout engine during static render.`
    );
  }

  for (const [declaration, routes] of layoutDiagnostics.suspicious) {
    console.warn(
      `  WARN      zero-valued geometry "${declaration}" on ${routes.length} page(s), ` +
        `e.g. ${routes[0]}. Usually a measurement taken where there is no layout ` +
        `engine; a genuine zero is possible.`
    );
  }

  layoutDiagnostics.dropped.clear();
  layoutDiagnostics.suspicious.clear();
}

/**
 * Run `body` with `globalThis.__PITHY_SSR__` set, restoring it exactly.
 *
 * ## Why the flag spans the whole export
 *
 * `setupEnvironment()` sets this flag around a single `renderToString()` call,
 * which is the right scope for a live SSR server handling one request. It is
 * the wrong scope here: every app module is **evaluated** outside that window —
 * `ssrLoadModule(appPath)`, and each route's `imports.page()` in the render
 * loop — and module evaluation is exactly where a module-level reference to a
 * DOM global lives.
 *
 * `apps/playground` proved it. `class PithyDemoElement extends HTMLElement`
 * evaluates its `extends` clause the instant the module loads, so an
 * `isSSRMode()` guard on it was answering `false` during a static export and
 * the route died with `ReferenceError: HTMLElement is not defined` (BUG-027).
 * A guard that cannot be trusted at module scope is not a guard.
 *
 * ## Why the restore is exact, and why it is a `finally`
 *
 * `buildSSG()` is a library export a caller may invoke mid-process and carry on
 * afterwards, so leaving the flag set would silently put the rest of that
 * process into SSR mode. A flag that was **absent** is deleted rather than set
 * to `false`, because `'__PITHY_SSR__' in globalThis` is observable and the two
 * are not the same state. The `finally` means a throwing export restores it
 * too — the case a `--allow-partial`-less build hits routinely.
 *
 * This nests correctly with `setupEnvironment()`: the inner one saves `true`
 * and restores `true`.
 *
 * Safe for `--hydrate` even though the client bundle is built inside this
 * window: `buildClientBundle()` runs Vite in a **separate process**
 * (`execFileSync`), so a global in this one cannot reach it.
 *
 * @param body - The export to run. Its resolution or rejection is passed through.
 * @returns Whatever `body` resolves to.
 * @internal Exported for testing
 */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"withSsrExportFlag","stability":"experimental","signature":"<T>(body: () => Promise<T>) => Promise<T>"} */
export async function withSsrExportFlag<T>(body: () => Promise<T>): Promise<T> {
  const host = globalThis as Record<string, unknown>;

  // Depth-counted, and the snapshot is taken ONCE at depth 0 — on the host, not
  // per call. Capturing `had`/`previous` per call looked equivalent and was not:
  // for two INTERLEAVED exports, the second captures `true` (the first already
  // set it), and whichever finishes last restores that mid-export snapshot, so
  // the flag stays set forever. Strict nesting happened to work either way,
  // which is exactly why the per-call version read as correct.
  const depth = (host.__PITHY_SSR_DEPTH__ as number | undefined) ?? 0;
  if (depth === 0) {
    host.__PITHY_SSR_SAVED__ = {
      had: '__PITHY_SSR__' in host,
      previous: host.__PITHY_SSR__,
    };
  }
  host.__PITHY_SSR_DEPTH__ = depth + 1;
  host.__PITHY_SSR__ = true;
  try {
    return await body();
  } finally {
    const remaining = (host.__PITHY_SSR_DEPTH__ as number) - 1;
    if (remaining > 0) {
      host.__PITHY_SSR_DEPTH__ = remaining;
    } else {
      const saved = host.__PITHY_SSR_SAVED__ as
        | { had: boolean; previous: unknown }
        | undefined;
      delete host.__PITHY_SSR_DEPTH__;
      delete host.__PITHY_SSR_SAVED__;
      if (saved?.had) host.__PITHY_SSR__ = saved.previous;
      else delete host.__PITHY_SSR__;
    }
  }
}

/**
 * The inline config of the dev server `buildSSG()` renders pages through.
 *
 * @param root - The app root.
 * @returns The config passed to Vite's `createServer`.
 */
export function ssgServerConfig(
  root: string
): InlineConfig & { __pithySsg: true } {
  return {
    root,
    server: { middlewareMode: true },
    appType: 'custom',
    // htmlTransformPlugin's SSG_SERVER_MARK: static pages render with JIT until B4.
    __pithySsg: true,
    // Evaluate every @pithyjs module in Vite's runner. Externalized, a module
    // loaded here and the same file imported by the app are two instances, so
    // loadJITCompiler() would load parse5 into the wrong one.
    ssr: { noExternal: [/^@pithyjs\//] },
    // Force legacy sass API to avoid sass-embedded's initAsyncCompiler issue
    // in programmatic SSR context (same class of issue that buildClientBundle
    // works around by using a subprocess).
    css: {
      preprocessorOptions: {
        scss: { api: 'legacy' },
      },
    },
  };
}

/**
 * Build a static site with optional client-side hydration.
 *
 * Loads the app's configuration, routes, and App component directly via Vite.
 * No entry-server.ts or entry-client.ts needed — the framework handles everything.
 *
 * A thin wrapper whose own job is to own the SSR-mode window: see
 * {@link withSsrExportFlag} for why the flag has to span the whole export
 * rather than each render, and why the restore is a `finally`.
 *
 * @param options - See {@link BuildSSGOptions}.
 * @returns Rendered route paths, the not-found entry, per-route failures and
 *   export-wide {@link SSGBuildResult.buildFailures}.
 *
 * @example Static mode (no JS)
 * ```ts
 * await buildSSG();
 * ```
 *
 * @example Hydrate mode (with JS)
 * ```ts
 * await buildSSG({ hydrate: true });
 * ```
 */
export async function buildSSG(
  options?: BuildSSGOptions
): Promise<SSGBuildResult> {
  return withSsrExportFlag(() => runBuildSSG(options));
}

/**
 * What a bad option VALUE is, for a warning: `typeof` alone reports `object`
 * for a `Set`, for `null` and for an array alike, which names none of them.
 */
function describe(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value !== 'object') return typeof value;
  return (value as object).constructor?.name ?? 'object';
}

/**
 * Every name the dead-declaration purge must keep regardless of liveness: the
 * app's own `keepCustomProperties`, plus the design-system plugin's
 * `channelVarSafelist` read off its published `api`.
 *
 * The plugin's entries are the ones its gate could not prove used — composed at
 * runtime — so this pass cannot see a reference to them either, and without the
 * forward it drops precisely what the author asked the gate to keep.
 *
 * Read rather than imported: `@pithyjs/ssr` does not depend on
 * `@pithyjs/vite-plugin`. Shape-checked because the plugin may be absent, an
 * older version, or a user's own plugin of the same name.
 *
 * Assembled here, not at the call site: `runBuildSSG` needs a live Vite server,
 * so nothing reaches its body from a unit test and logic written inline there
 * can be gutted without reddening anything.
 */
/** @codexApi {"parent":"pithy.ssr.build.vite-ssg","name":"livePropSafelist","stability":"experimental","signature":"(config: { keepCustomProperties?: unknown }, plugins?: readonly { name?: string; api?: unknown }[]) => readonly (string | RegExp)[]"} */
export function livePropSafelist(
  config: { keepCustomProperties?: unknown },
  plugins: readonly { name?: string; api?: unknown }[] = []
): readonly (string | RegExp)[] {
  // Coerced before anything spreads it. The option is typed, but a JS config
  // written without `defineConfig` is not: a bare string spread into single
  // characters, and a number or object threw `is not iterable` here — outside
  // the purge's own try/catch, so the whole build failed.
  const own = asSafelistArray(config.keepCustomProperties);
  const api = plugins.find(p => p?.name === 'pithy-design-system')?.api as
    | { channelVarSafelist?: unknown }
    | undefined;
  const channel = api?.channelVarSafelist;
  if (channel !== undefined && !Array.isArray(channel)) {
    console.warn(
      `[pithy:ssg] channelVarSafelist must be an ARRAY; got ` +
        `${describe(channel)}. Its names are NOT protected from the ` +
        `dead-declaration purge — list them in keepCustomProperties.`
    );
    return own;
  }
  const usable = (channel ?? []).filter(
    (e: unknown): e is string | RegExp =>
      typeof e === 'string' || e instanceof RegExp
  );
  if (usable.length !== (channel ?? []).length) {
    const unusable = (channel ?? [])
      .filter((e: unknown) => !(typeof e === 'string' || e instanceof RegExp))
      .map(describe);
    // The plugin treats the same input as fatal and keeps every channel
    // variable, so staying silent here left the two passes disagreeing about
    // one option with nothing said. This pass cannot mirror `keepAll` — it
    // would have to guess which names are channel variables — so it says
    // plainly which entries it could not use.
    console.warn(
      `[pithy:ssg] channelVarSafelist: ignoring ` +
        `${(channel ?? []).length - usable.length} entry/entries that are ` +
        `neither a string nor a RegExp (${unusable.join(', ')}). The ` +
        `design-system plugin keeps ALL ` +
        `channel variables for this input; this pass keeps only the entries ` +
        `it can read, so the two disagree until the option is fixed.`
    );
  }
  return [...own, ...usable];
}

async function runBuildSSG(options?: BuildSSGOptions): Promise<SSGBuildResult> {
  const root = path.resolve(options?.root ?? process.cwd());
  const outDir = path.resolve(root, options?.outDir ?? 'out');

  // Prevent path traversal — outDir must resolve within root to avoid
  // accidental deletion of directories outside the project
  const relativeOutDir = path.relative(root, outDir);
  if (
    !relativeOutDir ||
    relativeOutDir === '.' ||
    relativeOutDir.startsWith('..') ||
    path.isAbsolute(relativeOutDir)
  ) {
    throw new Error(
      `outDir "${options?.outDir ?? ''}" resolves to the project root or outside it.\n` +
        `  Resolved: ${outDir}\n` +
        `  Root:     ${root}\n` +
        `  Use a subdirectory path (e.g. "out" or "dist/static").`
    );
  }

  const hydrate = options?.hydrate ?? false;
  const configPath = options?.configPath ?? '/pithy.config';
  const entryClient = options?.entryClient ?? 'src/main.ts';
  const relativeLinks = options?.relativeLinks ?? true;

  const mode = hydrate ? 'interactive (with hydration)' : 'static (no JS)';
  console.log(`\n--- SSG Build: ${mode} ---\n`);

  const startTime = performance.now();

  // Phase 1: Build client bundle (only in hydrate mode)
  let clientBuild: ClientBuildResult = {};

  if (hydrate) {
    clientBuild = await buildClientBundle(root, outDir, entryClient);
  } else {
    if (fs.existsSync(outDir)) {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
    fs.mkdirSync(outDir, { recursive: true });
  }

  // Phase 2: SSG render via Vite dev server
  let createServer: (typeof import('vite'))['createServer'];
  try {
    ({ createServer } = await import('vite'));
  } catch {
    throw new Error(
      'Vite is required for SSG builds but could not be found.\n' +
        'Install it with: pnpm add -D vite'
    );
  }

  const vite = await createServer(ssgServerConfig(root));

  const rendered: string[] = [];
  const failed: Array<{ path: string; error: Error }> = [];
  const buildFailures: Array<{ stage: string; error: Error }> = [];

  try {
    // Read the shell THROUGH Vite, not off disk: `%VITE_*%` placeholders and
    // `transformIndexHtml` plugin hooks are what dev and `vite build` render,
    // so parsing the raw file would carry a literal `%VITE_APP_TITLE%` into the
    // artifact and diverge from every other way the app is built.
    const shellHead = await readShellHead(root, {
      transform: html => vite.transformIndexHtml('/', html),
    });
    if (options?.title) shellHead.title = options.title;

    // ── Load modules through Vite (resolves virtual modules, aliases, workspace deps) ──

    console.log('Loading app configuration...');
    const configMod = await vite.ssrLoadModule(configPath);
    const config = configMod.default ?? {};

    const shellPlan = planShellJobs(config.ssg?.shells, hydrate);
    for (const warning of shellPlan.warnings)
      console.warn(`  WARN      ${warning}`);
    for (const message of shellPlan.errors) {
      buildFailures.push({ stage: 'spa-shell', error: new Error(message) });
    }

    console.log('Loading route manifest...');
    const routesMod = await vite.ssrLoadModule('virtual:pithy/routes.gen');
    const routes = routesMod.routes;

    // Normalize app path to root-absolute Vite module ID (e.g. /src/App)
    const rawAppPath: string = config.app ?? '/src/App';
    const appPath = rawAppPath.replace(/^\.\//, '/').replace(/^(?!\/)/, '/');
    console.log(`Loading App component from ${appPath}...`);
    const appMod = await vite.ssrLoadModule(appPath);
    const App = appMod.default;

    // Load framework modules through Vite too (avoids tsx resolution issues)
    const ssrServerMod = await vite.ssrLoadModule('@pithyjs/ssr/server');
    const renderToString = ssrServerMod.renderToString;
    const htmlShellFn = ssrServerMod.htmlShell;

    const ssrBuildMod = await vite.ssrLoadModule('@pithyjs/ssr/build');
    const collectStaticPaths = ssrBuildMod.collectStaticPaths;
    const findRootCatchAllRoute = ssrBuildMod.findRootCatchAllRoute;

    const routerMod = await vite.ssrLoadModule('@pithyjs/router');
    // A layout-only node shares its pattern with a route it wraps
    const findRouteByPattern =
      routerMod.findNavigableRoute ?? routerMod.findRouteByPattern;
    const findLayoutChain: (r: RouteNode[], n: RouteNode) => RouteNode[] =
      routerMod.findLayoutChain ?? (() => []);

    // Load JIT compiler (parse5) for runtime html`` templates.
    // Must run before any renderToString() call.
    // Imported from compile/parseHtml directly (not the barrel) to avoid
    // pulling parse5 into client bundles via the barrel re-export chain.
    // Wrapped in try/catch: parse5 is an optional peer dep — AOT-only apps may not have it.
    try {
      const parseHtmlMod = await vite.ssrLoadModule(
        '@pithyjs/core/compile/parseHtml'
      );
      await parseHtmlMod.loadJITCompiler();
    } catch (err) {
      // parse5 not installed — fine for AOT-only apps where all templates are pre-compiled.
      // Log so genuine load errors (corrupt install, version mismatch) aren't invisible.
      console.warn(
        '[pithy:ssg] Could not load JIT compiler (parse5). AOT-only apps can ignore this.',
        err
      );
    }

    // Initialize design system if configured — creates the ThemeManager
    // singleton so components calling getThemeManager() don't crash.
    if (config.designSystem) {
      const dsMod = await vite.ssrLoadModule('@pithyjs/design-system');
      dsMod.initDesignSystem(config.designSystem);
    }

    // Icon sprite. Both modes: the sprite URL these pages reference comes from
    // the *dev* `virtual:pithy-icons` module this Vite server serves, so it is
    // `/@pithy-icons-sprite.svg` — a dev-only route no build ever emits. Left
    // alone it is a 404 per icon in the prerendered document, whichever mode
    // produced it. See finalizePageHtml().
    //
    // Must run before the render loop — registration is what makes
    // `resolveIconSvg()` emit a `<use>` instead of the missing-icon placeholder.
    const sprite: SpriteBundle = await loadSpriteForSsg(vite);
    if (sprite.symbols.size > 0) {
      console.log(`Registered icon sprite (${sprite.symbols.size} symbols).`);
    }

    // ── Discover static routes ──

    const forced = new Set<string>();
    const collected: string[] = await collectStaticPaths(routes);
    if (shellPlan.jobs.length > 0) {
      for (const routePath of collected) {
        const loadConfig = findRouteByPattern(routes, routePath)?.imports
          .config;
        const routeConfig = await loadConfig?.().catch(() => undefined);
        if (routeConfig?.prerender === true) forced.add(routePath);
      }
    }
    const shellPaths = excludeShellPaths(collected, shellPlan.jobs, forced);
    for (const message of shellPaths.errors) {
      console.log(`  FAIL      ${message}`);
      buildFailures.push({ stage: 'spa-shell', error: new Error(message) });
    }
    if (shellPaths.skipped.length > 0) {
      console.log(`Served by an SPA shell: ${shellPaths.skipped.join(', ')}`);
    }
    const staticPaths = shellPaths.kept;
    console.log(`Found ${staticPaths.length} static paths to render.\n`);

    // `collectStaticPaths()` excludes catch-all routes by design, and that stays
    // — a catch-all has no literal path of its own to be written at. The
    // site-wide not-found document is a separate emission: one extra render of
    // the TOP-LEVEL catch-all, written to the output root as `404.html`.
    // No top-level catch-all (or a nested-only one) is a complete no-op.
    // See NOT_FOUND_OUTPUT and findRootCatchAllRoute().
    const notFoundRoute: RouteNode | undefined = findRootCatchAllRoute(routes);
    if (notFoundRoute) {
      console.log(
        `Found a top-level catch-all (${notFoundRoute.pattern}); ` +
          `it will also be written to ${NOT_FOUND_OUTPUT.entry}.\n`
      );
    }

    // Scripts and styles to inject (only in hydrate mode)
    const scripts = clientBuild.script ? [`/${clientBuild.script}`] : [];
    const styles = clientBuild.css ? clientBuild.css.map(f => `/${f}`) : [];
    const outletId = config.outletId ?? 'outlet';

    // ── Render all routes ──

    console.log('Rendering routes...\n');

    // The JOB itself, not fields copied out of it. Copying re-opened the exact
    // seam `finalizeForOutput` was reshaped to close: with `entry` and
    // `linkBase` restated here, `linkBase: linkBase ?? '/'` was a one-token
    // edit that passed 977 tests, reverted the absolute-links fix AND the
    // noindex fix, and printed an impossible `Rendered: 3/2`. There is nothing
    // to restate now, so there is nothing to quietly restate wrongly.
    const pageResults: Array<{
      job: RenderJob;
      html: string;
      head: unknown;
      state: unknown;
    }> = [];

    // The not-found job renders the catch-all's page at a synthetic URL and
    // lands at the output root, so its entry and link depth differ from the
    // usual `pathToFilePath(routePath)` / `routePath` pair. See planRenderJobs().
    const renderJobs: RenderJob[] = planRenderJobs(
      staticPaths,
      notFoundRoute,
      routePath => findRouteByPattern(routes, routePath)
    );

    for (const job of renderJobs) {
      const { routePath, routeNode, entry, linkBase } = job;
      try {
        if (!routeNode || !routeNode.imports.page) {
          console.log(`  SKIP      ${routePath}  -- no page component`);
          continue;
        }

        // The route's layout.ts files, outermost first, then the page in the
        // innermost outlet. A layout gate (auth, feature flag) redirects
        // before the page is imported or rendered, exactly as a page does.
        const loadPage = routeNode.imports.page;
        let hasDefault = true;
        const wrapped = await wrapInLayouts(
          findLayoutChain(routes, routeNode).flatMap(n =>
            n.imports.layout ? [n.imports.layout] : []
          ),
          async () => {
            const PageComponent = (await loadPage()).default;
            if (!PageComponent) {
              hasDefault = false;
              return { html: '' } as Awaited<ReturnType<typeof renderToString>>;
            }
            return renderToString({ url: routePath, App: PageComponent });
          },
          async Layout => {
            const layoutResult = await renderToString({
              url: routePath,
              App: Layout,
            });
            recordLayoutDiagnostics(routePath, layoutResult.layoutDiagnostics);
            return layoutResult;
          },
          outletId,
          '[SSG]'
        );
        if (!hasDefault) {
          console.log(`  SKIP      ${routePath}  -- no default export`);
          continue;
        }
        if (wrapped.redirectTo || !wrapped.page) {
          console.log(`  REDIRECT  ${routePath} -> ${wrapped.redirectTo}`);
          continue;
        }
        const pageResult = wrapped.page;

        // Layout-taint findings are returned, not logged, because
        // `renderToString()` also serves live SSR requests. The static export is
        // the caller that wants them, and it aggregates rather than repeating
        // the same declaration once per page.
        recordLayoutDiagnostics(routePath, pageResult.layoutDiagnostics);
        const outletHtml = wrapped.html;
        const status = wrapped.status;

        // Render App shell per route so layouts reading SSR context
        // (active nav, canonical URL, route-based head) get correct values
        const shellResult = await renderToString({ url: routePath, App });
        const shellHtml = shellResult.html;

        // Inject page HTML into the App shell's outlet
        const finalHtml = injectIntoOutlet(
          shellHtml,
          outletHtml,
          outletId,
          '[SSG]'
        );

        // A 404 whose page contributed NOTHING is worse than no 404 at all.
        //
        // `buildSSG` renders the catch-all's page standalone and injects the
        // result into the shell's outlet, so a page that portals its content to
        // `document.body` and returns an empty `el` loses that content here —
        // apps/studio's not-found page does exactly this. What survives is the
        // shell alone: measured, a 554 KB copy of the editor home screen with
        // no "Page not found" anywhere in it, shipped as the site-wide 404 and
        // fully dead without client JS.
        //
        // The test is TEXT, not an empty string: the page returns an inert
        // `<div>` placeholder, so the injected html is `<div></div>` — not
        // blank, and carrying nothing a reader could see. Refusing to write it
        // leaves the host's own 404, which is honest.
        if (linkBase === null && !hasRenderedText(pageResult.html)) {
          console.warn(
            `  SKIP      ${routePath}  -- catch-all page rendered no outlet content, ` +
              `so ${entry} would ship the app shell alone. Not written. ` +
              `A page that portals its content out of the outlet cannot be prerendered.`
          );
          continue;
        }

        console.log(`  OK(${status})   ${routePath}`);
        pageResults.push({
          job,
          html: finalHtml,
          head: resolvePageHead(shellHead, shellResult.head, pageResult.head),
          state: pageResult.state,
        });
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        console.log(`  FAIL      ${routePath}  -- ${error.message}`);
        failed.push({ path: routePath, error });
      }
    }

    // ── Collect CSS from module graph (static mode only) ──

    let extraCss: string | undefined;

    if (!hydrate) {
      console.log('\nCollecting CSS from Vite module graph...');
      // `entryClient` is passed even though SSR never executes it: its
      // side-effect stylesheet imports are most of the app's CSS, and without
      // warming it the module graph contains almost none of them.
      const collectedCss = await collectCss(vite, entryClient, {
        // The app's DECLARATION, not a probe for a registered plugin. Declared-
        // but-unserved is exactly what BUG-028 was, and a registration probe
        // answered "false" for it — the one case the gate exists to catch.
        designSystemDeclared: Boolean(config.designSystem),
        // Recorded, not thrown. Page writing has not started yet, so throwing
        // would trade "a site with no design tokens" for "no site at all".
        onDesignSystemFailure: error => {
          buildFailures.push({ stage: 'design-system-css', error });
        },
      });
      if (collectedCss.length > 0) {
        console.log(
          `  Collected ${collectedCss.length} chars of additional CSS`
        );
        extraCss = collectedCss;
      } else {
        console.log('  No additional CSS collected');
      }

      // ── Purge CSS the rendered pages never use ──
      //
      // Runs HERE, after the render loop, because the pages are what proves a
      // rule unused. `pageResults` already carries the 404 — `planRenderJobs`
      // appends its job to the same list every other page comes from — so the
      // union covers it without a second parameter. It must: a rule only the
      // 404 uses would otherwise be proven unused, dropped, and the 404 would
      // fall back to the user agent's own defaults.
      //
      // Static mode only. Hydrate mode links `clientBuild.css` files and runs
      // JS, so the rendered DOM is not the DOM the stylesheet has to cover.
      if (extraCss) {
        const before = Buffer.byteLength(extraCss, 'utf-8');
        // `p.html` is the body FRAGMENT; `htmlShellFn` wraps it in
        // `<html>`/`<body>`/`<div id="{appId}">` further down, carrying these
        // attributes. An app that themes with
        // `head({ bodyAttrs: { class: 'dark' } })` has a `.dark .x` rule that
        // the fragment alone proves unused, and the same goes for any rule
        // anchored on the app root.
        extraCss = await purgeCssForPages(
          extraCss,
          pageResults.map(p => ({
            html: p.html,
            // The same `appId` handed to `htmlShellFn` below. It wraps the
            // fragment in `<div id="{appId}">`, so without this every
            // `#app ...` rule is proven unused and dropped.
            appId: config.appId,
            htmlAttrs: (p.head as HeadState).htmlAttrs,
            bodyAttrs: (p.head as HeadState).bodyAttrs,
          }))
        );
        // Second pass, over what the first one left. Ordering is load-bearing:
        // a channel variable is dead only once the unused utility rule that
        // referenced it has gone, so running this first would keep the whole
        // family.
        //
        // The attribute values join the page HTML, and the asymmetry with the
        // rule purge above is the reason: a RULE in `extraCss` that no element
        // matches really is unused, but a DECLARATION can be consumed from
        // anywhere in the document — `bodyAttrs: { style: 'color:var(--x)' }`
        // included. Anything consuming it from OUTSIDE the document, such as an
        // author-supplied `<link rel="stylesheet">`, needs
        // `keepCustomProperties` in `pithy.config.ts`.
        extraCss = purgeDeadCustomProps(extraCss, {
          safelist: livePropSafelist(config, vite.config.plugins),
          htmlSources: collectHtmlSources(
            pageResults.map(p => ({
              html: p.html,
              head: p.head as HeadState,
            })),
            sprite
          ),
        });
        const after = Buffer.byteLength(extraCss, 'utf-8');
        if (after < before) {
          console.log(
            `  Purged unused CSS: ${(before / 1024).toFixed(1)} KB -> ` +
              `${(after / 1024).toFixed(1)} KB`
          );
        }
      }
    }

    // ── Write output files ──

    if (!hydrate) {
      // `build.copyPublicDir: false` is an explicit opt-out that `vite build`
      // honours, so hydrate output omits these. Copying anyway would ship
      // assets the caller excluded, in the one mode they cannot check.
      const copied = vite.config.build.copyPublicDir
        ? copyPublicAssets(vite.config.publicDir, outDir)
        : [];
      if (copied.length > 0) {
        console.log(
          `\n  Copied ${copied.length} public asset(s) to the output.`
        );
      }
    }

    // Asked of `publicDir` itself, not of the copied output: in hydrate mode
    // Vite's own client build does the copying, so nothing here would see it.
    const publicCopy = publicCopySource(hydrate, clientBuild, {
      publicDir: vite.config.publicDir,
      copyPublicDir: vite.config.build.copyPublicDir,
    });
    const hasAuthoredNotFound = isAuthoredPublicFile(
      publicCopy,
      NOT_FOUND_OUTPUT.entry
    );

    let notFoundEntry: string | null = null;
    console.log('\nWriting portable static files...');
    const entryOwners = new Map<string, EntryOwner>();
    for (const page of pageResults) {
      const { html, head, state } = page;
      const { routePath, entry } = page.job;
      const fullHtml = htmlShellFn({
        html,
        head: withNotFoundRobots(head as HeadState, page.job),
        state: hydrate ? state : undefined,
        scripts,
        styles,
        criticalCss: extraCss,
        appId: config.appId,
      });

      // Reject traversal segments — consistent with ssg.ts renderPage()
      const segments = routePath.replace(/^\//, '').split('/');
      if (segments.some(s => s === '..' || s === '.')) {
        failed.push({
          path: routePath,
          error: new Error(
            `Path traversal detected: "${routePath}" contains ".." or "." segments`
          ),
        });
        continue;
      }

      const { html: finalOutput, missingIcons } = finalizeForOutput(
        fullHtml,
        page.job,
        { relativeLinks, hydrate, sprite }
      );

      if (missingIcons.length > 0) {
        console.warn(
          `  WARN      ${routePath}  -- ${missingIcons.length} icon(s) referenced but absent ` +
            `from the sprite (${missingIcons.join(', ')}); they will render empty.`
        );
      }

      // `/About` and `/about` are two names on ext4 and one file on APFS and
      // NTFS — writing both silently ships whichever rendered last.
      // A hand-authored `public/404.html` is an explicit not-found document;
      // the generated one is inferred from the presence of a catch-all route.
      // Explicit wins, and this is the only way to opt out of generation.
      //
      // Scoped to the 404 on purpose: every other entry comes from a route the
      // author actually created, and page-wins is the long-standing behaviour
      // there. Only the 404 is emitted without anyone asking for it, so only
      // the 404 needs a way to say no.
      if (entry === NOT_FOUND_OUTPUT.entry && hasAuthoredNotFound) {
        console.warn(
          `  SKIP      ${routePath}  -- public/${NOT_FOUND_OUTPUT.entry} exists, so the ` +
            `hand-authored document is kept and the generated one discarded.`
        );
        continue;
      }

      const owner = entryOwners.get(entryCollisionKey(entry));
      if (owner !== undefined) {
        const detail =
          owner.entry === entry
            ? `both write to "${entry}"`
            : `write to "${owner.entry}" and "${entry}", which are one file on a filesystem that ignores case or Unicode normalization`;
        const error = new Error(
          `Output collision: paths "${owner.path}" and "${routePath}" ${detail}`
        );
        console.log(`  FAIL      ${routePath}  -- ${error.message}`);
        failed.push({ path: routePath, error });
        continue;
      }
      entryOwners.set(entryCollisionKey(entry), { path: routePath, entry });

      const absFile = path.resolve(outDir, entry);
      fs.mkdirSync(path.dirname(absFile), { recursive: true });
      fs.writeFileSync(absFile, finalOutput, 'utf-8');

      const sizeKb = (Buffer.byteLength(finalOutput, 'utf-8') / 1024).toFixed(
        1
      );
      console.log(`  ${routePath}  ->  ${entry}  (${sizeKb} KB)`);
      // The not-found document is reported separately: it has no route path,
      // so listing it as `/404` invents a route, and an app that really does
      // define `/404` would appear twice with no way to tell the entries apart.
      if (page.job.linkBase === null) {
        notFoundEntry = entry;
      } else {
        rendered.push(routePath);
      }
    }

    const shells: string[] = [];
    const shellClaim = claimShellEntries(shellPlan.jobs, entryOwners, entry =>
      isAuthoredPublicFile(publicCopy, entry)
    );
    const shellBase = clientBuild.base ?? '/';
    // A relative base cannot resolve at every depth a shell answers.
    if (
      shellClaim.claimed.length > 0 &&
      !/^(?:\/|[a-z][a-z\d+.-]*:)/i.test(shellBase)
    ) {
      shellClaim.errors.push(
        `SPA shells need an absolute Vite \`base\`; the client build uses ` +
          `${JSON.stringify(shellBase)}.`
      );
      shellClaim.claimed = [];
    }
    for (const message of shellClaim.errors) {
      console.log(`  FAIL      ${message}`);
      buildFailures.push({ stage: 'spa-shell', error: new Error(message) });
    }
    for (const shell of shellClaim.claimed) {
      const { html: shellHtml } = renderShellDocument(htmlShellFn, {
        head: resolvePageHead(shellHead, {}, {}),
        scripts,
        styles,
        // The PRODUCTION base: the serve-mode one drops a CDN origin and
        // ignores a base that depends on the command or mode.
        base: shellBase,
        headBase: vite.config.base,
        appId: config.appId,
        sprite,
      });
      const absFile = path.resolve(outDir, shell.entry);
      fs.mkdirSync(path.dirname(absFile), { recursive: true });
      fs.writeFileSync(absFile, shellHtml, 'utf-8');
      console.log(`  ${shell.path}  ->  ${shell.entry}  (SPA shell)`);
      shells.push(shell.entry);
    }

    const totalTime = performance.now() - startTime;
    const totalTimeSec = (totalTime / 1000).toFixed(2);

    console.log(`\n--- Results ---`);
    console.log(`  Mode:     ${mode}`);
    const pageJobCount = renderJobs.filter(j => j.linkBase !== null).length;
    // `rendered` holds route paths and `pageJobCount` counts the jobs that have
    // one, so the first can never exceed the second. It did: a one-token edit
    // that treated the 404 job as an ordinary page printed `Rendered: 3/2` and
    // nothing objected. An impossible ratio is a wiring bug, and the output is
    // already wrong by the time it prints — so say so rather than print it.
    if (rendered.length > pageJobCount) {
      throw new Error(
        `SSG internal invariant violated: wrote ${rendered.length} page(s) from ` +
          `${pageJobCount} page job(s). The not-found job is being counted as an ` +
          `ordinary page, so its entry and link base are wrong too.`
      );
    }
    console.log(`  Rendered: ${rendered.length}/${pageJobCount}`);
    if (notFoundEntry) {
      console.log(`  Not found: ${notFoundEntry}`);
    }
    if (shells.length > 0) {
      console.log(`  Shells:   ${shells.join(', ')}`);
    }
    reportLayoutDiagnostics();
    console.log(`  Failed:   ${failed.length}`);
    console.log(`  Time:     ${totalTimeSec}s`);
    console.log(`  Output:   ${outDir}`);
    if (clientBuild.script) {
      console.log(`  Client:   ${clientBuild.script}`);
    }
    console.log(`\n  Open in browser: ${path.resolve(outDir, 'index.html')}`);
    console.log(
      `  Or serve:        npx serve ${path.relative(root, outDir)} -p 3939\n`
    );

    if (failed.length > 0) {
      console.log('Failed routes:');
      for (const f of failed) {
        console.log(`  ${f.path}: ${f.error.message}`);
      }
      // No `--allow-partial` hint here. `buildSSG()` is a library API and
      // cannot see whether the flag was passed, so an unconditional hint
      // printed even when it HAD been — directly contradicting the note
      // `endCliProcess()` prints two lines later. The CLI knows; it tells.
      console.log('');
    }

    if (buildFailures.length > 0) {
      // Printed after the route list so it is the last thing on screen: it
      // applies to every page above it, and --allow-partial does not waive it.
      console.error('Build failures (not waived by --allow-partial):');
      for (const f of buildFailures) {
        console.error(`  ${f.stage}: ${f.error.message}`);
      }
      console.error('');
    }

    return {
      rendered,
      notFound: notFoundEntry,
      shells,
      failed,
      buildFailures,
      totalTime,
    };
  } finally {
    // The icon registry is module-singleton state the UI Kit documents as
    // client-only. A build-time SSG run is a legitimate exception, but leaving
    // it populated would leak into anything sharing the process — a watch-mode
    // rebuild, a test run, a second buildSSG() for a different app.
    await clearSpriteForSsg(vite).catch(() => {});
    await vite.close();
  }
}
