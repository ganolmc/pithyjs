# @pithyjs/ssr

## 0.2.0-beta.38

### Patch Changes

- Updated dependencies [200666a]
  - @pithyjs/router@0.2.0-beta.35

## 0.2.0-beta.37

### Patch Changes

- 8c17cab: Fixes a page that never started in 0.2.0-beta.36. There, the client `bootstrap()` returned a promise that waited for the live page, so an entry file with `await bootstrap()` at the top level could wait forever in a production build: the page's own chunk imports the entry file and waits for it. The exported page looked right, but nothing on it worked. `await bootstrap()` no longer waits for the page.

  To know when the page is live, use the `pithy:hydrated` event or `__PITHY_HYDRATED__`. Both still wait until the router has shown the live page, now also when the server left the outlet empty.

  If you call `hydrate()` yourself, it waits for a promise returned by `onHydrated` only when you pass `outletSelector`.

- Updated dependencies [8c17cab]
  - @pithyjs/router@0.2.0-beta.34

## 0.2.0-beta.36

### Patch Changes

- 07e4630: The client `bootstrap()` keeps the server-rendered content in the router's outlet until the router replaces it. Before, the page went blank and then came back. A route with a loader and the default `loadingPolicy: 'replace'` still shows its loading view while the loader runs. If you call `hydrate()` yourself and then mount a router, pass its outlet as `outletSelector` to get the same.

  The stale-state and version-mismatch warnings appear in development only, so a static page no longer logs one to every visitor an hour after it was built.

  `__PITHY_HYDRATED__` and `pithy:hydrated` now wait until that content has been replaced by the live page, so a click right after them is never lost. `await bootstrap()` waits for the same moment. `onHydrated` may return a promise to wait for; if it fails or resolves to `false`, the event is not sent and the app may be started again.

- Updated dependencies [0084e82]
- Updated dependencies [07e4630]
- Updated dependencies [5f7100c]
- Updated dependencies [07e4630]
- Updated dependencies [07e4630]
  - @pithyjs/core@0.1.0-beta.32
  - @pithyjs/router@0.2.0-beta.33

## 0.2.0-beta.35

### Minor Changes

- 3069677: New SEO helpers, exported from `@pithyjs/ssr`: `seoHead()` builds a `head()` config with a page's title, description, canonical link, Open Graph and Twitter tags; `jsonLd()` builds a structured-data script; `generateSitemap()` and `robotsTxt()` return the contents of those files.

  A page now has one canonical link. When several are declared, the last `head()` call wins, and the page wins over the app shell; before, all of them were written. In the browser, `head()` now creates or updates `<link rel="canonical">` on navigation. Other links are still ignored there.

  A new `og:image` drops the `og:image:alt`, width and other `og:image:*` tags of the image it replaces.

  `htmlShell()`, and so `pithy-ssg`, now writes the title, named meta tags and canonical link before the stylesheets. Link previews that read only the start of a page used to miss them behind a large inline stylesheet.

  In the browser, `head()` updates meta tags in the document's head only. It used to change a matching tag in the body, such as microdata, when it came first.

## 0.2.0-beta.34

### Patch Changes

- Updated dependencies [ff5bdaa]
- Updated dependencies [ff5bdaa]
- Updated dependencies [ff5bdaa]
- Updated dependencies [ff5bdaa]
- Updated dependencies [ff5bdaa]
- Updated dependencies [ff5bdaa]
- Updated dependencies [ff5bdaa]
- Updated dependencies [ff5bdaa]
- Updated dependencies [ff5bdaa]
- Updated dependencies [ff5bdaa]
- Updated dependencies [64d9495]
  - @pithyjs/router@0.2.0-beta.32
  - @pithyjs/core@0.1.0-beta.31

## 0.2.0-beta.33

### Patch Changes

- 88c9945: `pithy-ssg` no longer logs `Error when evaluating SSR module virtual:pithy-icons` for an app without `pithyIcons()`, or the same error for `@pithyjs/ui-kit/icons` in an app without the UI Kit. The export always succeeded. On Vite 6+, errors thrown by load hooks and during evaluation are still reported.

## 0.2.0-beta.32

### Patch Changes

