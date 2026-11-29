# @pithyjs/compiler

Parser and transformer for PithyJS `.pithy` single-file components. Converts templates into an intermediate AST and generates executable JavaScript modules.

## Installation

<!-- @codex:auto install="@pithyjs/compiler" -->
```bash
npm install @pithyjs/compiler
```

```bash
pnpm add @pithyjs/compiler
```

```bash
yarn add @pithyjs/compiler
```
<!-- @codex:end -->

## Overview

The compiler provides three main capabilities:

1. **Parsing** — Parse `.pithy` single-file components and extract `<template>`, `<script>`, and `<style>` blocks.
2. **AST Transformation** — Convert parse5 DOM trees into the PithyNode AST used by the runtime.
3. **Module Generation** — Compile parsed `.pithy` files into ES modules that export PithyJS components.

## The `.pithy` file format

A `.pithy` single-file component has three optional blocks — `<template>`, `<script>`, and `<style>`:

```html
<template>
  <button @click="increment" class="btn" [class.active]="count() > 0">+</button>
  <p>count: {{ count() }}</p>
</template>

<script lang="ts">
  import { signal } from "@pithyjs/signals";

  const count = signal(0);
  const increment = () => count.set(count() + 1);
</script>

<style>
  .btn { color: red; }
</style>
```

