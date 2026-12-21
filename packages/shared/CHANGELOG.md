# @pithyjs/shared

## 0.1.0-beta.6

### Minor Changes

- 20e2440: **New Doctor rules `broken-anchor` (error) and `dead-button` (warning).** `broken-anchor` flags a `#id`, `/page#id` or relative `page#id` link whose page has no element with that id: the `id` prop of a component that renders it, the block id the export stamps on each top-level block, a section's `<id>-heading`, the navbar skip target or the `app` shell. It reads links as the export renders them, and finds a page by its path or exported slug. It blocks publish (BUG-174). `dead-button` flags a `ui.button` with no link, with a Link URL `Button` drops, or with a Link URL that an explicit Element other than `a` drops.

  `Button` renders an `<a>` when it has an `href` and `as` is unset, unless it is a submit, reset, disabled or loading button; an explicit `as="button"` still ignores the `href`. A Link URL set in Studio's Properties left Element unset, so the button exported as a `<button>` with no link. The Button PIDL spec drops `as`'s `"button"` default to match.

  Studio: the AI self-heal pass repairs a broken in-page link by having the model pick one of the section links Doctor offers; Studio sets only that link, and checks it again when the reply arrives. Every self-heal repair may now make only the changes its errors call for (a label, alt text, a link choice or a theme colour), so one that replaces, adds or removes a block is refused. It asks for no repair when nothing fits or the link cannot be told from an older one. `siteProfile.sections` gives each section's `anchor`. API proxy: the generate prompt states one rule for anchors: a top-level block's mutation id or a section's `id` prop, never a slot child's id.

  `escapeEntrySegment` moves to `@pithyjs/shared` (`@pithyjs/ssr/browser` still exports it). `@pithyjs/site-config` adds `exportRouteKey`, `decodeIfLossless`, `exportHrefRewriter` and `slugify`, which the export and Doctor share.

## 0.1.0-beta.5

### Minor Changes

- d7c10d2: **Breaking (`DynamicForm`):** a form with no `onSubmit`, no safe `action` and no valid `submissionsEmail` now renders inside a disabled `<fieldset>`, with a visible notice: "This form is not accepting messages yet." Its controls cannot be used, so the native `submit` event never fires. Before, it showed the site owner's "Add a destination to receive submissions." to the visitor after they had filled it in, and in a static export the browser posted it to the page itself, so the message was lost (BUG-208).

  Migration: code that handles the form only through a `submit` listener (`<DynamicForm @submit.prevent="handle">`) must pass `onSubmit`. With `onSubmit` set, the form stays enabled, prevents the native navigation and still dispatches `submit`, so the listener keeps working.

  `submissionsEmail` is used only when it is a single email address (new `isEmailAddress` in `@pithyjs/shared`); any other value counts as no destination. The email route always POSTs, because FormSubmit accepts POST only; `method` now applies to a custom `action` only.

  The `ui.dynamic-form` spec describes both in its `submissionsEmail`, `method` and event descriptions.

## 0.1.0-beta.4

### Minor Changes

- bad4971: `pithy-ssg --hydrate` can write SPA shells. List URL paths under `ssg.shells` in `pithy.config.ts` (`ssg: { shells: ['/app'] }`) and each gets `<path>/index.html`: the HTML shell's head, every client stylesheet linked in `<head>`, the module script, an empty app root and no hydration state, so the client mounts fresh. Its asset URLs are absolute under the production build's `base` (a CDN URL included), so one file can answer every URL under the path at any depth; point the host's rewrite at it. A static build warns and writes no shell. The shell is `noindex` unless the head sets robots, and head URLs are moved onto the base; a relative base fails the build. Routes at or below a shell's URL path are not prerendered, with no per-route config; one that sets `prerender = true` fails the build, as do an entry that is not a literal path, two outputs that are one file on a case-insensitive disk, and a shell that would overwrite a file in `public/`.

## 0.1.0-beta.3

### Minor Changes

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

## 0.1.0-beta.2

### Minor Changes

- 59302f3: `<Button as="a">` no longer renders an unsafe `href`. A value that fails `isSafeHref`, such as `javascript:alert(1)`, renders an inert `<a>` with no `href` and logs a warning in dev. The inert anchor is not a tab stop, does not run `onClick` or an `@click` written on the component tag, including `@click.capture`, and stops the click from reaching ancestors, as a disabled button already did. `disabled` and `loading` now also block `@click.capture`. An empty or whitespace-only `href` counts as no `href`, so the anchor keeps the `role="button"` pattern. `NavLink` renders without `href` for an unsafe or empty `to`. `DynamicForm` ignores an unsafe `action`, so `submissionsEmail` applies when one is set. `Button`, `NavLink` and `Card` trim the value, then validate and assign that same value, so a padded `#fragment` stays a same-page link for the router.

  `isSafeHref` accepts any value and returns `false` for a non-string instead of throwing; a non-string `href`, `to` or `action` is treated as unsafe.

  **Breaking:** `sanitizeHref` is no longer exported from `@pithyjs/shared`. Validate with `isSafeHref` and assign the value you validated: `isSafeHref` checks the raw value, and stripping control characters can turn a rejected `/\n/evil.com` into an accepted `//evil.com`.

## 0.1.0-beta.1

### Patch Changes

- 71e6337: `isSafeHref` no longer accepts a value that reads as a site-relative path but resolves to another host. Browsers treat `\` as `/` in http(s) URLs, so `/\evil.com`, `//\evil.com` and `///evil.com` all navigate to `https://evil.com/`; relative values are now resolved with the URL parser and must stay on the same origin. Deliberate off-site links are unchanged: `https://…` and a protocol-relative `//host/…` are still accepted. Values that are not a usable link are now rejected too: `//`, `//.`, `//?x` and `//%5Cevil.com` have no host the parser accepts, and `//\x00evil.com` is a host the browser cannot parse.
