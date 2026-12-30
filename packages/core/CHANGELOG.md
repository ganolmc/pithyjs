# @pithyjs/core

## 0.1.0-beta.32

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

- 07e4630: When a `Modal` closes while another is open over it, focus stays in the one on top. It used to move to the page behind both. `FocusTrap.deactivate()` takes `passFocusTo` for this: the trap named keeps focus, and later returns it where the closed one would have.

## 0.1.0-beta.31

### Minor Changes

- 64d9495: Add `SideNav`, a vertical menu for an app's shell: icons, sections, nested pages, live badges, placeholders for pages that do not exist yet, a brand, and `footer` and `actions` slots. It collapses to icons and remembers that, and on narrow viewports it becomes a top bar with a drawer. `DocsSidebar` stays the choice for documentation trees.

  `@pithyjs/core` exports `lockScroll` and `unlockScroll`, the scroll lock dialogs already used. The `SideNav` and `Navbar` drawers now share it, so closing a dialog opened from a drawer no longer leaves the page unable to scroll. When a dialog's opener is inside a popover that has closed since, focus now returns to the button that opens that popover.

  `@pithyjs/router` exports `onGlobalRouter`, which tells a component rendered before the router when one mounts.

## 0.1.0-beta.30

### Patch Changes

- Updated dependencies [20e2440]
  - @pithyjs/shared@0.1.0-beta.6
  - @pithyjs/design-system@0.1.0-beta.15

## 0.1.0-beta.29

### Patch Changes

- f759287: An error boundary no longer takes a crash from its own hidden fallback when the crash is in slot content a portal moves out of an `@if`/`@for` branch inside a component's own template. A build now passes the component placeholder to the boundary, as dev does. A component tag used as `@fallback` (`<Card @fallback>…</Card>`) is now hidden until the boundary shows an error: the root it renders becomes the fallback. Before, it stayed visible beside the content, and a later error emptied the boundary. Only the component's first element is hidden: one that renders more than one root, no element, or a root an `@if`/`@for` replaces warns in DEV, so wrap it in an element. A crash in the fallback of a boundary nested in another boundary's fallback now passes both boundaries, also when the nested boundary is in a component's own template; before, the middle one took it. A boundary written in slot content (`<Layout><div @error="n"><Card><Boom/></Card>…</div></Layout>`) now takes a crash in a slot rendered in its content; before, the boundary around `<Layout>` took it. A crash that passes a component-owned boundary or `<ErrorBoundary>` inside such a boundary goes to it too (BUG-219). A fallback keeps its own inline `display`, with its `!important`, when it shows, also when the boundary already shows an error at first render, and a `[style]` binding on it keeps applying. A component tag as `@fallback` that returns a fragment from another document, or whose root activates the boundary when inserted, is adopted as well. A static render no longer records a crash in content that a boundary already showing an error hides. DEV warns when a `[style.display]` binding keeps a `@fallback` visible, checked once a microtask after the boundary registers.

## 0.1.0-beta.28

### Patch Changes

- Updated dependencies [d7c10d2]
  - @pithyjs/shared@0.1.0-beta.5
  - @pithyjs/design-system@0.1.0-beta.14

## 0.1.0-beta.27

### Patch Changes

- Updated dependencies [7fefdaf]
  - @pithyjs/design-system@0.1.0-beta.13

## 0.1.0-beta.26

### Patch Changes

- f52745d: `htmlTransformPlugin` now compiles templates ahead of time (AOT) in `vite dev` as well as in `vite build`, so dev renders what a build ships. Static export is the exception until it moves to AOT, see below. Before, dev rendered every template through the runtime compiler (JIT), and a difference between the two paths showed only after a build. `aot: false` still opts out and renders every template with JIT.

  With `strictAot: true`, a template that falls back to JIT is now an error in dev too, not only in a build.

  `pithy-ssg` keeps rendering static pages with JIT: `buildSSG()` marks the Vite server it renders through, and the plugin's default reads the mark. An explicit `aot` option still wins. So dev and a `pithy-ssg` page without `--hydrate` can differ where the two compilers do: content for a slot a component does not render (BUG-130) shows in the exported page and not in dev. The BUG-130 DEV warning now says so.

  The DEV update flash (`devHighlightDomUpdates`) now also fires for AOT-compiled templates: when a `{{ }}` value changes, and when an `@if` or `@switch` swaps branches. Before, only the runtime compiler flashed these, so after this change dev would have flashed `@for` rows alone. Where a `Range` has no geometry (jsdom), the flash is skipped; before, the runtime compiler's text flash threw there and left the bound text empty.

  Upgrade `@pithyjs/vite-plugin` and `@pithyjs/ssr` together: a `pithy-ssg` from an older `@pithyjs/ssr` does not mark its server, so a newer plugin renders its static pages with AOT. Unit tests that run through Vite (Vitest resolves `command: 'serve'`) now compile templates with AOT too.

