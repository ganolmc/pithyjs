# @pithyjs/router

## 0.2.0-beta.35

### Patch Changes

- 200666a: Tidy up after a fragment link whose target the page replaces (BUG-261).

  - A click or key press also stops the second scroll, the one to a target that was replaced after the first scroll.
  - A replacement hidden inside a scrollable panel is scrolled into view, vertically or sideways, also when it moves after the first scroll.
  - The router lets go of the page's elements and its listeners when a navigation settles or is canceled, and on `router.dispose()`.
  - With `a11y: false` or `autoFocus: false`, a replaced target is scrolled to again too, without focus.
  - `scrollToAnchor()` takes an `onScroll` callback, which runs with the element after each scroll.

## 0.2.0-beta.34

### Patch Changes

- 8c17cab: `router.dispose()` clears the global router if it is still that one, so `getGlobalRouter()` returns `null` until another router mounts, and hands its `data-router-link` links to the router that replaces it, whether that one mounts before or after. A link inside the disposed router's root moves only to a router mounted on that root or inside it. Before, those links stayed with the disposed router: a click changed the URL and the page on screen stayed.

  Disposing a router no longer silences route announcements for screen readers while another router is running.

  A link follows one router at a time: calling `routerLink()` on a bound link replaces its binding, and `cleanupRouterDirectives()` lets another router bind it. Both clear its active class and `aria-current`. A replacing router reads a link's options from its attributes, so call `routerLink()` again for a link without `data-router-link`, or for options you passed in code.

## 0.2.0-beta.33

### Patch Changes

- 5f7100c: Move keyboard focus to the target of a link with a fragment (BUG-234).

  - After a navigation to `/docs#gaps`, focus goes to `#gaps`, so the next Tab continues from there. Before, it went to the page's heading or `<main>`, or stayed on the link when the link was outside the page, as in a footer. Focus in a field, on a control the user moved to since the navigation started, or on the link when the user left it and came back, is left alone. The first load of a URL with a fragment does the same.
  - Under `prefers-reduced-motion: reduce` the scroll to a fragment is instant, whatever `anchorBehavior`, `behavior` or a CSS `scroll-behavior: smooth` asks for.
  - The target is found by its id, not as a CSS selector, so `#1abc`, `#a:b` and percent-encoded ids work.
  - **Check your config:** `a11y: false` now stops the router from moving focus on any navigation, as documented. Before, it only stopped the announcements.
  - The `tabindex="-1"` the router adds to an element it focuses is removed when the element loses focus, unless the application has set its own value.
  - A navigation no longer moves focus or scrolls to its fragment once a newer page is on screen, when its own page never mounted, or after `router.dispose()`.
  - Focus in an open shadow root's field is left alone, whether or not its host has a `tabindex`. So is any element in the tab order without one, such as a `<summary>`.
  - A target the page replaces right after the navigation gets focus and the scroll again, unless the user has clicked or pressed a key.
  - `scrollToAnchor()` takes an `onTarget` callback, which runs with the element before the scroll, and an `isCurrent` callback, which stops it.

- 07e4630: A page is now built as if the page it replaces had no ids. The old page stays on screen while the new one builds, so a lookup such as `getElementById` could find the old page's element, and a generated id could get a `-2` suffix that broke links to it.
- 07e4630: Reloading a page keeps its scroll position and its `history.state`; it used to land at the top with the state cleared. `router.ready()` is new and resolves when the first navigation has ended, or to `false` if its page never got to show.

  If a navigation replaces the first one before it ends and shows no page, because a guard denies it or no route matches, the first page is opened again. Before, no page was shown at all. A scroll position still waiting to be restored no longer moves the page opened after it.

- Updated dependencies [0084e82]
- Updated dependencies [07e4630]
  - @pithyjs/core@0.1.0-beta.32

## 0.2.0-beta.32

### Minor Changes

