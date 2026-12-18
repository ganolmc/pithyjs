# PithyJS

> **Read-only mirror.** This repository holds the source of the PithyJS packages published to npm. Development happens in a private repository, and each release is copied here as one commit. Issues are welcome here; pull requests are closed automatically, because nothing merged here would reach the next release.

PithyJS is a web framework built on fine-grained signals: components never re-render, and a signal write updates only the DOM nodes bound to it. It is in beta; install with the `beta` tag.

```bash
npm install @pithyjs/core@beta
```

## Packages

| Package                                                      | What it is                                                                |
| ------------------------------------------------------------ | ------------------------------------------------------------------------- |
| [`@pithyjs/core`](packages/core)                             | The runtime: templates, directives, components, lazy loading              |
| [`@pithyjs/signals`](packages/signals)                       | The reactive core: `signal`, `computed`, `effect`, `batch`                |
| [`@pithyjs/router`](packages/router)                         | File-based client router with loaders, guards and view transitions        |
| [`@pithyjs/compiler`](packages/compiler)                     | Compiles `.pithy` single-file components                                  |
| [`@pithyjs/vite-plugin`](packages/vitePlugins)               | Vite integration: `.pithy` files, route manifests, icon sprites           |
| [`@pithyjs/template-transform`](packages/template-transform) | Compiles `html` templates; used by the Vite plugin and package builds     |
| [`@pithyjs/design-system`](packages/design-system)           | Tokens and theming in OKLCH, light and dark                               |
| [`@pithyjs/ui-kit`](packages/ui-kit)                         | Components built only from design tokens, each with a PIDL spec           |
| [`@pithyjs/pidl-catalog`](packages/pidl-catalog)             | The components' PIDL specs: props, defaults, slots and a11y notes as JSON |
| [`@pithyjs/ssr`](packages/ssr)                               | Server rendering and static export                                        |
| [`@pithyjs/store`](packages/store)                           | Reactive state with undo/redo and pluggable persistence                   |
| [`@pithyjs/shared`](packages/shared)                         | Utilities the other packages share                                        |
| [`@pithyjs/codex`](packages/codex)                           | Reads the API annotations the docs and the MCP server are built from      |
| [`@pithyjs/mcp`](packages/mcp)                               | An MCP server for coding agents, and the PithyJS agent skills             |

`packages/template-parse` and `packages/skills-pack` are not published. They are here because the compiler and the MCP server are built from them: the compiler ships its own copy of `template-parse`, and the MCP package ships the skills.

## Using PithyJS with a coding agent

See [`CLAUDE.md`](CLAUDE.md): it is written for an agent working in a PithyJS project.

## Building from this repository

Node 20 or later and pnpm 10:

```bash
pnpm install
pnpm build
```

The tests are not run here: some read files that exist only in the private repository.

## License

MIT, see [`LICENSE`](LICENSE).