- Updated dependencies [f52745d]
  - @pithyjs/compiler@0.1.0-beta.14

## 0.1.0-beta.25

### Patch Changes

- e08c41f: In DEV, on the runtime-compiled path and the build-compiled path alike, content passed to a component with `slot="name"` now warns when the component has no `<slot name="name">`, once per component and slot name (BUG-130): `<Card> has no <slot name="footer">, so content with slot="footer" has nowhere to go. A build drops it, and dev may still show it (BUG-130).` Only the warning is new: dev still shows such content where it did and a build still drops it.

  The check counts every `<slot>` in the component's template, including those in `@if`/`@else`, `@for` and `@switch` branches that are not showing. A component that renders its children with `renderChildren()` or `captureChildren()` and has no `<slot>`, such as ui-kit's `Card`, warns for named content. A component that reads a `slot="…"` value from its children itself can declare it with the new `declareSlots('name')` from `@pithyjs/core`, called during render and before `captureChildren()`. `<ErrorBoundary>` and `<For>`, which render every child themselves, do not warn. A component that never renders a template or reads its children, such as one built from raw DOM, does not warn.

  `@pithyjs/compiler` exports `undeclaredSlotMessage()` and `collectSlotNames()`. A build-compiled template's root factory now sets `f.__pithySlots` behind `import.meta.env.DEV`, and a `<For>` or `<ErrorBoundary>` child factory sets `__pithyChildFactory`; a production build removes both. An older `@pithyjs/core` ignores them. A component that renders a template without the list, from an older `@pithyjs/vite-plugin` or a library precompiled for production, does not warn, even when it also renders a current template or calls a component that reads its children; nothing fails to link.

  `readChildPayload()` now reports `named`: a build passed content for a named slot, which its `slot` field does not carry. When that is all there is, `Prose`, `Callout` and `MetricFrame` mark their children read with `declareSlots()` instead of capturing them, because the context may be a parent's that called them directly. So content addressed only to a named slot warns in a build as it does in dev, and a parent's own slot content is left alone. `declareSlots()` now also marks the component's children as read, with or without names.

- Updated dependencies [e08c41f]
  - @pithyjs/compiler@0.1.0-beta.13

## 0.1.0-beta.24

### Patch Changes

- 890ac75: An error boundary no longer takes a render crash or a `@defer` load failure from its own hidden fallback. Before, a component in the `@fallback` that threw, placed there, inside an `@if`, `@for` or `@switch` there, or in slot content rendered into it at any depth, activated the boundary, which then replaced its healthy content with the broken fallback, and a static render shipped it without recording a crash. The crash now goes to the boundary outside, or, with none, is recorded so a static render fails the route. Some portaled content is not covered yet: a crash in content a portal moved out of a fallback, when its branch shows late or portals nest (BUG-195), or when a component's own template portals a branch into a fallback (BUG-196). A boundary in a component's own template, `<ErrorBoundary>` included, hands the crash out too. Dev and a build now route slot content in a shown fallback, nested slots included, the same way. A `@defer` in slot content now reads the context it was written in, in dev as in a build. Dev and a build still differ when one crash activates an outer boundary before a nested boundary's crash settles: dev loses the nested crash when a direct crash comes first, a build when a held fallback crash comes first (BUG-192).
- 71131e3: A component template with two `<slot>`s of one name, the default one included, now fills only the first, in dev and in a build, as the HTML spec and Shadow DOM do (BUG-185). The later slots show their own fallback content, or nothing. Before, dev rendered the content in every such slot, duplicating its nodes, ids and listeners, and a build rendered it in the last one only; given no content, a build also showed the first slot's fallback in the second slot's place.

  In DEV, both paths warn once per component and slot name: `<Twice> has more than one default <slot>; only the first receives content, as in the HTML spec. The others show their fallback.` A slot inside an element with `@if` and one inside its `@else` are not duplicates and do not warn. Slots in different render scopes, such as one at the top level and one inside an `@if` branch, still both receive the content (BUG-179).

  A build-compiled template with a duplicate slot imports `__slotDup` from `@pithyjs/core/runtime/applyBindings`, so this `@pithyjs/vite-plugin` needs this `@pithyjs/core` or newer: with an older core the module fails to link (`does not provide an export named '__slotDup'`) rather than dropping or misplacing fallback content. Where the import is not checked, as for a core that Vite's SSR runner inlines, the module throws on load: `This module was compiled for a newer @pithyjs/core`. Upgrade both together.

- Updated dependencies [71131e3]
  - @pithyjs/compiler@0.1.0-beta.12

## 0.1.0-beta.23

### Patch Changes

