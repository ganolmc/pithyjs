# @pithyjs/compiler

## 0.1.0-beta.14

### Patch Changes

- f52745d: `htmlTransformPlugin` now compiles templates ahead of time (AOT) in `vite dev` as well as in `vite build`, so dev renders what a build ships. Static export is the exception until it moves to AOT, see below. Before, dev rendered every template through the runtime compiler (JIT), and a difference between the two paths showed only after a build. `aot: false` still opts out and renders every template with JIT.

  With `strictAot: true`, a template that falls back to JIT is now an error in dev too, not only in a build.

  `pithy-ssg` keeps rendering static pages with JIT: `buildSSG()` marks the Vite server it renders through, and the plugin's default reads the mark. An explicit `aot` option still wins. So dev and a `pithy-ssg` page without `--hydrate` can differ where the two compilers do: content for a slot a component does not render (BUG-130) shows in the exported page and not in dev. The BUG-130 DEV warning now says so.

  The DEV update flash (`devHighlightDomUpdates`) now also fires for AOT-compiled templates: when a `{{ }}` value changes, and when an `@if` or `@switch` swaps branches. Before, only the runtime compiler flashed these, so after this change dev would have flashed `@for` rows alone. Where a `Range` has no geometry (jsdom), the flash is skipped; before, the runtime compiler's text flash threw there and left the bound text empty.

  Upgrade `@pithyjs/vite-plugin` and `@pithyjs/ssr` together: a `pithy-ssg` from an older `@pithyjs/ssr` does not mark its server, so a newer plugin renders its static pages with AOT. Unit tests that run through Vite (Vitest resolves `command: 'serve'`) now compile templates with AOT too.

## 0.1.0-beta.13

### Patch Changes

- e08c41f: In DEV, on the runtime-compiled path and the build-compiled path alike, content passed to a component with `slot="name"` now warns when the component has no `<slot name="name">`, once per component and slot name (BUG-130): `<Card> has no <slot name="footer">, so content with slot="footer" has nowhere to go. A build drops it, and dev may still show it (BUG-130).` Only the warning is new: dev still shows such content where it did and a build still drops it.

  The check counts every `<slot>` in the component's template, including those in `@if`/`@else`, `@for` and `@switch` branches that are not showing. A component that renders its children with `renderChildren()` or `captureChildren()` and has no `<slot>`, such as ui-kit's `Card`, warns for named content. A component that reads a `slot="…"` value from its children itself can declare it with the new `declareSlots('name')` from `@pithyjs/core`, called during render and before `captureChildren()`. `<ErrorBoundary>` and `<For>`, which render every child themselves, do not warn. A component that never renders a template or reads its children, such as one built from raw DOM, does not warn.

  `@pithyjs/compiler` exports `undeclaredSlotMessage()` and `collectSlotNames()`. A build-compiled template's root factory now sets `f.__pithySlots` behind `import.meta.env.DEV`, and a `<For>` or `<ErrorBoundary>` child factory sets `__pithyChildFactory`; a production build removes both. An older `@pithyjs/core` ignores them. A component that renders a template without the list, from an older `@pithyjs/vite-plugin` or a library precompiled for production, does not warn, even when it also renders a current template or calls a component that reads its children; nothing fails to link.

  `readChildPayload()` now reports `named`: a build passed content for a named slot, which its `slot` field does not carry. When that is all there is, `Prose`, `Callout` and `MetricFrame` mark their children read with `declareSlots()` instead of capturing them, because the context may be a parent's that called them directly. So content addressed only to a named slot warns in a build as it does in dev, and a parent's own slot content is left alone. `declareSlots()` now also marks the component's children as read, with or without names.

## 0.1.0-beta.12

### Patch Changes

- 71131e3: A component template with two `<slot>`s of one name, the default one included, now fills only the first, in dev and in a build, as the HTML spec and Shadow DOM do (BUG-185). The later slots show their own fallback content, or nothing. Before, dev rendered the content in every such slot, duplicating its nodes, ids and listeners, and a build rendered it in the last one only; given no content, a build also showed the first slot's fallback in the second slot's place.

  In DEV, both paths warn once per component and slot name: `<Twice> has more than one default <slot>; only the first receives content, as in the HTML spec. The others show their fallback.` A slot inside an element with `@if` and one inside its `@else` are not duplicates and do not warn. Slots in different render scopes, such as one at the top level and one inside an `@if` branch, still both receive the content (BUG-179).

  A build-compiled template with a duplicate slot imports `__slotDup` from `@pithyjs/core/runtime/applyBindings`, so this `@pithyjs/vite-plugin` needs this `@pithyjs/core` or newer: with an older core the module fails to link (`does not provide an export named '__slotDup'`) rather than dropping or misplacing fallback content. Where the import is not checked, as for a core that Vite's SSR runner inlines, the module throws on load: `This module was compiled for a newer @pithyjs/core`. Upgrade both together.

