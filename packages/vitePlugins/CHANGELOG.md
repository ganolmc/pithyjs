# @pithyjs/vite-plugin

## 0.2.0-beta.38

### Patch Changes

- Updated dependencies [200666a]
  - @pithyjs/router@0.2.0-beta.35

## 0.2.0-beta.37

### Patch Changes

- Updated dependencies [8c17cab]
  - @pithyjs/router@0.2.0-beta.34

## 0.2.0-beta.36

### Patch Changes

- Updated dependencies [0084e82]
- Updated dependencies [5f7100c]
- Updated dependencies [07e4630]
- Updated dependencies [07e4630]
  - @pithyjs/template-transform@0.1.0-beta.3
  - @pithyjs/router@0.2.0-beta.33

## 0.2.0-beta.35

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

## 0.2.0-beta.34

### Patch Changes

- Updated dependencies [9220841]
- Updated dependencies [9220841]
  - @pithyjs/router@0.2.0-beta.31
  - @pithyjs/template-transform@0.1.0-beta.2

## 0.2.0-beta.33

### Minor Changes

- 41bd8d4: Supports Vite 7 and 8. A `.pithy` script is now compiled the way Vite compiles a `.ts` module: Oxc with the `oxc` options on Vite 8, which no longer bundles esbuild, and esbuild with the `esbuild` options before it. The project `tsconfig.json` and options such as `decorator` and the target therefore reach it too. With `htmlTransformPlugin()` it is compiled once, after the template pass, so lowering class fields keeps TypeScript's order (parameter properties first).

  On Vite 8, Oxc cannot lower standard decorators (`@dec class` without `experimentalDecorators`) or decorated `accessor` fields: the build succeeds and leaves them in the output. Earlier, setting `esbuild.target` lowered them; on Vite 8, a `.pithy` or `.ts` file that uses them needs an extra decorator transform, such as a Babel plugin. Legacy decorators work. Under Vite 8 a dev server with `oxc: false` reports a `.pithy` file whose output needs Oxc's runtime helpers, which that server cannot resolve.

  On Vite 8, `oxc.define` reaches a `.pithy` script in dev and in the build, but a `.ts` module only in dev: Vite's build compiles `.ts` without it. Use the top-level `define` for a value both should see in both.

### Patch Changes

- @pithyjs/design-system@0.1.0-beta.15
- @pithyjs/router@0.2.0-beta.30
- @pithyjs/template-transform@0.1.0-beta.1

## 0.2.0-beta.32

### Patch Changes

