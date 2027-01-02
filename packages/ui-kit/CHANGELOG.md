# @pithyjs/ui-kit

## 1.0.0-beta.52

### Patch Changes

- 8e55f96: `CodeBlock` has an `onCopied` callback. It runs after the "Copy code" button has put the code on the clipboard, not after a failed copy or a copy as an AI prompt.

## 1.0.0-beta.51

### Patch Changes

- Updated dependencies [200666a]
  - @pithyjs/router@0.2.0-beta.35
  - @pithyjs/vite-plugin@0.2.0-beta.38

## 1.0.0-beta.50

### Patch Changes

- 8c17cab: `Image` sets `loading` before `src`. Before, an image on a routed page was downloaded as soon as the page opened, although it was marked lazy: the router copies the page, and the copy started its download before it was lazy.
- Updated dependencies [8c17cab]
  - @pithyjs/router@0.2.0-beta.34
  - @pithyjs/vite-plugin@0.2.0-beta.37

## 1.0.0-beta.49

### Patch Changes

- 0084e82: Fixes four ways a template compiled ahead of time rendered wrongly on the server. They affect server rendering and static export, including pages that use a compiled ui-kit component such as `<Lazy>`.

  - **An error no longer leaves a page with content missing.** An expression that threw in a directive inside an `@if` or `@switch` branch or a `@for` row dropped that block, and the render succeeded. The error now fails the render, so `pithy-ssg` reports the route as failed. An `@error` boundary around the component still handles it. **A route that exported with missing content before now fails**: guard the expression (`@if="user && user.show"`) or put a boundary around the component.
  - **`@defer` shows only its placeholder.** It showed the placeholder and the error content together. A string or component `@placeholder` now renders too. With `@defer="when"` nothing shows until the client starts loading. A template compiled ahead of time never starts a load on the server. A component `@placeholder` that crashes now fails the render or reaches an `@error` boundary. In the browser too, a component or a loop written as the placeholder slot is now shown, and a `@defer` on a `@fallback` stays hidden with it. A placeholder written as an `@if`, `@for` or `@switch` keeps updating while the component loads, and gives way to `@placeholder` while it is empty. A component `@placeholder` runs only when that slot is empty, and its effects stop with it. A placeholder in a table stays in the table, and one whose elements a browser would move out of a hidden `@fallback` (a cell in a cell, one or more `<li>` in an `<li>`) stays hidden with it. The error content stays hidden there too. Each of those elements keeps its own inline `display`, and one whose `[style.display]` changes while hidden stays hidden. In the browser too, a loading or error slot with a `[style.display]` binding shows only in its own state, with the binding's current value. A retry after a failed load no longer mounts the component while its `@when` is false. The retry of a load that timed out makes a new request instead of waiting for the stuck one, whose late answer no longer replaces the newer module. Everything that waits for the first request gets the result of the retry. A `lazy()` loader that throws before it returns a promise now rejects `load()` instead of throwing from it. A subscriber of the handle's state that throws or loads again no longer leaves a load pending or a second timeout running. A `@when` such as `flags.ready()` follows its object when that returns another signal.
  - **`@for` renders one row for each key.** Items with the same `track` key each got a row. Now the last one is kept, as in the browser, and dev warns. The browser kept the first one when a list was updated rather than first rendered; it now keeps the last there too, and no longer drops the row of an empty array slot. A plain component prop in that row also comes from the last item, where the browser keeps the first.
  - **`@for` renders no rows when its collection is not an array, or when the collection or `track` throws**, as in the browser. A string rendered a row for each character, and an error stopped the render. The error is logged in production too.
  - **An error that a boundary handles leaves nothing behind.** A crash in content that was thrown away with it no longer fails the route, and ui-kit's `<For>` and `<ErrorBoundary>` release what they had built.
  - **A fallback sees the error in its directives too.** An `@if`, `@for`, `@switch` or the default content of a `<slot>` inside a `@fallback` ran before the content failed, so it rendered as if there were no error. An outer fallback also waits for a boundary inside it to fail. Dev warns when a `<p @fallback>` holds a `@defer` placeholder with a block element, which shows outside the hidden fallback in a static page.
  - **`data-defer-id` is the same on every render of a page**, so exports are reproducible.
  - **An `@error` boundary works across two installed copies of `@pithyjs/core`.** A component that crashed inside a boundary made by the other copy did not reach it. The boundary, and a `@defer` whose handle is retried, also work with a signal made by another copy of `@pithyjs/signals`.

- 07e4630: `CommandPalette` keeps the command the reader moved to when `items` change for the same query. It used to keep the row number, so results that arrived late could change what Enter opened. A new query scrolls the list back to the command Enter would open.
- 07e4630: `CommandPalette` has a `statusMessage` prop for the state of its index, such as "Loading…". It is shown under the results and announced after their count, so a status no longer has to be a disabled option that the count includes.
- 07e4630: When a `Modal` closes while another is open over it, focus stays in the one on top. It used to move to the page behind both. `FocusTrap.deactivate()` takes `passFocusTo` for this: the trap named keeps focus, and later returns it where the closed one would have.
- 07e4630: With one `Modal` open over another, Escape now goes to the top one only. The dialog below used to close first and leave the top one open.
- 41889f4: `SegmentedControl` takes `loading`, static or an accessor: a bar runs along the selected option, which is `aria-busy`, while its data is on its way. The control stays usable, and nothing moves when loading starts or ends. An `sm` control that is given `loading` is slightly taller, so the bar clears the label.
- Updated dependencies [0084e82]
- Updated dependencies [07e4630]
- Updated dependencies [5f7100c]
- Updated dependencies [07e4630]
- Updated dependencies [07e4630]
  - @pithyjs/core@0.1.0-beta.32
  - @pithyjs/router@0.2.0-beta.33
  - @pithyjs/vite-plugin@0.2.0-beta.36

## 1.0.0-beta.48

### Patch Changes

- ea5129e: `IconButton` and `IconGroup` show keyboard focus in forced colors (Windows high contrast), where their usual focus ring is not drawn.
- ea5129e: The collapsed `SideNav` no longer scrolls sideways, or squeezes its links, when a short window gives it a scrollbar that takes up space.

## 1.0.0-beta.47

### Minor Changes

- 64d9495: Add `SideNav`, a vertical menu for an app's shell: icons, sections, nested pages, live badges, placeholders for pages that do not exist yet, a brand, and `footer` and `actions` slots. It collapses to icons and remembers that, and on narrow viewports it becomes a top bar with a drawer. `DocsSidebar` stays the choice for documentation trees.

  `@pithyjs/core` exports `lockScroll` and `unlockScroll`, the scroll lock dialogs already used. The `SideNav` and `Navbar` drawers now share it, so closing a dialog opened from a drawer no longer leaves the page unable to scroll. When a dialog's opener is inside a popover that has closed since, focus now returns to the button that opens that popover.

  `@pithyjs/router` exports `onGlobalRouter`, which tells a component rendered before the router when one mounts.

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
  - @pithyjs/vite-plugin@0.2.0-beta.35

