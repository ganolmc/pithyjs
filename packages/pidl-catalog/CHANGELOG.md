# @pithyjs/pidl-catalog

## 0.1.0-beta.27

### Patch Changes

- 8e55f96: `CodeBlock` has an `onCopied` callback. It runs after the "Copy code" button has put the code on the clipboard, not after a failed copy or a copy as an AI prompt.

## 0.1.0-beta.26

### Patch Changes

- 07e4630: `CommandPalette` has a `statusMessage` prop for the state of its index, such as "Loading…". It is shown under the results and announced after their count, so a status no longer has to be a disabled option that the count includes.
- bbb9748: **New Doctor rule `dead-end-page` (warning).** On a site with two or more pages, it flags each page, other than `/404`, whose navbar or footer has no link to another page of the site. A visitor who lands on that page has no way to the rest of the site. Only links the page renders on some viewport count, so a call-to-action button, a disabled item or a brand link with no brand do not, while a brand with no `brandHref` links Home, as the navbar renders it. An action in a navbar slot counts when it renders as a link. A link counts only when the exported file it points to exists. A page `orphan-page` already reports is left to that rule, so one unlinked page costs one warning. The rule emits one diagnostic for the whole site that lists the paths (BUG-184).

  The generate prompt and the mutation vocabulary now ask for a `ui.navbar`, at index 0, on each page a reply creates, listing every page. Before, they asked for one navbar on one page. Studio completes that navbar with any page it misses and, when the site has no navbar yet, copies it to the top of every other page except `/404`, so the model emits one navbar however large the site is. Studio reads the site as the reply leaves it: it drops links to deleted pages, makes page links site-absolute, enables a disabled link to a page, points an in-page link at the page that owns its target, and copies the navbar with its slot content. It does not copy under a selection-confined request. A footer with page links goes only on the pages the reply creates. The generate prompt also states that the site's business, name and facts stay fixed unless the user asks to change them. A vague request with a block selected ("make it better") changes only that block, or returns no changes and asks what to change (BUG-182).

  Studio: when the stranding repair moves a created page's blocks onto the current page, it drops the created page's navbar or footer if the reply also adds one to the current page, so the page does not get two. It keeps a copy that an in-page link names, never removes the navbar of a page the reply rebuilds at its existing path, and pins the navbar of the current page above its content.

- 41889f4: `SegmentedControl` takes `loading`, static or an accessor: a bar runs along the selected option, which is `aria-busy`, while its data is on its way. The control stays usable, and nothing moves when loading starts or ends. An `sm` control that is given `loading` is slightly taller, so the bar clears the label.

## 0.1.0-beta.25

### Minor Changes

- 64d9495: Add `SideNav`, a vertical menu for an app's shell: icons, sections, nested pages, live badges, placeholders for pages that do not exist yet, a brand, and `footer` and `actions` slots. It collapses to icons and remembers that, and on narrow viewports it becomes a top bar with a drawer. `DocsSidebar` stays the choice for documentation trees.

  `@pithyjs/core` exports `lockScroll` and `unlockScroll`, the scroll lock dialogs already used. The `SideNav` and `Navbar` drawers now share it, so closing a dialog opened from a drawer no longer leaves the page unable to scroll. When a dialog's opener is inside a popover that has closed since, focus now returns to the button that opens that popover.

  `@pithyjs/router` exports `onGlobalRouter`, which tells a component rendered before the router when one mounts.

## 0.1.0-beta.24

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

## 0.1.0-beta.23

### Patch Changes

- c7f6542: Weekly trends for dashboard lines, and exact change sizes.

  - The Opseia source gains `weekly_trends`: Gliora's KB hit rate and the share of Studio's AI generations without an error in each of the last 8 weeks. One read answers both: `weeks` (the last UTC day of each, oldest first, ending today) and, for `kb_hit_rate` and `ai_ok_rate`, `{ failed, series }` in percent to one decimal. A week with nothing to divide is null; a week that cannot be read fails the query, and a malformed view fails its own metric, so a gap always means no activity. The last week is the 7-day window the other datasets read; the answer shares its snapshot and expires with it. The windowed datasets now give `validUntil` with a null record too. `percentOf`, the exact rounding of these rates, is exported. A cold cache costs up to 8 upstream reads; the seven finished weeks are then reused for an hour (not at all when `cacheMs` is 0), since Opseia windows by arrival time and nothing can be added to them. The adapter now keeps up to 16 snapshots instead of 8.
  - A delta badge in percent between two whole numbers is worked out exactly, however large they are: 3 to 1,500,000,000,001 reads `▲ +49999999999933%`, not `…934%`. Points and fractional numbers are unchanged.
  - `Line` and `LineArea` take `null` in `values` as a gap, without the DEV warning a broken reading gets. The type is now `readonly (number | null)[]`, so code that reads `LineSeries.values` back must allow for it.
  - With `format="percent"`, `Line` and `LineArea` keep a derived axis within 0 to 100 while every reading is, and give readings that are all 0% that whole range instead of no scale. `pointSeriesGeometry` takes this as `limits`.