- fdc4b03: New package `@pithyjs/template-transform`: the Babel pass that compiles `html` templates, moved out of `@pithyjs/vite-plugin` so package builds can use it without Vite or `@pithyjs/router`. `transformTemplates()` takes the plugin's options and defaults (`aot`, `strictAot`, `componentScopes`, `sourceMaps`). `compileTemplatesStrict()` is the package-build entry point: always AOT, throws on a template that needs the runtime compiler (or on a module that loads core and that it cannot parse), and guards DEV-only code with `import.meta.env?.DEV` so the output runs in native Node.

  `@pithyjs/vite-plugin` now depends on it and calls `transformTemplates()`. Its output changes only where it picked the wrong `html`, or left a template for the runtime compiler without a report:

  - An empty or whitespace-only ` html` ``compiles to an empty factory under AOT, as`html('')` already did. Before, it stayed a bare tagged template, which throws in a build that does not load the runtime compiler.
  - `html` imported with no space before the module name (`import{html as render}from'@pithyjs/core'`) or with a comment there is now transformed. Before, the module skipped the transform.
  - In a module that does not import `html` from `@pithyjs/core`, an `html` tag bound by the module itself (a function, a default import from another library, a parameter, a destructure from a local `require`, a reassigned variable) is left alone. Before, it was rewritten as Pithy's. A bare unbound `html` is still compiled, and so is a const holding core's `html` (a default value included): destructured from, or read off, a namespace import of `@pithyjs/core`, `import('@pithyjs/core')`, `require('@pithyjs/core')`, or any chain of consts ending at one of those, or projected from `import('@pithyjs/core')` by `.then()` (`.then(m => m.html)`, a callback whose last statement returns it with no earlier `return`, or a callback's `({ html })` parameter; a rejection slot of `undefined`, `null` or `void 0` counts as none). A template bound through a load of core that can fail and recover is never compiled, since its factory would load core eagerly. That covers a rejection handler or a `.catch()` (`['catch']` included) on the load's promise or on a const holding it, an `await` of it inside a `try` with a `catch`, and a `require()` inside one. A tag that runs only once core has loaded keeps its runtime context; one whose `html` may be another renderer from the recovery stays as written. Under AOT both warn, and with `strictAot` both are errors; a literal call keeps its component attribute checks. A `.finally()`, a `.catch()` with no handler, or an identity `.then(m => m)` keeps core's value, so it compiles; with a rejection handler it is treated like `.catch()`. A rejection the load passes into `Promise.all()` or a one-entry `Promise.race()`, or returns or awaits inside a function, is followed to wherever it is handled, through that function's local calls (an immediate call, `.call()` and `.apply()` included, and a local object or class method called on its holder, an instance or `this`, including in a sibling the holder invokes, defined inline or elsewhere; a holder with an unresolved computed key, a sibling both written and invoked, a write to the method itself, an inherited sibling (a class's `extends` or a literal's `__proto__`) or a spread of an object that is written (directly, through `this` or by a method it invokes) or escapes counts as recoverable, while data the holder never invokes, numeric keys, well-known symbol keys and shape-preserving `Object` calls such as `Object.keys()` are ignored, and `Object.freeze()` is followed to its result, the same object, whether it holds a method, is spread or is a promise's receiver; `Object.values()` and `Object.entries()` hand out the methods, so they count as recoverable unless every member is primitive data (a signed number and `undefined` included); a class field or auto-accessor holding a function counts as a method (`this` in an auto-accessor's initializer is followed like a field's), a const holding `new` of a local class is followed like the inline instance, a class expression's own name is tracked like the const holding it, an `instanceof` check against the class is ignored unless a parent is unresolved or the class or a parent has a member whose computed key may be `Symbol.hasInstance` (any but a literal, another well-known symbol, directly or through const aliases, or a `Symbol()` or `Symbol.for()` const), static for the class on the right and instance for an instance, a `__proto__` access on a holder, which can supply any member, counts as recoverable unless a literal's own computed `['__proto__']` data shadows the prototype setter and nothing deletes it (a class field may be compiled as an assignment, so it does not count) (a class's `__proto__` for its instances too, and `this.__proto__` in static code that runs, like `prototype`), a well-known symbol through const aliases counts as that symbol for any holder, while a value destructured from a symbol is not one, a getter, setter or constructor parameter property the holder invokes counts as unresolved, a local parent class chain is walked where its code runs on the holder (its constructor and instance fields, and the getters, setters and methods reached by name or `super` on the same static or instance side), and an inherited method can prove a native promise, while a parent that is decorated, can return another object from its constructor, uses `this` in its static initialization other than to read its own earlier static data, `name` or `length`, or is used, under any const alias (a frozen one or a class expression's own name included), other than by `extends` (of it or of it frozen), a type, freezing it, or a read of its own static data or call of its own static method that does not use `this` (so its prototype could change) counts as recoverable for an instance, and then, as for a literal's `__proto__`, any access to a name the holder does not define or a `super.x` in its own code counts as recoverable too; a class whose constructor can return another object, or whose static code, or a parent's, that can run (initialization, or a static method whose name is read off a receiver that may be the class or a subclass, or whose class a `constructor` read may reach; `this` in another class's instance code, a const object literal or instance, and another class are not) reads `this.prototype` (or, in a parent, uses `this` other than to read a member), counts as recoverable, `declare` and abstract fields are ignored, and `this` or `super` in a computed key or decorator belongs to the enclosing code, and a decorator on the class, any member or a parameter counts as recoverable, since it may replace the method, unless it is a local function with an empty body, or one returning its first argument on the class itself) and the promise methods of a native promise it is passed to (wrappers, `globalThis.Promise` and a local async method's result included), ignoring type queries and reads such as `.name`; one that escapes to code the plugin cannot follow (a race with another entry, a reassigned variable, a method named by a variable, a call through a computed name, a function passed to a local helper or method, `then` on an object that is not a known promise among them, or a method whose object or class leaves the module's analysis) counts as recoverable; an exported function, object or class, and a promise discarded with `void` or as a statement, do not. A template-literal specifier, ``import(`@pithyjs/core`)``, is recognised too. Babel's `createImportExpressions` AST shape is recognised too, and a literal call is resolved by its own binding, so a `.then()` parameter that shadows the import compiles. Such a binding compiles under any name (`const { html: render } = core`), and a bare `html` declared only by an ambient `declare const` still compiles. A literal call through such a const, `html('<p>Hi</p>')`, compiles too. A module that loads core but never reads `html` off it at runtime (a module loader, `typeof import('@pithyjs/core').html`, or an unrelated `page.html`) still skips the transform. Such a module is parsed to tie the read to core; if only a file-relative Babel config can parse it, that config's parse must show the read too, and a module nothing parses is left to esbuild as before (even with `strictAot`), and the Vite plugin's `.pithy` lowering and `validateTemplate` skip the same modules.
  - A quoted import name, `import { 'html' as render } from '@pithyjs/core'`, is now recognised.
  - With `strictAot`, `html` read off the core module as a tag or call (`core.html`, `(await import('@pithyjs/core')).html`, `require('@pithyjs/core').html`), an optional call such as `html?.('<p>Hi</p>')`, a use of the imported `html` other than as a tag or literal call (such as `const h = html` or `{ render: html }`, exempting only the context a `.pithy` file compiles to), and a file that Babel config ignores are now errors. Without `strictAot`, the first warns under AOT.
  - With `strictAot`, a tagged template holding only a `${}` expression, and every template in a module whose own `__applyBindings` or `__slotDup` binding disables AOT, is now an error. Without `strictAot`, the first warns and the second keeps its one warning per module.

- Updated dependencies [fdc4b03]
  - @pithyjs/template-transform@0.1.0-beta.0
  - @pithyjs/router@0.2.0-beta.29

## 0.2.0-beta.31

### Patch Changes

