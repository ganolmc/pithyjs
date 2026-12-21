# Babel HTML Context Injection Plugin

**Module**: `pithy:html-context-inject`
**Category**: Plugin (Build-time)

## Overview

Babel plugin that transforms `html\`...\`` tagged template expressions in `.ts` files. Operates in two modes:

- **Non-AOT (default):** Rewrites `html\`template\`` into `html(templateStr, contextObject)` — the runtime parses and binds at load time. This is the default when using the Babel plugin standalone (`aot` defaults to `false`), and when invoked via `htmlTransformPlugin` in Vite dev mode.
- **AOT:** Pre-compiles the template into a factory function that creates DOM directly via `createElement` calls, eliminating runtime HTML parsing. Enabled by passing `aot: true`, or automatically when invoked via `htmlTransformPlugin` in Vite build mode.

## How It Works

### Non-AOT Path

```typescript
// Input
const el = html`<button @click="inc()">{{ count() }}</button>`;

// Output (quasi is the original tagged template literal, not a string)
const el = html(`<button @click="inc()">{{ count() }}</button>`, {
  inc, count, __importedIdentifiers: new Set([])
});
```

### AOT Path

```typescript
// Input
const el = html`<button @click="inc()">{{ count() }}</button>`;

// Output (hoisted to module top, bindings array then factory)
import { __applyBindings } from "@pithyjs/core/runtime/applyBindings";

const __b_a7f3e2c1 = [
  { t: 'event', pid: '0', event: 'click', expr: '__ctx.inc()' },
  { t: 'interp', pid: '0', expr: '`${__ctx.count()}`', childIdx: 0 }
];

function __f_a7f3e2c1(__ctx) {
  const f = document.createDocumentFragment();
  const e0 = document.createElement('button');
  e0.setAttribute('data-pid', '0');
  e0.appendChild(document.createTextNode(''));
  f.appendChild(e0);
  return __applyBindings(f, __b_a7f3e2c1, __ctx);
}

const el = __f_a7f3e2c1({ inc, count, __importedIdentifiers: new Set([]) });
```

## Public API

### `pithyBabelPlugin(options?)`

Returns a Babel `PluginObj` that intercepts `html\`...\`` tagged templates.

### `PithyBabelPluginOptions`

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `componentScopes` | `ComponentScopesMap` | `undefined` | Map of component names to variables they inject into children's scope. In an AOT build the same map selects the components whose children are compiled as a factory the component calls itself (`<For>`, `<ErrorBoundary>`); a build that omits it makes those components throw |
| `aot` | `boolean` | `false` | Enable AOT template compilation |
| `filename` | `string` | `undefined` | File path for deterministic scope ID generation (typically the Vite module id) |
| `onFinding` | `(finding: TemplateFinding) => void` | `console.warn` of its `message` | Receives each component-attribute finding instead of printing it. Internal: the plugin is not exported, and `validateTemplate` is the public way to get findings |

### `validateTemplate(code, options?)`

The plugin's component-attribute checks for one module, without building it. Exported from `@pithyjs/vite-plugin`; async. It runs the steps the plugin chain runs: a `.pithy` file is compiled to TypeScript by the same helper `pithyPlugin` uses (`compilePithyToTs`), this plugin's own pass checks it with a collecting `onFinding`, and then it is compiled to JavaScript, so a script or tsconfig error throws as the build's would. So it reports exactly what the dev server and the build print, with the same `message`, `line` and `column` (for a `.pithy` file, those refer to the compiled module).

- Like the chain, it checks `.ts` and `.pithy` files only, and skips a module with no `html` template (the shared `detectTemplates` test; a module only a configured Babel plugin could parse is skipped too), returning `[]` for both; a Vite query (`?import`) in `filename` is ignored.
- Pass the app's `componentScopes` (ui-kit's map) for an app's findings. Without it, `<For>`'s loop names read as unbound.
- Without a `filename`, the module is read as `.ts` and findings have `file: null` and no location in `message`.
- A module the transform reads that does not parse throws the parser's error, as the build would.

Each `TemplateFinding` has a `kind`:

- `unparsed`: the value does not parse, so the attribute is dropped;
- `unbound`: the value reads names the module does not bind.

It also carries `tag`, `attr`, `value`, the `unbound` names, the parser's `error`, a `fix` (the attribute quoted as a string, when that is the likely intent), its `file`/`line`/`column`, and the `message` the plugin would print.

```ts
await validateTemplate(
  "import { Text } from '@pithyjs/ui-kit';\nconst x = html`<Text as=\"strong\" />`;",
  { filename: 'src/page.ts' }
);
// → [{ kind: 'unbound', attr: 'as', unbound: ['strong'], fix: `as="'strong'"`, line: 2, … }]
```

## Internal Architecture

### Visitor Pipeline

1. **`Program.enter`** — Scans all import declarations, collecting imported identifiers
2. **`TaggedTemplateExpression`** — For each `html\`...\``:
   - Parses HTML with parse5 into PithyNode trees
   - Extracts used identifiers and component references
   - Builds context object (shared between AOT and non-AOT paths)
   - AOT path: calls `generateDomFactory()`, accumulates factory code, replaces call site
   - Non-AOT path: rewrites as `html(templateStr, contextObject)`
3. **`Program.exit`** — Injects accumulated factory code after imports, adds `__applyBindings` import