- Updated dependencies [9220841]
  - @pithyjs/router@0.2.0-beta.31

## 0.2.0-beta.31

### Patch Changes

- 20e2440: **New Doctor rules `broken-anchor` (error) and `dead-button` (warning).** `broken-anchor` flags a `#id`, `/page#id` or relative `page#id` link whose page has no element with that id: the `id` prop of a component that renders it, the block id the export stamps on each top-level block, a section's `<id>-heading`, the navbar skip target or the `app` shell. It reads links as the export renders them, and finds a page by its path or exported slug. It blocks publish (BUG-174). `dead-button` flags a `ui.button` with no link, with a Link URL `Button` drops, or with a Link URL that an explicit Element other than `a` drops.

  `Button` renders an `<a>` when it has an `href` and `as` is unset, unless it is a submit, reset, disabled or loading button; an explicit `as="button"` still ignores the `href`. A Link URL set in Studio's Properties left Element unset, so the button exported as a `<button>` with no link. The Button PIDL spec drops `as`'s `"button"` default to match.

  Studio: the AI self-heal pass repairs a broken in-page link by having the model pick one of the section links Doctor offers; Studio sets only that link, and checks it again when the reply arrives. Every self-heal repair may now make only the changes its errors call for (a label, alt text, a link choice or a theme colour), so one that replaces, adds or removes a block is refused. It asks for no repair when nothing fits or the link cannot be told from an older one. `siteProfile.sections` gives each section's `anchor`. API proxy: the generate prompt states one rule for anchors: a top-level block's mutation id or a section's `id` prop, never a slot child's id.

  `escapeEntrySegment` moves to `@pithyjs/shared` (`@pithyjs/ssr/browser` still exports it). `@pithyjs/site-config` adds `exportRouteKey`, `decodeIfLossless`, `exportHrefRewriter` and `slugify`, which the export and Doctor share.

- Updated dependencies [20e2440]
  - @pithyjs/shared@0.1.0-beta.6
  - @pithyjs/core@0.1.0-beta.30
  - @pithyjs/design-system@0.1.0-beta.15
  - @pithyjs/router@0.2.0-beta.30

## 0.2.0-beta.30

### Patch Changes

- Updated dependencies [f759287]
  - @pithyjs/core@0.1.0-beta.29
  - @pithyjs/router@0.2.0-beta.29

## 0.2.0-beta.29

### Patch Changes

- Updated dependencies [d7c10d2]
  - @pithyjs/shared@0.1.0-beta.5
  - @pithyjs/core@0.1.0-beta.28
  - @pithyjs/design-system@0.1.0-beta.14
  - @pithyjs/router@0.2.0-beta.28

## 0.2.0-beta.28

### Patch Changes

- Updated dependencies [7fefdaf]
  - @pithyjs/design-system@0.1.0-beta.13
  - @pithyjs/core@0.1.0-beta.27
  - @pithyjs/router@0.2.0-beta.27

## 0.2.0-beta.27

### Patch Changes

- f52745d: `htmlTransformPlugin` now compiles templates ahead of time (AOT) in `vite dev` as well as in `vite build`, so dev renders what a build ships. Static export is the exception until it moves to AOT, see below. Before, dev rendered every template through the runtime compiler (JIT), and a difference between the two paths showed only after a build. `aot: false` still opts out and renders every template with JIT.

  With `strictAot: true`, a template that falls back to JIT is now an error in dev too, not only in a build.

  `pithy-ssg` keeps rendering static pages with JIT: `buildSSG()` marks the Vite server it renders through, and the plugin's default reads the mark. An explicit `aot` option still wins. So dev and a `pithy-ssg` page without `--hydrate` can differ where the two compilers do: content for a slot a component does not render (BUG-130) shows in the exported page and not in dev. The BUG-130 DEV warning now says so.

  The DEV update flash (`devHighlightDomUpdates`) now also fires for AOT-compiled templates: when a `{{ }}` value changes, and when an `@if` or `@switch` swaps branches. Before, only the runtime compiler flashed these, so after this change dev would have flashed `@for` rows alone. Where a `Range` has no geometry (jsdom), the flash is skipped; before, the runtime compiler's text flash threw there and left the bound text empty.

  Upgrade `@pithyjs/vite-plugin` and `@pithyjs/ssr` together: a `pithy-ssg` from an older `@pithyjs/ssr` does not mark its server, so a newer plugin renders its static pages with AOT. Unit tests that run through Vite (Vitest resolves `command: 'serve'`) now compile templates with AOT too.

