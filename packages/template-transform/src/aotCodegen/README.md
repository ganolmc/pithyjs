# AOT Template Codegen

Generates JavaScript DOM factory functions from parsed `PithyNode` trees at build time, eliminating the need for runtime HTML parsing (parse5).

**Status:** Phase 1-3 complete (codegen). Phase 4 complete (Babel integration). Static elements, text, all Phase 1 bindings, structural directives (`@if`/`@else-if`/`@else`, `@for`, `@switch`/`@case`/`@default`) with arbitrary nesting, components, content projection (slots), `@defer`, `@error`. Integrated into the build pipeline via the [Babel plugin](../babelPlugin/README.md).

## How It Works

The codegen reads a `PithyNode[]` tree (produced by `parse5ToPithyTree()`) and outputs two things:

1. **DOM factory function** — JavaScript code that calls `createElement`/`createTextNode` to build the DOM directly
2. **Binding descriptors** — a compact array describing reactive work (events, interpolations, class toggles, etc.) for the runtime binder

```
PithyNode[] ──→ generateDomFactory(nodes, hash, scopeId)
                        │
                        ├──→ processNodes()        → recursive tree walk with structural awareness
                        │     ├── serializeNode()   → JS createElement code (element shells)
                        │     ├── collectIfChain()   → gather @if/@else-if/@else siblings
                        │     ├── stripStructuralDirective() → remove structural fields for sub-factory
                        │     └── generateDomFactory() → recursive sub-factory generation
                        │
                        ├──→ generateBindings()    → non-structural binding descriptor array
                        ├──→ serializeBindings()   → descriptor array as JS code
                        │
                        ▼
                  AotCodegenResult { code, factoryName, bindingsName }
```

## Public API

### `generateDomFactory(nodes, hash, scopeId?)`

Main entry point. Takes a parsed template tree and returns generated JavaScript code.

```typescript
import { generateDomFactory } from './aotCodegen';

const result = generateDomFactory(pithyNodes, 'a7f3', 'pithy-abc');
// result.code:        full JS code (factory function + bindings constant)
// result.factoryName: "__f_a7f3"
// result.bindingsName: "__b_a7f3"
```

#### Generated code example

Input template: `<button @click="inc()">{{ count() }}</button>`

```javascript
const __b_a7f3 = [
  {t:'event',pid:'r0',event:'click',expr:'inc()'},
  {t:'interp',pid:'r0',parts:[{e:'count()'}]}
];
function __f_a7f3(__ctx) {
  const f = document.createDocumentFragment();
  const e0 = document.createElement('button');
  e0.setAttribute('data-pid','r0');
  const t0 = document.createTextNode('');
  e0.appendChild(t0);
  f.appendChild(e0);
  return __applyBindings(f, __b_a7f3, __ctx);
}
```

## Module Structure

| File                    | Responsibility                                                                                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `generateDomFactory.ts` | Orchestrates codegen: recursive `processNodes` with structural awareness, assembles factory function                                                          |
| `serializeNode.ts`      | Converts a single `PithyNode` → JS `createElement`/`createTextNode` code line                                                                                 |
| `generateBindings.ts`   | Walks tree, extracts non-structural binding descriptors; serializes all descriptors (Phase 1 + structural) to JS code                                         |
| `structuralCodegen.ts`  | Re-exports shared utilities (`collectIfChain`, `isDefaultCase`, `isStructuralNode`) from `@pithyjs/compiler`; defines AOT-specific `stripStructuralDirective` |
| `utils.ts`              | `escapeJS()` — safe string escaping for single-quoted JS literals                                                                                             |
| `index.ts`              | Barrel exports (`generateDomFactory` + `AotCodegenResult` only)                                                                                               |

## Binding Descriptor Format

Compact objects with single-letter keys for minimal bundle size:

### Phase 1 — Non-structural bindings

