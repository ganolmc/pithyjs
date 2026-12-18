# @pithyjs/template-transform

Compiles the `html` templates in a TypeScript module: `` html`…` `` tagged templates and literal `html(template, context)` calls. With AOT on, each template becomes a DOM factory, so the runtime compiler (parse5) is not needed for it. With AOT off, a tagged template only gets its context injected, for the runtime compiler.

`@pithyjs/vite-plugin`'s `htmlTransformPlugin` runs this on every `.ts` and compiled `.pithy` module. Package builds use it to ship compiled templates. It has no dependency on Vite or on `@pithyjs/router`.

## Installation

<!-- @codex:auto install="@pithyjs/template-transform" -->
```bash
npm install @pithyjs/template-transform
```

```bash
pnpm add @pithyjs/template-transform
```

```bash
yarn add @pithyjs/template-transform
```
<!-- @codex:end -->

## API

```ts
import {
  transformTemplates,
  compileTemplatesStrict,
} from '@pithyjs/template-transform';

// The Vite plugin's pass: options and defaults as htmlTransformPlugin passes them.
const out = transformTemplates(code, '/src/Card.ts', {
  aot: true,
  strictAot: false,
  componentScopes,
});

// A package build: always AOT, throws on any template that needs the runtime
// compiler, guards DEV-only code with `import.meta.env?.DEV` so the output also
// runs in native Node, and ignores a file-relative .babelrc or .babelignore.
const built = compileTemplatesStrict(code, '/src/Card.ts', { componentScopes });
```

Both return `{ code, map }`, or `null` when the module has no template. The output is still TypeScript.

| Option | Default | |
| --- | --- | --- |
| `aot` | `false` | Compile templates ahead of time. |
| `strictAot` | `false` | Throw on a template that falls back to the runtime compiler. |
| `componentScopes` | none | Names a component injects into its children (ui-kit's `componentScopes` for `For` and `ErrorBoundary`). |
| `sourceMaps` | `true` | Emit a source map. |
| `nodeSafeDevGuard` | `false` | Guard DEV-only code with `import.meta.env?.DEV`. Leave off for modules Vite builds: once esbuild lowers `?.` for an older target, Vite can no longer replace the guard. |

Internals: [Babel plugin](src/babelPlugin/README.md), [AOT codegen](src/aotCodegen/README.md).