- 2a06134: The static-export CSS purge keeps rules keyed on state that changes at runtime. Before, `.ui-accordion-item[open]::details-content` was dropped from a page whose accordion items were all closed at export, so a clicked FAQ item opened but its answer stayed at `block-size: 0`. The same happened to `[aria-expanded='true']` and `[aria-pressed='true']` styling. When deciding whether a selector is used, `isSelectorUsed` now ignores these attribute selectors, in any value form: `[open]`, `[hidden]`, `[data-state]`, and `[aria-expanded]`, `[aria-pressed]`, `[aria-selected]`, `[aria-current]`, `[aria-checked]`, `[aria-disabled]`, `[aria-invalid]`, `[aria-busy]`, `[aria-hidden]`. The rest of the selector must still match, so a state rule for a class absent from every page is still purged. Both `pithy-ssg` and the Studio export use this predicate.
- Updated dependencies [f52745d]
  - @pithyjs/core@0.1.0-beta.26
  - @pithyjs/router@0.2.0-beta.26

## 0.2.0-beta.26

### Patch Changes

- Updated dependencies [e08c41f]
  - @pithyjs/core@0.1.0-beta.25
  - @pithyjs/router@0.2.0-beta.25

## 0.2.0-beta.25

### Patch Changes

- Updated dependencies [890ac75]
- Updated dependencies [71131e3]
  - @pithyjs/core@0.1.0-beta.24
  - @pithyjs/router@0.2.0-beta.24

## 0.2.0-beta.24

### Patch Changes

- c73eefb: `pithy-ssg` keeps a link to a fragment on the page it sits on as a bare `#fragment`. `href="/#why"` on `/` was rewritten to `index.html#why`, which reloads the page on a host that serves `/` instead of scrolling in place; from any other page it still becomes `../index.html#why`.

## 0.2.0-beta.23

### Patch Changes

- Updated dependencies [4b64f44]
- Updated dependencies [4b64f44]
  - @pithyjs/core@0.1.0-beta.23
  - @pithyjs/router@0.2.0-beta.23

## 0.2.0-beta.22

### Patch Changes

- 7785c5d: Fix three template defects:

  - A function in a template expression no longer hoists its own parameters and local declarations into the component's context (BUG-096). Destructured, default and rest parameters, object methods, accessors and `function` expressions threw `ReferenceError` in dev and in a build. An outer name that an inline handler's parameter shadows, such as `item` beside `@click="(item) => pick(item)"`, now stays in the context. So a handler parameter that is also read outside the handler, with no variable of that name in the module, now throws `ReferenceError` like any other undeclared name, where before only that one expression failed.
  - `slot="{{ }}"` warns that a slot takes a literal name, instead of dropping the content silently (BUG-122).
  - Server HTML no longer shows the text binding's `<!--t-->` anchors inside a `<textarea>`, `<title>` or `<style>` with a `{{ }}` child (BUG-139).
  - @pithyjs/core@0.1.0-beta.22
  - @pithyjs/router@0.2.0-beta.22

## 0.2.0-beta.21

### Patch Changes

- Updated dependencies [722b1b9]
- Updated dependencies [4ef78b5]
  - @pithyjs/design-system@0.1.0-beta.12
  - @pithyjs/core@0.1.0-beta.21
  - @pithyjs/router@0.2.0-beta.21

## 0.2.0-beta.20

### Patch Changes

- Updated dependencies [ff59519]
  - @pithyjs/router@0.2.0-beta.20

## 0.2.0-beta.19

### Patch Changes

- Updated dependencies [18588ce]
- Updated dependencies [97f6733]
- Updated dependencies [463c201]
- Updated dependencies [2bf31e6]
- Updated dependencies [0e398ed]
  - @pithyjs/core@0.1.0-beta.20
  - @pithyjs/router@0.2.0-beta.19
  - @pithyjs/design-system@0.1.0-beta.11

## 0.2.0-beta.18