| Type          | Key      | Fields                          | Template syntax         |
| ------------- | -------- | ------------------------------- | ----------------------- |
| Event         | `event`  | `pid`, `event`, `expr`, `mods?` | `@click.prevent="fn()"` |
| Interpolation | `interp` | `pid`, `parts[]`                | `{{ expr }}`            |
| Class toggle  | `class`  | `pid`, `name`, `expr`           | `[class.active]="expr"` |
| Style binding | `style`  | `pid`, `prop`, `expr`           | `[style.color]="expr"`  |
| Bound attr    | `bound`  | `pid`, `attr`, `expr`           | `[disabled]="expr"`     |
| Ref           | `ref`    | `pid`, `name`                   | `@ref="name"`           |
| Two-way bind  | `bind`   | `pid`, `expr`                   | `@bind="signal"`        |

### Phase 2 — Structural directive descriptors

| Type        | Key      | Fields                                                 | Template syntax                |
| ----------- | -------- | ------------------------------------------------------ | ------------------------------ |
| Conditional | `if`     | `pid`, `branches[]` (each: `expr?`, `factory`)         | `@if`, `@else-if`, `@else`     |
| Loop        | `for`    | `pid`, `item`, `expr`, `factory`, `index?`, `trackBy?` | `@for="item of items"`         |
| Switch      | `switch` | `pid`, `expr`, `cases[]` (each: `val?`, `factory`)     | `@switch`, `@case`, `@default` |

### Phase 3 — Component, projection, defer, error boundary descriptors

| Type           | Key     | Fields                                                                     | Template syntax                   |
| -------------- | ------- | -------------------------------------------------------------------------- | --------------------------------- |
| Component      | `comp`  | `pid`, `tag`, `props`                                                      | `<MyComponent prop="expr">`       |
| Projection     | `proj`  | `pid`, `name`, `fallback?`, `dup?`                                         | `<slot name="header">`            |
| Defer          | `defer` | `pid`, `trigger`, `load`, `placeholder?`, `when?`, `priority?`, `timeout?` | `@defer="visible" @load="lazy()"` |
| Error boundary | `error` | `pid`, `expr`                                                              | `@error="errorSignal"`            |

**Factory references** (structural branches, slot fallbacks) are emitted as bare JS identifiers (not quoted strings) so they resolve as function references at runtime.

## Shared Dependencies

These modules in `@pithyjs/compiler` are shared between AOT codegen and the runtime:

- **`SVG_TAGS` / `SVG_NS`** (`constants.ts`) — SVG element detection for `createElementNS`
- **`forEachDirectiveAttr()`** (`directives.ts`) — single source of truth for directive → `data-*` attribute mapping
- **`collectIfChain()`**, **`isDefaultCase()`**, **`isStructuralNode()`** (`structuralUtils.ts`) — structural directive detection shared with runtime `bindConditionals` / `bindSwitchCases`

## Structural Directive Codegen (Phase 2)

Structural directives generate **sub-factory functions** via recursive `generateDomFactory` calls. Each branch or loop body becomes a standalone factory.

### @if / @else-if / @else

Sibling nodes are collected into a chain. Each branch gets its own sub-factory. A comment placeholder (`<!-- if:pid -->`) is inserted in the parent factory.

```javascript
// Input: <div @if="show()">A</div><span @else>B</span>
function __f_h1_if_r0_0(__ctx) { /* <div>A</div> factory */ }
function __f_h1_if_r0_1(__ctx) { /* <span>B</span> factory */ }
// Descriptor: {t:'if',pid:'r0',branches:[{expr:'show()',factory:__f_h1_if_r0_0},{factory:__f_h1_if_r0_1}]}
```

### @for

The loop body becomes a sub-factory. A comment placeholder (`<!-- for:pid -->`) replaces the element.

```javascript
// Input: <li @for="item of items" @trackBy="item.id">{{ item.name }}</li>
function __f_h1_for_r0(__ctx) { /* <li>...</li> factory */ }
// Descriptor: {t:'for',pid:'r0',item:'item',expr:'items',factory:__f_h1_for_r0,trackBy:'item.id'}
```

### @switch / @case / @default

The switch container stays in the DOM (serialized without children). Each `@case`/`@default` child becomes a sub-factory.

```javascript
// Input: <div @switch="val()"><p @case="'a'">A</p><p @default>D</p></div>
function __f_h1_sw_r0_0(__ctx) { /* <p>A</p> factory */ }
function __f_h1_sw_r0_1(__ctx) { /* <p>D</p> factory */ }
// Descriptor: {t:'switch',pid:'r0',expr:'val()',cases:[{val:'\'a\'',factory:__f_h1_sw_r0_0},{factory:__f_h1_sw_r0_1}]}
```