## 0.1.0-beta.11

### Patch Changes

- 4b64f44: A build now reports the authoring mistakes dev already did, with the same text:

  - in DEV, a prop a component does not destructure, `[prop]` on a component tag where `prop` is one of its props, a `@switch` or `@case` expression that throws, and a duplicate `@for` key, which now names the loop's tag;
  - at build time, `[slot]` on a component tag, several nodes for one named slot, and `@bind` on an SVG element.

  A `@switch` or `@case` that throws no longer stops a build's template from rendering: it reads as `undefined`, as in dev. Neither path passes `track` to an `@for` component as a prop any more (BUG-110), and a comment in a component's props signature no longer hides a prop from the unexpected-props check (BUG-102). Dev's messages for a throwing `@switch`, a duplicate key, a shared slot and SVG `@bind` are reworded to match.

## 0.1.0-beta.10

### Patch Changes

- 7785c5d: Fix three template defects:

  - A function in a template expression no longer hoists its own parameters and local declarations into the component's context (BUG-096). Destructured, default and rest parameters, object methods, accessors and `function` expressions threw `ReferenceError` in dev and in a build. An outer name that an inline handler's parameter shadows, such as `item` beside `@click="(item) => pick(item)"`, now stays in the context. So a handler parameter that is also read outside the handler, with no variable of that name in the module, now throws `ReferenceError` like any other undeclared name, where before only that one expression failed.
  - `slot="{{ }}"` warns that a slot takes a literal name, instead of dropping the content silently (BUG-122).
  - Server HTML no longer shows the text binding's `<!--t-->` anchors inside a `<textarea>`, `<title>` or `<style>` with a `{{ }}` child (BUG-139).

## 0.1.0-beta.9

### Patch Changes

- 4ef78b5: Fix three parser defects, in dev and in a build:

  - `<a>`, `<style>` and `<script>` inside an `<svg>` are now created in the SVG namespace, so a linked shape is drawn (BUG-114). Each `PithyNode` element carries a new `svg` flag; `isSvgNode()` reads it and falls back to `SVG_TAGS` for a node built by hand. A `<template>` is always HTML. A capitalised native tag such as `<Style>` inside SVG is created as `style`. A bound URL sink such as `[href]` is now checked whatever the case of its name or tag.
  - A bound camelCase SVG attribute such as `[viewBox]` is spelled as the HTML parser spells a plain one (BUG-121). Every other bound name, on SVG or HTML, is lowercase.
  - A `<template>` element keeps its children in `content`, so `<Card><template data-slot="footer">` projects its footer (BUG-087). Template content is inert: `{{ }}` stays text, a component tag stays a plain element, `@` and `[ ]` attributes are dropped with a warning, an authored `data-on-*` or `data-bind-*` does not bind, and its descendants are created in the content's own document. A `<template>` below SVG keeps no content, with a warning.

## 0.1.0-beta.8

### Patch Changes

- d91a626: In an `html` tagged template, a component prop such as `title="{{ }} {{ }}"`, `title="{{ }} tail }}"` or `track="{{ v() }}"` warns at build again. The babel check now asks the compiler whether it warns on that prop, so exactly one of the two reports it. A `.pithy` file and the call form `html(template, ctx)` still do not run the babel check.

## 0.1.0-beta.7

### Minor Changes

- 4fe1aed: `{{ expr }}` in a plain attribute now binds, in dev and in a build (BUG-068). The value is always text; `[attr]` stays the typed form. On a component tag this applies to `class` and `data-*`. `style` binds as one string, and stays literal with a warning beside `[style]` or `[style.x]`, or on a component tag.

  **Behaviour change:** an attribute that shipped `{{ x }}` as text now evaluates it. To keep it literal, write `[title]="'{{ x }}'"`.

  `[style]` and `[style.x]` on one element now compose: strings apply in bind order, then each `[style.x]` on top, so a style forwarded from a component tag survives an update and a boolean `[style]` no longer wipes the others. `[style]` with `false`, `true`, `''` or `null` removes the attribute when nothing else is set. With a string on the element, a value set through `el.style` is lost on any `[style]` or `[style.x]` update. Each element with a `[style.x]` now keeps a small record, about 250 B, even with no `[style]` beside it.

## 0.1.0-beta.6