## 1.0.0-beta.46

### Patch Changes

- b2fd249: - `ui.hero-section` `imageSrc` and `ui.navbar` `brandImageSrc` have the `image` editor type in `REGISTRY_META`, so an editor can offer an image picker for them. These two and `ui.image` `src` declare `valueKinds: ['string']`.
  - `ui.image` and `ui.hero-section` no longer declare a sample picture or sample alt text as `placeholder`.
  - New Doctor rule `image-missing` (error): an image with no picture, or a block that still shows the old sample picture.
  - `a11y/img-alt` covers every block with an alt-text prop whose picture is shown, not only `ui.image`. Blank text and the old sample sentence count as missing. An image with no picture is left to `image-missing`. It also flags a navbar logo with neither alt text nor Brand text, and a decorative image in a navbar's `brand` slot.
  - `section-missing-imagery` leaves a sample picture in the base props to `image-missing`.
  - `HeroSection` no longer warns in development about `imageAlt: ''`, which marks the image decorative.
  - New exports: `IMAGE_MISSING_RULE_ID`, `IMG_ALT_RULE_ID`, `hasRealImage`, `isSampleImage`, `isSampleAlt`, `imageryPropsOf`, `ImageryProps`, `logoPropsOf`, `shownSampleImageProp`, `brandMarkIds`.
  - `Navbar` warns in development about a missing `brandImageAlt` only when there is no `brand` text.
  - `Navbar` renders no home link for a `brand` or `brandImageSrc` that is only spaces; before, the link was there without a name.

## 1.0.0-beta.45

### Minor Changes

- c7f6542: Weekly trends for dashboard lines, and exact change sizes.

  - The Opseia source gains `weekly_trends`: Gliora's KB hit rate and the share of Studio's AI generations without an error in each of the last 8 weeks. One read answers both: `weeks` (the last UTC day of each, oldest first, ending today) and, for `kb_hit_rate` and `ai_ok_rate`, `{ failed, series }` in percent to one decimal. A week with nothing to divide is null; a week that cannot be read fails the query, and a malformed view fails its own metric, so a gap always means no activity. The last week is the 7-day window the other datasets read; the answer shares its snapshot and expires with it. The windowed datasets now give `validUntil` with a null record too. `percentOf`, the exact rounding of these rates, is exported. A cold cache costs up to 8 upstream reads; the seven finished weeks are then reused for an hour (not at all when `cacheMs` is 0), since Opseia windows by arrival time and nothing can be added to them. The adapter now keeps up to 16 snapshots instead of 8.
  - A delta badge in percent between two whole numbers is worked out exactly, however large they are: 3 to 1,500,000,000,001 reads `▲ +49999999999933%`, not `…934%`. Points and fractional numbers are unchanged.
  - `Line` and `LineArea` take `null` in `values` as a gap, without the DEV warning a broken reading gets. The type is now `readonly (number | null)[]`, so code that reads `LineSeries.values` back must allow for it.
  - With `format="percent"`, `Line` and `LineArea` keep a derived axis within 0 to 100 while every reading is, and give readings that are all 0% that whole range instead of no scale. `pointSeriesGeometry` takes this as `limits`.

## 1.0.0-beta.44

### Minor Changes

- 3008a59: `FilePicker` takes a `describeError` callback that returns the inline error text for a refused file or a failed `onSelect`; returning `undefined` or an empty string keeps the default text. A failed `onSelect` now also clears the file preview, and an `onSelect` that throws is handled like one that rejects.

### Patch Changes

- 20ed55d: `<Line>` and `<LineArea>`: the x axis measures its labels and shows the densest set whose text does not collide at the rendered width, widening each kept label's box to its text instead of clipping it to "2…". It reads each label's width in layout pixels, so a scaled ancestor such as an opening modal and a fractional row width do not change the fit. It re-fits on resize, when the label type or spacing changes and once web fonts load, and fits a chart that was hidden as soon as it is shown again. A dropped label keeps its line box, so the fit never changes the row's height. `ChartAxisRow` gains `fit()`, which reads the current width; `reset()` disconnects the observer, and a reset row observes again on its next `render()`.

  Every chart (`<Line>`, `<LineArea>`, `<Bars>`, `<Donut>`, `<Gauge>`, `<StackedBar>`): the visually-hidden data table now sits inside a `u-sr-only` wrapper, because a table box ignores `width: 1px`. It no longer widens pages narrower than the table. `wrapChartTable` is exported so custom charts built on `createChartTable` can do the same.

## 1.0.0-beta.43

### Patch Changes

- 9220841: ui-kit's template components (`Show`, `NavLink`, `Lazy`, `FilePicker`, `AlertDialog`, `Toast`) and the router's built-in route-error fallback now work when installed from npm (BUG-218). They used to ship their `html` templates as written, so a production build threw `Runtime template compiler not loaded`, and in dev `<Show>` threw `condition is not defined` and `<NavLink>` lost its `href`. The package build now compiles them ahead of time, and fails if any published file can still reach core's runtime `html`. The compiled factories also run under native Node, for example through `@pithyjs/ssr/server`.

  The route-error fallback's `<section>` gains `data-testid="route-error"`.

- Updated dependencies [9220841]
  - @pithyjs/router@0.2.0-beta.31
  - @pithyjs/vite-plugin@0.2.0-beta.34

## 1.0.0-beta.42

### Minor Changes

- 20e2440: **New Doctor rules `broken-anchor` (error) and `dead-button` (warning).** `broken-anchor` flags a `#id`, `/page#id` or relative `page#id` link whose page has no element with that id: the `id` prop of a component that renders it, the block id the export stamps on each top-level block, a section's `<id>-heading`, the navbar skip target or the `app` shell. It reads links as the export renders them, and finds a page by its path or exported slug. It blocks publish (BUG-174). `dead-button` flags a `ui.button` with no link, with a Link URL `Button` drops, or with a Link URL that an explicit Element other than `a` drops.

  `Button` renders an `<a>` when it has an `href` and `as` is unset, unless it is a submit, reset, disabled or loading button; an explicit `as="button"` still ignores the `href`. A Link URL set in Studio's Properties left Element unset, so the button exported as a `<button>` with no link. The Button PIDL spec drops `as`'s `"button"` default to match.

  Studio: the AI self-heal pass repairs a broken in-page link by having the model pick one of the section links Doctor offers; Studio sets only that link, and checks it again when the reply arrives. Every self-heal repair may now make only the changes its errors call for (a label, alt text, a link choice or a theme colour), so one that replaces, adds or removes a block is refused. It asks for no repair when nothing fits or the link cannot be told from an older one. `siteProfile.sections` gives each section's `anchor`. API proxy: the generate prompt states one rule for anchors: a top-level block's mutation id or a section's `id` prop, never a slot child's id.

  `escapeEntrySegment` moves to `@pithyjs/shared` (`@pithyjs/ssr/browser` still exports it). `@pithyjs/site-config` adds `exportRouteKey`, `decodeIfLossless`, `exportHrefRewriter` and `slugify`, which the export and Doctor share.