- 4b64f44: A build now reports the authoring mistakes dev already did, with the same text:

  - in DEV, a prop a component does not destructure, `[prop]` on a component tag where `prop` is one of its props, a `@switch` or `@case` expression that throws, and a duplicate `@for` key, which now names the loop's tag;
  - at build time, `[slot]` on a component tag, several nodes for one named slot, and `@bind` on an SVG element.

  A `@switch` or `@case` that throws no longer stops a build's template from rendering: it reads as `undefined`, as in dev. Neither path passes `track` to an `@for` component as a prop any more (BUG-110), and a comment in a component's props signature no longer hides a prop from the unexpected-props check (BUG-102). Dev's messages for a throwing `@switch`, a duplicate key, a shared slot and SVG `@bind` are reworded to match.

- 4b64f44: In dev, a component that throws or returns something other than `{ el, destroy }` inside an `@if` branch or a `<Show>` is reported once, as in a build. Before, its warning or crash message was logged twice (BUG-161). Dev no longer renders such a component a second time, as a build never does, which also fixes a component whose retry succeeded staying in the page after its `@if` hid it (BUG-090).
- Updated dependencies [4b64f44]
  - @pithyjs/compiler@0.1.0-beta.11

## 0.1.0-beta.22

### Patch Changes

- Updated dependencies [7785c5d]
  - @pithyjs/compiler@0.1.0-beta.10

## 0.1.0-beta.21

### Patch Changes

- 4ef78b5: Fix three parser defects, in dev and in a build:

  - `<a>`, `<style>` and `<script>` inside an `<svg>` are now created in the SVG namespace, so a linked shape is drawn (BUG-114). Each `PithyNode` element carries a new `svg` flag; `isSvgNode()` reads it and falls back to `SVG_TAGS` for a node built by hand. A `<template>` is always HTML. A capitalised native tag such as `<Style>` inside SVG is created as `style`. A bound URL sink such as `[href]` is now checked whatever the case of its name or tag.
  - A bound camelCase SVG attribute such as `[viewBox]` is spelled as the HTML parser spells a plain one (BUG-121). Every other bound name, on SVG or HTML, is lowercase.
  - A `<template>` element keeps its children in `content`, so `<Card><template data-slot="footer">` projects its footer (BUG-087). Template content is inert: `{{ }}` stays text, a component tag stays a plain element, `@` and `[ ]` attributes are dropped with a warning, an authored `data-on-*` or `data-bind-*` does not bind, and its descendants are created in the content's own document. A `<template>` below SVG keeps no content, with a warning.

- Updated dependencies [722b1b9]
- Updated dependencies [4ef78b5]
  - @pithyjs/design-system@0.1.0-beta.12
  - @pithyjs/compiler@0.1.0-beta.9

## 0.1.0-beta.20

### Patch Changes

- 18588ce: In a build, dev now reports what the runtime compiler already did: a `{{ }}` or `[classes]` expression that throws, a component prop expression that throws, and a component that returns something other than `{ el, destroy }`. Before, the text or class was left empty, or the raw `<Tag>` stayed in the page, with nothing in the console. The messages are the same on both paths and are removed from a production build.

  The runtime compiler now also reports a throwing `{{ }}` at the root of a template. Its messages are prefixed `[PithyJS]` (was `[bindDynamicTextNode]` for text). The invalid-render warning, and the error an `@error` boundary receives for it, name the tag as written (`<Bad>`, not `<bad>`).

  A `{{ }}` that threw and then returned the value it showed before stayed empty, on both paths (BUG-162). It now shows the value again.

- Updated dependencies [0e398ed]
  - @pithyjs/design-system@0.1.0-beta.11

## 0.1.0-beta.19

### Minor Changes

- 4ac8427: `[attr]` bindings now write the same value in dev and in a build:

  - `null` and `undefined` remove the attribute. They wrote `""` before.
  - On `aria-*`, `contenteditable`, `draggable` and `spellcheck`, `true` and `false` are written as text, so `[aria-expanded]="open()"` writes `"false"` instead of removing the attribute (BUG-125).
  - `[value]` and `value="{{ }}"` on `<input>`, `<select>` and `<textarea>` also set the `value` property, so the control shows the bound value. A select selects an option again when that option's bound `[value]` changes, and a `<select multiple>` takes an array. A server render writes the textarea's content, with a leading newline kept, and marks the selected option (BUG-126).
  - An expression that throws or does not compile removes the attribute and warns in development on both paths. A control keeps the value it shows. Dev used to write `""`, which turned `[hidden]` and `[disabled]` on, and a build left a throwing attribute as it was, with no warning (BUG-129).

### Patch Changes

- Updated dependencies [3549d54]
  - @pithyjs/design-system@0.1.0-beta.10

## 0.1.0-beta.18

### Patch Changes

- 155f442: A binding written on a component tag (`[classes]`, `[class.x]`, `[style.x]`, `[attr]`, `@event`) now reads the template that wrote the tag, in dev and in a build (BUG-053). Before, it was evaluated in the component's context. A plain outer value such as `<Link [class.on]="flag">` was not found, and a name the component also defined read the component's value instead of the page's. A forwarded `@event` with the same text as another handler on the root, the component's own or one forwarded by another tag, now binds too.

  In a build, a component that returns a bare SVG element now receives the tag's `class`, `data-*` and bindings, as it did in dev (BUG-138).