- Updated dependencies [d7c10d2]
  - @pithyjs/shared@0.1.0-beta.5
  - @pithyjs/design-system@0.1.0-beta.14
  - @pithyjs/router@0.2.0-beta.28

## 0.2.0-beta.30

### Patch Changes

- Updated dependencies [7fefdaf]
  - @pithyjs/design-system@0.1.0-beta.13
  - @pithyjs/router@0.2.0-beta.27

## 0.2.0-beta.29

### Minor Changes

- f52745d: `htmlTransformPlugin` now compiles templates ahead of time (AOT) in `vite dev` as well as in `vite build`, so dev renders what a build ships. Static export is the exception until it moves to AOT, see below. Before, dev rendered every template through the runtime compiler (JIT), and a difference between the two paths showed only after a build. `aot: false` still opts out and renders every template with JIT.

  With `strictAot: true`, a template that falls back to JIT is now an error in dev too, not only in a build.

  `pithy-ssg` keeps rendering static pages with JIT: `buildSSG()` marks the Vite server it renders through, and the plugin's default reads the mark. An explicit `aot` option still wins. So dev and a `pithy-ssg` page without `--hydrate` can differ where the two compilers do: content for a slot a component does not render (BUG-130) shows in the exported page and not in dev. The BUG-130 DEV warning now says so.

  The DEV update flash (`devHighlightDomUpdates`) now also fires for AOT-compiled templates: when a `{{ }}` value changes, and when an `@if` or `@switch` swaps branches. Before, only the runtime compiler flashed these, so after this change dev would have flashed `@for` rows alone. Where a `Range` has no geometry (jsdom), the flash is skipped; before, the runtime compiler's text flash threw there and left the bound text empty.

  Upgrade `@pithyjs/vite-plugin` and `@pithyjs/ssr` together: a `pithy-ssg` from an older `@pithyjs/ssr` does not mark its server, so a newer plugin renders its static pages with AOT. Unit tests that run through Vite (Vitest resolves `command: 'serve'`) now compile templates with AOT too.

### Patch Changes

- Updated dependencies [f52745d]
  - @pithyjs/compiler@0.1.0-beta.14
  - @pithyjs/router@0.2.0-beta.26

## 0.2.0-beta.28

### Patch Changes

- e08c41f: In DEV, on the runtime-compiled path and the build-compiled path alike, content passed to a component with `slot="name"` now warns when the component has no `<slot name="name">`, once per component and slot name (BUG-130): `<Card> has no <slot name="footer">, so content with slot="footer" has nowhere to go. A build drops it, and dev may still show it (BUG-130).` Only the warning is new: dev still shows such content where it did and a build still drops it.

  The check counts every `<slot>` in the component's template, including those in `@if`/`@else`, `@for` and `@switch` branches that are not showing. A component that renders its children with `renderChildren()` or `captureChildren()` and has no `<slot>`, such as ui-kit's `Card`, warns for named content. A component that reads a `slot="…"` value from its children itself can declare it with the new `declareSlots('name')` from `@pithyjs/core`, called during render and before `captureChildren()`. `<ErrorBoundary>` and `<For>`, which render every child themselves, do not warn. A component that never renders a template or reads its children, such as one built from raw DOM, does not warn.

  `@pithyjs/compiler` exports `undeclaredSlotMessage()` and `collectSlotNames()`. A build-compiled template's root factory now sets `f.__pithySlots` behind `import.meta.env.DEV`, and a `<For>` or `<ErrorBoundary>` child factory sets `__pithyChildFactory`; a production build removes both. An older `@pithyjs/core` ignores them. A component that renders a template without the list, from an older `@pithyjs/vite-plugin` or a library precompiled for production, does not warn, even when it also renders a current template or calls a component that reads its children; nothing fails to link.

  `readChildPayload()` now reports `named`: a build passed content for a named slot, which its `slot` field does not carry. When that is all there is, `Prose`, `Callout` and `MetricFrame` mark their children read with `declareSlots()` instead of capturing them, because the context may be a parent's that called them directly. So content addressed only to a named slot warns in a build as it does in dev, and a parent's own slot content is left alone. `declareSlots()` now also marks the component's children as read, with or without names.

- Updated dependencies [e08c41f]
  - @pithyjs/compiler@0.1.0-beta.13
  - @pithyjs/router@0.2.0-beta.25

## 0.2.0-beta.27

### Patch Changes

- 7e060d7: A `.ts` module with an `html` template now builds when it also uses decorators or `accessor` fields (BUG-169). Both decorator dialects are accepted: TypeScript's `experimentalDecorators` form, with parameter and parameter-property decorators, and the standard form, with `export @dec class`. A module that needs both at once still fails (BUG-186); write `@dec export class` there.

  The template transform no longer strips TypeScript itself; it prints the module back as TypeScript and Vite's esbuild pass compiles it, as it does a module without a template. Keep Vite's `esbuild` option enabled (the default). Such a module now also builds with a `declare` field or a `using` declaration, keeps a type-only class field, and under `useDefineForClassFields: false` runs a field initializer that reads a parameter property after that property is set. As in any module esbuild compiles, `import { type X } from './m'` no longer loads `./m`; use `import './m'` for a side effect. A template attribute that names a type-only import is reported as unbound, since nothing binds it at runtime.

  After the template pass, a `.pithy` module is lowered to Vite's `esbuild.target` and `esbuild.supported` (with `import.meta` and dynamic `import()` kept, as Vite keeps them for `.ts`), so set `esbuild.target` (e.g. `es2022`) to lower standard decorators, `accessor` and `using` there too. The template is compiled first, so an older target still compiles it ahead of time. Other `esbuild` options, such as `define` and `tsconfigRaw`, still do not reach it. `validateTemplate()` reads these modules. A module that does not parse reports the error where the parser stopped. `@babel/preset-typescript` is no longer a dependency.