### Patch Changes

- Updated dependencies [20e2440]
- Updated dependencies [41bd8d4]
  - @pithyjs/shared@0.1.0-beta.6
  - @pithyjs/vite-plugin@0.2.0-beta.33
  - @pithyjs/core@0.1.0-beta.30
  - @pithyjs/design-system@0.1.0-beta.15
  - @pithyjs/router@0.2.0-beta.30

## 1.0.0-beta.41

### Patch Changes

- 6dd9e7c: A `MetricFrame` nested in a ready frame keeps its title visible while it is loading, empty or failed. The ready frame used to hide the hidden-label titles of every frame inside it, so a project card's tiles lost their names exactly when they showed "Couldn't load". The frame header also wraps now, so a long title and its state tag fit a narrow tile.
- Updated dependencies [f759287]
- Updated dependencies [fdc4b03]
  - @pithyjs/core@0.1.0-beta.29
  - @pithyjs/vite-plugin@0.2.0-beta.32
  - @pithyjs/router@0.2.0-beta.29

## 1.0.0-beta.40

### Patch Changes

- 25779e5: Toast keeps its close button on the first row. A message longer than the space beside the icon pushed the close button onto a row of its own; now only the message and its action wrap.

## 1.0.0-beta.39

### Minor Changes

- d7c10d2: **Breaking (`DynamicForm`):** a form with no `onSubmit`, no safe `action` and no valid `submissionsEmail` now renders inside a disabled `<fieldset>`, with a visible notice: "This form is not accepting messages yet." Its controls cannot be used, so the native `submit` event never fires. Before, it showed the site owner's "Add a destination to receive submissions." to the visitor after they had filled it in, and in a static export the browser posted it to the page itself, so the message was lost (BUG-208).

  Migration: code that handles the form only through a `submit` listener (`<DynamicForm @submit.prevent="handle">`) must pass `onSubmit`. With `onSubmit` set, the form stays enabled, prevents the native navigation and still dispatches `submit`, so the listener keeps working.

  `submissionsEmail` is used only when it is a single email address (new `isEmailAddress` in `@pithyjs/shared`); any other value counts as no destination. The email route always POSTs, because FormSubmit accepts POST only; `method` now applies to a custom `action` only.

  The `ui.dynamic-form` spec describes both in its `submissionsEmail`, `method` and event descriptions.

### Patch Changes

- Updated dependencies [d7c10d2]
  - @pithyjs/shared@0.1.0-beta.5
  - @pithyjs/core@0.1.0-beta.28
  - @pithyjs/design-system@0.1.0-beta.14
  - @pithyjs/router@0.2.0-beta.28
  - @pithyjs/vite-plugin@0.2.0-beta.31

## 1.0.0-beta.38

### Patch Changes

- Updated dependencies [7fefdaf]
  - @pithyjs/design-system@0.1.0-beta.13
  - @pithyjs/core@0.1.0-beta.27
  - @pithyjs/vite-plugin@0.2.0-beta.30
  - @pithyjs/router@0.2.0-beta.27

## 1.0.0-beta.37

### Patch Changes

- d162942: `Select` no longer accepts an option click once its menu has started closing. The listbox stays visible through the 150 ms exit animation, and a click on an option during it used to select that option. The listbox click handler now does nothing while the menu is closed. The fading dropdown still takes the click, so it does not fall through to a control underneath.

## 1.0.0-beta.36

### Patch Changes

- 4782ec6: `REGISTRY_META` now lists the JSON kinds a union-typed prop accepts in `valueKinds`, so validators accept each member. `defaultOpen` on `ui.accordion` and `ui.faq-section` (`number | number[]`) was typed `array`, and a single index was rejected. Kinds are derived only for a union of `string`, `number`, `boolean`, string literals, `Foo[]` and `Record<…>`. A union with a named type (`boolean | RadiusLevel`) or a lone `true`/`false` gets none unless its spec declares `valueKinds`. That applies to `truncate` on `ui.heading` and `ui.text` and to `min`/`max`/`step` on `ui.input`; `rounded` on `ui.image` declares its kinds, and takes `true` or one of `xs`–`xl`. An explicit `editor.type` adds its own kind to the derived ones. A prop with an `enum` derives none: it must declare `valueKinds` to accept a boolean beside its values.

  The editor type of a union is now read from its members, not from a trailing `[]`. A number beside a numeric array member (`number | number[]`) gets the number editor; `number | string[]` keeps the array editor. Any other union with an array member gets the array editor wherever the array sits: `Foo[] | undefined`, `Foo[] | null` and `Foo[] | Bar` were `object` and are now `array`, and `number[] | string | number` was dropped and is now `array`.

## 1.0.0-beta.35

### Patch Changes