### Nesting

Structural directives nest to arbitrary depth. Each level generates its own sub-factory via recursive `generateDomFactory` calls.

## Component & Projection Codegen (Phase 3)

Phase 3 adds four descriptor types for component-level features. Unlike structural directives (which replace DOM nodes with comment anchors), Phase 3 features are serialized alongside regular elements and describe work for the runtime binder.

### Components (`comp`)

Component elements (nodes with `isComponent: true`) are serialized as regular `createElement` calls — they act as placeholder elements in the DOM. The runtime binder (Phase 5) will replace them with actual component output.

The `comp` descriptor captures the original tag name and non-directive props:

```javascript
// Input: <MyComponent title="Hello" count="count()" @click="fn()">
const __b_h1 = [
  {t:'event',pid:'r0',event:'click',expr:'fn()'},
  {t:'comp',pid:'r0',tag:'MyComponent',props:{'title':'Hello','count':'count()'}}
];
function __f_h1(__ctx) {
  const f = document.createDocumentFragment();
  const e0 = document.createElement('MyComponent');
  e0.setAttribute('title','Hello');
  e0.setAttribute('count','count()');
  e0.setAttribute('data-pid','r0');
  f.appendChild(e0);
  return __applyBindings(f, __b_h1, __ctx);
}
```

**Prop extraction rules:**

- Directive attributes (`@click`, `[disabled]`) are excluded from `props` — they generate their own descriptors
- `data-pid` and all `data-*` attributes are excluded (internal bookkeeping)
- `class` and `style` are excluded (handled separately by the runtime — `class` is forwarded to the rendered root)
- `slot` is excluded (content projection directive, not a component prop)
- After applying the above exclusions, remaining attributes are collected as string expressions in `props: Record<string, string>`
- `originalAttrs` is used for prop key casing (parse5 lowercases `node.attrs` keys)
- `originalTagName` is used for the `tag` field (preserves casing like `MyComponent`)

**Multiple descriptors per element:** A component element can produce `comp` + `event` + `bind` + `ref` descriptors simultaneously. Phase 1 binding extraction runs independently of component detection.

### Content Projection / Slots (`proj`)

Slot nodes (`type: 'slot'` in the PithyNode tree) become **comment anchors** in the factory. The runtime binder uses these as insertion points for projected content.

```javascript
// Input: <slot name="header"></slot>
const __b_h1 = [{t:'proj',pid:'r0',name:'header'}];
function __f_h1(__ctx) {
  const f = document.createDocumentFragment();
  const c0 = document.createComment('slot:header');
  f.appendChild(c0);
  return __applyBindings(f, __b_h1, __ctx);
}
```

**Default slot** uses an empty string for `name` and `'slot:'` as the comment text (avoids collision with an explicit `name="default"` slot).