- 7e07fe8: A self-closing component tag no longer swallows its following siblings when a quoted attribute holds `>`, such as an arrow-function prop: `<Badge color="() => c()" /><span>…</span>` keeps the `<span>` on the runtime-compiled path, as a build already did (BUG-137).

  A stray quote now counts as opening a value on both paths: `<Dot label=it's />` is no longer expanded at runtime, and a build already did not expand it. Quote the value.

## 0.1.0-beta.17

### Patch Changes

- Updated dependencies [d91a626]
  - @pithyjs/compiler@0.1.0-beta.8

## 0.1.0-beta.16

### Minor Changes

- 4fe1aed: `{{ expr }}` in a plain attribute now binds, in dev and in a build (BUG-068). The value is always text; `[attr]` stays the typed form. On a component tag this applies to `class` and `data-*`. `style` binds as one string, and stays literal with a warning beside `[style]` or `[style.x]`, or on a component tag.

  **Behaviour change:** an attribute that shipped `{{ x }}` as text now evaluates it. To keep it literal, write `[title]="'{{ x }}'"`.

  `[style]` and `[style.x]` on one element now compose: strings apply in bind order, then each `[style.x]` on top, so a style forwarded from a component tag survives an update and a boolean `[style]` no longer wipes the others. `[style]` with `false`, `true`, `''` or `null` removes the attribute when nothing else is set. With a string on the element, a value set through `el.style` is lost on any `[style]` or `[style.x]` update. Each element with a `[style.x]` now keeps a small record, about 250 B, even with no `[style]` beside it.

### Patch Changes

- f995cef: The warning for a component attribute that reads as an unquoted string now also covers the call form `html(template, ctx)` and static attributes in a template with `${}`, in dev and in a build. In a `.pithy` file, and in any context with a spread or used outside `html()` calls, it reports only a value that does not parse, because a bare name can come from elsewhere. `slot` on a component tag no longer hoists an identifier, so `<Box slot="fallback">` no longer throws `ReferenceError` in a build, and dev no longer evaluates it as a prop. `[slot]` on a component tag now warns in dev that it cannot choose a slot.
- 9de8b2a: In dev, a component in a kept `@for` row now warns when a primitive prop no longer matches its item. A component reads a prop once, so the row keeps showing the old value. The warning names the prop and the fix: pass an accessor, or use a `track` value that changes with the item. Builds render the same; only the `@for` dev checks read a new internal key.
- 297c2f5: The runtime compiler's text binder now binds only text from a parsed template. `{{ }}` in text that a binding or a component wrote stays literal, and the compiler no longer reads it as a template. `bindTextInterpolations` keeps its signature but ignores its `ctx` argument, because each template text node carries its own context, and it leaves text from hand-built DOM unbound. Upgrade if you use runtime `html()` or SSR.

  Directive attributes follow the same rule: the event, class, style, bound-attribute and `@defer` binders compile a `data-*` directive attribute only when a template wrote that value, or when it was forwarded from a component tag. A value that a binding or a component wrote to one of these attributes stays plain data. The ref, two-way and error-boundary binders apply the same rule to the name they look up, and a component's props now come only from attributes the template wrote. These binders no longer act on directive attributes in hand-built DOM. A build no longer takes a value containing `{{` for the next interpolation's marker, which dropped that value from the page.

- Updated dependencies [4fe1aed]
  - @pithyjs/compiler@0.1.0-beta.7

## 0.1.0-beta.15

### Patch Changes

- 0353da6: `@if`, `@else-if`, `@else`, `@switch`, `@case` or `@default` on the same element as `@for` is now ignored with a warning, the same way in dev and in a build. Neither path rendered these combinations before. Put the condition or the case on an element that wraps the loop, or on one inside each row.

  A `@switch` with no `@case` or `@default` child now renders nothing in dev, as it already did in a build, and warns once, naming the first child it drops.

  Components are now destroyed in one order in dev and in a build: later siblings first, and children before their parent, across `@if` and `@switch` branches, `@for` rows and slot content.

  A getter in the context passed to `html(template, context)` now stays live in dev, as it already was in a build. It is also live inside a component on both paths: merging the parent component's context used to read it once.

- 2f43383: An `@error` boundary or ui-kit `<ErrorBoundary>` placed outside a component now catches a crash in that component's slot content, in dev and in a production build: through a `<slot>`, through `renderChildren()` (Button, Stack, Grid and the like), and through both nested. The fallback shows instead of the raw tag being left in place, and a static render no longer fails the route (BUG-120).
- Updated dependencies [075e572]
- Updated dependencies [0353da6]
- Updated dependencies [bad4971]
  - @pithyjs/design-system@0.1.0-beta.9
  - @pithyjs/compiler@0.1.0-beta.6
  - @pithyjs/shared@0.1.0-beta.4