### Patch Changes

- Updated dependencies [3549d54]
- Updated dependencies [4ac8427]
  - @pithyjs/design-system@0.1.0-beta.10
  - @pithyjs/core@0.1.0-beta.19
  - @pithyjs/router@0.2.0-beta.18

## 0.2.0-beta.17

### Patch Changes

- Updated dependencies [155f442]
- Updated dependencies [7e07fe8]
  - @pithyjs/core@0.1.0-beta.18
  - @pithyjs/router@0.2.0-beta.17

## 0.2.0-beta.16

### Patch Changes

- @pithyjs/core@0.1.0-beta.17
- @pithyjs/router@0.2.0-beta.16

## 0.2.0-beta.15

### Patch Changes

- Updated dependencies [4fe1aed]
- Updated dependencies [f995cef]
- Updated dependencies [9de8b2a]
- Updated dependencies [297c2f5]
  - @pithyjs/core@0.1.0-beta.16
  - @pithyjs/router@0.2.0-beta.15

## 0.2.0-beta.14

### Minor Changes

- bad4971: `pithy-ssg --hydrate` can write SPA shells. List URL paths under `ssg.shells` in `pithy.config.ts` (`ssg: { shells: ['/app'] }`) and each gets `<path>/index.html`: the HTML shell's head, every client stylesheet linked in `<head>`, the module script, an empty app root and no hydration state, so the client mounts fresh. Its asset URLs are absolute under the production build's `base` (a CDN URL included), so one file can answer every URL under the path at any depth; point the host's rewrite at it. A static build warns and writes no shell. The shell is `noindex` unless the head sets robots, and head URLs are moved onto the base; a relative base fails the build. Routes at or below a shell's URL path are not prerendered, with no per-route config; one that sets `prerender = true` fails the build, as do an entry that is not a literal path, two outputs that are one file on a case-insensitive disk, and a shell that would overwrite a file in `public/`.

### Patch Changes

- Updated dependencies [075e572]
- Updated dependencies [0353da6]
- Updated dependencies [2f43383]
- Updated dependencies [bad4971]
  - @pithyjs/design-system@0.1.0-beta.9
  - @pithyjs/core@0.1.0-beta.15
  - @pithyjs/shared@0.1.0-beta.4
  - @pithyjs/router@0.2.0-beta.14

## 0.2.0-beta.13

### Minor Changes

- bb233e2: **File-based layouts now nest and stay mounted.**

  A `layout.ts` wraps every route at or below its directory, including its own page, and stays mounted while you navigate between those routes: only the page swaps into the layout's `@routerOutlet`. Leaving the subtree destroys it. A directory may hold a `layout.ts` with no `page.ts` (route groups included). Server and static rendering place the page inside its layouts too.

  - A layout without `@routerOutlet` now renders its error view instead of dropping the page silently (BUG-074). A failing layout renders that view once, with the original cause, and the layouts that built above it stay mounted for the next navigation.
  - A partial remount no longer replaces the root, and a child page no longer lands beside its parent layout (BUG-073).
  - The `replace` loading view fills the deepest kept layout's outlet, so kept layouts stay on screen while the next page loads — query-only navigations included.
  - An ancestor with a page but no layout renders nothing around its descendants, but its `error.ts` still catches their errors. Below a layout, the scanner nests each route under its nearest ancestor route for this, layout or not; outside every layout the tree stays flat.
  - On the server and in static builds, layouts render outermost first and the page last, so a layout's `setRedirect()` stops everything inside it from rendering, the page included. A redirect always answers with a 3xx, even inside a layout that set 403. Otherwise the outermost layout's non-200 `setStatus()` applies to the route, else the page's own. A layout without an outlet is an error, as it is on the client. `wrapInLayouts(layouts, renderPage, render, outletId)` takes the page as a function and returns `{ html, redirectTo?, status?, page? }`.
  - A layout-only directory's loader never runs during server rendering, including for an unrelated URL that no page claims at its pattern.
  - Guards and loaders still run for the matched page only. A `loader.ts` or `config.ts` beside a layout-only directory now prints a `[pithy-router]` warning instead of being ignored silently.
  - Two directories that map to the same URL pattern are reported as a duplicate pattern instead of being merged.

  Apps with no `layout.ts` behave as before.

