# HTML Transform Vite Plugin

**Module**: `pithy:html-transform`
**Category**: Plugin (Build-time)

## Overview

Vite plugin that transforms the `html` templates (tagged, or a literal `html()` call) in `.ts` modules and in `.pithy` components that `pithyPlugin()` has compiled to TypeScript. Acts as the bridge between Vite's build pipeline and the [Babel HTML Context Plugin](../../../template-transform/src/babelPlugin/README.md).

## Public API

### `htmlTransformPlugin(options?)`

Returns a Vite `PluginOption` with `enforce: "pre"`.

### `HtmlTransformPluginOptions`

| Option            | Type                 | Default                                      | Description                                                            |
| ----------------- | -------------------- | -------------------------------------------- | ---------------------------------------------------------------------- |
| `componentScopes` | `ComponentScopesMap` | `undefined`                                  | Map of component names to variables they inject into children's scope  |
| `aot`             | `boolean`            | `true`, except on the `pithy-ssg` dev server | Enable AOT template compilation                                        |
| `strictAot`       | `boolean`            | `false`                                      | Throw instead of falling back to JIT for a template AOT cannot compile |

## AOT Default Behavior

`configResolved` turns `aot` on in dev and in build. The exception is the dev server `pithy-ssg` marks, which renders with the JIT compiler, so `aot` defaults to `false` there. An explicit `aot: true` or `aot: false` overrides the default everywhere.

## Transform Filtering

The plugin reads a module whose path, before any `?` query, ends in `.ts` or `.pithy`. A `.ts` module with no `html` template is skipped (returns `undefined`). A `.pithy` module is always compiled to JavaScript here, with or without a template.

## How It Works

1. **`configResolved`** — Resolves the `aot` default: on, except on the dev server `pithy-ssg` marks
2. **`transform`** — For matching `.ts` and `.pithy` modules:
   - Drops a Vite query from the module id (e.g., `component.ts?import` → `component.ts`) so that extension filtering and scope ID generation are stable; a `#` stays when the path before the query ends in `.ts` or `.pithy`
   - Passes `aot`, `filename` (normalized path), and `componentScopes` to the Babel plugin
   - Parses TypeScript with either decorator dialect and prints it back as TypeScript. Vite compiles a `.ts` module afterwards; a compiled `.pithy` module is compiled here, with the options Vite gives `.ts` (`oxc` on Vite 8, `esbuild` before)
   - Returns the transformed code with a source map in dev, and in a build that sets `build.sourcemap`; otherwise `map: null`

## Testing

`tests/htmlTransformAot.test.ts` covers, among others:

- Default `aot: true` in dev mode (serve) and in build mode, and `strictAot` pass-through
- Default `aot: false` on the dev server `pithy-ssg` marks, and explicit `aot: true` over the mark
- Explicit `aot: false` override in dev and in build
- Skips files that are neither `.ts` nor `.pithy`
- Skips files without `html\``
- Filename pass-through for scope ID generation
- Vite query suffix handling (`?import`)
- Scope ID consistency across clean and query-suffixed paths
- `.pithy` modules: AOT under `strictAot`, source maps in dev and none in a build without them, and the plugin-order check

## Related Documentation

- **[Babel HTML Context Plugin](../../../template-transform/src/babelPlugin/README.md)** — The Babel plugin that performs the actual transform
- **[AOT Codegen](../../../template-transform/src/aotCodegen/README.md)** — Factory and binding descriptor generation
- **[Progress Tracker](../../../../docs/ssr/aot/progress-tracker.md)** — Full AOT implementation status