## 0.2.0-beta.26

### Patch Changes

- 71131e3: A component template with two `<slot>`s of one name, the default one included, now fills only the first, in dev and in a build, as the HTML spec and Shadow DOM do (BUG-185). The later slots show their own fallback content, or nothing. Before, dev rendered the content in every such slot, duplicating its nodes, ids and listeners, and a build rendered it in the last one only; given no content, a build also showed the first slot's fallback in the second slot's place.

  In DEV, both paths warn once per component and slot name: `<Twice> has more than one default <slot>; only the first receives content, as in the HTML spec. The others show their fallback.` A slot inside an element with `@if` and one inside its `@else` are not duplicates and do not warn. Slots in different render scopes, such as one at the top level and one inside an `@if` branch, still both receive the content (BUG-179).

  A build-compiled template with a duplicate slot imports `__slotDup` from `@pithyjs/core/runtime/applyBindings`, so this `@pithyjs/vite-plugin` needs this `@pithyjs/core` or newer: with an older core the module fails to link (`does not provide an export named '__slotDup'`) rather than dropping or misplacing fallback content. Where the import is not checked, as for a core that Vite's SSR runner inlines, the module throws on load: `This module was compiled for a newer @pithyjs/core`. Upgrade both together.

- Updated dependencies [71131e3]
  - @pithyjs/compiler@0.1.0-beta.12
  - @pithyjs/router@0.2.0-beta.24

## 0.2.0-beta.25

### Minor Changes

- dfc5cfa: `validateTemplate` takes `tsconfigRaw`, which `compilePithyModule` passes to esbuild in place of the `tsconfig.json` found above the filename. `@pithyjs/mcp`'s `validate_template` uses it, so a caller's path no longer decides which tsconfig is read.

### Patch Changes

- 4b64f44: A build now reports the authoring mistakes dev already did, with the same text:

  - in DEV, a prop a component does not destructure, `[prop]` on a component tag where `prop` is one of its props, a `@switch` or `@case` expression that throws, and a duplicate `@for` key, which now names the loop's tag;
  - at build time, `[slot]` on a component tag, several nodes for one named slot, and `@bind` on an SVG element.

  A `@switch` or `@case` that throws no longer stops a build's template from rendering: it reads as `undefined`, as in dev. Neither path passes `track` to an `@for` component as a prop any more (BUG-110), and a comment in a component's props signature no longer hides a prop from the unexpected-props check (BUG-102). Dev's messages for a throwing `@switch`, a duplicate key, a shared slot and SVG `@bind` are reworded to match.

- Updated dependencies [4b64f44]
  - @pithyjs/compiler@0.1.0-beta.11
  - @pithyjs/router@0.2.0-beta.23

## 0.2.0-beta.24

### Patch Changes

- 7785c5d: Fix three template defects:

  - A function in a template expression no longer hoists its own parameters and local declarations into the component's context (BUG-096). Destructured, default and rest parameters, object methods, accessors and `function` expressions threw `ReferenceError` in dev and in a build. An outer name that an inline handler's parameter shadows, such as `item` beside `@click="(item) => pick(item)"`, now stays in the context. So a handler parameter that is also read outside the handler, with no variable of that name in the module, now throws `ReferenceError` like any other undeclared name, where before only that one expression failed.
  - `slot="{{ }}"` warns that a slot takes a literal name, instead of dropping the content silently (BUG-122).
  - Server HTML no longer shows the text binding's `<!--t-->` anchors inside a `<textarea>`, `<title>` or `<style>` with a `{{ }}` child (BUG-139).

- Updated dependencies [7785c5d]
  - @pithyjs/compiler@0.1.0-beta.10
  - @pithyjs/router@0.2.0-beta.22

## 0.2.0-beta.23

### Patch Changes

- 4ef78b5: Fix three parser defects, in dev and in a build:

  - `<a>`, `<style>` and `<script>` inside an `<svg>` are now created in the SVG namespace, so a linked shape is drawn (BUG-114). Each `PithyNode` element carries a new `svg` flag; `isSvgNode()` reads it and falls back to `SVG_TAGS` for a node built by hand. A `<template>` is always HTML. A capitalised native tag such as `<Style>` inside SVG is created as `style`. A bound URL sink such as `[href]` is now checked whatever the case of its name or tag.
  - A bound camelCase SVG attribute such as `[viewBox]` is spelled as the HTML parser spells a plain one (BUG-121). Every other bound name, on SVG or HTML, is lowercase.
  - A `<template>` element keeps its children in `content`, so `<Card><template data-slot="footer">` projects its footer (BUG-087). Template content is inert: `{{ }}` stays text, a component tag stays a plain element, `@` and `[ ]` attributes are dropped with a warning, an authored `data-on-*` or `data-bind-*` does not bind, and its descendants are created in the content's own document. A `<template>` below SVG keeps no content, with a warning.