### Patch Changes

- Updated dependencies [bb233e2]
- Updated dependencies [619081b]
- Updated dependencies [619081b]
- Updated dependencies [bb233e2]
- Updated dependencies [4887f9a]
- Updated dependencies [ea2d2e0]
- Updated dependencies [619081b]
  - @pithyjs/core@0.1.0-beta.14
  - @pithyjs/router@0.2.0-beta.13
  - @pithyjs/design-system@0.1.0-beta.8

## 0.1.2-beta.12

### Patch Changes

- Updated dependencies [05ac0bc]
- Updated dependencies [ba7d3d9]
  - @pithyjs/design-system@0.1.0-beta.7
  - @pithyjs/core@0.1.0-beta.13
  - @pithyjs/router@0.1.1-beta.12

## 0.1.2-beta.11

### Patch Changes

- Updated dependencies [f2274e4]
  - @pithyjs/core@0.1.0-beta.12
  - @pithyjs/router@0.1.1-beta.11

## 0.1.2-beta.10

### Patch Changes

- Updated dependencies [ac7fdbb]
  - @pithyjs/core@0.1.0-beta.11
  - @pithyjs/router@0.1.1-beta.10

## 0.1.2-beta.9

### Patch Changes

- c5b0c60: `@pithyjs/store` and `@pithyjs/ssr` are now published. A static export (`pithy-ssg`) from packages installed off npm now renders what it renders inside this monorepo. It evaluates every `@pithyjs` module in Vite's own runner, so `loadJITCompiler()` and the app share one copy of the compiler, and `pithySSR()` does the same for dev SSR. `@pithyjs/ssr` lists `parse5` and `happy-dom` 20 as required peers: the export needs both, and happy-dom 15 left `{{ }}` inside a nested `<For>` unrendered. It now requires Node 20.19+ or 22.12+, where `require()` can load happy-dom 20, which is ESM-only. `pithySSR()` initializes the compiler and design system once per dev server rather than once per process, so a restarted server no longer renders without them. `@pithyjs/design-system` exports the `typography`, `layout` and `iconography` `_generated/tokens` stylesheets that ui-kit's SCSS uses. `@pithyjs/ui-kit` exports `shared/tokens` and `shared/feedback-tone` for app SCSS, and `AlertDialog` and `FilePicker` take their styles from `@pithyjs/ui-kit/styles` like every other component, so Node can import `@pithyjs/ui-kit`. Every package's source maps now embed its TypeScript sources, so Vite no longer warns about missing files; this adds about a third to each unpacked `dist`. `@pithyjs/compiler`'s bundled template parser no longer points at a source map it does not ship.
- Updated dependencies [aa51337]
- Updated dependencies [c5b0c60]
- Updated dependencies [7057121]
  - @pithyjs/core@0.1.0-beta.10
  - @pithyjs/design-system@0.1.0-beta.6
  - @pithyjs/router@0.1.1-beta.9

## 0.1.2-beta.8

### Patch Changes

- Updated dependencies [2920ada]
- Updated dependencies [501244b]
- Updated dependencies [2cccf68]
  - @pithyjs/core@0.1.0-beta.9
  - @pithyjs/design-system@0.1.0-beta.5
  - @pithyjs/router@0.1.1-beta.8
  - @pithyjs/signals@0.1.0-beta.2

## 0.1.2-beta.7

### Patch Changes

- Updated dependencies [d9dff33]
  - @pithyjs/core@0.1.0-beta.8
  - @pithyjs/router@0.1.1-beta.7

## 0.1.2-beta.6

### Patch Changes