## 0.1.0-beta.22

### Minor Changes

- 3008a59: `FilePicker` takes a `describeError` callback that returns the inline error text for a refused file or a failed `onSelect`; returning `undefined` or an empty string keeps the default text. A failed `onSelect` now also clears the file preview, and an `onSelect` that throws is handled like one that rejects.

### Patch Changes

- 20ed55d: `<Line>` and `<LineArea>`: the x axis measures its labels and shows the densest set whose text does not collide at the rendered width, widening each kept label's box to its text instead of clipping it to "2…". It reads each label's width in layout pixels, so a scaled ancestor such as an opening modal and a fractional row width do not change the fit. It re-fits on resize, when the label type or spacing changes and once web fonts load, and fits a chart that was hidden as soon as it is shown again. A dropped label keeps its line box, so the fit never changes the row's height. `ChartAxisRow` gains `fit()`, which reads the current width; `reset()` disconnects the observer, and a reset row observes again on its next `render()`.

  Every chart (`<Line>`, `<LineArea>`, `<Bars>`, `<Donut>`, `<Gauge>`, `<StackedBar>`): the visually-hidden data table now sits inside a `u-sr-only` wrapper, because a table box ignores `width: 1px`. It no longer widens pages narrower than the table. `wrapChartTable` is exported so custom charts built on `createChartTable` can do the same.

## 0.1.0-beta.21

### Patch Changes

- 20e2440: **New Doctor rules `broken-anchor` (error) and `dead-button` (warning).** `broken-anchor` flags a `#id`, `/page#id` or relative `page#id` link whose page has no element with that id: the `id` prop of a component that renders it, the block id the export stamps on each top-level block, a section's `<id>-heading`, the navbar skip target or the `app` shell. It reads links as the export renders them, and finds a page by its path or exported slug. It blocks publish (BUG-174). `dead-button` flags a `ui.button` with no link, with a Link URL `Button` drops, or with a Link URL that an explicit Element other than `a` drops.

  `Button` renders an `<a>` when it has an `href` and `as` is unset, unless it is a submit, reset, disabled or loading button; an explicit `as="button"` still ignores the `href`. A Link URL set in Studio's Properties left Element unset, so the button exported as a `<button>` with no link. The Button PIDL spec drops `as`'s `"button"` default to match.

  Studio: the AI self-heal pass repairs a broken in-page link by having the model pick one of the section links Doctor offers; Studio sets only that link, and checks it again when the reply arrives. Every self-heal repair may now make only the changes its errors call for (a label, alt text, a link choice or a theme colour), so one that replaces, adds or removes a block is refused. It asks for no repair when nothing fits or the link cannot be told from an older one. `siteProfile.sections` gives each section's `anchor`. API proxy: the generate prompt states one rule for anchors: a top-level block's mutation id or a section's `id` prop, never a slot child's id.

  `escapeEntrySegment` moves to `@pithyjs/shared` (`@pithyjs/ssr/browser` still exports it). `@pithyjs/site-config` adds `exportRouteKey`, `decodeIfLossless`, `exportHrefRewriter` and `slugify`, which the export and Doctor share.

- 13ecaab: `MUTATION_VOCABULARY` names a new `theme.setMode` operation (`dark`, `light` or `auto`), so a request for a dark site sets the site's mode.

## 0.1.0-beta.20

### Patch Changes

- 119fecd: The testimonials recipe now writes `[your customer quote]` and `[your customer name]`, the placeholder form the publish check recognises.

## 0.1.0-beta.19

### Patch Changes