- df92bc2: MetricFrame and StatTile post-merge review fixes (#548, #553). SourceStatusList shares MetricFrame's time formatting, so its last-event time gets the same date and ISO rules.

  - MetricFrame: an "as of" stamp six or more days old, or on a later day, shows the date ("as of 12 Nov 09:00", with the year when it differs) instead of a weekday that reads as this week.
  - MetricFrame: a frame built inside `batch()` with static props is complete when it returns; with a reactive prop it waits for the batch, as before. `now` is always tracked, so a `now` that reads a ticking signal keeps "12 min ago" and the day check current, even with static `state` and `asOf`. The frame still has no timer.
  - MetricFrame: `asOf` strings must be ISO-8601 date-times with `Z` or an offset (`+02:00`, with the colon) and a real calendar date and time. `'5'`, `'Nov 19'`, a date alone (`'2026-11-19'`, UTC midnight), `2026-02-30T…` and `T24:00` now count as unset instead of rendering a wrong date. The calendar check and the day count use arithmetic, so offset times at the edge of the `Date` range (`-271821-04-19T23:00:00-01:00`) are accepted and compared correctly.
  - MetricFrame: a finite numeric `sampleSize`, `message` or `messages[state]` renders, while `false`, `NaN` and objects stay unset; `content: null` keeps projected children; an empty notice no longer adds a gap before the footer.
  - MetricFrame: with the title hidden and no state tag, the header takes no space, and the state tag stays at the inline end. The "as of" stamp may wrap, so a dated stale stamp fits a narrow tile; with no sample size the empty sample item takes no flex line, so the wrapped stamp gets no extra gap above it.
  - StatTile: a numeric `delta.label` is printed, and any other non-string is ignored, instead of throwing; the visible label is hidden from assistive tech, so the tile's name is read once.
  - Stat: a finite numeric `value` from an accessor renders, as a static one does.
  - SourceStatusList: `now` is tracked as in MetricFrame, so `now: () => tick()` keeps the "ago" text current; a tick rewrites the row's `<time>` in place instead of rebuilding the row. A `lastEventAt` that is present but cannot be read prints nothing instead of "never"; "never" now means absent (`null`, `undefined` or `''`).

## 1.0.0-beta.34

### Patch Changes

- Updated dependencies [f52745d]
  - @pithyjs/vite-plugin@0.2.0-beta.29
  - @pithyjs/core@0.1.0-beta.26
  - @pithyjs/router@0.2.0-beta.26

## 1.0.0-beta.33

### Patch Changes

- e08c41f: In DEV, on the runtime-compiled path and the build-compiled path alike, content passed to a component with `slot="name"` now warns when the component has no `<slot name="name">`, once per component and slot name (BUG-130): `<Card> has no <slot name="footer">, so content with slot="footer" has nowhere to go. A build drops it, and dev may still show it (BUG-130).` Only the warning is new: dev still shows such content where it did and a build still drops it.

  The check counts every `<slot>` in the component's template, including those in `@if`/`@else`, `@for` and `@switch` branches that are not showing. A component that renders its children with `renderChildren()` or `captureChildren()` and has no `<slot>`, such as ui-kit's `Card`, warns for named content. A component that reads a `slot="…"` value from its children itself can declare it with the new `declareSlots('name')` from `@pithyjs/core`, called during render and before `captureChildren()`. `<ErrorBoundary>` and `<For>`, which render every child themselves, do not warn. A component that never renders a template or reads its children, such as one built from raw DOM, does not warn.

  `@pithyjs/compiler` exports `undeclaredSlotMessage()` and `collectSlotNames()`. A build-compiled template's root factory now sets `f.__pithySlots` behind `import.meta.env.DEV`, and a `<For>` or `<ErrorBoundary>` child factory sets `__pithyChildFactory`; a production build removes both. An older `@pithyjs/core` ignores them. A component that renders a template without the list, from an older `@pithyjs/vite-plugin` or a library precompiled for production, does not warn, even when it also renders a current template or calls a component that reads its children; nothing fails to link.

  `readChildPayload()` now reports `named`: a build passed content for a named slot, which its `slot` field does not carry. When that is all there is, `Prose`, `Callout` and `MetricFrame` mark their children read with `declareSlots()` instead of capturing them, because the context may be a parent's that called them directly. So content addressed only to a named slot warns in a build as it does in dev, and a parent's own slot content is left alone. `declareSlots()` now also marks the component's children as read, with or without names.

- Updated dependencies [e08c41f]
  - @pithyjs/core@0.1.0-beta.25
  - @pithyjs/vite-plugin@0.2.0-beta.28
  - @pithyjs/router@0.2.0-beta.25

## 1.0.0-beta.32

### Minor Changes

- 6e7aed4: Source health gains a `down` status and the timings of an active check, so a page can show reachability probes beside data feeds.

  - `@pithyjs/data-source`: `SourceHealth` takes `status: 'down'` (a reachability check failed) and optional `responseTimeMs` (whole milliseconds) and `checkedAt` (ISO time); the registry forwards both, typed, and still drops any other key. `SOURCE_HEALTH_STATUSES` lists the five statuses. New `createHttpProbeSource({ id, title, url, timeoutMs?, cacheMs?, classify?, classifyFailure? })`: a source with no datasets whose health times a GET (5 s timeout; a result reused for 30 s after it settled, a failure for 10 s) and never throws, `probeHttp` for the uncached check, and `createHealthCache` for a source that caches its own checks (keyed by an endpoint and a fingerprint of the credential, never the secret itself). A spec may now declare no datasets.
  - `@pithyjs/bindings`: health rows carry `responseTimeMs` and `checkedAt`, and `checkBindings` accepts `down` and both fields.
  - `@pithyjs/site-config`: the health binding's row shape is documented with the new fields; no schema change.
  - `@pithyjs/ui-kit`: `SourceStatusList` prints `down` as "Down" in the danger colour, like `silent`, and an optional `responseTimeMs` after the status as e.g. "212 ms", read by screen readers as "Response time 212 milliseconds" (visually-hidden prefix and unit, the visible "ms" aria-hidden). A row with a response time, or an `unknown` row, without `lastEventAt` prints no "never".
  - `@pithyjs/pidl-catalog`: the `ui.source-status-list` spec adds `down`, `responseTimeMs` and a probes example.

## 1.0.0-beta.31

### Patch Changes

- Updated dependencies [890ac75]
- Updated dependencies [71131e3]
  - @pithyjs/core@0.1.0-beta.24
  - @pithyjs/vite-plugin@0.2.0-beta.26
  - @pithyjs/router@0.2.0-beta.24

## 1.0.0-beta.30

### Minor Changes

- 8ea4356: `MetricFrame` (and so `StatTile`) no longer prints placeholders that read as values. The footer shows the sample size and the "as of" stamp only when they are given, and only while numbers show (`ready`, `stale`). A frame with neither, or in `loading`, `empty` or `error`, has no footer. It used to print "n = 0" and "no data" (or "loading…"), which read as zero samples. Callers that relied on "n = 0" for an empty frame should state it in `message`. `@pithyjs/pidl-catalog` updates the `ui.metric-frame` and `ui.stat-tile` specs to match.

  A health binding can now feed a frame's `state`: `{ health: [...], map: { meta: 'state' } }` yields `'ready'` once any listed source answered, and otherwise keeps the static prop, so a frame can read as an error until its source health arrives. `state` is the only meta key a health binding takes (`@pithyjs/site-config` validates it, and `@pithyjs/bindings`' resolver and `checkBindings` handle it; the target must accept `'ready'`).