- **`<template>`** — HTML with `{{ }}` interpolations and directives (`@click`, `[class.active]`, `@if`, `@for`, …), same as `html\`\`` templates.
- **`<script lang="ts">`** — component logic. **Every top-level `const`/`let`/`var`/`function`/`class` binding it declares — and every import — is automatically available to the template**, no manual wiring. (Other top-level forms such as `enum`/`namespace` aren't auto-collected; access those through a `const` alias.)
- **`<style>`** — scoped to the component (a per-file scope id is generated and applied to the template + injected CSS).

Each file compiles to a module whose **default export is the component factory**:

```ts
export default function Counter() {
  /* returns { el, destroy } */
}
```

### Using `.pithy` files in an app

`.pithy` files are transformed by `pithyPlugin()` from `@pithyjs/vite-plugin`:

```ts
// vite.config.ts
import { pithyPlugin } from "@pithyjs/vite-plugin";
export default defineConfig({ plugins: [pithyPlugin() /* … */] });
```

Add a module declaration so TypeScript understands `.pithy` imports:

```ts
// vite-env.d.ts
declare module "*.pithy" {
  const component: (props?: Record<string, unknown>) => {
    el: HTMLElement | DocumentFragment;
    destroy: () => void;
  };
  export default component;
}
```

Then import and render it like any other component:

```ts
import Counter from "./Counter.pithy";
// use <Counter></Counter> inside an html`` template
```

> **HMR:** editing a `.pithy` file invalidates its module and reloads the component. Signal state resets on reload — an accepted 0.1 limitation.

## Usage

### Parsing a `.pithy` file

```typescript
import { parsePithyFile } from '@pithyjs/compiler';

const result = parsePithyFile(`
  <template>
    <button @click="increment()">Count: {{ count() }}</button>
  </template>
  <script lang="ts">
    import { signal } from '@pithyjs/signals';
    const count = signal(0);
    const increment = () => count.set(n => n + 1);
  </script>
  <style scoped>
    button { color: var(--color-primary); }
  </style>
`);

console.log(result.template);     // '<button @click="increment()">...'
console.log(result.script);       // { content: '...', lang: 'ts' }
console.log(result.style);        // { content: '...', lang: 'css', scoped: true }
console.log(result.identifiers);  // ['increment', 'count']
```

### Extracting directives from attributes

```typescript
import { extractDirectivesFromAttrs } from '@pithyjs/compiler';

const directives = extractDirectivesFromAttrs({
  '@click': 'handleClick()',
  '@if': 'isVisible()',
  '[disabled]': '!enabled()',
  '[class.active]': 'isActive()',
});

console.log(directives.events);   // { click: 'handleClick()' }
console.log(directives.if);       // 'isVisible()'
console.log(directives.bound);    // { disabled: '!enabled()' }
console.log(directives.classMap); // { active: 'isActive()' }
```

### Compiling to a module

```typescript
import { parsePithyFile, compileToModule } from '@pithyjs/compiler';

const sourceCode = `
  <template>
    <button @click="increment()">Count: {{ count() }}</button>
  </template>
  <script lang="ts">
    import { signal } from '@pithyjs/signals';
    const count = signal(0);
    const increment = () => count.set(n => n + 1);
  </script>
`;

const parsed = parsePithyFile(sourceCode);
const moduleCode = compileToModule(parsed, { filename: 'Counter.pithy' });
// Produces an ES module string that exports a PithyJS component function
```

## API Reference

<!-- @codex:auto api="pithy.compiler.parse" format="table" -->
| API | Signature | Stability | Description |
| --- | --- | --- | --- |
| parsePithyFile | `(code: string) => ParsedPithyFile` | stable | - |
<!-- @codex:end -->

<!-- @codex:auto api="pithy.compiler.directive-extractor" format="table" -->
| API | Signature | Stability | Description |
| --- | --- | --- | --- |
| extractDirectivesFromAttrs | `(attrs: Record<string, string>, originalNames?: Record<string, string>, svg?: boolean) => ParsedDirectives` | stable | - |
<!-- @codex:end -->

<!-- @codex:auto api="pithy.compiler.directives" format="table" -->
| API | Signature | Stability | Description |
| --- | --- | --- | --- |
| forEachDirectiveAttr | `(d: ParsedDirectives, cb: (attr: string, value: string) => void) => void` | stable | - |
| forEachDomDirectiveAttr | `(d: ParsedDirectives, cb: (attr: string, value: string) => void) => void` | stable | - |
| DIRECTIVE_ATTR_PREFIXES | `readonly string[]` | stable | - |
| DIRECTIVE_ATTRS | `ReadonlySet<string>` | stable | - |
| isDirectiveAttr | `(name: string) => boolean` | stable | - |
<!-- @codex:end -->

<!-- @codex:auto api="pithy.compiler.structural-utils" format="table" -->
| API | Signature | Stability | Description |
| --- | --- | --- | --- |
| collectIfChain | `(nodes: PithyNode[], startIndex: number) => PithyNode[]` | stable | - |
| isDefaultCase | `(node: PithyNode) => boolean` | stable | - |
| isStructuralNode | `(node: PithyNode) => boolean` | stable | - |
| componentChildDirectives | `(node: PithyNode) => Array<'switch' | 'error'>` | experimental | - |
| componentChildDirectiveMessage | `(tag: string, name: 'switch' | 'error') => string` | experimental | - |
| findLoopConflicts | `(node: PithyNode) => LoopConflict[]` | experimental | - |
| loopConflictMessage | `(tag: string, name: LoopConflict) => string` | experimental | - |
| boundSlotMessage | `(tag: string) => string` | experimental | - |
| sharedSlots | `(children: PithyNode[]) => string[]` | experimental | - |
| sharedSlotMessage | `(tag: string, slot: string) => string` | experimental | - |
| duplicateSlotMessage | `(tag: string, slot: string) => string` | experimental | - |
| undeclaredSlotMessage | `(tag: string, slot: string) => string` | experimental | - |
| collectSlotNames | `(nodes: PithyNode[]) => string[]` | experimental | - |
| svgBindMessage | `(tag: string) => string` | experimental | - |
<!-- @codex:end -->

<!-- @codex:auto api="pithy.compiler.ast-transform" format="table" -->
| API | Signature | Stability | Description |
| --- | --- | --- | --- |
| ParseScope | `{ svg?: boolean; inert?: boolean }` | internal | - |
| parse5ToPithyTree | `(node: Parse5Node, importedIdentifiers?: Set<string>, tagNameCasingMap: Map<number, string>, parentId?: string, attributeNameCasingMap?: Map<string, string>, source?: string, markup?: string, scope?: ParseScope) => PithyNode | null` | stable | - |
<!-- @codex:end -->

<!-- @codex:auto api="pithy.compiler.parse-template" format="table" -->
| API | Signature | Stability | Description |
| --- | --- | --- | --- |
| ParseFragmentFn | `(html: string, options?: { sourceCodeLocationInfo?: boolean }) => { childNodes: unknown[] }` | experimental | - |
| parseTemplate | `(src: string, parseFragment: ParseFragmentFn, options?: ParseTemplateOptions) => { nodes: PithyNode[] }` | experimental | - |
| expandSelfClosingComponents | `(src: string) => { result: string; insertions: Array<{ at: number; len: number }> }` | experimental | - |
<!-- @codex:end -->

<!-- @codex:auto api="pithy.compiler.tag-names" format="table" -->
| API | Signature | Stability | Description |
| --- | --- | --- | --- |
| extractOriginalTagNames | `(template: string) => Map<number, string>` | stable | - |
| extractOriginalAttributeNames | `(template: string) => Map<string, string>` | stable | - |
<!-- @codex:end -->

<!-- @codex:auto api="pithy.compiler.module-compiler" format="table" -->
| API | Signature | Stability | Description |
| --- | --- | --- | --- |
| compileToModule | `(parsed: ParsedPithyFile, options?: { filename?: string; scopeId?: string }) => string` | stable | - |
<!-- @codex:end -->

<!-- @codex:auto api="pithy.compiler.component-validator" format="table" -->
| API | Signature | Stability | Description |
| --- | --- | --- | --- |
| warnOnLowercaseComponentTags | `(template: string, importedIdentifiers: Set<string>) => void` | stable | - |
<!-- @codex:end -->

## Examples

<!-- @codex:auto examples="pithy.compiler.directive-extractor" -->
**should handle @routerOutlet (camelCase)**

```typescript
const attrs = { '@routerOutlet': '' };
const directives = extractDirectivesFromAttrs(attrs);
directives.routerOutlet; // → true
```

**should handle @if directive**

```typescript
const attrs = { '@if': 'condition()' };
const directives = extractDirectivesFromAttrs(attrs);
directives.if; // → 'condition()'
```

**should handle @for directive**

```typescript
const attrs = { '@for': '(item, i) of items' };
const directives = extractDirectivesFromAttrs(attrs);
directives.for; // → defined
directives.for?.itemVar; // → 'item'
directives.for?.indexVar; // → 'i'
directives.for?.collectionExpr; // → 'items'
```

**should handle @defer directive with visible**

```typescript
const attrs = { '@defer': 'visible' };
const directives = extractDirectivesFromAttrs(attrs);
directives.defer; // → 'visible'
```

**should extract @click as event**

```typescript
const attrs = { '@click': 'handleClick()' };
const directives = extractDirectivesFromAttrs(attrs);
directives.events?.click; // → 'handleClick()'
```

**should handle \[attr\] syntax**

```typescript
const attrs = { '[disabled]': '!enabled()' };
const directives = extractDirectivesFromAttrs(attrs);
directives.bound?.disabled; // → '!enabled()'
```

**should handle @ref directive**

```typescript
const attrs = { '@ref': 'inputRef' };
const directives = extractDirectivesFromAttrs(attrs);
directives.ref; // → 'inputRef'
```

**should handle @error directive**

```typescript
const attrs = { '@error': 'errorSignal' };
const directives = extractDirectivesFromAttrs(attrs);
directives.error; // → 'errorSignal'
```
<!-- @codex:end -->

<!-- @codex:auto examples="pithy.compiler.directives" -->
```typescript
import { forEachDirectiveAttr } from '@pithyjs/compiler';

forEachDirectiveAttr(node.directives, (attr, value) => {
  el.setAttribute(attr, value);
});
// Sets: data-on-click="handler()", data-ref="myRef", etc.
```
<!-- @codex:end -->

<!-- @codex:auto examples="pithy.compiler.structural-utils" -->
```typescript
// Given: [div@if, span@else-if, p@else, footer]
collectIfChain(nodes, 0) // → [div@if, span@else-if, p@else]
```

```typescript
isDefaultCase({ type: 'element', attrs: { '@default': '' } }) // → true
isDefaultCase({ type: 'element', attrs: { class: 'box' } })   // → false
```

```typescript
isStructuralNode({ type: 'element', directives: { if: 'show()' } })  // → true
isStructuralNode({ type: 'element', attrs: { '@default': '' } })     // → true
isStructuralNode({ type: 'element', directives: { ref: 'myRef' } })  // → false
isStructuralNode({ type: 'text', textContent: 'hello' })             // → false
```
<!-- @codex:end -->

## Architecture

The compiler processes `.pithy` files through three layers:

```
.pithy source → parsePithyFile() → { template, script, style }
                                          ↓
template string → parse5 → parse5ToPithyTree() → PithyNode AST
                                                      ↓
{ parsed } → compileToModule() → ES module string
```

### Key types

- **`PithyNode`** — Core AST node (element, text, or slot)
- **`ParsedDirectives`** — All recognized directives from element attributes
- **`ParsedPithyFile`** — Result of parsing a `.pithy` file
- **`InterpolationInfo`** — Metadata for `{{ expression }}` interpolations

### Directive mapping

The `forEachDirectiveAttr()` function is the single source of truth for mapping `ParsedDirectives` fields to `data-*` attributes used by the runtime binders.

## Testing

<!-- @codex:auto testing="pithy.compiler.directive-extractor" -->
| Feature | Unit | Integration | E2E | Status |
| --- | --- | --- | --- | --- |
| extractDirectivesFromAttrs | - | - | - | Missing unit, integration |
<!-- @codex:end -->

```bash
cd packages/compiler && pnpm test
```

## License

MIT