- d7c10d2: **Breaking (`DynamicForm`):** a form with no `onSubmit`, no safe `action` and no valid `submissionsEmail` now renders inside a disabled `<fieldset>`, with a visible notice: "This form is not accepting messages yet." Its controls cannot be used, so the native `submit` event never fires. Before, it showed the site owner's "Add a destination to receive submissions." to the visitor after they had filled it in, and in a static export the browser posted it to the page itself, so the message was lost (BUG-208).

  Migration: code that handles the form only through a `submit` listener (`<DynamicForm @submit.prevent="handle">`) must pass `onSubmit`. With `onSubmit` set, the form stays enabled, prevents the native navigation and still dispatches `submit`, so the listener keeps working.

  `submissionsEmail` is used only when it is a single email address (new `isEmailAddress` in `@pithyjs/shared`); any other value counts as no destination. The email route always POSTs, because FormSubmit accepts POST only; `method` now applies to a custom `action` only.

  The `ui.dynamic-form` spec describes both in its `submissionsEmail`, `method` and event descriptions.

## 0.1.0-beta.18

### Patch Changes

- 4782ec6: `REGISTRY_META` now lists the JSON kinds a union-typed prop accepts in `valueKinds`, so validators accept each member. `defaultOpen` on `ui.accordion` and `ui.faq-section` (`number | number[]`) was typed `array`, and a single index was rejected. Kinds are derived only for a union of `string`, `number`, `boolean`, string literals, `Foo[]` and `Record<…>`. A union with a named type (`boolean | RadiusLevel`) or a lone `true`/`false` gets none unless its spec declares `valueKinds`. That applies to `truncate` on `ui.heading` and `ui.text` and to `min`/`max`/`step` on `ui.input`; `rounded` on `ui.image` declares its kinds, and takes `true` or one of `xs`–`xl`. An explicit `editor.type` adds its own kind to the derived ones. A prop with an `enum` derives none: it must declare `valueKinds` to accept a boolean beside its values.

  The editor type of a union is now read from its members, not from a trailing `[]`. A number beside a numeric array member (`number | number[]`) gets the number editor; `number | string[]` keeps the array editor. Any other union with an array member gets the array editor wherever the array sits: `Foo[] | undefined`, `Foo[] | null` and `Foo[] | Bar` were `object` and are now `array`, and `number[] | string | number` was dropped and is now `array`.

## 0.1.0-beta.17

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

## 0.1.0-beta.16

### Minor Changes

- 6e7aed4: Source health gains a `down` status and the timings of an active check, so a page can show reachability probes beside data feeds.

  - `@pithyjs/data-source`: `SourceHealth` takes `status: 'down'` (a reachability check failed) and optional `responseTimeMs` (whole milliseconds) and `checkedAt` (ISO time); the registry forwards both, typed, and still drops any other key. `SOURCE_HEALTH_STATUSES` lists the five statuses. New `createHttpProbeSource({ id, title, url, timeoutMs?, cacheMs?, classify?, classifyFailure? })`: a source with no datasets whose health times a GET (5 s timeout; a result reused for 30 s after it settled, a failure for 10 s) and never throws, `probeHttp` for the uncached check, and `createHealthCache` for a source that caches its own checks (keyed by an endpoint and a fingerprint of the credential, never the secret itself). A spec may now declare no datasets.
  - `@pithyjs/bindings`: health rows carry `responseTimeMs` and `checkedAt`, and `checkBindings` accepts `down` and both fields.
  - `@pithyjs/site-config`: the health binding's row shape is documented with the new fields; no schema change.
  - `@pithyjs/ui-kit`: `SourceStatusList` prints `down` as "Down" in the danger colour, like `silent`, and an optional `responseTimeMs` after the status as e.g. "212 ms", read by screen readers as "Response time 212 milliseconds" (visually-hidden prefix and unit, the visible "ms" aria-hidden). A row with a response time, or an `unknown` row, without `lastEventAt` prints no "never".
  - `@pithyjs/pidl-catalog`: the `ui.source-status-list` spec adds `down`, `responseTimeMs` and a probes example.

## 0.1.0-beta.15

### Minor Changes

- 8ea4356: `MetricFrame` (and so `StatTile`) no longer prints placeholders that read as values. The footer shows the sample size and the "as of" stamp only when they are given, and only while numbers show (`ready`, `stale`). A frame with neither, or in `loading`, `empty` or `error`, has no footer. It used to print "n = 0" and "no data" (or "loading…"), which read as zero samples. Callers that relied on "n = 0" for an empty frame should state it in `message`. `@pithyjs/pidl-catalog` updates the `ui.metric-frame` and `ui.stat-tile` specs to match.

  A health binding can now feed a frame's `state`: `{ health: [...], map: { meta: 'state' } }` yields `'ready'` once any listed source answered, and otherwise keeps the static prop, so a frame can read as an error until its source health arrives. `state` is the only meta key a health binding takes (`@pithyjs/site-config` validates it, and `@pithyjs/bindings`' resolver and `checkBindings` handle it; the target must accept `'ready'`).