- 64d9495: Add `SideNav`, a vertical menu for an app's shell: icons, sections, nested pages, live badges, placeholders for pages that do not exist yet, a brand, and `footer` and `actions` slots. It collapses to icons and remembers that, and on narrow viewports it becomes a top bar with a drawer. `DocsSidebar` stays the choice for documentation trees.

  `@pithyjs/core` exports `lockScroll` and `unlockScroll`, the scroll lock dialogs already used. The `SideNav` and `Navbar` drawers now share it, so closing a dialog opened from a drawer no longer leaves the page unable to scroll. When a dialog's opener is inside a popover that has closed since, focus now returns to the button that opens that popover.

  `@pithyjs/router` exports `onGlobalRouter`, which tells a component rendered before the router when one mounts.

### Patch Changes

- ff5bdaa: A repeated query parameter keeps its empty values: `?f=&f=b` is now `{ f: ['', 'b'] }` instead of `{ f: 'b' }`.
- ff5bdaa: A loader module that fails to download now shows the route's error view, as a loader that throws does. Before, the failure was only logged and the page mounted without its data. A loader that fails while prefetching no longer sets a route error, so it cannot replace a page that loaded.
- ff5bdaa: A loader that returns `LOADER_FAILED` no longer has that result cached, so the next visit runs it again. A failed background refresh keeps the cached data.
- ff5bdaa: An older background refresh can no longer overwrite the data of a newer one, or a value written with `getResourceCache().set()` after the refresh started, and it stays out after `clear()`. A cancelled navigation whose loader module arrives late no longer runs that loader, which could cancel the loader of the navigation that replaced it.
- ff5bdaa: A URL with a malformed percent escape, such as `/100%`, no longer throws `URIError` while matching a dynamic or catch-all route, which left the page blank. The parameter keeps the text as written.
- ff5bdaa: Prefetching a route no longer cancels the loader a navigation to that route is waiting for. It joins the running loader when the params and query match, and otherwise runs beside it. A navigation still replaces a prefetch of the same data, and the replaced run does not write the cache.
- ff5bdaa: URLs whose queries differ no longer share cached loader data. `?q=a%26x%3Db` and `?q=a&x=b` had the same cache key, so one could show the other's data; repeated values in a different order are now separate entries too.

  If you read or write `getResourceCache()` by hand, build `queryKey` with `generateQueryKey(query)`, now exported. Keys without special characters, such as `''` and `tab=main`, are unchanged; other names and values are percent-encoded.

- ff5bdaa: When only the query changes and the loader fails, the route now shows its error view inside the layouts already on screen. Before, the previous query's page stayed with no sign of the failure.
- ff5bdaa: Navigating again to a route that showed its error view now rebuilds it. Before, the error view stayed even when the second attempt succeeded. A module that failed to download still needs Retry, because the browser keeps the failed import until the page reloads.
- ff5bdaa: Retry on a route's error view now reloads the page when its URL has a fragment. Before, the button did nothing on a URL such as `/api#signal`.
- Updated dependencies [64d9495]
  - @pithyjs/core@0.1.0-beta.31

## 0.2.0-beta.31

### Patch Changes

- 9220841: ui-kit's template components (`Show`, `NavLink`, `Lazy`, `FilePicker`, `AlertDialog`, `Toast`) and the router's built-in route-error fallback now work when installed from npm (BUG-218). They used to ship their `html` templates as written, so a production build threw `Runtime template compiler not loaded`, and in dev `<Show>` threw `condition is not defined` and `<NavLink>` lost its `href`. The package build now compiles them ahead of time, and fails if any published file can still reach core's runtime `html`. The compiled factories also run under native Node, for example through `@pithyjs/ssr/server`.

  The route-error fallback's `<section>` gains `data-testid="route-error"`.

## 0.2.0-beta.30

### Patch Changes

- Updated dependencies [20e2440]
  - @pithyjs/shared@0.1.0-beta.6
  - @pithyjs/core@0.1.0-beta.30

## 0.2.0-beta.29

### Patch Changes

- Updated dependencies [f759287]
  - @pithyjs/core@0.1.0-beta.29

## 0.2.0-beta.28

### Patch Changes

- Updated dependencies [d7c10d2]
  - @pithyjs/shared@0.1.0-beta.5
  - @pithyjs/core@0.1.0-beta.28

## 0.2.0-beta.27

### Patch Changes

- @pithyjs/core@0.1.0-beta.27

## 0.2.0-beta.26

### Patch Changes