### Patch Changes

- 0353da6: `@if`, `@else-if`, `@else`, `@switch`, `@case` or `@default` on the same element as `@for` is now ignored with a warning, the same way in dev and in a build. Neither path rendered these combinations before. Put the condition or the case on an element that wraps the loop, or on one inside each row.

  A `@switch` with no `@case` or `@default` child now renders nothing in dev, as it already did in a build, and warns once, naming the first child it drops.

  Components are now destroyed in one order in dev and in a build: later siblings first, and children before their parent, across `@if` and `@switch` branches, `@for` rows and slot content.

  A getter in the context passed to `html(template, context)` now stays live in dev, as it already was in a build. It is also live inside a component on both paths: merging the parent component's context used to read it once.

## 0.1.0-beta.5

### Patch Changes

- ea2d2e0: `@switch` and `@error` on a component tag are now ignored with a warning, the same way in dev and in a build. A component's children are its slot content, so a directive that acts on an element's children cannot act on them. Before, `<Card @switch="v()">` rendered every case in dev and, in a build, showed the first match and then nothing; `<Card @error="err">` caught nothing on either path. Put the directive on an element inside the component instead: `<Card><div @switch="v()">…</div></Card>`.

  A `@case` or `@default` with no `@switch` parent is now dropped with a warning on both paths. Dev used to render it, and a build dropped it without a warning. On an `@if`, `@else-if` or `@else` branch the conditional takes precedence: the marker is ignored and the branch renders as part of its chain.

## 0.1.0-beta.4

### Patch Changes

- c5b0c60: `@pithyjs/store` and `@pithyjs/ssr` are now published. A static export (`pithy-ssg`) from packages installed off npm now renders what it renders inside this monorepo. It evaluates every `@pithyjs` module in Vite's own runner, so `loadJITCompiler()` and the app share one copy of the compiler, and `pithySSR()` does the same for dev SSR. `@pithyjs/ssr` lists `parse5` and `happy-dom` 20 as required peers: the export needs both, and happy-dom 15 left `{{ }}` inside a nested `<For>` unrendered. It now requires Node 20.19+ or 22.12+, where `require()` can load happy-dom 20, which is ESM-only. `pithySSR()` initializes the compiler and design system once per dev server rather than once per process, so a restarted server no longer renders without them. `@pithyjs/design-system` exports the `typography`, `layout` and `iconography` `_generated/tokens` stylesheets that ui-kit's SCSS uses. `@pithyjs/ui-kit` exports `shared/tokens` and `shared/feedback-tone` for app SCSS, and `AlertDialog` and `FilePicker` take their styles from `@pithyjs/ui-kit/styles` like every other component, so Node can import `@pithyjs/ui-kit`. Every package's source maps now embed its TypeScript sources, so Vite no longer warns about missing files; this adds about a third to each unpacked `dist`. `@pithyjs/compiler`'s bundled template parser no longer points at a source map it does not ship.

## 0.1.0-beta.3

### Patch Changes

- 2cccf68: The published packages now install and load outside this monorepo. Relative imports in `dist` carry their `.js` or `/index.js` extension, so Node can load them; before this, `@pithyjs/vite-plugin` failed on its first import from a `vite.config`. `@pithyjs/compiler` ships its own copy of the private `@pithyjs/template-parse`, which made `npm install` fail with a 404. It also lists `parse5`, which its type declarations import. `@pithyjs/vite-plugin` imports the compiler, design-system and shared packages instead of their source files, and lists the Babel packages it loads at runtime as dependencies. It resolves `@babel/preset-typescript` from its own location, so a project whose installer does not hoist dependencies can still build. `@pithyjs/design-system` exports `./layout`. `@pithyjs/ui-kit` declares `@pithyjs/vite-plugin` as an optional peer dependency, because `@pithyjs/ui-kit/compiler`'s types use it.

## 0.1.0-beta.2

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

## 0.1.0-beta.1

### Patch Changes

- a497919: `[style.prop]="expr"` now sets the inline style property, in dev and in a build. It used to set an attribute literally named `style.prop` on both paths. The property can be written in kebab-case (`[style.background-color]`), camelCase (`[style.fontSize]`) or as a custom property, which keeps its case (`[style.--myVar]`); it works on SVG elements and on component tags (forwarded to the rendered root), and it leaves the other properties of a static `style` attribute on the same element alone (a nullish value removes its own property, including one the static `style` set). A nullish or `false` value removes the property, and a trailing `!important` is applied as the priority. A name that is not a CSS property, such as `[style.a'b]`, is ignored with a DEV warning.
