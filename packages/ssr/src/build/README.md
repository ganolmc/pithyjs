# SSG Build Pipeline

The build module provides **Static Site Generation (SSG)** - pre-rendering routes to HTML files at build time. This eliminates the need for a server at runtime; generated files can be served from any CDN or static host.

## Overview

The build module consists of:

1. **[ssg.ts](ssg.ts)** - Core SSG pipeline: path collection, rendering, and file output
2. **[vite-ssg.ts](vite-ssg.ts)** - `buildSSG()`, what the `pithy-ssg` CLI runs: the
   same pipeline driven by a live Vite dev server, plus CSS collection and icon-sprite
   inlining
3. **[sprite-ssg.ts](sprite-ssg.ts)** - Registers the app's icon sprite for SSR (apps do
   that from `src/main.ts`, which never runs server-side) and parses its `<symbol>`s so
   `@pithyjs/shared/sprite` can fold the used ones into each page. Static mode only —
   hydrate output keeps the external asset reference the client build emits.
4. **[shell-head.ts](shell-head.ts)** - Reads the `<title>` the app declares in its HTML
   shell and layers it under both existing head sources, so a page that names itself
   still wins and one that names nothing inherits rather than shipping untitled.

> **Rebuild this package before judging an artifact.** The `pithy-ssg` bin runs from
> `dist/`, so an `out/` built against a stale `dist` shows you an older pipeline. Two
> defects have been misdiagnosed this way — a fix that appeared not to work, and an
> already-fixed icon bug re-filed as open. `pnpm --filter @pithyjs/ssr run build` first,
> then measure `out/`, and remember that the dev server and `vite build` both render
> correctly in cases where the static artifact does not.

## How It Works

```
┌─────────────────────────────────────────────────────────────┐
│                   generateStaticSite()                        │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  1. COLLECT PATHS                                            │
│     ┌─────────────────────────────────────────────────────┐ │
│     │  Option A: Explicit paths                            │ │
│     │    paths: ['/', '/about', '/blog/hello']             │ │
│     │                                                      │ │
│     │  Option B: Auto-detect from route tree               │ │
│     │    collectStaticPaths(routes) walks the tree:        │ │
│     │      /           ✅ static + has page → collect      │ │
│     │      /about      ✅ static + has page → collect      │ │
│     │      /blog/:slug ❌ dynamic → skip                   │ │
│     │      /docs/*     ❌ catch-all → skip                 │ │
│     └─────────────────────────────────────────────────────┘ │
│                        ↓                                      │
│  2. RENDER EACH PAGE                                         │
│     ┌─────────────────────────────────────────────────────┐ │
│     │  For each path (e.g., '/about'):                     │ │
│     │                                                      │ │
│     │  renderToString({ url: '/about', App })              │ │
│     │    → { html, head, state, redirectTo }               │ │
│     │                                                      │ │
│     │  If redirectTo is set → skip file write              │ │
│     │  Otherwise → wrap with htmlShell()                   │ │
│     └─────────────────────────────────────────────────────┘ │
│                        ↓                                      │
│  3. WRITE TO DISK                                            │
│     ┌─────────────────────────────────────────────────────┐ │
│     │  /           → dist/index.html                       │ │
│     │  /about      → dist/about/index.html                 │ │
│     │  /blog/hello → dist/blog/hello/index.html            │ │
│     └─────────────────────────────────────────────────────┘ │
│                        ↓                                      │
│  4. RETURN RESULTS                                           │
│     { rendered: [...], failed: [...], totalTime: 342ms }     │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

## Public API

### generateStaticSite(options)

Generate a static site by pre-rendering routes to HTML files.

**Signature:** `(options: GenerateStaticSiteOptions) => Promise<SSGResult>`

```typescript
import { generateStaticSite } from '@pithyjs/ssr/server';