- 8ea4356: `MetricFrame` and `StatTile` take `messages`, a message per state (`{ empty?, error?, stale? }`) used over `message` in that state, so "no data yet" and "could not load" can say different things. A state it does not name falls back to `message`. `@pithyjs/pidl-catalog` adds the prop to the `ui.metric-frame` and `ui.stat-tile` specs.

  A `state` meta binding can name a field: `{ meta: 'state', field: 'rate' }` reads `'empty'` when the record is present but that field is null (such as a rate with nothing started), as well as when the record is null. `@pithyjs/site-config` validates it (`field` is for `state` only), and `@pithyjs/bindings`' resolver and `checkBindings` handle it (a `record` dataset, and a field it declares).

  `@pithyjs/data-source`: the Opseia adapter answers a query filtered to a source it has no rows for with a null record (no data yet) instead of failing. A misspelt source now reads as no data rather than an error.

## 1.0.0-beta.29

### Patch Changes

- 5869e86: `Navbar` collapses to its hamburger layout without JavaScript. The script now always sets `data-layout` (`desktop` or `mobile`); where it never ran, such as a zero-JS static export or SSR before hydration, a container query applies the hamburger layout below the `lg` container breakpoint (64rem). With no script the drawer opens through `:target` from link twins of the toggle and close buttons (`.ui-navbar-static`), so following an in-page link closes it, and the rest of the page is inert while it is open.

## 1.0.0-beta.28

### Minor Changes

- ca9313f: Add `SourceStatusList`, one row per telemetry source: a decorative status dot, the name, the status as a printed word (`Live`, `Quiet`, `Silent`, `Unknown`), the last event and the 24h count. It is a plain list; wrap it in a `MetricFrame` for a surface and states. `sources` is reactive and `lastEventAt` accepts a `Date` or an ISO string. Rows are matched by `id`, so on a poll only the rows whose content changed are rebuilt and a live dot keeps its pulse. Below 30rem wide the name has the first line to itself, so a long translated status word cannot hide it. A `sources` value that is not an array renders no rows instead of throwing. `@pithyjs/pidl-catalog` adds the `ui.source-status-list` spec, with a placeholder so the list shows rows when dropped in Studio.

  `MetricFrame`, `StatTile` and `SourceStatusList` are registered at the `molecule` level, not `atom`: each is composed from other ui-kit components.

  The "ago" text in `MetricFrame` and `SourceStatusList` reads a time more than 5 minutes in the future as "in 2h" instead of "just now".

## 1.0.0-beta.27

### Minor Changes

- cd56470: Add `MetricFrame`, the frame for dashboard widgets: a title, the widget, and a footer that always shows the sample size and an "as of" stamp, with loading, empty, stale and error states owned by the frame. `@pithyjs/pidl-catalog` adds the `ui.metric-frame` spec.
- d549c90: Add `StatTile`, a dashboard KPI tile: a `Stat` with an optional delta badge inside a `MetricFrame`. The delta is reactive and carries a tone (`good`, `bad`, `neutral`) that the caller decides. `@pithyjs/pidl-catalog` adds the `ui.stat-tile` spec.

  `MetricFrame`'s `labelHidden` now hides the title only while the body shows (`ready`, `stale`); in `loading`, `empty` and `error` the title is visible, so the metric stays identifiable.

## 1.0.0-beta.26

### Minor Changes

- dfc5cfa: New subpath `@pithyjs/ui-kit/registry/pidl-extract` exports `extractPublic`, `extractDocs`, `extractSlots`, `extractVisibleWhen` and `flattenA11y`, the checks the registry applies to a PIDL spec. `sync-registry` and `@pithyjs/mcp`'s `validate_pidl` both run the metadata and docs stages, so a spec the validator passes is one the registry accepts.

### Patch Changes

- Updated dependencies [4b64f44]
- Updated dependencies [4b64f44]
- Updated dependencies [dfc5cfa]
  - @pithyjs/core@0.1.0-beta.23
  - @pithyjs/vite-plugin@0.2.0-beta.25
  - @pithyjs/router@0.2.0-beta.23

## 1.0.0-beta.25

### Patch Changes

- Updated dependencies [7785c5d]
  - @pithyjs/vite-plugin@0.2.0-beta.24
  - @pithyjs/core@0.1.0-beta.22
  - @pithyjs/router@0.2.0-beta.22

## 1.0.0-beta.24

### Patch Changes

- Updated dependencies [722b1b9]
- Updated dependencies [4ef78b5]
  - @pithyjs/design-system@0.1.0-beta.12
  - @pithyjs/core@0.1.0-beta.21
  - @pithyjs/vite-plugin@0.2.0-beta.23
  - @pithyjs/router@0.2.0-beta.21

## 1.0.0-beta.23

### Patch Changes

- Updated dependencies [6ce690b]
  - @pithyjs/vite-plugin@0.2.0-beta.21

## 1.0.0-beta.22

### Patch Changes

- 062e7ba: `FilePicker`'s `onSelect` is optional. A picker rendered without one, as a Studio block is, used to throw a `TypeError` when the user picked a file; it now validates and previews the file and calls nothing.
- 062e7ba: `Tabs` styles a static form, `.ui-tabs[data-static]`: the panels stack, each under a `.ui-tabs-static-label`. Studio's zero-JS export renders tabs this way, because without a script the inactive panels could never be shown.
- Updated dependencies [ff59519]
  - @pithyjs/router@0.2.0-beta.20
  - @pithyjs/vite-plugin@0.2.0-beta.20

## 1.0.0-beta.21

### Minor Changes

- 0e398ed: `<Navbar>` has an `end` slot for controls that stay in the bar at every width: they render after the links and before the hamburger, and never move into the mobile menu. Without it, the bar is unchanged.

### Patch Changes

- Updated dependencies [18588ce]
- Updated dependencies [97f6733]
- Updated dependencies [463c201]
- Updated dependencies [2bf31e6]
- Updated dependencies [0e398ed]
  - @pithyjs/core@0.1.0-beta.20
  - @pithyjs/router@0.2.0-beta.19
  - @pithyjs/design-system@0.1.0-beta.11
  - @pithyjs/vite-plugin@0.2.0-beta.19

## 1.0.0-beta.20

### Patch Changes

- 3549d54: `Badge`'s `subtle` and `outline` text now meet WCAG AA at 12px in light and dark mode. The text mixes the accent 25% toward `--color-text`, so it reads at least 4.9:1 on every opaque surface in the default and Gliora themes. The subtle variant had been as low as 3.8:1. `@pithyjs/design-system/colors` now also exports `oklchToRgb`, `getContrastRatioRgb` and the `RGBColor` type.
- Updated dependencies [3549d54]
- Updated dependencies [4ac8427]
  - @pithyjs/design-system@0.1.0-beta.10
  - @pithyjs/core@0.1.0-beta.19
  - @pithyjs/vite-plugin@0.2.0-beta.18
  - @pithyjs/router@0.2.0-beta.18

## 1.0.0-beta.19

### Minor Changes