- Updated dependencies [722b1b9]
- Updated dependencies [4ef78b5]
  - @pithyjs/design-system@0.1.0-beta.12
  - @pithyjs/compiler@0.1.0-beta.9
  - @pithyjs/router@0.2.0-beta.21

## 0.2.0-beta.22

### Patch Changes

- 71dfc0e: `pithyBuild()` no longer turns on source maps by default. It set `build.sourcemap: true` unless told otherwise, contradicting its own doc comment, so every production build published `.map` files containing the app's original source, and it overrode an app's own `build.sourcemap`. Now the option is left unset unless passed: the app's `build.sourcemap` applies, else Vite's default (off). Pass `pithyBuild({ sourcemap: true })` to keep shipping maps.

## 0.2.0-beta.21

### Minor Changes

- 6ce690b: Add `validateTemplate(code, { filename?, componentScopes? })`, an async function that returns the component-attribute findings the plugin warns about, without building the module. A finding is a value that does not parse, or one that reads names the module does not bind, and comes back as a structured `TemplateFinding` with a suggested fix. It runs the plugin chain's own steps: a `.pithy` file is compiled and transpiled as `pithyPlugin` does, so the findings and their locations are the ones the dev server and the build print. Like the chain, it checks `.ts` and `.pithy` files only. The warnings the dev server and the build print are unchanged.

## 0.2.0-beta.20

### Patch Changes

- Updated dependencies [ff59519]
  - @pithyjs/router@0.2.0-beta.20

## 0.2.0-beta.19

### Patch Changes

- Updated dependencies [97f6733]
- Updated dependencies [463c201]
- Updated dependencies [2bf31e6]
- Updated dependencies [0e398ed]
  - @pithyjs/router@0.2.0-beta.19
  - @pithyjs/design-system@0.1.0-beta.11

## 0.2.0-beta.18

### Patch Changes

- Updated dependencies [3549d54]
  - @pithyjs/design-system@0.1.0-beta.10
  - @pithyjs/router@0.2.0-beta.18

## 0.2.0-beta.17

### Patch Changes

- @pithyjs/router@0.2.0-beta.17

## 0.2.0-beta.16

### Patch Changes

- d91a626: In an `html` tagged template, a component prop such as `title="{{ }} {{ }}"`, `title="{{ }} tail }}"` or `track="{{ v() }}"` warns at build again. The babel check now asks the compiler whether it warns on that prop, so exactly one of the two reports it. A `.pithy` file and the call form `html(template, ctx)` still do not run the babel check.
- Updated dependencies [d91a626]
  - @pithyjs/compiler@0.1.0-beta.8
  - @pithyjs/router@0.2.0-beta.16

## 0.2.0-beta.15

### Patch Changes

- 4fe1aed: `{{ expr }}` in a plain attribute now binds, in dev and in a build (BUG-068). The value is always text; `[attr]` stays the typed form. On a component tag this applies to `class` and `data-*`. `style` binds as one string, and stays literal with a warning beside `[style]` or `[style.x]`, or on a component tag.

  **Behaviour change:** an attribute that shipped `{{ x }}` as text now evaluates it. To keep it literal, write `[title]="'{{ x }}'"`.

  `[style]` and `[style.x]` on one element now compose: strings apply in bind order, then each `[style.x]` on top, so a style forwarded from a component tag survives an update and a boolean `[style]` no longer wipes the others. `[style]` with `false`, `true`, `''` or `null` removes the attribute when nothing else is set. With a string on the element, a value set through `el.style` is lost on any `[style]` or `[style.x]` update. Each element with a `[style.x]` now keeps a small record, about 250 B, even with no `[style]` beside it.

- f995cef: The warning for a component attribute that reads as an unquoted string now also covers the call form `html(template, ctx)` and static attributes in a template with `${}`, in dev and in a build. In a `.pithy` file, and in any context with a spread or used outside `html()` calls, it reports only a value that does not parse, because a bare name can come from elsewhere. `slot` on a component tag no longer hoists an identifier, so `<Box slot="fallback">` no longer throws `ReferenceError` in a build, and dev no longer evaluates it as a prop. `[slot]` on a component tag now warns in dev that it cannot choose a slot.
- Updated dependencies [4fe1aed]
  - @pithyjs/compiler@0.1.0-beta.7
  - @pithyjs/router@0.2.0-beta.15

## 0.2.0-beta.14

### Patch Changes

- 0353da6: `@if`, `@else-if`, `@else`, `@switch`, `@case` or `@default` on the same element as `@for` is now ignored with a warning, the same way in dev and in a build. Neither path rendered these combinations before. Put the condition or the case on an element that wraps the loop, or on one inside each row.

  A `@switch` with no `@case` or `@default` child now renders nothing in dev, as it already did in a build, and warns once, naming the first child it drops.

  Components are now destroyed in one order in dev and in a build: later siblings first, and children before their parent, across `@if` and `@switch` branches, `@for` rows and slot content.

  A getter in the context passed to `html(template, context)` now stays live in dev, as it already was in a build. It is also live inside a component on both paths: merging the parent component's context used to read it once.