const result = await generateStaticSite({
  outDir: './dist',
  App: MyApp,
  paths: ['/', '/about', '/blog/post-1'],
  scripts: ['/entry-client.js'],
  styles: ['/app.css'],
});

console.log(`Rendered ${result.rendered.length} pages in ${result.totalTime}ms`);
```

### GenerateStaticSiteOptions

| Option    | Type                    | Default  | Description                                                                                               |
| --------- | ----------------------- | -------- | --------------------------------------------------------------------------------------------------------- |
| `outDir`  | `string`                | Required | Output directory for generated HTML files                                                                 |
| `App`     | `Component`             | Required | Root component to render                                                                                  |
| `paths`   | `string[]`              | -        | Explicit paths to pre-render (takes priority over `routes`)                                               |
| `routes`  | `RouteNode[]`           | -        | Route tree for auto-detecting static paths, and for finding the top-level catch-all that backs `404.html` |
| `base`    | `string`                | -        | Base URL to prepend to asset paths (e.g., `'/my-app'`)                                                    |
| `scripts` | `string[]`              | `[]`     | Script URLs to include in generated HTML                                                                  |
| `styles`  | `string[]`              | `[]`     | Stylesheet URLs to include in generated HTML                                                              |
| `onPage`  | `(path, html) => void`  | -        | Callback for each successfully rendered page                                                              |
| `onError` | `(path, error) => void` | -        | Callback on render error                                                                                  |

### SSGResult

```typescript
interface SSGResult {
  rendered: string[];                        // ROUTE paths successfully rendered
  notFound: string | null;                   // Entry the 404 was written to, or null
  failed: Array<{ path: string; error: Error }>; // Paths that failed with errors
  totalTime: number;                         // Total build time in milliseconds
}
```

`rendered` lists route paths only. The site-wide not-found document has none —
it is rendered at a synthetic URL and written to a fixed filename — so it is
reported separately as `notFound`.

## Path Collection

### How collectStaticPaths Works

When `routes` is provided instead of explicit `paths`, the function walks the route tree applying these rules:

| Route Type            | Default   | With `prerender: true`                     | With `prerender: false` |
| --------------------- | --------- | ------------------------------------------ | ----------------------- |
| Static (`/about`)     | Collected | Collected                                  | Skipped                 |
| Dynamic (`/blog/:id`) | Skipped   | Skipped (can't auto-generate param values) | Skipped                 |
| Catch-all (`/docs/*`) | Skipped   | Skipped (can't auto-generate param values) | Skipped                 |
| Layout-only (no page) | Skipped   | Skipped                                    | Skipped                 |

Dynamic and catch-all routes require explicit `paths` because the build system cannot know what parameter values exist. The `prerender: true` config on dynamic routes signals intent but does not enable auto-collection.

A catch-all is still excluded here even though the build emits a `404.html` from it — that is a separate step, not a widening of this table. See [The site-wide `404.html`](#the-site-wide-404html).

Routes configure prerender behavior in `+config.ts`:

```typescript
// routes/admin/+config.ts
export const prerender = false;  // Exclude from SSG even though it's static
```

### Path-to-File Mapping

URL paths are converted to a clean URL directory structure:

| URL Path            | File Path                     |
| ------------------- | ----------------------------- |
| `/`                 | `index.html`                  |
| `/about`            | `about/index.html`            |
| `/blog/post-1`      | `blog/post-1/index.html`      |
| `/docs/api/signals` | `docs/api/signals/index.html` |

One file breaks that pattern: the site-wide not-found document is written to `404.html` at the output **root**, never `404/index.html`.

Links are rewritten to match: `href="/about"` on `/blog/post-1` becomes `../../about/index.html`. A link to a fragment of the page it sits on (`/about#team` on `/about`) stays a bare `#team`, so it scrolls instead of reloading. That exception is skipped when the page has a `<base>`, because a bare fragment resolves against it.

### The site-wide `404.html`

When the app has a **top-level** catch-all route (`src/routes/[...slug]/`, which the scanner turns into the pattern `/*`), the build renders it one extra time and writes it to `404.html` at the root of `outDir`:

| Output     | Rendered from                                  |
| ---------- | ---------------------------------------------- |
| `404.html` | The top-level catch-all route's page component |

Netlify, Vercel, GitHub Pages and Cloudflare Pages serve a root `404.html` for an unmatched URL with no per-host configuration. S3 serves it only once the bucket's static-website endpoint sets `ErrorDocument: 404.html`. Either way the document is the prerequisite, and emitting it is the one framework-side half of the answer. It covers the **cold** hit — a URL typed into the address bar, answered by the host before any client JS runs. In-app navigation to an unknown URL is already handled by the client router in hydrate mode.

Emission is automatic; there is no config key. The rules:

- **Only a top-level catch-all qualifies.** A nested one (`/admin/*`) answers only for URLs beneath its own prefix, so it cannot stand in as the site-wide not-found document and is ignored.
- **No catch-all at all is a complete no-op.** No file is written, nothing is reported as failed, and the build still exits 0.
- **More than one top-level catch-all** (which the file scanner cannot produce) resolves to the first in depth-first traversal order, deterministically. It is not an error.

- **A hand-authored `public/404.html` wins.** It is an explicit not-found document; the generated one is inferred from the presence of a catch-all. Placing the file is the way to opt out of generation.
- **A catch-all that renders no content is skipped**, with a warning. A page that portals its UI to `document.body` leaves an inert placeholder in the outlet, and writing that would ship the app shell as the not-found page.
- **The generated document gets `<meta name="robots" content="noindex">`**, unless the page set a robots directive itself. `404.html` is a crawlable URL and inherits the shell's `<title>`, so without it search engines index a duplicate of the home page.

The document's links are kept **absolute**, and this is the one place where that differs from every other page. Ordinary pages are served at one known URL, so their `../` counts are computable. A 404 is served at whatever URL the visitor mistyped, and a browser resolves relative URLs against the **request**, not against the file's location on disk — so `assets/app.js` is correct for `/nope` and wrong for `/nope/`, `/docs/whatever` and `/blog/2024/old-post`. No fixed depth works, so `RenderJob.linkBase` is `null` for this document and relativisation is disabled for it regardless of the build's `relativeLinks` setting.

The rendered result reports the document separately from the pages: `rendered` lists route paths only, and the entry the 404 was written to appears as `notFound` (`null` when none was emitted).

**The two write paths are not at parity.** `buildSSG()` (what `pithy-ssg` runs) implements every rule above. `generateStaticSite()` implements only the first three — the emission itself, the top-level-only restriction, and the no-op case. It does **not** skip a contentless catch-all, does **not** add `noindex`, and does **not** honour `public/404.html`; it also never relativises links at all, so the absolute-URL rule does not arise for it.

They also differ in how they reach the document, which shows only for an app defining both a catch-all and a literal `/404` page: `buildSSG()` renders the catch-all node it found, while `generateStaticSite()` takes an `App` rather than a node, so its only lever is the URL and the app's own router resolves `/404` to the literal page. Both emit a full document with the app's chrome.

`pnpm preview:ssg` exercises the emitted document: the preview plugin answers an unmatched URL with `out/404.html` at status 404, the way a static host does.

### SPA shells (`ssg.shells`)

A part of the app that should not be prerendered at all — typically everything behind sign-in — can be served from one client shell instead:

```ts
// pithy.config.ts
export default defineConfig({ ssg: { shells: ['/app'] } });
```

`buildSSG()` then writes `app/index.html` after every page: the shell file's head, a `<link rel="stylesheet">` for every client CSS file, the module script, an empty app root and **no** hydration state, so `bootstrap()` mounts fresh. Point the host's rewrite for `/app/**` at it.

- **Links stay absolute**, as for the 404 (`linkBase: null`): one shell answers every URL under its path, at any depth. Asset URLs carry the `base` the production client build resolved (`/mybase/assets/…` under `base: '/mybase/'`, the full URL for a CDN base, a build-only base included), not the serve-mode one. Head URLs are moved onto it as `vite build` would; relative ones (`favicon.svg`) are resolved against it, unless the head sets `<base>`, in which case they are left alone with a warning. A relative `base` (`./`) fails the build: no relative URL resolves at every depth.
- **`noindex` by default.** The shell gets `<meta name="robots" content="noindex">` unless the head sets robots itself: it has no content, and the host answers arbitrary URLs under its path with it — an unknown one included, at 200 (a soft 404; only the client router knows the route table).
- **Hydrate mode only.** A static build warns and writes no shell — it would be empty without JavaScript.
- **The shell takes over its routes.** Static routes at or below a shell's URL path (`/app`, `/app/atoms` under `/app`, compared as written) are not prerendered, with no `config.ts` needed; a root shell `/` takes only `/`. `/App/report` and `/app./x` are outside that prefix and stay prerendered. `excludeShellPaths()` makes that decision.
- **Build failures** (`spa-shell`, not waived by `--allow-partial`): a covered route whose config sets `prerender = true`; an entry that is not a literal path (`/app/:id`, `app`, `/app?x`, `//`, `/a%2Fb`, a segment ending in `.` or a space); two entries, or a shell and a page, that write one file on a case-insensitive disk (`/app` and `/App`); a shell that would overwrite a file the production client build copied from `publicDir` (its own `publicDir` and `build.copyPublicDir`, which can differ from serve mode's); and a relative `base`. `planShellJobs()` and `claimShellEntries()` check the files.

The written entries are reported as `shells` in the result.

## Usage Examples

### Auto-detect from Route Tree

```typescript
import { generateStaticSite } from '@pithyjs/ssr/server';
import { routes } from './routes';
import App from './App';

const result = await generateStaticSite({
  outDir: './dist',
  App,
  routes,
  scripts: ['/entry-client.js'],
  styles: ['/app.css'],
});
```

### Explicit Paths (Including Dynamic Routes)

```typescript
const result = await generateStaticSite({
  outDir: './dist',
  App,
  paths: [
    '/',
    '/about',
    '/blog/hello-world',    // Dynamic route with known slug
    '/blog/getting-started', // Another known slug
  ],
  scripts: ['/entry-client.js'],
});
```

### With Base URL (Subdirectory Deployment)

```typescript
const result = await generateStaticSite({
  outDir: './dist',
  App,
  paths: ['/', '/about'],
  base: '/my-app',
  scripts: ['/entry.js'],  // Becomes /my-app/entry.js in output
  styles: ['/app.css'],    // Becomes /my-app/app.css in output
});
```

### With Progress Callbacks

```typescript
const result = await generateStaticSite({
  outDir: './dist',
  App,
  paths: ['/', '/about', '/contact', '/blog'],
  scripts: ['/entry-client.js'],
  onPage: (path, html) => {
    console.log(`  ✅ ${path} (${html.length} bytes)`);
  },
  onError: (path, error) => {
    console.error(`  ❌ ${path}: ${error.message}`);
  },
});

console.log(`\nRendered ${result.rendered.length}/${result.rendered.length + result.failed.length} pages`);
```

## The `pithy-ssg` CLI

```bash
pithy-ssg                  # static HTML only (no JS)
pithy-ssg --hydrate        # static HTML + client JS
pithy-ssg --allow-partial  # exit 0 even if some routes failed to render
pithy-ssg --help           # print usage and exit
```

Unrecognised arguments are warned about and ignored — they never fail the build,
but they are never swallowed silently either, because `--allow-partials` (plural)
would otherwise give you a strict build you believed was permissive.

Parsing lives in [`cli-args.ts`](cli-args.ts) rather than in `cli.ts`, because
`cli.ts` runs a build on import and so cannot be imported by a test.

### `--allow-partial`

**Default: OFF.** With no flag, one route that fails to render makes the command
exit 1.

The flag changes the **exit status and nothing else**. The pages that rendered
were already written to disk either way: the render loop collects a throwing
route into `result.failed` and carries on, and page writing happens afterwards.
What the flag buys is the ability to say "I know that route is broken, show me
the other nineteen" without the command reporting total failure.

|                   | Routes failed | Exit                                  |
| ----------------- | ------------- | ------------------------------------- |
| (no flag)         | 0             | 0                                     |
| (no flag)         | ≥1            | 1                                     |
| `--allow-partial` | 0             | 0                                     |
| `--allow-partial` | ≥1            | 0, with a note saying the flag is why |

Strict is the default deliberately: CI wants the strict answer and must not have
to remember to ask for it, whereas local iteration on one broken route can say so
explicitly.

### Design-system CSS: when it errors, when it warns

In static mode the export inlines every stylesheet it can find, including the
design system's tokens from `virtual:pithy-design-system`. Losing those is the
single failure that unstyles _every_ page at once — and for a static export
"unstyled" is the finished artifact, because no JavaScript arrives later to fix
it. It used to be one `console.log` line that did not fail the build.

The policy now turns on whether the app registered a design system at all,
decided by asking Vite's plugin container to resolve the virtual id (not by
matching an error message, which a Vite upgrade can reword):

| Situation                                         | Outcome                                                                 |
| ------------------------------------------------- | ----------------------------------------------------------------------- |
| Plugin registered, module loads                   | CSS inlined. Silent.                                                    |
| Plugin registered, module throws or yields no CSS | **Build failure.** Recorded in `result.buildFailures`; the CLI exits 1. |
| No plugin registered                              | Warning only. The build succeeds.                                       |

"Registered" is decided by asking the plugin container to resolve the id, across
both of Vite's spellings — `server.pluginContainer` (deprecated in Vite 6,
removed in Vite 7) and `server.environments.ssr.pluginContainer`. This package
declares `vite: ">=5.0.0"`, so reading only the legacy one would put every Vite 7
consumer on the lenient row without saying so. The two ways of _not_ getting an
answer are given opposite verdicts on purpose: **no container at all** is
lenient (nothing has claimed the id, and nothing can be asked), while a
**throwing `resolveId`** is strict (something is there and it is broken, and a
plugin that throws while resolving will not serve the module either).

The last row is why the check is gated at all. Every app in this repo with an
`ssg` script now registers the plugin, so the row is not protecting one of them
— it is protecting **third-party apps** that legitimately have no design system,
whose builds should not fail for a feature they never opted into.

### Not covered: `--hydrate`

`collectCss()` runs in static mode only — in hydrate mode the client build
extracts CSS into a linked stylesheet instead — so **none of the above applies to
`pithy-ssg --hydrate`**, and this gate cannot fire there.

What protects a hydrate build is different, and simpler: the app imports
`virtual:pithy-design-system` from its client entry, so the tokens are in the
bundle Vite emits, and a failure to resolve that import is a hard build error
from Vite itself — earlier and louder than this gate. That is why the entry
import matters as much as registering the plugin: without it the plugin's only
consumer is `collectCss()`, and the tokens reach the static artifact and nothing
else — not `pnpm dev`, not `vite build`, not `--hydrate`.

`apps/gliora-dashboard` ships `--hydrate` and imports the virtual module.
A hydrate-mode equivalent of this gate, inspecting the emitted stylesheet rather
than the module graph, would still catch a plugin that resolves and emits
nothing; it is not attempted here.

Two properties this deliberately preserves:

- **Pages are still written.** The failure is recorded through a diagnostic
  callback rather than thrown, because `collectCss()` runs _before_ the first
  file is written — a throw would turn a CSS problem into an empty output
  directory, which is strictly worse than the partial output it replaces.
- **`--allow-partial` does not waive it.** That flag is a statement about
  routes. A missing design system is not a partial result; it is a whole broken
  one, and it is counted separately in `result.buildFailures`.

## Behavior Details

### Error Isolation

If one page fails to render, the rest continue. Failures are collected in `result.failed`:

```typescript
const result = await generateStaticSite({ ... });

for (const { path, error } of result.failed) {
  console.error(`Failed to render ${path}: ${error.message}`);
}
```

`buildSSG()` additionally returns `result.buildFailures` — problems that belong
to the export as a whole rather than to one route (see the design-system table
above). The two are kept apart because only route failures are waivable.

### SSR mode spans the whole export, not each render

`buildSSG()` sets `globalThis.__PITHY_SSR__` for the entire export and restores
it afterwards, rather than leaving it to `setupEnvironment()`'s per-render
window. App modules are **evaluated** outside that window — `ssrLoadModule(app)`,
and each route's `imports.page()` — and module evaluation is exactly where a
module-level reference to a DOM global lives.

This is what makes `isSSRMode()` trustworthy at module scope, which is the only
place some guards can go. `class X extends HTMLElement` evaluates its `extends`
clause the instant the module loads; no guard inside the class body can run
first. `apps/playground`'s `<pithy-demo>` element hit exactly that and killed its
route with `ReferenceError: HTMLElement is not defined`.

Guard with `isSSRMode()`, never with `typeof someDomGlobal !== 'undefined'`:
`setupEnvironment()` installs a long allowlist of happy-dom globals, so a
`typeof` probe answers "browser" during a static export for most DOM names.

### Redirect Handling

If a component sets `ctx.redirectTo` during render (e.g., auth guard redirecting to `/login`), the page is recorded as rendered but **no file is written**. The `onPage` callback receives an empty string for the HTML.

### Path Deduplication

Duplicate paths are rendered only once:

```typescript
// Only renders '/' and '/about' once each
generateStaticSite({
  paths: ['/', '/', '/about', '/about'],
  ...
});
```

### Base URL Normalization

The `base` option handles edge cases:

- Trailing slashes are normalized (`/my-app/` → `/my-app`)
- Assets already prefixed with base are not double-prepended
- Both absolute (`/entry.js`) and relative (`entry.js`) asset paths are supported

### Sequential Rendering

Pages are rendered one at a time. Each `renderToString()` call sets up and tears down shared happy-dom globals (`document`, `window`), so concurrent calls within the same thread would conflict. For concurrent rendering, use `SSRWorkerPool` from `@pithyjs/ssr/server` — each worker has its own isolated DOM environment.

## Integration with SSR Lifecycle

```
BUILD TIME                              RUNTIME
─────────────────────────────           ─────────────────────────────

generateStaticSite()                    Browser requests /about
  │                                       │
  ├─ renderToString()                     ├─ CDN serves about/index.html
  │   └─ happy-dom + SSR context          │   (instant, no server)
  │                                       │
  ├─ htmlShell()                          ├─ entry-client.js loads
  │   └─ <!DOCTYPE html>...               │
  │      window.__PITHY__ = {...}       ├─ hydrate() reads __PITHY__
  │                                       │   └─ Attaches signals & events
  ├─ fs.writeFile()                       │
  │   └─ dist/about/index.html            └─ Page is interactive
  │
  └─ SSGResult
```

SSG produces the same HTML that SSR would produce for the same URL. The client-side `hydrate()` function works identically regardless of whether the HTML came from SSR or SSG, because both use `renderToString()` + `htmlShell()` + `window.__PITHY__`.

## See Also

- [Server Runtime](../server/README.md) - `renderToString()`, `htmlShell()`, SSR context
- [Client Hydration](../client/README.md) - Client-side hydration with `hydrate()`
- [Shared Module](../shared/README.md) - Head API and shared types
- [Implementation Plan](../../../../docs/ssr/implementation-plan.md) - Full SSR roadmap
