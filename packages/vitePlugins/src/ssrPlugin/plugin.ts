/** @codex
{
  "id": "pithy.vite-plugin-ssr",
  "title": "Vite Plugin for PithyJS SSR",
  "category": "plugin",
  "description": "SSR dev server plugin with auto-mode (pithy.config.ts) and legacy mode (entry-server.ts) for server-side rendering.",
  "since": "0.0.1",
  "stability": "experimental",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "ssr-plugin.test.ts" },
    "integration": { "required": false, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import type { Plugin, ViteDevServer } from 'vite';
import type { IncomingMessage, ServerResponse } from 'http';
import { existsSync } from 'fs';
import { join } from 'path';

/**
 * Options for the PithyJS SSR Vite plugin.
 */
export interface PithySSRPluginOptions {
  /**
   * Path to the entry-server module relative to project root.
   * Only used in legacy mode (when pithy.config.ts is not found).
   * Must export a `render(url: string)` function.
   * @default 'src/entry-server.ts'
   */
  entry?: string;

  /**
   * URL patterns to exclude from SSR (served by Vite as-is).
   * Accepts strings (prefix match) or RegExp patterns.
   * RegExp with the `g` (global) flag is handled safely (lastIndex is reset).
   *
   * Built-in exclusions are always applied:
   * - Non-GET/HEAD methods
   * - `/@vite/`, `/@fs/`, `/__vite*`, `/node_modules/`
   * - URLs whose last segment contains a dot (`.js`, `.css`, `.png`, etc.)
   *   **Note:** this also skips dotted path segments like `/api/v2.0`
   * - Requests whose `Accept` header includes neither `text/html` nor `*\/*`
   *   (i.e. `Accept: *\/*` from curl/fetch **is** SSR-rendered)
   */
  exclude?: (string | RegExp)[];

  /** Path to pithy.config module (Vite module ID). @default '/pithy.config' */
  configPath?: string;

  /** Client entry path for hydration script injection in auto mode. @default 'src/main.ts' */
  entryClient?: string;

  /** Enable debug logging */
  debug?: boolean;
}

/**
 * Shape of the legacy entry-server module loaded by `ssrLoadModule()`.
 */
interface EntryServerModule {
  render(url: string): Promise<{
    html: string;
    status: number;
    headers: Record<string, string>;
  }>;
}

/**
 * Determines whether a request should skip SSR and be handled by Vite.
 */
function shouldSkipSSR(
  req: IncomingMessage,
  exclude: (string | RegExp)[]
): boolean {
  const url = req.url ?? '/';
  const method = req.method?.toUpperCase() ?? 'GET';

  // Only SSR GET and HEAD requests
  if (method !== 'GET' && method !== 'HEAD') {
    return true;
  }

  // Built-in: Vite internal paths
  if (
    url.startsWith('/@vite/') ||
    url.startsWith('/@fs/') ||
    url.startsWith('/__vite') ||
    url.includes('/node_modules/')
  ) {
    return true;
  }

  // File extension: last segment contains "." (e.g. .js, .css, .png)
  // Known limitation: dotted path segments like /api/v2.0 are false positives
  const lastSegment = url.split('/').pop() ?? '';
  const pathPart = lastSegment.split('?')[0].split('#')[0]; // strip query + hash
  if (pathPart.includes('.')) {
    return true;
  }

  // Accept header: must include text/html or */*
  const accept = req.headers.accept ?? '';
  if (!accept.includes('text/html') && !accept.includes('*/*')) {
    return true;
  }

  // User-defined exclusion patterns
  for (const pattern of exclude) {
    if (typeof pattern === 'string') {
      if (url.startsWith(pattern)) return true;
    } else {
      pattern.lastIndex = 0; // reset stateful RegExp (global flag safety)
      if (pattern.test(url)) return true;
    }
  }

  return false;
}

/**
 * Escapes HTML special characters to prevent XSS in error pages.
 */
export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

/**
 * Renders a styled error page for SSR failures during development.
 */