- Updated dependencies [f52745d]
  - @pithyjs/core@0.1.0-beta.26

## 0.2.0-beta.25

### Patch Changes

- Updated dependencies [e08c41f]
  - @pithyjs/core@0.1.0-beta.25

## 0.2.0-beta.24

### Patch Changes

- Updated dependencies [890ac75]
- Updated dependencies [71131e3]
  - @pithyjs/core@0.1.0-beta.24

## 0.2.0-beta.23

### Patch Changes

- Updated dependencies [4b64f44]
- Updated dependencies [4b64f44]
  - @pithyjs/core@0.1.0-beta.23

## 0.2.0-beta.22

### Patch Changes

- @pithyjs/core@0.1.0-beta.22

## 0.2.0-beta.21

### Patch Changes

- Updated dependencies [4ef78b5]
  - @pithyjs/core@0.1.0-beta.21

## 0.2.0-beta.20

### Patch Changes

- ff59519: Report a canceled navigation as failed, and dispose loading views (BUG-167, BUG-168).

  - `router.navigate()` now resolves `false` for a navigation that a newer one canceled before its page reached the screen. Before, it resolved `true` when the cancel came after the loading view, after the loaders, during a view transition, or while the page module was loading, although the page on screen never changed.
  - A route's loading view is now disposed when it is removed: the router calls the `destroy` its `loading.ts` component returns, and stops the effects the component creates while it sets up. An async component that is still pending when its navigation is canceled or the router is disposed has that setup stopped at once. Effects it creates after its first `await` are not tracked, so stop them in `destroy`. Before, all of these outlived the view.
  - A navigation canceled while its `loading.ts` module is still loading no longer calls the loading component.
  - A loading component that returns a `DocumentFragment` now shows the fragment's own nodes, so their event listeners and bindings work. Before, the router showed a copy without them. The nodes go back into the fragment when the view is removed, so a component that returns the same fragment each time still shows it on every visit.
  - A navigation to the same route with a new query now commits when the view transition fails before it starts. Before, the query was dropped.

## 0.2.0-beta.19

### Patch Changes

- 97f6733: Fix a canceled navigation showing its loading view (BUG-163).

  - A navigation that is canceled while its `loading.ts` module is still loading no longer shows that loading view once the module arrives. Before, the view replaced or covered the page on screen until the next navigation. This happened when a guard denied the newer navigation, when the newer navigation committed, and when the newer navigation had its own loading view.
  - A navigation canceled while its loading view is being prepared no longer announces `Loading …` to screen readers and no longer starts its route loader.

- 463c201: A `@routerLink` (and so a `<NavLink>`) whose `href` carries a query is now marked current on its path: `/app/graph?project=a` is active on `/app/graph`, with `exact-match` or without it. The router state holds a pathname, and comparing it with the whole `href` meant such a link was never active. A link with a hash (`/#faq`, `#faq`) or with no path (`?tab=1`) is still never current. Two links that differ only in their query are both current on that path.
- 2bf31e6: Fix three navigation bugs (BUG-079, BUG-081, BUG-094).

  - `router.path()`, `params()`, `query()` and `match` now change only when the new route's mount is certain to land. Before, they moved to the destination once a navigation passed its guards, and stayed there when it then failed or was superseded. Components, loaders and `loading.ts` views that read them while a loader runs now see the page on screen, not the destination. On the first navigation nothing is on screen yet, so they see the destination as before. Under View Transitions, a navigation superseded while its transition waited no longer commits.
  - Forward now returns to the scroll position of a page that was left with Back. The router records the shown entry's window and `[data-remember-scroll]` positions in `history.state` shortly after scrolling stops, while no navigation runs.
  - A relative or query-only path (`?tab=2`, `./setup`) now resolves against the document base URL, as the browser does, in router links, `router.navigate()` and prefetching. Before, it resolved against the site root. A link to a fragment on the current page, written in any form (`#`, `#x`, `/current#x`), is left to the browser. **Check your calls:** `router.navigate('about')` and a guard `redirect: 'about'` without a leading slash now go to `about` next to the current page (`/docs/about` on `/docs/intro`), not to `/about`.
  - A navigation that matches no route now snaps the address bar back to the page on screen when it superseded one that had already pushed its URL, as a guard denial does. A URL the app wrote itself is left alone, and so is an entry reached with Back or Forward, which keeps its URL until the router has a not-found view.