## 0.1.0-beta.14

### Patch Changes

- bb233e2: In a production (AOT) build, `@routerLink` is now bound the way dev binds it. Links rendered after the router started — a nav drawn after an async check, any link inside a page mounted by navigation — previously got no active class, no `aria-current="page"` and no prefetch. The AOT runtime now runs registered directive binders on each fragment, and the router binds only links and outlets that are not bound yet.
- 619081b: `FocusTrap`'s scroll lock no longer shifts the page sideways. Hiding a classic scrollbar widened the page, so centred content moved by half the scrollbar width whenever a `Modal` opened or closed. The lock now pads `<body>` by the scrollbar width, and restores the `overflow` and `padding-right` the page had set instead of clearing them.
- 619081b: `FocusTrap` scroll locks are shared: when one dialog exits while the next opens, the page stays locked until the last trap lets go, and only then gets its own `overflow` and padding back. Before, the second trap snapshotted the first one's `hidden` and restored it on close, leaving the page unscrollable. The scrollbar compensation now pads by the width the lock actually gives back, so a page with `scrollbar-gutter: stable` no longer shifts by the gutter width. New: `deactivate({ holdScrollLock: true })` returns focus but keeps the page locked until `releaseScrollLock()`.
- 4887f9a: Slot content renders the same in dev and in a production build in three more cases:

  - In a build, `{{ }}` in plain text directly under a `<slot>`'s fallback is bound (BUG-099).
  - A runtime-compiled page that puts a component tag into a build-compiled child's slot renders that component, and its forwarded events and bound attributes survive the slot mounting again (BUG-100).
  - A `<slot>` that a component passes through to a child component, directly, through `renderChildren()` or through `<For>`, receives the content given to the outer component (BUG-071).

- ea2d2e0: `@switch` and `@error` on a component tag are now ignored with a warning, the same way in dev and in a build. A component's children are its slot content, so a directive that acts on an element's children cannot act on them. Before, `<Card @switch="v()">` rendered every case in dev and, in a build, showed the first match and then nothing; `<Card @error="err">` caught nothing on either path. Put the directive on an element inside the component instead: `<Card><div @switch="v()">…</div></Card>`.

  A `@case` or `@default` with no `@switch` parent is now dropped with a warning on both paths. Dev used to render it, and a build dropped it without a warning. On an `@if`, `@else-if` or `@else` branch the conditional takes precedence: the marker is ignored and the branch renders as part of its chain.

- Updated dependencies [ea2d2e0]
- Updated dependencies [619081b]
  - @pithyjs/compiler@0.1.0-beta.5
  - @pithyjs/design-system@0.1.0-beta.8

## 0.1.0-beta.13

### Patch Changes

- Updated dependencies [05ac0bc]
- Updated dependencies [ba7d3d9]
  - @pithyjs/design-system@0.1.0-beta.7

## 0.1.0-beta.12

### Patch Changes

- f2274e4: In a production build, a component's slot content is now rendered on each slot mount, the way dev renders it:

  - `<Show>` toggled off and on again shows its content, and it keeps updating (BUG-063).
  - A component under `@if`, `@case` or `@for` in a fallback that is never shown is never constructed (BUG-105).
  - A fallback shown a second time renders a fresh component instead of re-inserting a destroyed one (BUG-111).
  - `[class.x]` and `[classes]` in a hidden fallback come out in the same order as in dev (BUG-106).
  - Also fixed by the same change: BUG-066, BUG-086, BUG-097, BUG-108 and BUG-117.

  `Button` and `Badge` with an icon no longer render their children inside the icon as well.

## 0.1.0-beta.11

### Minor Changes

- ac7fdbb: **Breaking:** a bound `srcdoc` string on an `<iframe>` is now removed, and DEV warns, because its HTML runs with the page origin. (`[srcdoc]="true"` still writes an empty `srcdoc`, which renders nothing.) A sandbox is no reason to keep it: a component that sets `sandbox` from its own code can weaken it later, and the frame then reloads with the page origin. To show HTML in a frame, bind `[src]` to a `data:text/html` URL, which loads in an opaque origin, or write a static `srcdoc`.

  A bound `src` on an `<iframe>` or a `<frame>` (which a component can render as its root), `action` on a `<form>`, `formaction` on a `<button>` or `<input>`, and `to`, `from` or `values` on an SVG `<set>` or `<animate>` no longer write a `javascript:` or `vbscript:` URL: the attribute is removed, and DEV warns. For `values`, each `;`-separated item is checked. A `data:` URL is kept on these attributes, because it loads in an opaque origin.

## 0.1.0-beta.10

### Patch Changes