- 8ea4356: `MetricFrame` and `StatTile` take `messages`, a message per state (`{ empty?, error?, stale? }`) used over `message` in that state, so "no data yet" and "could not load" can say different things. A state it does not name falls back to `message`. `@pithyjs/pidl-catalog` adds the prop to the `ui.metric-frame` and `ui.stat-tile` specs.

  A `state` meta binding can name a field: `{ meta: 'state', field: 'rate' }` reads `'empty'` when the record is present but that field is null (such as a rate with nothing started), as well as when the record is null. `@pithyjs/site-config` validates it (`field` is for `state` only), and `@pithyjs/bindings`' resolver and `checkBindings` handle it (a `record` dataset, and a field it declares).

  `@pithyjs/data-source`: the Opseia adapter answers a query filtered to a source it has no rows for with a null record (no data yet) instead of failing. A misspelt source now reads as no data rather than an error.

- 8ea4356: SiteConfig bindings can now feed a prop from a result's meta block, format a field as text, and list sources' health. All three are optional shapes inside the existing `bindings` section, so the schema stays `pithy.site@2`.

  - `@pithyjs/site-config`: `MetaBindingMap` (`{ meta: 'asOf' | 'sampleSize' | 'stale' | 'state' }`), `format: 'percent'` and `template` on `FieldBindingMap`, and `HealthBinding` (`{ health: [{ source, label? }], map: { item, limit? } }`), told apart from a dataset binding by its `health` key. `SiteBindings` now holds `SiteBinding = DataBinding | HealthBinding`; `healthBindingSchema` validates the new binding.
  - `@pithyjs/bindings`: `collectQueries` returns `{ kind: 'query', … }` and `{ kind: 'health', key, source }` entries, keyed by `bindingHealthKey(source)` for health. `createBindingResolver` takes results of `DataResult | SourceHealth`, derives `state` (`stale`, else `empty`, else `ready`), renders `percent` and `template`, and builds one row per source present. `checkBindings` checks the new shapes and reports `unknown-source` through a new `sources` lookup.
  - `@pithyjs/pidl-catalog`: the `level` prop of `ui.metric-frame` and `ui.stat-tile` is described as setting the page outline only, not the title's look.

## 0.1.0-beta.14

### Patch Changes

- 5869e86: `Navbar` collapses to its hamburger layout without JavaScript. The script now always sets `data-layout` (`desktop` or `mobile`); where it never ran, such as a zero-JS static export or SSR before hydration, a container query applies the hamburger layout below the `lg` container breakpoint (64rem). With no script the drawer opens through `:target` from link twins of the toggle and close buttons (`.ui-navbar-static`), so following an in-page link closes it, and the rest of the page is inert while it is open.

## 0.1.0-beta.13

### Minor Changes

- ca9313f: Add `SourceStatusList`, one row per telemetry source: a decorative status dot, the name, the status as a printed word (`Live`, `Quiet`, `Silent`, `Unknown`), the last event and the 24h count. It is a plain list; wrap it in a `MetricFrame` for a surface and states. `sources` is reactive and `lastEventAt` accepts a `Date` or an ISO string. Rows are matched by `id`, so on a poll only the rows whose content changed are rebuilt and a live dot keeps its pulse. Below 30rem wide the name has the first line to itself, so a long translated status word cannot hide it. A `sources` value that is not an array renders no rows instead of throwing. `@pithyjs/pidl-catalog` adds the `ui.source-status-list` spec, with a placeholder so the list shows rows when dropped in Studio.

  `MetricFrame`, `StatTile` and `SourceStatusList` are registered at the `molecule` level, not `atom`: each is composed from other ui-kit components.

  The "ago" text in `MetricFrame` and `SourceStatusList` reads a time more than 5 minutes in the future as "in 2h" instead of "just now".

## 0.1.0-beta.12

### Minor Changes

- cd56470: Add `MetricFrame`, the frame for dashboard widgets: a title, the widget, and a footer that always shows the sample size and an "as of" stamp, with loading, empty, stale and error states owned by the frame. `@pithyjs/pidl-catalog` adds the `ui.metric-frame` spec.
- d549c90: Add `StatTile`, a dashboard KPI tile: a `Stat` with an optional delta badge inside a `MetricFrame`. The delta is reactive and carries a tone (`good`, `bad`, `neutral`) that the caller decides. `@pithyjs/pidl-catalog` adds the `ui.stat-tile` spec.

  `MetricFrame`'s `labelHidden` now hides the title only while the body shows (`ready`, `stale`); in `loading`, `empty` and `error` the title is visible, so the metric stays identifiable.