- 97c6939: Drop custom-property declarations the static export never references.

  `pithy-ssg`'s static mode gains a second CSS pass, after the rule-level purge
  and over what it left: every `var(--x)` in the surviving CSS, in every rendered
  page's HTML and in the shell's `htmlAttrs`/`bodyAttrs` is a live root,
  `--a: var(--b)` propagates liveness transitively and per name, iterated to a
  fixed point, and declarations nothing live reaches are spliced out. Measured on
  `apps/basic-app`: 332,908 → 306,400 bytes raw, 38,886 → 35,010 gzip (−8.0% /
  −10.0%), with zero computed-style differences across all 73 pages / 14,899
  elements / 30 properties with JavaScript disabled, and no new dangling `var()`
  reference (15 before, 15 after, identical lists).

  It reads RESOLVED CSS, not SCSS source, so there is no interpolation regex,
  concatenation regex or package resolution to be wrong about, and no pass that
  rewrites the text before reading it: a comment is read where a name is
  expected, so a `/*` in page prose or inside a CSS string cannot pair with the
  `*/` of a real reference and delete the `var(` between them. Output is produced
  by splicing, never re-emitting, so a sheet with nothing dead is byte-identical
  and `oklch()` / `color-mix()` survive verbatim. `@property` registrations are
  always kept. Anything unparseable — a name it cannot match, an unterminated
  block, an opaque at-rule — is kept, and a throw ships the full sheet.
  Reference detection is case-insensitive (`VAR(--x)` counts), reaches a name
  behind a comment, covers the bare names `transition`/`transition-property`/
  `animation`/`will-change` can carry, and reads every name inside a `style()`
  query — `@container style(--layout: wide)`, `if(style(--v: a): …)` and the
  compound and negated forms `style((--a: 1) and (--b: 2))` / `style(not (--a: 1))`
  reference them with no `var()` around them, in a value, in an at-rule kept
  whole, or in a page's inline `<style>`. A `)` inside a string or behind a `\`
  does not end the query, and `getComputedStyle(` is not one.

  `@pithyjs/shared` gains `PithyConfig.keepCustomProperties`, for names the page's
  own JavaScript composes from a string and reads back through `getComputedStyle`
  — a reference no scan of the CSS can see. A trailing `*` is a prefix pattern:

  ```ts
  // pithy.config.ts
  export default defineConfig({
    keepCustomProperties: ['--color-*'],
  });
  ```

  That exact value is what an app calling `getDefaultTheme(true)` needs, since it
  bootstraps a theme by READING `--color-*` off the sheet before anything has
  written it. Four names are kept without configuration:
  `--color-{primary,secondary,tertiary}-rgb`, which `ShadowManager` reads, and
  `--app-header-offset`.

  The pass only sees what it is given, so a custom property consumed from outside
  the emitted sheet — an author-supplied `<link rel="stylesheet">`, or CSS written
  by an inline `<script>` — needs `keepCustomProperties` too.

  Hydrate mode is unchanged — it links the client CSS and runs JS, so the
  rendered DOM is not the DOM the stylesheet has to cover.

  The tolerance for selectors happy-dom gets WRONG lives in a wrapper around the
  Node engine's root (`engineUndecidableRoot`) in `src/build/`, not in the shared
  predicate: Studio runs against live CSSOM, which matches them correctly, so it
  keeps purging them. Probed one shape at a time, happy-dom returns null — it
  does not throw — for a hex escape (`.\32 xl\:p-4`), for any non-ASCII name
  (`.café`, `.a😀b`, with no escape involved) and for an escaped backslash
  (`.a\\b`), while escaped colons, dots, brackets, spaces and hashes all match
  correctly and stay decidable. The wrapper answers "cannot tell" only for a
  selector carrying one of the three — `.missing .\32xl\:p-4` is still dropped
  on `.missing`.

  Recognising a custom-property DECLARATION and deciding which names may be
  deleted are separate questions, deliberately. Any name beginning with two
  hyphens is a declaration — either of which may be escaped (`\--x`, `-\-x`,
  `\2d\2d x`) — so its brace value (`--café:{--inner:1}`, the old `@apply`
  idiom) is a value and not a nested rule; only the ASCII names the reference extractor
  can also match are eligible for deletion. Deciding the first question with the
  narrow matcher read every other name as a rule and removed the definition.

  Studio's export changes in ONE way, deliberately: it now holds the cascade slot
  of an emptied named `@layer`, as the build does. The decision moved into
  `shared/css-purge.ts` as `holdsCascadeSlot`, which the rule purge, the
  declaration purge and Studio all call, so they cannot drift again — which is what `@pithyjs/ssr/browser` promises. Nothing
  else Studio reaches is changed.

  Two other behaviour changes in the rule purge, which the static export shares:

  - An emptied **named `@layer`** is now emitted as `@layer name{}` instead of
    being removed. The block declares cascade ORDER, and dropping it moved the
    layer behind any later block that reopened the name. An ANONYMOUS `@layer`
    holds no slot, and a comment counts as whitespace rather than a name, so
    `@layer /*c*/{}` is anonymous while `@layer /*c*/ base{}` is not.
  - `splitRules` is **paren-aware**, so a `;` inside `url(…)` — `url(data:image/
png;base64,…)`, which is what Vite emits for an inlined image — no longer
    ends an at-rule prelude early and emits an unterminated block. The
    declaration scanner reads square and curly blocks the same way, so a `;`
    inside a structured value (`--x:[a;b]`, `--x:{--y:1}`) no longer ends the
    declaration and splices the text either side of it apart.

  An entry may also be a `RegExp`, tested against the whole name, and the option
  accepts any iterable (a `Set` included). `g`/`y` flags are dropped from a
  `RegExp` entry, because `.test()` advances `lastIndex` and an unstripped `/g`
  matched every other name.

  `@pithyjs/vite-plugin`'s `channelVarSafelist` is now **forwarded** into this
  pass, read off the design-system plugin's `api`. An entry this pass cannot read
  warns, because the plugin treats the same input as fatal and keeps every
  channel variable — silence left the two disagreeing about one option. Those names are the ones its
  gate could not prove used — composed at runtime — so this pass cannot see a
  reference to them either, and without the forward it dropped precisely what the
  author asked the gate to keep. Setting `channelVarSafelist` alone is enough;
  there is no need to repeat the names in `keepCustomProperties`.

  To switch the purge off entirely, set `keepCustomProperties: ['--*']` — the `--` prefix matches every custom property. A non-array value warns and is coerced rather than being spread into single characters.