function errorPage(error: unknown, url: string): string {
  const err = error instanceof Error ? error : new Error(String(error));
  const stack = escapeHtml(err.stack ?? err.message);
  const escapedUrl = escapeHtml(url);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>SSR Error</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, monospace;
      background: #1a1a2e; color: #e0e0e0; padding: 2rem;
    }
    .container { max-width: 900px; margin: 0 auto; }
    h1 { color: #ff6b6b; font-size: 1.5rem; margin-bottom: 0.5rem; }
    .url { color: #74b9ff; font-size: 0.9rem; margin-bottom: 1.5rem; }
    .stack {
      background: #16213e; border: 1px solid #2d3748; border-radius: 8px;
      padding: 1.5rem; overflow-x: auto; font-size: 0.85rem;
      line-height: 1.6; white-space: pre-wrap; word-break: break-word;
    }
    .hints {
      margin-top: 1.5rem; padding: 1rem; background: #1e2d3d;
      border-radius: 8px; border-left: 3px solid #f39c12;
    }
    .hints h2 { color: #f39c12; font-size: 1rem; margin-bottom: 0.5rem; }
    .hints ul { padding-left: 1.5rem; }
    .hints li { margin-bottom: 0.3rem; font-size: 0.85rem; }
  </style>
</head>
<body>
  <div class="container">
    <h1>SSR Render Error</h1>
    <div class="url" data-testid="error-url">URL: ${escapedUrl}</div>
    <div class="stack" data-testid="error-stack">${stack}</div>
    <div class="hints">
      <h2>Troubleshooting</h2>
      <ul>
        <li>Ensure all imports resolve correctly</li>
        <li>Look for browser-only APIs used during server rendering (window, document)</li>
        <li>Check the terminal for additional error details</li>
      </ul>
    </div>
  </div>
</body>
</html>`;
}

// =============================================================================
// Auto-render mode (no entry-server.ts needed)
// =============================================================================

/**
 * Design-system modules already initialized. Keyed by module, not a flag:
 * each Vite server (a restart included) evaluates its own copy.
 */
const initializedDesignSystems = new WeakSet<object>();

/**
 * Render a request using pithy.config.ts — auto-discovers routes,
 * loads the App shell, matches URL to page component, and returns
 * full HTML document.
 */
async function autoRender(
  server: ViteDevServer,
  url: string,
  configPath: string,
  entryClient: string,
  debug: boolean
): Promise<{ html: string; status: number; headers: Record<string, string> }> {
  // Load app modules through Vite (HMR-aware, always fresh)
  const configMod = await server.ssrLoadModule(configPath);
  const config = configMod.default ?? {};

  const routesMod = await server.ssrLoadModule('virtual:pithy/routes.gen');
  const routes = routesMod.routes;

  // Normalize app path to root-absolute Vite module ID (e.g. /src/App)
  const rawAppPath: string = config.app ?? '/src/App';
  const appPath = rawAppPath.replace(/^\.\//, '/').replace(/^(?!\/)/, '/');
  const appMod = await server.ssrLoadModule(appPath);
  const App = appMod.default;

  if (!App) {
    throw new Error(
      `[pithy-ssr] App module "${appPath}" has no default export.\n` +
        `  Check the "app" path in pithy.config.ts (current: "${rawAppPath}").`
    );
  }

  const ssrServerMod = await server.ssrLoadModule('@pithyjs/ssr/server');
  const renderToString = ssrServerMod.renderToString;
  const htmlShellFn = ssrServerMod.htmlShell;
  const mergeHeadFn = ssrServerMod.mergeHead;
  const injectIntoOutletFn = ssrServerMod.injectIntoOutlet;
  const wrapInLayoutsFn = ssrServerMod.wrapInLayouts;

  const routerMod = await server.ssrLoadModule('@pithyjs/router');
  const { findBestMatch, findLayoutChain } = routerMod;
  // Only page-bearing routes are destinations: a layout-only node shares its
  // pattern with a route it wraps
  const findRouteByPattern =
    routerMod.findNavigableRoute ?? routerMod.findRouteByPattern;
  const collectPatterns =
    routerMod.navigablePatterns ?? routerMod.collectPatterns;

  // Load JIT compiler (parse5) for runtime html`` templates.
  // No-op if already loaded; must run before any renderToString() call.
  // Imported from compile/parseHtml directly (not the barrel) to avoid
  // pulling parse5 into client bundles via the barrel re-export chain.
  // Wrapped in try/catch: parse5 is an optional peer dep — AOT-only apps may not have it.
  // Called per request on this server's own module, which memoizes the load;
  // a failure is retried on the next request (e.g. after installing parse5).
  try {
    const parseHtmlMod = await server.ssrLoadModule(
      '@pithyjs/core/compile/parseHtml'
    );
    await parseHtmlMod.loadJITCompiler();
  } catch (err) {
    // parse5 not installed — fine for AOT-only apps where all templates are pre-compiled.
    // Log so genuine load errors (corrupt install, version mismatch) aren't invisible.
    console.warn(
      '[pithy:ssr] Could not load JIT compiler (parse5). AOT-only apps can ignore this.',
      err
    );
  }

  // Initialize design system if configured — creates the ThemeManager
  // singleton so components calling getThemeManager() don't crash.
  // Once per module, so the ThemeManager is not destroyed/recreated per request.
  if (config.designSystem) {
    const dsMod = await server.ssrLoadModule('@pithyjs/design-system');
    if (!initializedDesignSystems.has(dsMod)) {
      dsMod.initDesignSystem(config.designSystem);
      initializedDesignSystems.add(dsMod);
    }
  }

  // Parse URL
  const { pathname } = new URL(url, 'http://localhost');

  // Match URL to a route (pass router config for trailingSlash, etc.)
  const allPatterns = collectPatterns(routes);
  const match = findBestMatch(pathname, allPatterns, config.router ?? {});

  // Parse query string for state serialization
  const parsedUrl = new URL(url, 'http://localhost');
  const queryParams: Record<string, string> = {};
  parsedUrl.searchParams.forEach((v, k) => {
    queryParams[k] = v;
  });

  let pageHtml = '';
  let pageHead: Record<string, unknown> | null = null;
  let pageState: Record<string, unknown> | null = null;
  let status = 200;

  if (match) {
    const routeNode = findRouteByPattern(routes, match.pattern);
    if (routeNode?.imports?.page) {
      try {
        const renderPage = async () => {
          const pageMod = await routeNode.imports.page();
          const PageComponent = pageMod.default;
          if (!PageComponent) {
            throw new Error(
              `[pithy-ssr] Page module for route "${match.pattern}" has no default export.`
            );
          }
          return renderToString({
            url,
            App: PageComponent,
            params: match.params ?? {},
            query: queryParams,
          });
        };
        // Layouts render outermost first and the page last, so a layout gate
        // (auth, feature flag) redirects or sets 403/404 before the page is
        // imported or rendered.
        const result = wrapInLayoutsFn
          ? await wrapInLayoutsFn(
              findLayoutChain
                ? findLayoutChain(routes, routeNode).map(
                    (n: { imports: { layout: unknown } }) => n.imports.layout
                  )
                : [],
              renderPage,
              (Layout: unknown) =>
                renderToString({
                  url,
                  App: Layout,
                  params: match.params ?? {},
                  query: queryParams,
                }),
              config.outletId ?? 'outlet',
              '[pithy-ssr]'
            )
          : await renderPage().then(
              (page: { html: string; status?: number }) => ({
                ...page,
                page,
              })
            );
        if (result.redirectTo) {
          return {
            html: '',
            status: result.status ?? 302,
            headers: { Location: result.redirectTo },
          };
        }
        pageHtml = result.html;
        pageHead = result.page.head;
        pageState = result.page.state;
        status = result.status ?? 200;
      } catch (err) {
        if (debug) {
          console.error(
            `[pithy-ssr] Error rendering page for ${pathname}:`,
            err
          );
        }
        throw err;
      }
    } else {
      // Route matched but has no page component (e.g. layout-only) — treat as 404
      status = 404;
      if (debug) {
        console.log(
          `[pithy-ssr] Route ${match.pattern} has no page component — rendering shell only (404)`
        );
      }
    }
  } else {
    status = 404;
    if (debug) {
      console.log(
        `[pithy-ssr] No route match for ${pathname} — rendering shell only (404)`
      );
    }
  }

  // Render App shell with same params/query as the page render
  // so layouts reading SSR context get consistent values
  const shellResult = await renderToString({
    url,
    App,
    params: match?.params ?? {},
    query: queryParams,
  });
  const shellHtml = shellResult.html;

  // Merge head: page head takes priority over shell head
  const mergedHead = pageHead
    ? mergeHeadFn(shellResult.head, pageHead)
    : shellResult.head;

  // Inject page into shell outlet
  const outletId = config.outletId ?? 'outlet';
  const combinedHtml = pageHtml
    ? injectIntoOutletFn(shellHtml, pageHtml, outletId, '[pithy-ssr]')
    : shellHtml;

  // Use page state from renderToString (has params, query, loaderData)
  // or fall back to shell state for 404 / shell-only pages.
  // Status is communicated via HTTP, not serialized state.
  const serializedState = pageState ?? shellResult.state;

  // Wrap in full HTML document
  const fullHtml = htmlShellFn({
    html: combinedHtml,
    head: mergedHead,
    state: serializedState,
    scripts: [`/${entryClient.replace(/^[/\\]+/, '')}`],
    appId: config.appId,
  });

  return { html: fullHtml, status, headers: {} };
}

// =============================================================================
// Plugin
// =============================================================================

/**
 * Vite plugin that adds SSR middleware to the dev server.
 *
 * **Auto mode (recommended):** If `pithy.config.ts` exists at the project root,
 * the plugin auto-discovers routes, renders the App shell + page components,
 * and serves SSR'd HTML. No entry files needed — just `pithy.config.ts` and `main.ts`.
 *
 * **Legacy mode:** Falls back to loading `entry-server.ts` (or custom `entry`)
 * if `pithy.config.ts` is not found.
 *
 * @example
 * ```ts
 * import { pithySSR } from '@pithyjs/vite-plugin';
 *
 * export default defineConfig({
 *   plugins: [
 *     pithySSR({ debug: true }),
 *   ],
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.vite-plugin-ssr","name":"pithySSR","stability":"experimental","signature":"(options?: PithySSRPluginOptions) => Plugin"} */
export function pithySSR(options: PithySSRPluginOptions = {}): Plugin {
  const {
    entry = 'src/entry-server.ts',
    configPath = '/pithy.config',
    entryClient = 'src/main.ts',
    exclude = [],
    debug = false,
  } = options;

  let root = '';
  let useAutoMode = false;

  // Mutex for SSR renders — setupEnvironment() installs global DOM stubs
  // so concurrent renders in the same process would collide. Requests
  // queue behind the current render instead of crashing.
  let renderLock: Promise<void> = Promise.resolve();

  return {
    name: 'pithy-ssr',

    // One instance per @pithyjs module: see the same setting in @pithyjs/ssr's
    // buildSSG(). Externalized, loadJITCompiler() reaches the wrong copy.
    config() {
      return { ssr: { noExternal: [/^@pithyjs\//] } };
    },

    configResolved(config) {
      root = config.root;

      // Detect mode: auto (pithy.config) or legacy (entry-server.ts)
      // Derive filesystem path from configPath (a Vite module ID like '/pithy.config')
      // Strip leading slash and trailing .ts/.js extension if present
      const configBaseName = configPath
        .replace(/^\//, '')
        .replace(/\.(ts|js)$/, '');
      const configFileTsPath = join(root, `${configBaseName}.ts`);
      const configFileJsPath = join(root, `${configBaseName}.js`);
      const entryPath = join(root, entry.replace(/^[/\\]+/, ''));
      useAutoMode =
        existsSync(configFileTsPath) || existsSync(configFileJsPath);

      if (useAutoMode) {
        if (debug) {
          console.log(`[pithy-ssr] Auto mode: using ${configBaseName}`);
        }
      } else if (existsSync(entryPath)) {
        if (debug) {
          console.log(`[pithy-ssr] Legacy mode: using ${entryPath}`);
        }
      } else {
        // Always warn — mode is determined once at startup
        console.warn(
          `[pithy-ssr] Neither ${configBaseName}.ts/.js nor ${entry} found.\n` +
            `  SSR will fail. Create ${entry} for legacy mode, or\n` +
            `  create ${configBaseName}.ts/.js for auto mode (requires dev server restart).`
        );
      }
    },

    configureServer(server: ViteDevServer) {
      // This process only ever EXECUTES server-side code — it transforms client
      // assets but never runs them — so it is in SSR mode for its whole life,
      // and saying so once is both correct and race-free.
      //
      // It has to be said here rather than left to `setupEnvironment()`, which
      // sets the flag per render. App modules are evaluated OUTSIDE any render
      // (`ssrLoadModule(appPath)` and each route's `imports.page()` below), and
      // module evaluation is exactly where a module-scope DOM reference lives.
      // Without this, `isSSRMode()` read `false` at module scope and a guarded
      // `class X extends HTMLElement` threw `ReferenceError` under `pithySSR()`
      // — the BUG-027 symptom, on the one path its fix did not cover.
      // `buildSSG()` solves the same problem with `withSsrExportFlag()`.
      (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;

      server.httpServer?.on('close', () => {
        delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
      });

      server.middlewares.use(
        async (
          req: IncomingMessage,
          res: ServerResponse,
          next: (err?: unknown) => void
        ) => {
          const url = req.url ?? '/';

          if (shouldSkipSSR(req, exclude)) {
            return next();
          }

          // Serialize renders — setupEnvironment() uses global DOM stubs,
          // so concurrent renders in the same process would collide.
          let releaseRenderLock: () => void;
          const acquireLock = new Promise<void>(resolve => {
            releaseRenderLock = resolve;
          });
          const previousLock = renderLock;
          renderLock = acquireLock;
          await previousLock;

          try {
            if (debug) {
              console.log(`[pithy-ssr] Rendering: ${url}`);
            }

            let result: {
              html: string;
              status: number;
              headers: Record<string, string>;
            };

            if (useAutoMode) {
              // ── Auto mode: render from pithy.config.ts ──
              result = await autoRender(
                server,
                url,
                configPath,
                entryClient,
                debug
              );
            } else {
              // ── Legacy mode: delegate to entry-server.ts ──
              const entryId = `/${entry.replace(/^[/\\]+/, '').replace(/\\/g, '/')}`;
              const mod = (await server.ssrLoadModule(
                entryId
              )) as EntryServerModule;

              if (typeof mod.render !== 'function') {
                throw new Error(
                  `Entry module "${entry}" does not export a render() function`
                );
              }

              result = await mod.render(url);

              if (
                !result ||
                typeof result.html !== 'string' ||
                typeof result.status !== 'number'
              ) {
                throw new Error(
                  `render() must return { html: string, status: number, headers: Record<string, string> }`
                );
              }
            }

            const resultHeaders = result.headers ?? {};

            // Handle redirects (3xx with Location header)
            if (
              result.status >= 300 &&
              result.status < 400 &&
              resultHeaders.Location
            ) {
              res.writeHead(result.status, resultHeaders);
              res.end();
              return;
            }

            const headers: Record<string, string> = {
              'Content-Type': 'text/html; charset=utf-8',
              ...resultHeaders,
            };

            // HEAD requests: send headers only
            if (req.method?.toUpperCase() === 'HEAD') {
              res.writeHead(result.status, headers);
              res.end();
            } else {
              // Inject Vite HMR client via transformIndexHtml
              const transformedHtml = await server.transformIndexHtml(
                url,
                result.html
              );

              res.writeHead(result.status, headers);
              res.end(transformedHtml);
            }

            if (debug) {
              console.log(`[pithy-ssr] Rendered: ${url} (${result.status})`);
            }
          } catch (error) {
            if (error instanceof Error) {
              server.ssrFixStacktrace(error);
            }

            console.error(`[pithy-ssr] Error rendering ${url}:`, error);

            try {
              if (!res.headersSent) {
                res.writeHead(500, {
                  'Content-Type': 'text/html; charset=utf-8',
                });
                res.end(errorPage(error, url));
              } else {
                res.end();
              }
            } catch {
              next(error);
            }
          } finally {
            releaseRenderLock!();
          }
        }
      );
    },
  };
}