## 0.1.0-beta.11

### Patch Changes

- 062e7ba: `FilePicker`'s `onSelect` is optional. A picker rendered without one, as a Studio block is, used to throw a `TypeError` when the user picked a file; it now validates and previews the file and calls nothing.
- 062e7ba: `ALL_PIDL_SPECS` now includes every spec the package ships: `ui.callout`, `ui.prose`, `ui.tabs`, `ui.file-picker`, `ui.alert-dialog` and the six chart specs (`ui.bars`, `ui.donut`, `ui.gauge`, `ui.line`, `ui.line-area`, `ui.stacked-bar`) were in `specs/` but missing from the export.

## 0.1.0-beta.10

### Minor Changes

- 0e398ed: `<Navbar>` has an `end` slot for controls that stay in the bar at every width: they render after the links and before the hamburger, and never move into the mobile menu. Without it, the bar is unchanged.

## 0.1.0-beta.9

### Patch Changes

- 3549d54: `Badge`'s `subtle` and `outline` text now meet WCAG AA at 12px in light and dark mode. The text mixes the accent 25% toward `--color-text`, so it reads at least 4.9:1 on every opaque surface in the default and Gliora themes. The subtle variant had been as low as 3.8:1. `@pithyjs/design-system/colors` now also exports `oklchToRgb`, `getContrastRatioRgb` and the `RGBColor` type.

## 0.1.0-beta.8

### Patch Changes

- 7fdcec1: `Badge`'s `text` now declares `visibleWhen: { prop: "dot", equals: false }`, and `Text`'s `title` and `datetime` declare `visibleWhen` on `as` (`"abbr"` and `"time"`), matching what the components render. Editors driven by the registry hide these fields when they have no effect.

## 0.1.0-beta.7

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

## 0.1.0-beta.6

### Patch Changes

- cecbe21: `Badge`'s `iconStart` now declares `visibleWhen: { prop: "dot", equals: false }`, matching what the component renders: dot mode ignores the icon. Editors driven by the registry hide the field for a dot badge.
- 619081b: `Modal` takes `placement: 'end'`, which docks the dialog to the inline-end edge as a full-height drawer that slides in. The default stays `'center'`. The Modal backdrop now dims the page: it was written `rgb(var(--color-overlay-rgb) / 0.55)`, which is invalid against the comma-separated channel token, so every Modal backdrop was transparent.

## 0.1.0-beta.5

### Patch Changes

- ba7d3d9: A PIDL prop can declare `valueKinds`, the JSON kinds its component accepts when they are wider than the editor widget `type`. `REGISTRY_META` carries the field, and `PublicValueKind` is exported from `@pithyjs/ui-kit/registry`.

  `ui.grid` `columns` accepts `number`, `string` and `object`, and `ui.grid-item` `span` accepts `number` and `string`. Both still use a text editor. Before, a validator that read `type: "string"` rejected `columns: 3` and `span: 2`, which are the components' main forms.

- ba7d3d9: `buildGoogleFontsUrl` and `namedFontConfig` are exported from `@pithyjs/design-system` (and `/typography`, `/typography/fonts`), so a static export can link the same Google Fonts stylesheet a named heading or body font loads at runtime.

  The typography guidance now says an unlisted font rejects the whole response, matching the Studio executor.

## 0.1.0-beta.4

### Patch Changes

- 101279b: The mutation vocabulary describes `block.addToSlot`: how to place a block in a parent's named slot, with explicit-id chaining. It also adds composition recipes for buttons that link to a section on the page, testimonials and card grids.

  Hero, CTA, contact, footer, FAQ and features sections now render the children of their named slot live. Before, a child rendered through the registry stayed inside an inert `<template data-slot>`, so it was never visible.

## 0.1.0-beta.3

### Patch Changes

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

## 0.1.0-beta.2

### Patch Changes

- ac3ae99: The shared mutation vocabulary now states that `hasNavigation` reports a `ui.navbar` rather than any navigation block. The field is computed from `PAGE_NAV_COMPONENT`, so a site whose only chrome is a social-links footer reports `false` — and the previous wording sent the model down the `true` branch, where it writes a `summary` note instead of adding a navbar and leaves the new page unreachable.