- Updated dependencies [55c8661]
- Updated dependencies [97c6939]
  - @pithyjs/core@0.1.0-beta.7
  - @pithyjs/shared@0.1.0-beta.3
  - @pithyjs/router@0.1.1-beta.6
  - @pithyjs/design-system@0.1.0-beta.4

## 0.1.2-beta.5

### Patch Changes

- Updated dependencies [59302f3]
- Updated dependencies [58dfefe]
- Updated dependencies [58dfefe]
- Updated dependencies [948059a]
- Updated dependencies [fc830e5]
- Updated dependencies [bb36d7e]
- Updated dependencies [f248ae1]
  - @pithyjs/shared@0.1.0-beta.2
  - @pithyjs/core@0.1.0-beta.6
  - @pithyjs/signals@0.1.0-beta.1
  - @pithyjs/router@0.1.1-beta.5
  - @pithyjs/design-system@0.1.0-beta.3

## 0.1.2-beta.4

### Patch Changes

- Updated dependencies [f2c2303]
- Updated dependencies [09fe96f]
- Updated dependencies [a497919]
  - @pithyjs/core@0.1.0-beta.5
  - @pithyjs/router@0.1.1-beta.4

## 0.1.2-beta.3

### Patch Changes

- Updated dependencies [71e6337]
  - @pithyjs/shared@0.1.0-beta.1
  - @pithyjs/core@0.1.0-beta.4
  - @pithyjs/design-system@0.1.0-beta.2
  - @pithyjs/router@0.1.1-beta.3

## 0.1.2-beta.2

### Patch Changes

- Updated dependencies [4e79dc4]
- Updated dependencies [92e828d]
  - @pithyjs/core@0.1.0-beta.3
  - @pithyjs/router@0.1.1-beta.2

## 0.1.2-beta.1

### Patch Changes

- Updated dependencies [8115652]
- Updated dependencies [df3dc8d]
  - @pithyjs/core@0.1.0-beta.2
  - @pithyjs/router@0.1.1-beta.1

## 0.1.2-beta.0

### Patch Changes

- Updated dependencies [3acc843]
  - @pithyjs/design-system@0.1.0-beta.1
  - @pithyjs/core@0.1.0-beta.1
  - @pithyjs/router@0.1.1-beta.0

## 0.1.1

### Patch Changes

- Updated dependencies [a0924f0]
  - @pithyjs/router@0.1.0
