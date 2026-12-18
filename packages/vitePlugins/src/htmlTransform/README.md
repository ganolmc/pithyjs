# HTML Transform Vite Plugin

**Module**: `pithy:html-transform`
**Category**: Plugin (Build-time)

## Overview

Vite plugin that transforms `.ts` files containing `html\`...\`` tagged templates. Acts as the bridge between Vite's build pipeline and the [Babel HTML Context Plugin](../../../template-transform/src/babelPlugin/README.md).

## Public API

### `htmlTransformPlugin(options?)`

Returns a Vite `PluginOption` with `enforce: "pre"`.

### `HtmlTransformPluginOptions`

| Option            | Type                 | Default                         | Description                                                           |
| ----------------- | -------------------- | ------------------------------- | --------------------------------------------------------------------- |
| `componentScopes` | `ComponentScopesMap` | `undefined`                     | Map of component names to variables they inject into children's scope |
| `aot`             | `boolean`            | `true` in build, `false` in dev | Enable AOT template compilation                                       |

## AOT Default Behavior

The `aot` option defaults based on Vite's command mode via the `configResolved` hook:

| Mode                 | `config.command` | Default `aot` | Rationale                                          |
| -------------------- | ---------------- | ------------- | -------------------------------------------------- |
| Dev (`pnpm dev`)     | `"serve"`        | `false`       | Fast HMR — no AOT overhead during development      |
| Build (`pnpm build`) | `"build"`        | `true`        | Optimized output — eliminates runtime HTML parsing |

Explicit `aot: true` or `aot: false` overrides the default in either mode.

## Transform Filtering

The plugin only processes files that match both conditions:

1. File path ends with `.ts`
2. File content contains `html\``

All other files are skipped (returns `undefined`).

## How It Works

1. **`configResolved`** — Resolves the `aot` default: on, except on the dev server `pithy-ssg` marks
2. **`transform`** — For matching `.ts` files:
   - Strips Vite query/hash suffixes from the module id (e.g., `component.ts?import` → `component.ts`) so that extension filtering and scope ID generation are stable regardless of Vite's internal suffixes
   - Passes `aot`, `filename` (normalized path), and `componentScopes` to the Babel plugin
   - Parses TypeScript with either decorator dialect and prints it back as TypeScript; Vite's esbuild pass compiles it afterwards, so the plugin needs `esbuild` enabled (it is by default)
   - Returns transformed code (source maps deferred — `map: null`)

## Testing

`tests/htmlTransformAot.test.ts` covers, among others:

- Default `aot: true` in dev mode (serve) and in build mode
- Default `aot: false` on the dev server `pithy-ssg` marks, and explicit `aot: true` over the mark
- Explicit `aot: false` override in dev and in build
- Skips non-`.ts` files
- Skips files without `html\``
- Filename pass-through for scope ID generation
- Vite query suffix handling (`?import`)
- Scope ID consistency across clean and query-suffixed paths

## Related Documentation

- **[Babel HTML Context Plugin](../../../template-transform/src/babelPlugin/README.md)** — The Babel plugin that performs the actual transform
- **[AOT Codegen](../../../template-transform/src/aotCodegen/README.md)** — Factory and binding descriptor generation
- **[Progress Tracker](../../../../docs/ssr/aot/progress-tracker.md)** — Full AOT implementation status