- aa51337: In a production build, a component tag inside another component's slot content now renders the way it does in dev:

  - It keeps its own slot content, and components in that content render and run `onDestroy()` (BUG-103).
  - Forwarded `[class.x]`, `[classes]` and `[style.x]` bindings reach its rendered root, also when the slot mounts after the first render (BUG-082).
  - A component whose lowercased name is a native element, such as `<Meter>`, renders in `<Show>`'s fallback (BUG-104).
  - Its props are evaluated in the template that wrote it, not in the component it is projected into.

- 7057121: `@if`, `@else-if`, `@else`, `@switch` and `@case` on an element inside an `<svg>` now work in the runtime compiler and in dev. Before, every branch and every case stayed in the DOM and never updated, while a build rendered one. The structural binders only walked into HTML elements, so they stopped at the `<svg>`. `@for` inside an `<svg>` was not affected.
- Updated dependencies [c5b0c60]
  - @pithyjs/design-system@0.1.0-beta.6
  - @pithyjs/compiler@0.1.0-beta.4

## 0.1.0-beta.9

### Patch Changes

- 2920ada: A bound `href` (`[href]="expr"`, or `[xlink:href]` on an SVG link) on a link (`<a>`, `<area>`), including the rendered root of a component such as `<Button>` or `<NavLink>`, no longer writes a `javascript:`, `vbscript:` or `data:` URL: the attribute is removed, and DEV warns. Relative paths and other schemes are kept, and a resource `href` (`<image>`, `<use>`, `<link>`) is not checked. In dev, `[x]` on a component tag now warns when `x` is a prop the component declares, in its parameter or, for a `.pithy` component, in its `props` reads: the binding sets an attribute on the rendered root, and a live prop is passed as an accessor, `x="() => expr"`, where the prop accepts one.
- 501244b: `FocusTrap` re-reads its focusable elements on every Tab. A modal whose content is replaced while it is open (a stepped dialog, a remounted form) no longer traps Tab against controls that were removed, which left focus stuck on the last element.
- 2cccf68: The published packages now install and load outside this monorepo. Relative imports in `dist` carry their `.js` or `/index.js` extension, so Node can load them; before this, `@pithyjs/vite-plugin` failed on its first import from a `vite.config`. `@pithyjs/compiler` ships its own copy of the private `@pithyjs/template-parse`, which made `npm install` fail with a 404. It also lists `parse5`, which its type declarations import. `@pithyjs/vite-plugin` imports the compiler, design-system and shared packages instead of their source files, and lists the Babel packages it loads at runtime as dependencies. It resolves `@babel/preset-typescript` from its own location, so a project whose installer does not hoist dependencies can still build. `@pithyjs/design-system` exports `./layout`. `@pithyjs/ui-kit` declares `@pithyjs/vite-plugin` as an optional peer dependency, because `@pithyjs/ui-kit/compiler`'s types use it.
- Updated dependencies [2cccf68]
  - @pithyjs/compiler@0.1.0-beta.3
  - @pithyjs/design-system@0.1.0-beta.5
  - @pithyjs/signals@0.1.0-beta.2

## 0.1.0-beta.8

### Patch Changes

- d9dff33: In a build, a component whose template has no bindings now runs its `onDestroy()` callbacks when it is destroyed. Before, its compiled factory skipped `__applyBindings`, so the callbacks stayed queued and ran when some other template was destroyed. Every compiled factory now returns through `__applyBindings`. An `@if` branch, `@for` item, `@switch` case or slot fallback no longer takes pending callbacks, so one that mounts between a component's `onDestroy()` and its template leaves that component's callback alone, and so does an item added to an already mounted `<For>`. Calling a compiled template's `destroy()` twice runs its `onDestroy()` callbacks once.

## 0.1.0-beta.7

### Patch Changes

- 55c8661: A page's text binder no longer evaluates `{{ }}` inside DOM a component rendered. A component that displays literal `{{ expr }}`, such as a code sample, now shows it as written instead of rendering it empty or substituting a value from the page's context, in dev and in a static export. Slot content and `renderChildren()` content still bind against the page.
- Updated dependencies [97c6939]
  - @pithyjs/shared@0.1.0-beta.3
  - @pithyjs/design-system@0.1.0-beta.4

## 0.1.0-beta.6

### Minor Changes