- Updated dependencies [075e572]
- Updated dependencies [0353da6]
- Updated dependencies [bad4971]
  - @pithyjs/design-system@0.1.0-beta.9
  - @pithyjs/compiler@0.1.0-beta.6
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

- 4887f9a: Slot content renders the same in dev and in a production build in three more cases:

  - In a build, `{{ }}` in plain text directly under a `<slot>`'s fallback is bound (BUG-099).
  - A runtime-compiled page that puts a component tag into a build-compiled child's slot renders that component, and its forwarded events and bound attributes survive the slot mounting again (BUG-100).
  - A `<slot>` that a component passes through to a child component, directly, through `renderChildren()` or through `<For>`, receives the content given to the outer component (BUG-071).

- ea2d2e0: `@switch` and `@error` on a component tag are now ignored with a warning, the same way in dev and in a build. A component's children are its slot content, so a directive that acts on an element's children cannot act on them. Before, `<Card @switch="v()">` rendered every case in dev and, in a build, showed the first match and then nothing; `<Card @error="err">` caught nothing on either path. Put the directive on an element inside the component instead: `<Card><div @switch="v()">…</div></Card>`.

  A `@case` or `@default` with no `@switch` parent is now dropped with a warning on both paths. Dev used to render it, and a build dropped it without a warning. On an `@if`, `@else-if` or `@else` branch the conditional takes precedence: the marker is ignored and the branch renders as part of its chain.

- Updated dependencies [bb233e2]
- Updated dependencies [bb233e2]
- Updated dependencies [ea2d2e0]
- Updated dependencies [619081b]
  - @pithyjs/router@0.2.0-beta.13
  - @pithyjs/compiler@0.1.0-beta.5
  - @pithyjs/design-system@0.1.0-beta.8

## 0.2.0-beta.12

### Patch Changes

- Updated dependencies [05ac0bc]
- Updated dependencies [ba7d3d9]
  - @pithyjs/design-system@0.1.0-beta.7
  - @pithyjs/router@0.1.1-beta.12

## 0.2.0-beta.11

### Patch Changes

- f2274e4: In a production build, a component's slot content is now rendered on each slot mount, the way dev renders it:

  - `<Show>` toggled off and on again shows its content, and it keeps updating (BUG-063).
  - A component under `@if`, `@case` or `@for` in a fallback that is never shown is never constructed (BUG-105).
  - A fallback shown a second time renders a fresh component instead of re-inserting a destroyed one (BUG-111).
  - `[class.x]` and `[classes]` in a hidden fallback come out in the same order as in dev (BUG-106).
  - Also fixed by the same change: BUG-066, BUG-086, BUG-097, BUG-108 and BUG-117.

  `Button` and `Badge` with an icon no longer render their children inside the icon as well.

  - @pithyjs/router@0.1.1-beta.11

## 0.2.0-beta.10

### Patch Changes

- @pithyjs/router@0.1.1-beta.10

## 0.2.0-beta.9

### Patch Changes

- c5b0c60: `@pithyjs/store` and `@pithyjs/ssr` are now published. A static export (`pithy-ssg`) from packages installed off npm now renders what it renders inside this monorepo. It evaluates every `@pithyjs` module in Vite's own runner, so `loadJITCompiler()` and the app share one copy of the compiler, and `pithySSR()` does the same for dev SSR. `@pithyjs/ssr` lists `parse5` and `happy-dom` 20 as required peers: the export needs both, and happy-dom 15 left `{{ }}` inside a nested `<For>` unrendered. It now requires Node 20.19+ or 22.12+, where `require()` can load happy-dom 20, which is ESM-only. `pithySSR()` initializes the compiler and design system once per dev server rather than once per process, so a restarted server no longer renders without them. `@pithyjs/design-system` exports the `typography`, `layout` and `iconography` `_generated/tokens` stylesheets that ui-kit's SCSS uses. `@pithyjs/ui-kit` exports `shared/tokens` and `shared/feedback-tone` for app SCSS, and `AlertDialog` and `FilePicker` take their styles from `@pithyjs/ui-kit/styles` like every other component, so Node can import `@pithyjs/ui-kit`. Every package's source maps now embed its TypeScript sources, so Vite no longer warns about missing files; this adds about a third to each unpacked `dist`. `@pithyjs/compiler`'s bundled template parser no longer points at a source map it does not ship.
- Updated dependencies [c5b0c60]
  - @pithyjs/design-system@0.1.0-beta.6
  - @pithyjs/compiler@0.1.0-beta.4
  - @pithyjs/router@0.1.1-beta.9

## 0.2.0-beta.8

### Patch Changes