- 779c059: Charts: a `format` prop on every chart, a value axis and a value readout on `Line` and `LineArea`, and show/hide from `Line`'s key.

  - `format`: `number` (now grouped, `12,480.5`), `compact` (`12.5k`), `percent`, `bytes`, `bytes-si`, `ms`, `s`, `reqps`, or a function. It applies to the data table, the key, the axis and the readout. `<Bars>` writes its whole axis in one unit.
  - `valueAxis` (default on): numbers beside the plot. The domain now snaps to nice ticks and the grid is ruled on them, so a derived scale can differ from before (`0–150` where it was `0–160`).
  - `includeZero` on `Line` (default `true`): `false` fits the scale to the readings.
  - `toggleSeries` on `Line` (default on): each key name is a `<button aria-pressed>` that hides its line. The key is no longer `aria-hidden` when this is on.
  - `inspect` (default on): hover, tap or drag, or tab to the plot and use the arrow keys, to read every series at a point. Escape dismisses it.

  **Behaviour change:** numbers of four or more digits gain a thousands separator everywhere a chart writes them.

### Patch Changes

- Updated dependencies [155f442]
- Updated dependencies [7e07fe8]
  - @pithyjs/core@0.1.0-beta.18
  - @pithyjs/router@0.2.0-beta.17
  - @pithyjs/vite-plugin@0.2.0-beta.17

## 1.0.0-beta.18

### Patch Changes

- 7fdcec1: `Badge`'s `text` now declares `visibleWhen: { prop: "dot", equals: false }`, and `Text`'s `title` and `datetime` declare `visibleWhen` on `as` (`"abbr"` and `"time"`), matching what the components render. Editors driven by the registry hide these fields when they have no effect.
- f659e70: A component that puts its own `<slot>` inside `<ErrorBoundary>` now renders the content it was given, in dev and in a build. Before, the slot showed its fallback, a slot wrapped in an element rendered empty, and a crash while that content rendered never reached the boundary (BUG-118). The dev warning for a stale component prop in a kept `@for` row now also fires inside `<ErrorBoundary>`.

## 1.0.0-beta.17

### Patch Changes

- 1f48882: `<FooterSection>` hides its `Footer` navigation landmark while it has no link groups, so screen readers no longer announce an empty navigation region. It reappears when groups are added.
- Updated dependencies [d91a626]
  - @pithyjs/vite-plugin@0.2.0-beta.16
  - @pithyjs/core@0.1.0-beta.17
  - @pithyjs/router@0.2.0-beta.16

## 1.0.0-beta.16

### Patch Changes

- Updated dependencies [4fe1aed]
- Updated dependencies [f995cef]
- Updated dependencies [9de8b2a]
- Updated dependencies [297c2f5]
  - @pithyjs/core@0.1.0-beta.16
  - @pithyjs/vite-plugin@0.2.0-beta.15
  - @pithyjs/router@0.2.0-beta.15

## 1.0.0-beta.15

### Minor Changes

- 02d8d2d: **New `<Slider>` form atom for picking a number from a range.**

  `Slider` is built on a native `<input type="range">`, so the slider role and
  the keyboard (arrows, Page Up/Down, Home/End) come from the browser. It draws
  a tokenised track and thumb, fills the track up to the current value, and
  takes `min`, `max`, `step`, `size` and a semantic `color`. `value` can be a
  number or a signal: the slider follows the signal, and a drag is overwritten
  only when the signal's value changes. `onInput` and `onChange` receive the
  value as a number.

  The label is the input's `aria-label` by default, so the slider can sit inside
  a `FormField`. Pass `showLabel` for a visible label, `showValue` for a readout
  after the track, and `formatValue` to format that readout and set
  `aria-valuetext` to match. Helper text, `error`, `errorMessage` and `success`
  work as they do on the other form atoms. `readonly`, `required` and `loading`
  are not accepted, because a native range input supports none of them.

  `@pithyjs/pidl-catalog` adds the `ui.slider` spec, and the registry lists it
  with a new `sliders-horizontal` catalog glyph.

### Patch Changes

- Updated dependencies [075e572]
- Updated dependencies [0353da6]
- Updated dependencies [2f43383]
- Updated dependencies [bad4971]
  - @pithyjs/design-system@0.1.0-beta.9
  - @pithyjs/core@0.1.0-beta.15
  - @pithyjs/vite-plugin@0.2.0-beta.14
  - @pithyjs/shared@0.1.0-beta.4
  - @pithyjs/router@0.2.0-beta.14

## 1.0.0-beta.14

### Patch Changes

- cecbe21: `Badge`'s `iconStart` now declares `visibleWhen: { prop: "dot", equals: false }`, matching what the component renders: dot mode ignores the icon. Editors driven by the registry hide the field for a dot badge.
- cecbe21: `FooterSection`:

  - Link groups are capped at 16rem and centred, so a footer with one or two groups lines up with the centred copyright instead of sitting at the start edge.
  - The copyright line no longer doubles the period after a brand name that already ends in one: `© 2026 Rye & Co. All rights reserved.`

- bb233e2: `Input`, `Textarea` and `Select` show one focus ring again. The design system's global `:focus-visible` outline could load after the kit's styles and draw a second rectangle inside the control's own ring; the kit's reset now wins on specificity, whatever the stylesheet order. Read-only fields, which have no wrapper ring, keep the native outline.
- 619081b: `Modal` takes `placement: 'end'`, which docks the dialog to the inline-end edge as a full-height drawer that slides in. The default stays `'center'`. The Modal backdrop now dims the page: it was written `rgb(var(--color-overlay-rgb) / 0.55)`, which is invalid against the comma-separated channel token, so every Modal backdrop was transparent.
- 619081b: `Modal` animates out as well as in. Closing marks the backdrop `data-state="closing"`, plays the exit, and removes the dialog and its content when the exit ends (at once under reduced motion). Keys and backdrop clicks stop straight away; the focus trap and scroll lock hold until the exit ends, so a docked drawer does not shift as the scrollbar returns. The backdrop and centred dialog now use the design-system keyframes (`--motion-animation-fade-in`, `-fade-scale-in`, `-fade-out`), and the drawer slides with the `entrance` easing instead of `emphasized`, which overshot.
- 619081b: A closing `Modal` gives focus back as its exit starts and is `inert` until the exit ends, so a focused confirm button cannot fire again while the dialog leaves (`AlertDialog.onConfirm` ran twice on a double Enter), and a dialog opened in its place keeps focus. Escape goes to an open popup inside the dialog first: an open `Select` closes its menu, and the next Escape closes the dialog. A `Select` opened inside a `Modal` lifts its portalled listbox above the Modal, so its options take mouse clicks there, and Tab from its search input continues from the trigger instead of leaving the dialog.
- 4887f9a: Slot content renders the same in dev and in a production build in three more cases:

  - In a build, `{{ }}` in plain text directly under a `<slot>`'s fallback is bound (BUG-099).
  - A runtime-compiled page that puts a component tag into a build-compiled child's slot renders that component, and its forwarded events and bound attributes survive the slot mounting again (BUG-100).
  - A `<slot>` that a component passes through to a child component, directly, through `renderChildren()` or through `<For>`, receives the content given to the outer component (BUG-071).