### Hash Generation

- Template content hashed with SHA-256, truncated to 8 hex chars
- Per-file counter suffix (`_1`, `_2`) disambiguates identical templates
- Factory names follow `__f_{hash}` convention

### Scope ID Generation

- `"pithy-" + base64url(filepath).slice(0, 6)` — base64url-safe encoding (only `[A-Za-z0-9_-]`, required for attribute name interpolation)
- Inspired by the pattern in `pithyPlugin` for `.pithy` files, but uses a base64url-safe variant (replacing `+`/`/` with `-`/`_` and omitting `=` padding) for attribute-name safety
- Falls back to Babel's own filename, then to a hash-based ID when no filename is available

### Safety Guards

- **`${expr}` templates:** Fall back to non-AOT path with `[pithy:aot:jit-fallback]` warning (PithyJS uses `{{ }}`, not `${}`)
- **Codegen failure:** Fall back to non-AOT path with `console.warn`
- **Factory parse failure:** Throws — the build tool will surface the error (prevents silently emitting broken modules with unresolved `__f_*` references)

### JIT Fallback Warning (Phase 6)

When AOT mode is enabled but a template cannot be compiled at build time (e.g., uses `${expr}` interpolation), the plugin emits a `[pithy:aot:jit-fallback]` console warning at build time. This alerts developers that the template will require the runtime parser (parse5), which means `loadJITCompiler()` must be called at app startup and parse5 won't be tree-shaken from the bundle.

The warning message includes the file path to help locate and convert the template to AOT-compatible `{{ }}` syntax.

## Module Structure

| File | Responsibility |
|------|---------------|
| `babelPlugin.ts` | Main plugin: visitor pipeline, AOT codegen path, factory injection |
| `extractUsedIdentifiers.ts` | Walks PithyNode tree to find referenced identifiers |

### A note on property names

`extractUsedIdentifiers` must not collect the property half of a member access:
`items.length` references `items`, not `length`. Both node types count —
`MemberExpression` **and** `OptionalMemberExpression` — because `a?.b` parses as
the latter, and missing it made every optional access leak its property name
into scope (BUG-020, fixed in [#289](https://github.com/PithyJS/pithyjs/pull/289)).

That leak was invisible in a browser and is worth knowing when auditing older
templates: a leaked name resolves against `window`, so an expression like
`items?.length` silently read `window.length` — the frame count, `0` — rather
than throwing. Any template written before that fix which used optional chaining
on a property whose name collides with a `window` member (`length`, `name`,
`top`, `status`, `origin`, `closed`, `parent`, …) was reading the wrong value at
runtime, not only under static generation, and would have looked like a data
bug rather than a compiler one.

Computed keys are the exception and are collected on purpose: `a?.[k]` really
does read `k` from scope.

### Expressions are parsed with the grammar that runs them

`compileExpression()` hands the expression string to `new Function`, which uses
plain JavaScript. Extraction therefore parses as **JavaScript first**, and only
falls back to the TypeScript grammar for strings JavaScript cannot parse at all.

The order matters because the two grammars disagree about real code.
`foo<Bar>(x)` is a call with type arguments to TypeScript, but to JavaScript it
is `foo < Bar > (x)` — three comparisons in which `Bar` is a genuine value.
Parsing TS-first classified `Bar` as a type and dropped it, so a valid template
resolved an unrelated global or threw.

### Type positions

The property guard also skips TypeScript type positions — `x as Foo`,
`a satisfies Baz` — reached only through the fallback, and it does **not** make
them work. **TypeScript syntax in a template expression is unsupported:** the
expression string reaches `new Function` verbatim, so `(value as Item).done` is
a `SyntaxError` there whatever the extractor does.

What the guard changes is how far the damage reaches. A collected name is
emitted as a shorthand property in the context object (`{ Item }`), and a type
is erased at emit — so collecting one takes the *whole module* down with
`ReferenceError: Item is not defined`, losing every component in it rather than
one expression. A type name that collides with a global is worse: `{ Event }`
loads and binds the DOM constructor. So the guard downgrades "module dies" to
"one expression falls back".

`foo<Bar>(x)` is deliberately **not** in that set: JavaScript parses it, so it
executes, so `Bar` is collected like any other value.

## Testing

28 tests in `tests/babelPluginAot.test.ts` covering:
- AOT config on/off
- Factory generation and call site replacement
- Binding descriptors (events, interpolations, components)
- Context object passing
- `__applyBindings` import injection and deduplication
- Multiple templates per file (unique and identical hashes)
- Hash determinism
- Scope ID generation from filename
- `${expr}` fallback with warning
- Empty and whitespace-only templates
- Structural directives (@if/@else, @for, @switch/@case)
- Factory code placement (after imports, before call sites)
- data-pid attributes
- Codegen failure fallback to runtime with warning

## Related Documentation

- **[AOT Codegen](../aotCodegen/README.md)** — Factory and binding descriptor generation (Phases 1-3)
- **[HTML Transform Plugin](../../../vitePlugins/src/htmlTransform/README.md)** — Vite plugin that calls this Babel plugin
- **[Runtime applyBindings](../../../core/src/runtime/README.md)** — Runtime binder that consumes AOT output
- **[Progress Tracker](../../../../docs/ssr/aot/progress-tracker.md)** — Full AOT implementation status