- Updated dependencies [18588ce]
  - @pithyjs/core@0.1.0-beta.20

## 0.2.0-beta.18

### Patch Changes

- Updated dependencies [4ac8427]
  - @pithyjs/core@0.1.0-beta.19

## 0.2.0-beta.17

### Patch Changes

- Updated dependencies [155f442]
- Updated dependencies [7e07fe8]
  - @pithyjs/core@0.1.0-beta.18

## 0.2.0-beta.16

### Patch Changes

- @pithyjs/core@0.1.0-beta.17

## 0.2.0-beta.15

### Patch Changes

- Updated dependencies [4fe1aed]
- Updated dependencies [f995cef]
- Updated dependencies [9de8b2a]
- Updated dependencies [297c2f5]
  - @pithyjs/core@0.1.0-beta.16

## 0.2.0-beta.14

### Patch Changes

- Updated dependencies [0353da6]
- Updated dependencies [2f43383]
- Updated dependencies [bad4971]
  - @pithyjs/core@0.1.0-beta.15
  - @pithyjs/shared@0.1.0-beta.4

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

- bb233e2: In a production (AOT) build, `@routerLink` is now bound the way dev binds it. Links rendered after the router started — a nav drawn after an async check, any link inside a page mounted by navigation — previously got no active class, no `aria-current="page"` and no prefetch. The AOT runtime now runs registered directive binders on each fragment, and the router binds only links and outlets that are not bound yet.
- Updated dependencies [bb233e2]
- Updated dependencies [619081b]
- Updated dependencies [619081b]
- Updated dependencies [4887f9a]
- Updated dependencies [ea2d2e0]
  - @pithyjs/core@0.1.0-beta.14

## 0.1.1-beta.12

### Patch Changes

- @pithyjs/core@0.1.0-beta.13

## 0.1.1-beta.11

### Patch Changes

- Updated dependencies [f2274e4]
  - @pithyjs/core@0.1.0-beta.12

## 0.1.1-beta.10

### Patch Changes

- Updated dependencies [ac7fdbb]
  - @pithyjs/core@0.1.0-beta.11

## 0.1.1-beta.9

### Patch Changes

- Updated dependencies [aa51337]
- Updated dependencies [7057121]
  - @pithyjs/core@0.1.0-beta.10

## 0.1.1-beta.8

### Patch Changes

- 2cccf68: The published packages now install and load outside this monorepo. Relative imports in `dist` carry their `.js` or `/index.js` extension, so Node can load them; before this, `@pithyjs/vite-plugin` failed on its first import from a `vite.config`. `@pithyjs/compiler` ships its own copy of the private `@pithyjs/template-parse`, which made `npm install` fail with a 404. It also lists `parse5`, which its type declarations import. `@pithyjs/vite-plugin` imports the compiler, design-system and shared packages instead of their source files, and lists the Babel packages it loads at runtime as dependencies. It resolves `@babel/preset-typescript` from its own location, so a project whose installer does not hoist dependencies can still build. `@pithyjs/design-system` exports `./layout`. `@pithyjs/ui-kit` declares `@pithyjs/vite-plugin` as an optional peer dependency, because `@pithyjs/ui-kit/compiler`'s types use it.
- Updated dependencies [2920ada]
- Updated dependencies [501244b]
- Updated dependencies [2cccf68]
  - @pithyjs/core@0.1.0-beta.9
  - @pithyjs/signals@0.1.0-beta.2

## 0.1.1-beta.7

### Patch Changes

- Updated dependencies [d9dff33]
  - @pithyjs/core@0.1.0-beta.8

## 0.1.1-beta.6

### Patch Changes

- Updated dependencies [55c8661]
- Updated dependencies [97c6939]
  - @pithyjs/core@0.1.0-beta.7
  - @pithyjs/shared@0.1.0-beta.3

## 0.1.1-beta.5

### Patch Changes