- 619081b: Every `z-index` now comes from the `--z-*` scale, and stylelint rejects a raw value anywhere in the repo. Two values change: a sticky `Navbar` sits at `--z-sticky` (20, was 50), and the `skip-link` mixin's focused link at `--z-critical` (600, was 9999). The navbar still sits below dropdowns (100), and the skip link still sits above dialogs (500).
- Updated dependencies [bb233e2]
- Updated dependencies [619081b]
- Updated dependencies [619081b]
- Updated dependencies [bb233e2]
- Updated dependencies [4887f9a]
- Updated dependencies [ea2d2e0]
- Updated dependencies [619081b]
  - @pithyjs/core@0.1.0-beta.14
  - @pithyjs/router@0.2.0-beta.13
  - @pithyjs/vite-plugin@0.2.0-beta.13
  - @pithyjs/design-system@0.1.0-beta.8

## 0.2.0-beta.13

### Patch Changes

- a3e3da8: `CodeBlock` now loads Shiki and its grammars only when the block comes within 400px of the viewport, instead of as soon as the block is created. A block in a `hidden` tab panel waits until its tab is opened. The plaintext code still renders at once, and a static render or a browser without `IntersectionObserver` highlights immediately as before. On the playground landing page this cuts the first load from 25 requests and 2.4 MB to 10 requests and 0.8 MB.
- ba7d3d9: A PIDL prop can declare `valueKinds`, the JSON kinds its component accepts when they are wider than the editor widget `type`. `REGISTRY_META` carries the field, and `PublicValueKind` is exported from `@pithyjs/ui-kit/registry`.

  `ui.grid` `columns` accepts `number`, `string` and `object`, and `ui.grid-item` `span` accepts `number` and `string`. Both still use a text editor. Before, a validator that read `type: "string"` rejected `columns: 3` and `span: 2`, which are the components' main forms.

- Updated dependencies [05ac0bc]
- Updated dependencies [ba7d3d9]
  - @pithyjs/design-system@0.1.0-beta.7
  - @pithyjs/core@0.1.0-beta.13
  - @pithyjs/vite-plugin@0.2.0-beta.12
  - @pithyjs/router@0.1.1-beta.12

## 0.2.0-beta.12

### Patch Changes

- f2274e4: In a production build, a component's slot content is now rendered on each slot mount, the way dev renders it:

  - `<Show>` toggled off and on again shows its content, and it keeps updating (BUG-063).
  - A component under `@if`, `@case` or `@for` in a fallback that is never shown is never constructed (BUG-105).
  - A fallback shown a second time renders a fresh component instead of re-inserting a destroyed one (BUG-111).
  - `[class.x]` and `[classes]` in a hidden fallback come out in the same order as in dev (BUG-106).
  - Also fixed by the same change: BUG-066, BUG-086, BUG-097, BUG-108 and BUG-117.

  `Button` and `Badge` with an icon no longer render their children inside the icon as well.

- Updated dependencies [f2274e4]
  - @pithyjs/core@0.1.0-beta.12
  - @pithyjs/vite-plugin@0.2.0-beta.11
  - @pithyjs/router@0.1.1-beta.11

## 0.2.0-beta.11

### Patch Changes

- Updated dependencies [ac7fdbb]
  - @pithyjs/core@0.1.0-beta.11
  - @pithyjs/router@0.1.1-beta.10
  - @pithyjs/vite-plugin@0.2.0-beta.10

## 0.2.0-beta.10

### Patch Changes

- 101279b: The mutation vocabulary describes `block.addToSlot`: how to place a block in a parent's named slot, with explicit-id chaining. It also adds composition recipes for buttons that link to a section on the page, testimonials and card grids.

  Hero, CTA, contact, footer, FAQ and features sections now render the children of their named slot live. Before, a child rendered through the registry stayed inside an inert `<template data-slot>`, so it was never visible.

## 0.2.0-beta.9

### Patch Changes

- c5b0c60: `@pithyjs/store` and `@pithyjs/ssr` are now published. A static export (`pithy-ssg`) from packages installed off npm now renders what it renders inside this monorepo. It evaluates every `@pithyjs` module in Vite's own runner, so `loadJITCompiler()` and the app share one copy of the compiler, and `pithySSR()` does the same for dev SSR. `@pithyjs/ssr` lists `parse5` and `happy-dom` 20 as required peers: the export needs both, and happy-dom 15 left `{{ }}` inside a nested `<For>` unrendered. It now requires Node 20.19+ or 22.12+, where `require()` can load happy-dom 20, which is ESM-only. `pithySSR()` initializes the compiler and design system once per dev server rather than once per process, so a restarted server no longer renders without them. `@pithyjs/design-system` exports the `typography`, `layout` and `iconography` `_generated/tokens` stylesheets that ui-kit's SCSS uses. `@pithyjs/ui-kit` exports `shared/tokens` and `shared/feedback-tone` for app SCSS, and `AlertDialog` and `FilePicker` take their styles from `@pithyjs/ui-kit/styles` like every other component, so Node can import `@pithyjs/ui-kit`. Every package's source maps now embed its TypeScript sources, so Vite no longer warns about missing files; this adds about a third to each unpacked `dist`. `@pithyjs/compiler`'s bundled template parser no longer points at a source map it does not ship.
- Updated dependencies [aa51337]
- Updated dependencies [c5b0c60]
- Updated dependencies [7057121]
  - @pithyjs/core@0.1.0-beta.10
  - @pithyjs/design-system@0.1.0-beta.6
  - @pithyjs/vite-plugin@0.2.0-beta.9
  - @pithyjs/router@0.1.1-beta.9

## 0.2.0-beta.8

### Patch Changes