- f248ae1: Whitespace in a template is no longer deleted, in dev, in a build or under SSR. `<p>components <strong>never</strong> re-render</p>` used to render "componentsneverre-render", `<code>a</code> <code>b</code>` rendered "ab", and an element holding only `&nbsp;` rendered empty. A text node now keeps its whitespace as authored, and a whitespace-only node between two sibling tags is kept, so `{{ ' ' }}` spacers are no longer needed. Whitespace that opens or closes an element is still dropped. So is whitespace, `&nbsp;` included, in front of an `@else`, `@else-if`, `@case` or `@default` branch (with or without a comment in between), so the chain stays whole.

  This changes rendered output:

  - `textContent` of a template's elements now includes the source's newlines and indentation, as it would for the same markup in an HTML file. A test that compares it exactly should collapse whitespace first.
  - Inside a `<pre>`, a newline between two tags is now a real line break. End the line inside the closing tag (`</span` + newline + `>`) where the lines are block-level elements.
  - The same holds for any element styled `white-space: pre`, `pre-wrap` or `pre-line`. A `{{ … }}` on its own line inside one now renders with a leading blank line; put it on the same line as both tags.
  - A `<textarea>`'s content is no longer trimmed. `<textarea>\n  {{ v() }}\n</textarea>` now starts with value `"  1\n"` rather than `"1"`; write `<textarea>{{ v() }}</textarea>`.

  An `@else` or `@else-if` that does not directly follow its `@if` is now dropped with a warning, in dev and in a build. Dev used to render it as a plain element and the build dropped it silently. In dev, a `@switch` now also drops whitespace beside a non-case child, as the build does.

  Whitespace between a component's named-slot children no longer counts as default-slot content, so the default `<slot>` still renders its fallback.

### Patch Changes

- 58dfefe: `[class.isActive]` now applies the class `isActive`, in dev and in a build; it applied `isactive`, because attribute names are lowercased by the HTML parser. In dev, an author-written `data-class-toggle-*` attribute is now left on the element, as in a build, instead of being removed and evaluated as an expression. In dev, `[style.--myVar]` on an SVG element is now bound; it was left unbound, where a build applied it.
- 58dfefe: `[classes]` now accepts a string result as well as an object or an array: `[classes]="theme()"` with `'dark compact'` applies both classes, splitting on ASCII whitespace like an array entry, and removes the ones it added that a later string drops, in dev and in a build. Since the previous release, a string result made the binding remove every class it had added; before that it was ignored.

  In dev, a truthy `[classes]` result that is not a string, an array or an object, such as the signal function itself in `[classes]="theme"`, now logs a warning; it still removes the classes the binding added. A falsy result, such as `0` from `n() && 'x'`, is silent.