- cde535c: The build now warns when an attribute on a component tag in an `html` tagged template looks like a string that was meant to be quoted. A value such as `id="pg-xray-title"` or `title="status"` reads names that have no binding in the module, and `aria-label="Copy install command"` is not valid JavaScript. Each one used to throw at render, read a browser global, or drop the attribute, mostly without a message. The warning names the tag, the attribute and the template's position, and shows the quoted form to write instead, such as `id="'pg-xray-title'"`. A value such as `images/logo.png` or `Hello, world` warns too, while an expression such as `document.title` or `() => go(x)` does not.
- 2cccf68: The published packages now install and load outside this monorepo. Relative imports in `dist` carry their `.js` or `/index.js` extension, so Node can load them; before this, `@pithyjs/vite-plugin` failed on its first import from a `vite.config`. `@pithyjs/compiler` ships its own copy of the private `@pithyjs/template-parse`, which made `npm install` fail with a 404. It also lists `parse5`, which its type declarations import. `@pithyjs/vite-plugin` imports the compiler, design-system and shared packages instead of their source files, and lists the Babel packages it loads at runtime as dependencies. It resolves `@babel/preset-typescript` from its own location, so a project whose installer does not hoist dependencies can still build. `@pithyjs/design-system` exports `./layout`. `@pithyjs/ui-kit` declares `@pithyjs/vite-plugin` as an optional peer dependency, because `@pithyjs/ui-kit/compiler`'s types use it.
- Updated dependencies [2cccf68]
  - @pithyjs/compiler@0.1.0-beta.3
  - @pithyjs/design-system@0.1.0-beta.5
  - @pithyjs/router@0.1.1-beta.8

## 0.2.0-beta.7

### Patch Changes

- d9dff33: In a build, a component whose template has no bindings now runs its `onDestroy()` callbacks when it is destroyed. Before, its compiled factory skipped `__applyBindings`, so the callbacks stayed queued and ran when some other template was destroyed. Every compiled factory now returns through `__applyBindings`. An `@if` branch, `@for` item, `@switch` case or slot fallback no longer takes pending callbacks, so one that mounts between a component's `onDestroy()` and its template leaves that component's callback alone, and so does an item added to an already mounted `<For>`. Calling a compiled template's `destroy()` twice runs its `onDestroy()` callbacks once.
  - @pithyjs/router@0.1.1-beta.7

## 0.2.0-beta.6

### Patch Changes

- 72d8d16: A binding on the `@for` element itself can read the loop variable. `[classes]`, `[class.x]`, `[style.x]`, `[attr]`, an event handler, or a prop on a component tag that carries `@for` used to hoist the loop variable into the component's context and throw `ReferenceError: x is not defined`, in dev and in a build. The collection expression and an `@if` on the same element still read the outer scope.

  A bare identifier used as a computed object key, such as `[classes]="{ [extra]: true }"`, is now put in the template's context, so the expression no longer throws. A non-computed method or accessor key, such as `{ m() {} }`, is no longer read as a variable.

- b4b15c3: Every PIDL spec now declares an `icon`, published on `REGISTRY_META`, and a new `@pithyjs/ui-kit/registry/docs` subpath publishes each component's `description`, `a11y` notes and `examples` as `REGISTRY_DOCS`. The docs projection is a separate module on purpose: `REGISTRY_META` is one object literal, so nothing tree-shakes and every importer would pay for 165 kB of prose. `PublicPidlDocs` and `PublicPidlExample` are exported from `@pithyjs/ui-kit/registry` as well.

  Catalog glyphs come from `@pithyjs/ui-kit/icons/catalog`, which registers on import and is now non-destructive: an existing `registerBuiltinIcon()` override survives a later catalog import, where last-write-wins made the glyph depend on module evaluation order. Registration is per JS realm, so an iframe needs its own.

  `Tile` captures its projected children instead of rendering them, so a component created inside the `mediaRef` callback no longer re-reads Tile's children: dev and JIT put a second copy of the projected content inside that component and drew no glyph, where a build drew it.

  `designSystemPlugin` no longer scans ui-kit's generated registry modules for utility classes. Those quote utility names in documentation prose ("has u-icon-sm class"), and each one became an `!important` rule in the app's entry CSS — `.u-icon-sm` outweighed Toast's own icon sizing.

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

  - @pithyjs/router@0.1.1-beta.6
  - @pithyjs/design-system@0.1.0-beta.4

## 0.2.0-beta.5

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

- Updated dependencies [58dfefe]
- Updated dependencies [bb36d7e]
- Updated dependencies [f248ae1]
  - @pithyjs/compiler@0.1.0-beta.2
  - @pithyjs/router@0.1.1-beta.5
  - @pithyjs/design-system@0.1.0-beta.3

## 0.2.0-beta.4

### Patch Changes

- a497919: `[style.prop]="expr"` now sets the inline style property, in dev and in a build. It used to set an attribute literally named `style.prop` on both paths. The property can be written in kebab-case (`[style.background-color]`), camelCase (`[style.fontSize]`) or as a custom property, which keeps its case (`[style.--myVar]`); it works on SVG elements and on component tags (forwarded to the rendered root), and it leaves the other properties of a static `style` attribute on the same element alone (a nullish value removes its own property, including one the static `style` set). A nullish or `false` value removes the property, and a trailing `!important` is applied as the priority. A name that is not a CSS property, such as `[style.a'b]`, is ignored with a DEV warning.
- Updated dependencies [09fe96f]
- Updated dependencies [a497919]
  - @pithyjs/router@0.1.1-beta.4
  - @pithyjs/compiler@0.1.0-beta.1