- bb36d7e: Fix two navigation bugs (BUG-077, BUG-078). A route nested in a parent's `children` now runs its own guards, loader, loader prefetch, page prefetch, cache config and loading view, including an index child that shares its page-less parent's pattern; before, a nested route whose guard denies mounted anyway. It does not inherit its parent's guards. Only hand-written route trees were affected, because the file-based manifest is flat. Back or forward onto a guard-denied route now snaps the address bar back to the URL of the page on screen, with the state the router recorded for that entry (`history.state` an app wrote later with its own `replaceState` is not carried over), and so does any denial while a link is still loading.

  `HistoryManager`, exported from the package root, changes for this: `commitUrl` now takes `(url, state, seq)` and records the entry the router commits, and `push()` / `replace()` no longer advance `getLastCommittedUrl()`, which now follows the page on screen. `commitUrl`, `recordPop` and `entrySeq` are internal; code outside the router should not call them.

- Updated dependencies [59302f3]
- Updated dependencies [58dfefe]
- Updated dependencies [58dfefe]
- Updated dependencies [948059a]
- Updated dependencies [fc830e5]
- Updated dependencies [f248ae1]
  - @pithyjs/shared@0.1.0-beta.2
  - @pithyjs/core@0.1.0-beta.6
  - @pithyjs/signals@0.1.0-beta.1

## 0.1.1-beta.4

### Patch Changes

- 09fe96f: Fix navigation lifecycle bugs (BUG-001 to BUG-005). `loaderData` now always belongs to the committed route: a route without a loader gets `null`, and prefetching only fills the cache. Back/forward with `popstateLoading: 'none'` keeps the current page, with no loading UI, until the target route's loader resolves, then commits with that route's data and restores scroll. `popstateLoading: 'overlay' | 'replace'` is now honoured instead of `loadingPolicy`. A guard-denied navigation after back/forward snaps back to the right URL, the transaction ends when a navigation commits, and `executeTransition` resolves with the update's result and no longer rejects when the animation is skipped. A route with no page is no longer a navigation target: navigating to one resolves `false` as "not found" and leaves the URL and state alone. This includes a route that only exists so its `+config.ts` guard can redirect (`/old` → `/new`): its guard no longer runs, so give it a `+page` (the guard then runs before the page builds). A layout that fails to load or does not export a component now shows the route's error view instead of leaving the previous page on screen, and history entries keep their `#hash`. Mounts take turns: once a mount has torn down the outgoing route it always commits, and a navigation started meanwhile waits for it and then replaces it, so destroyed DOM is never left on screen. A page whose setup redirects is therefore committed briefly before the redirect replaces it.
- Updated dependencies [f2c2303]
- Updated dependencies [a497919]
  - @pithyjs/core@0.1.0-beta.5

## 0.1.1-beta.3

### Patch Changes

- Updated dependencies [71e6337]
  - @pithyjs/shared@0.1.0-beta.1
  - @pithyjs/core@0.1.0-beta.4

## 0.1.1-beta.2

### Patch Changes

- 92e828d: Run a route's `destroy()` when client-side navigation replaces it (BUG-007). The outlet kept one disposer list per outlet and overwrote it on every navigation without running it, so a page's effects, listeners, timers and portals, and everything its setup created, survived until the router itself was disposed. Each mounted segment now keeps its own disposers, and the ones whose DOM a commit replaced run right after the swap; a build that fails or is superseded is disposed as before, and the page on screen stays alive. Code in a route's `destroy()` now runs on navigation for the first time.
- Updated dependencies [4e79dc4]
  - @pithyjs/core@0.1.0-beta.3

## 0.1.1-beta.1

### Patch Changes

- Updated dependencies [8115652]
- Updated dependencies [df3dc8d]
  - @pithyjs/core@0.1.0-beta.2

## 0.1.1-beta.0

### Patch Changes

- @pithyjs/core@0.1.0-beta.1

## 0.1.0

### Minor Changes

- a0924f0: Catch-all routes now require at least one segment. A bare `[...slug]` no longer matches its own parent path — `matchRoute('/', '/[...slug]')` returns `null`, and `/blog/[...slug]` no longer matches `/blog` (Next.js semantics). This prevents a root-level catch-all from shadowing the index route. Use an optional catch-all (`[[...slug]]`, planned) for zero-inclusive matching.