- 948059a: An effect now runs once per write and always sees consistent `computed()` values (BUG-075). Before, an effect reading two computeds over one signal ran twice for one write, and the first run read a state that never existed: new on one side, old on the other. A list could be indexed past its end, or a ratio divided by a stale zero, and `batch()` did not help.

  The signal graph is now a push-pull graph adapted from alien-signals: a write marks what lies downstream and runs the effects it reaches, and each effect pulls the computeds it reads. Effects still run synchronously inside `set()`.

  **A computed must now be pure:** its compute, and any `onCleanup` it registers, must not write a signal or create an effect. In development, the first such write or effect from each computed logs a warning. Move that work into an `effect()` that reads the computed.

  Other changes:

  - A computed computes once when created, then only when it is read after one of its sources changed. A computed nobody reads no longer recomputes.
  - A computed no longer exposes `.set()`. `computed()` returns `ReadableSignal<T>`, and `isSignal()` narrows to `ReadableSignal<unknown>`, whose `set` is optional. `@bind` on a computed warns and does nothing.
  - A computed whose compute throws keeps its last value, and the write or batch that made it recompute rethrows the error. A read outside any write, effect or batch throws it, every time until a write lets the compute succeed.
  - A computed whose first compute fails through a computed it reads, outside any write, effect or batch, is disposed before `computed()` rethrows.
  - An effect with no owner whose first run makes `effect()` throw (it threw, or read a failing computed outside any write, effect or batch) is now disposed first (BUG-048). Before, it stayed subscribed and kept running with no disposer anyone could call. This includes a failure in a subscriber of a signal the run writes, so a transient fault there now loses the effect. An effect under an owner (`createRoot()` or another effect) still stays alive and owned.
  - **A computed read inside a `batch()` body is now up to date** with the values written so far. Before, it returned its value from before the batch (#349). A compute that throws there returns its last value and stays out of date; its next reader computes it on the final values and reports the error if it still fails. A body that writes and then reads a computed on every step recomputes it on every read, so it costs about what unbatched writes do. A computed the body reads that changed makes its effects run at the end of the batch even if a later write changes it back.
  - A computed's `.subscribe()` listener hears each new value once. Calls after the first run untracked; the first, immediate call runs in the caller's context, as before.
  - An effect re-runs before the effects its previous run created, so those are disposed rather than run.
  - An effect that a nested write already brought up to date does not run again for the outer write, unless its run threw.
  - A chain of computeds no longer overflows the stack, however deep. Two computeds that read each other no longer overflow either: each reads the other's last value, so the pair can disagree until a later write.

  The full rules are in `docs/signals/semantics.md`.

- fc830e5: `@if` and `@case` on a component tag now mount the component once and remove it when the branch stops matching. Before, dev built the component twice, left the visible copy in place and added another when the branch matched again. SSR and static export also built it twice, so its setup and `onDestroy` side effects ran twice per render, although the HTML was correct. A component that renders several root nodes is now removed whole.

  The dev-only update highlight now restores an element's own inline `transition` and `background-color` instead of clearing them.

- Updated dependencies [59302f3]
- Updated dependencies [58dfefe]
- Updated dependencies [948059a]
- Updated dependencies [f248ae1]
  - @pithyjs/shared@0.1.0-beta.2
  - @pithyjs/compiler@0.1.0-beta.2
  - @pithyjs/signals@0.1.0-beta.1
  - @pithyjs/design-system@0.1.0-beta.3

## 0.1.0-beta.5

### Patch Changes

- f2c2303: `[classes]` now removes a class it added when a later result no longer names it, in dev and in a build. A computed object key (`{ [name()]: true }`) or an array whose entries change used to leave the old class on the element. When a later result drops a name, the binding removes it only if it added that class itself: a class that a static `class`, a `[class.x]` toggle or another `[classes]` on the same element (such as a component root's own, beside one forwarded from its tag) put there first is left alone. A falsy object key is different: it switches its class off whoever added it, as before, so `class="collapsed" [classes]="{ collapsed: !open() }"` keeps working. Classes are not reference-counted, though: when two bindings name the same class, the one that added it removes it when it stops naming it. A class the binding added while the element did not have it is its own, and it is removed when the binding drops it even if a `[class.x]` toggle asserts it by then. A space-separated array entry (`['a b']`) is now split into two classes instead of throwing, and both forms split on ASCII whitespace only, as `classList` does. A class that is removed and named again comes back at the end of the `class` attribute.
- a497919: `[style.prop]="expr"` now sets the inline style property, in dev and in a build. It used to set an attribute literally named `style.prop` on both paths. The property can be written in kebab-case (`[style.background-color]`), camelCase (`[style.fontSize]`) or as a custom property, which keeps its case (`[style.--myVar]`); it works on SVG elements and on component tags (forwarded to the rendered root), and it leaves the other properties of a static `style` attribute on the same element alone (a nullish value removes its own property, including one the static `style` set). A nullish or `false` value removes the property, and a trailing `!important` is applied as the priority. A name that is not a CSS property, such as `[style.a'b]`, is ignored with a DEV warning.
- Updated dependencies [a497919]
  - @pithyjs/compiler@0.1.0-beta.1

## 0.1.0-beta.4

### Patch Changes

- Updated dependencies [71e6337]
  - @pithyjs/shared@0.1.0-beta.1
  - @pithyjs/design-system@0.1.0-beta.2

## 0.1.0-beta.3

### Patch Changes

- 4e79dc4: In dev, a `@switch` case is now built from its template and fully bound each time it is shown, as an `@if` branch is. A case shown after the first render used to keep `@bind`, `{{ }}` text and `[attr]` unbound, and an `@for` inside any case rendered no rows. The dev binder also no longer logs `[bindSwitchCases] Could not find all case elements` for every switch.

  Structural directives in a component's slot content and in a slot's fallback content (`@for`, `@if`, `@switch`) are now bound in dev, once; an `@for` there rendered no rows and a `@switch` rendered every case. An error boundary placed in slot content now catches a crash under it, and a component called directly renders its slots' fallback content, as a build does.

  `@switch` now behaves the same on both paths in three more cases: an element carrying both `@if` and `@switch` renders and switches (a build rendered it empty); a `@default` listed before a matching `@case` no longer wins in a build; and a child of the switch that is not a `@case`/`@default` is dropped with a warning in dev and in a build, where the build dropped it silently and dev rendered it.

## 0.1.0-beta.2

### Patch Changes

- 8115652: `@bind` inside a component no longer logs "Context key not found" and "must refer to a writable signal" in dev when that component is rendered by another template. The binder now binds `data-bind` once and removes it, so the enclosing template's pass no longer re-reads it against its own context, and it no longer treats a `[attr]` binding on the same element as a two-way binding.
- df3dc8d: Make a production build render templates the way dev does.

  - `@for` in a build keeps rows by key through the same loop manager as dev,
    instead of rebuilding every row on every list write. The loop meta names are
    `count`, `first`, `last`, `even` and `odd` on both paths, and an index
    variable named like one of them now gets the index.
  - An `<ErrorBoundary>` inside a loop item whose child throws no longer rebuilds
    the item until the call stack runs out (BUG-057).
  - A component's own markup after its `<slot>` is no longer deleted when the
    slot already has content.
  - An `@if` nested inside a build `@if` or `@switch` case keeps reacting when the
    outer directive re-runs on the same branch.
  - A list inside a component that hides its `<slot>` (`<Show>`, `<Lazy>`) no
    longer throws on a write while hidden.
  - `@error-boundary` is no longer compiled into an empty event handler.

## 0.1.0-beta.1

### Patch Changes

- Updated dependencies [3acc843]
  - @pithyjs/design-system@0.1.0-beta.1