## 0.2.0-beta.3

### Patch Changes

- @pithyjs/design-system@0.1.0-beta.2
- @pithyjs/router@0.1.1-beta.3

## 0.2.0-beta.2

### Patch Changes

- 4e79dc4: In dev, a `@switch` case is now built from its template and fully bound each time it is shown, as an `@if` branch is. A case shown after the first render used to keep `@bind`, `{{ }}` text and `[attr]` unbound, and an `@for` inside any case rendered no rows. The dev binder also no longer logs `[bindSwitchCases] Could not find all case elements` for every switch.

  Structural directives in a component's slot content and in a slot's fallback content (`@for`, `@if`, `@switch`) are now bound in dev, once; an `@for` there rendered no rows and a `@switch` rendered every case. An error boundary placed in slot content now catches a crash under it, and a component called directly renders its slots' fallback content, as a build does.

  `@switch` now behaves the same on both paths in three more cases: an element carrying both `@if` and `@switch` renders and switches (a build rendered it empty); a `@default` listed before a matching `@case` no longer wins in a build; and a child of the switch that is not a `@case`/`@default` is dropped with a warning in dev and in a build, where the build dropped it silently and dev rendered it.

- 0d737c5: Resolve a subpath-only `@pithyjs/ui-kit` alias when collecting JIT utilities.

  `resolveUiKitDir` matched an exact alias and a prefix of it, but not a subpath.
  An app aliasing only `@pithyjs/ui-kit/<subpath>` resolved nowhere, so
  `scanSourceFiles` skipped the ui-kit walk and its dynamically-built `u-*`
  classes never reached the collector — ui-kit components rendered unstyled in
  JIT mode. `scanSourceFiles` runs unconditionally, so this was not behind
  `gateChannelVars`.

  A subpath is now peeled back to the package root. Where the root is not
  derivable — the replacement points at a file, which is the common shape — the
  aliased directory is used instead, but only in a second pass, so it can never
  shadow an exact or prefix alias listed later in the table. The peel also
  compares with path separators normalised, without which it never fired on
  Windows.

- Updated dependencies [92e828d]
  - @pithyjs/router@0.1.1-beta.2

## 0.2.0-beta.1

### Patch Changes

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
  - @pithyjs/router@0.1.1-beta.1

## 0.2.0-beta.0

### Minor Changes

- 3acc843: Gate the colour channel variables (`-rgb`/`-l`/`-c`/`-h`) on detected usage,
  **off by default**.

  `@pithyjs/design-system` gains three public exports — `CHANNEL_SUFFIXES` and
  `ChannelVarFilter` from `./palette`, and a `keepChannelVar` option on
  `themeToCss` / `themeModeCssVars` / `colorTokenCssVars`. Omit the filter and all
  five forms ship exactly as before, byte for byte.

  `@pithyjs/vite-plugin` gains `gateChannelVars`, `channelVarSafelist` and
  `channelVarScanRoots`. `gateChannelVars` defaults to `false`: detection is a
  scan of source text, and review found eight distinct positions where it read a
  live reference as a comment. It fails open everywhere it is uncertain and warns
  when it degrades, so it is safe to opt into — measured saving on
  `apps/basic-app` is −13,468 bytes raw / −1,455 gzip.

  Also fixes two alias-resolution bugs in the plugin that are independent of the
  gate: a RegExp `find` with a capture group (`/^@pithyjs\/(.*)$/` →
  `packages/$1/src`, the canonical monorepo alias) resolved to a literal `$1`
  path, and a string `find` was matched by exact equality rather than Vite's
  segment-boundary prefix rule. Either left ui-kit's utility classes unharvested
  in JIT mode, rendering its components unstyled. A sticky or global alias RegExp
  is also no longer left with `lastIndex` advanced, which broke Vite's own module
  resolution for the rest of the build.

### Patch Changes

- 0e659ed: **`pithyBuild` no longer pulls deferred dependencies onto first paint.**

  The `node_modules` catch-all named every dependency into the `vendor` chunk,
  which the entry imports and the HTML preloads — so a dependency the app loaded
  with `import()` had its deferral undone. Measured by swapping only this file
  between master and the fix: `basic-app`'s eager payload drops 9,957,028 B →
  351,052 B, `studio`'s 10,653,853 B → 1,047,160 B.

  Matching by name is not enough, because a deferred package's own closure has
  static importers — `hast-util-to-html` is statically imported by
  `@shikijs/core`, which is itself only dynamically imported. `isDeferredOnly()`
  walks importers upward and opts a module out only when every path from an entry
  crosses an `import()`; a module shared with eagerly-reachable code stays in
  `vendor`, so nothing is duplicated.

  **`CodeBlock` gains `preambleLang`** for samples that open in one language and
  continue in another: both halves are highlighted with their own grammar and
  merged into one `<pre>`, so the block keeps a single scrollable region and a
  single tab stop.

- Updated dependencies [3acc843]
  - @pithyjs/design-system@0.1.0-beta.1
  - @pithyjs/router@0.1.1-beta.0

## 0.1.0

### Patch Changes

- Updated dependencies [a0924f0]
  - @pithyjs/router@0.1.0