**A second slot of a name** in the same factory (BUG-185) gets `dup:__slotDup` and the anchor `'slot-dup:<pid>'`. `__slotDup` is imported from `@pithyjs/core/runtime/applyBindings`, so a core that predates `dup` fails to link the module instead of misplacing fallbacks. The Babel plugin also emits `if (__slotDup !== true) throw …` after the imports, for loaders that read a missing export as `undefined` (Vite's SSR runner, for an inlined core). Only the first slot of a name receives content, as in the HTML spec; the runtime gives a `dup` slot its fallback and warns once in DEV. Each factory is one scope, so slots inside an element with `@if` and one with its `@else` are not duplicates. An `@if` on the `<slot>` itself is ignored (BUG-194), so such a pair counts as a duplicate.

**Declared slots** (BUG-130): with `declareSlots` (the Babel plugin sets it), a template's root factory, and no sub-factory, sets `f.__pithySlots` to every `<slot>` name in the template, branches included, behind `import.meta.env.DEV`, unchained so Vite replaces it with a constant. `__applyBindings` records them for the component's slot map, and the runtime warns in DEV for content addressed to a named slot not in the list. A template component's child factory instead sets `__pithyChildFactory` on its wrapped fragment, so the runtime can tell it from a root without a list. Such a root, from an older plugin or a library precompiled for production, turns the warning off for its slot map. A core that predates it ignores the property.

**Fallback content** generates a sub-factory via recursive `generateDomFactory`, following the same pattern as structural directives:

```javascript
// Input: <slot name="footer"><p>Default footer</p></slot>
function __f_h1_slot_r0(__ctx) {
  const f = document.createDocumentFragment();
  const e0 = document.createElement('p');
  const t0 = document.createTextNode('Default footer');
  e0.appendChild(t0);
  f.appendChild(e0);
  return __applyBindings(f, [], __ctx, false);
}
const __b_h1 = [{t:'proj',pid:'r0',name:'footer',fallback:__f_h1_slot_r0}];
function __f_h1(__ctx) {
  const f = document.createDocumentFragment();
  const c0 = document.createComment('slot:footer');
  f.appendChild(c0);
  return __applyBindings(f, __b_h1, __ctx);
}
```

### Slot content

A component tag with children, other than a template component (below), gets one sub-factory per slot name, grouped by `slot` as dev groups them, with blank text trimmed off the edges of the default slot. The tag itself is emitted empty, and the descriptor maps slot names to factories:

```javascript
// Input: <Card><b>{{ n() }}</b><i slot="footer">f</i></Card>
const __b_h1 = [
  { t: 'comp', pid: 'r0', tag: 'Card', props: {}, slots: { ['']: __f_h1_cs_r0_0, ['footer']: __f_h1_cs_r0_1 } },
];
```

`applyComponent` turns each into a slot renderer that runs the factory on every mount, against the parent's context, and hands its `destroy` to the disposers of that mount. A slot that is never mounted is never rendered, and a re-mounted slot gets a fresh copy. `renderChildren()` renders the default slot the same way on each call. The factories do not drain `onDestroy()`; the renderer isolates the pending queue around them.

### Template components

A component listed in `templateComponents` (the keys of the plugin's `componentScopes`) instantiates its own children, so they are not emitted as inline DOM in the parent factory. They become a sub-factory referenced from the component descriptor, and their bindings live there:

```javascript
// Input: <For list="items"><li>{{ item() }}</li></For>
const __b_h1_tpl_r0 = [{ t: 'interp', pid: 'r1', parts: [{ e: 'item()' }] }];
function __f_h1_tpl_r0(__ctx, __wrap) {
  const f = document.createDocumentFragment();
  // ...
  return __applyBindings(__wrap ? __wrap(f) : f, __b_h1_tpl_r0, __ctx);
}
const __b_h1 = [
  { t: 'comp', pid: 'r0', tag: 'For', props: { list: 'items' }, children: __f_h1_tpl_r0 },
];
```

`applyComponent` exposes the factory to the component as `__childFactory` on its context. `__wrap` lets the component re-parent the new nodes before they bind; `<ErrorBoundary>` uses it to place them under a registered boundary. A direct child that carries both a structural directive and a `slot` is an anchor comment at that point, so codegen records the slot on the comment as `__pithyAnchorSlot` and drops the attribute from the branch element. An `@if` chain has one anchor, so the whole chain is placed by the slot of its first branch; branches that disagree produce a build warning.

### Defer / Lazy Loading (`defer`)

Deferred elements are serialized normally (they stay in the DOM). The `defer` descriptor tells the runtime binder to set up lazy loading via `IntersectionObserver` or a condition expression. A branch or loop with a `slot`, directly in the element or in plain elements inside it, records it as `__pithyAnchorSlot` too, and keeps the attribute: the browser then renders it into an element that `@defer` can move without cutting it off from its anchor. When the branches of a chain name different slots, and for the cases of a `@switch`, it is a list with one entry per branch (`null` for none), and each branch renders into the element of its own slot.

```javascript
// Input: <section @defer="visible" @load="lazyWidget()" @placeholder="Skeleton" @defer-priority="high">
const __b_h1 = [
  {t:'defer',pid:'r0',trigger:'visible',load:'lazyWidget()',placeholder:'Skeleton',priority:'high'}
];
function __f_h1(__ctx) {
  const f = document.createDocumentFragment();
  const e0 = document.createElement('section');
  e0.setAttribute('data-defer','visible');
  e0.setAttribute('data-load','lazyWidget()');
  e0.setAttribute('data-pid','r0');
  f.appendChild(e0);
  return __applyBindings(f, __b_h1, __ctx);
}
```

**Required fields:** `trigger` (from `@defer`) and `load` (from `@load`). If `@load` is missing, no descriptor is emitted.

**Optional fields:** `placeholder`, `when` (condition expression for `@defer="when"`), `priority` (`'high'` | `'low'`), `timeout` (ms, emitted as a number not a string).

### Error Boundary (`error`)

Error boundary elements are serialized normally. The `error` descriptor tells the runtime binder to wrap the element's subtree in error handling, exposing errors via a signal.

```javascript
// Input: <div @error="errState"><DangerousComp data="getData()"></div>
const __b_h1 = [
  {t:'error',pid:'r0',expr:'errState'},
  {t:'comp',pid:'r1',tag:'DangerousComp',props:{'data':'getData()'}}
];
function __f_h1(__ctx) {
  const f = document.createDocumentFragment();
  const e0 = document.createElement('div');
  e0.setAttribute('data-error','errState');
  e0.setAttribute('data-pid','r0');
  const e1 = document.createElement('DangerousComp');
  e1.setAttribute('data','getData()');
  e1.setAttribute('data-pid','r1');
  e0.appendChild(e1);
  f.appendChild(e0);
  return __applyBindings(f, __b_h1, __ctx);
}
```

## Phase Scope

**Phase 1 (complete):** Static elements, text nodes, SVG, scope IDs, events, interpolations, class toggles, style bindings, bound attrs, refs, two-way bind.

**Phase 2 (complete):** `@if`/`@else-if`/`@else`, `@for`, `@switch`/`@case`/`@default` — sub-factory generation with arbitrary nesting.

**Phase 3 (complete):** Components (`comp` descriptor), content projection (slot → comment anchor + `proj` descriptor + fallback sub-factory), `@defer` (`defer` descriptor), `@error` (`error` descriptor), slot attribute preservation.

**Phase 6 (complete):** Transitional `data-*` directive attributes (e.g., `data-defer`, `data-error`, `data-load`) are no longer emitted in AOT factory output. Phase 5's `applyBindings` reads all directive information from binding descriptors, making these attributes redundant. This reduces DOM size in AOT-compiled templates.

## Testing

767 tests across the vitePlugins package. AOT-specific tests span three files:

- **243 codegen tests** in `tests/aotCodegen.test.ts` (Phases 1-3)
- **28 Babel integration tests** in `tests/babelPluginAot.test.ts` (Phase 4)
- **9 htmlTransform AOT tests** in `tests/htmlTransformAot.test.ts` (Phase 4)

The codegen tests in `aotCodegen.test.ts` cover:

- Node serialization (text, elements, SVG, attributes, scope IDs, directives, nesting, structural directive guards)
- Binding extraction (all 7 Phase 1 descriptor types, structural skipping, edge cases, tree walking)
- Binding serialization (all types including structural, escaping, multiple descriptors, factory references)
- Factory generation (static, dynamic, empty, multi-root, scope propagation)
- Structural helpers (`collectIfChain`, `stripStructuralDirective`, `isDefaultCase`, `isStructuralNode`)
- Structural codegen (`@if`/`@else-if`/`@else`, `@for`, `@switch`/`@case`/`@default`)
- Nested structural directives (all combinations, deep nesting)
- Structural edge cases (structural + non-structural bindings, empty branches, text-only bodies)
- Component descriptor extraction (props, tag resolution, directive exclusion, children recursion)
- Defer descriptor extraction (triggers, conditions, placeholders, priority, timeout)
- Error boundary descriptor extraction
- Projection codegen (slot anchors, named slots, fallback sub-factories, scopeId propagation)
- Phase 3 serialization (all 4 new descriptor types, escaping, factory references)
- Phase 3 integration (component+defer, component+error, slot-in-component, component-in-@if, deeply nested)
- Missing nodeId edge cases (component without nodeId, slot synthetic pid, defer without nodeId)
- `escapeJS` utility (all character classes)

```bash
pnpm --filter @pithyjs/vite-plugin run test -- --run tests/aotCodegen.test.ts
```