- 2cccf68: The published packages now install and load outside this monorepo. Relative imports in `dist` carry their `.js` or `/index.js` extension, so Node can load them; before this, `@pithyjs/vite-plugin` failed on its first import from a `vite.config`. `@pithyjs/compiler` ships its own copy of the private `@pithyjs/template-parse`, which made `npm install` fail with a 404. It also lists `parse5`, which its type declarations import. `@pithyjs/vite-plugin` imports the compiler, design-system and shared packages instead of their source files, and lists the Babel packages it loads at runtime as dependencies. It resolves `@babel/preset-typescript` from its own location, so a project whose installer does not hoist dependencies can still build. `@pithyjs/design-system` exports `./layout`. `@pithyjs/ui-kit` declares `@pithyjs/vite-plugin` as an optional peer dependency, because `@pithyjs/ui-kit/compiler`'s types use it.
- Updated dependencies [2920ada]
- Updated dependencies [cde535c]
- Updated dependencies [501244b]
- Updated dependencies [2cccf68]
  - @pithyjs/core@0.1.0-beta.9
  - @pithyjs/vite-plugin@0.2.0-beta.8
  - @pithyjs/design-system@0.1.0-beta.5
  - @pithyjs/router@0.1.1-beta.8
  - @pithyjs/signals@0.1.0-beta.2

## 0.2.0-beta.7

### Patch Changes

- Updated dependencies [d9dff33]
  - @pithyjs/core@0.1.0-beta.8
  - @pithyjs/router@0.1.1-beta.7

## 0.2.0-beta.6

### Minor Changes

- b4b15c3: Every PIDL spec now declares an `icon`, published on `REGISTRY_META`, and a new `@pithyjs/ui-kit/registry/docs` subpath publishes each component's `description`, `a11y` notes and `examples` as `REGISTRY_DOCS`. The docs projection is a separate module on purpose: `REGISTRY_META` is one object literal, so nothing tree-shakes and every importer would pay for 165 kB of prose. `PublicPidlDocs` and `PublicPidlExample` are exported from `@pithyjs/ui-kit/registry` as well.

  Catalog glyphs come from `@pithyjs/ui-kit/icons/catalog`, which registers on import and is now non-destructive: an existing `registerBuiltinIcon()` override survives a later catalog import, where last-write-wins made the glyph depend on module evaluation order. Registration is per JS realm, so an iframe needs its own.

  `Tile` captures its projected children instead of rendering them, so a component created inside the `mediaRef` callback no longer re-reads Tile's children: dev and JIT put a second copy of the projected content inside that component and drew no glyph, where a build drew it.

  `designSystemPlugin` no longer scans ui-kit's generated registry modules for utility classes. Those quote utility names in documentation prose ("has u-icon-sm class"), and each one became an `!important` rule in the app's entry CSS — `.u-icon-sm` outweighed Toast's own icon sizing.

### Patch Changes

- Updated dependencies [55c8661]
- Updated dependencies [97c6939]
  - @pithyjs/core@0.1.0-beta.7
  - @pithyjs/shared@0.1.0-beta.3
  - @pithyjs/router@0.1.1-beta.6
  - @pithyjs/design-system@0.1.0-beta.4

## 0.2.0-beta.5

### Patch Changes

- 59302f3: `<Button as="a">` no longer renders an unsafe `href`. A value that fails `isSafeHref`, such as `javascript:alert(1)`, renders an inert `<a>` with no `href` and logs a warning in dev. The inert anchor is not a tab stop, does not run `onClick` or an `@click` written on the component tag, including `@click.capture`, and stops the click from reaching ancestors, as a disabled button already did. `disabled` and `loading` now also block `@click.capture`. An empty or whitespace-only `href` counts as no `href`, so the anchor keeps the `role="button"` pattern. `NavLink` renders without `href` for an unsafe or empty `to`. `DynamicForm` ignores an unsafe `action`, so `submissionsEmail` applies when one is set. `Button`, `NavLink` and `Card` trim the value, then validate and assign that same value, so a padded `#fragment` stays a same-page link for the router.

  `isSafeHref` accepts any value and returns `false` for a non-string instead of throwing; a non-string `href`, `to` or `action` is treated as unsafe.

  **Breaking:** `sanitizeHref` is no longer exported from `@pithyjs/shared`. Validate with `isSafeHref` and assign the value you validated: `isSafeHref` checks the raw value, and stripping control characters can turn a rejected `/\n/evil.com` into an accepted `//evil.com`.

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

## 0.2.0-beta.4

### Patch Changes

- Updated dependencies [f2c2303]
- Updated dependencies [09fe96f]
- Updated dependencies [a497919]
  - @pithyjs/core@0.1.0-beta.5
  - @pithyjs/router@0.1.1-beta.4

## 0.2.0-beta.3

### Patch Changes

- Updated dependencies [71e6337]
  - @pithyjs/shared@0.1.0-beta.1
  - @pithyjs/core@0.1.0-beta.4
  - @pithyjs/design-system@0.1.0-beta.2
  - @pithyjs/router@0.1.1-beta.3

## 0.2.0-beta.2

### Minor Changes

- 4a2d622: **Solid and outline `<Button>`s show a focus ring again.**

  `Button` drew its keyboard focus ring as a `box-shadow` through the
  `u-focus-ring` utility, and the `solid` and `outline` variants set their own
  `box-shadow` at the same specificity, later in source, so the ring never
  appeared on the default variant. The ring is now an `outline` owned by
  `button.scss`, which no variant shadow can override, and it sits at the design
  system's `--focus-ring-offset` rather than flush against the button.

  `Button` no longer adds the `u-focus-ring` class. If you restated a ring on a
  `Button` locally to work around this, remove it, or the control rings twice.
  To recolour the ring, set `--ring-color`.

### Patch Changes

- Updated dependencies [4e79dc4]
- Updated dependencies [92e828d]
  - @pithyjs/core@0.1.0-beta.3
  - @pithyjs/router@0.1.1-beta.2

## 0.2.0-beta.1

### Patch Changes

- Updated dependencies [8115652]
- Updated dependencies [df3dc8d]
  - @pithyjs/core@0.1.0-beta.2
  - @pithyjs/router@0.1.1-beta.1

## 0.2.0-beta.0

### Minor Changes

- bb92d54: **`CodeBlock` takes a `preambleLang`, so one block can carry two grammars.**

  A single-file example is script and markup in one listing, and highlighting the
  whole thing with either grammar mis-colours the other half. `preambleLang` splits
  the source at its first blank line, highlights each half with its own grammar,
  and merges the result into ONE `<pre>` — so the block stays one scroll region and
  one tab stop, which two stacked blocks would not.

  Line numbers continue across the join, and `highlightLines` numbers against the
  whole listing rather than restarting at the second half.

  Opt-in and backward compatible: without `preambleLang` a block highlights exactly
  as before.

### Patch Changes

- Updated dependencies [3acc843]
  - @pithyjs/design-system@0.1.0-beta.1
  - @pithyjs/core@0.1.0-beta.1
  - @pithyjs/router@0.1.1-beta.0

## 0.1.0

### Patch Changes

- Updated dependencies [a0924f0]
  - @pithyjs/router@0.1.0
