# @pithyjs/ssr

Server-side rendering and static site generation for PithyJS.

`pithy-ssg` prerenders every static route of a PithyJS app to HTML. The output
works with JavaScript off. With `--hydrate`, the client bundle then runs the app
again and replaces the prerendered DOM with the live tree, so node identity,
focus and anything typed before it starts are not kept.

## Installation

```bash
npm install @pithyjs/ssr @pithyjs/core happy-dom parse5
npm install -D vite@6 @pithyjs/vite-plugin
```

`happy-dom` (20 or later) is the DOM the pages render into, and `parse5` is the
template compiler the export uses. npm 7 and later install both for you as
peer dependencies. Node 20.19+ or 22.12+ is required: happy-dom 20 is an ES
module, and earlier versions cannot `require()` one.

## Static export

An app needs the PithyJS Vite plugins, a `pithy.config.ts` that names the root
component, the root component with a router outlet, at least one route, an
`index.html` and a client entry that calls `bootstrap()`. These are the
smallest set of files that exports.

```ts
// vite.config.mts: .mts, since the plugins are ES modules
import { defineConfig } from 'vite';
import {
  pithyPlugin,
  htmlTransformPlugin,
  pithyRouter,
} from '@pithyjs/vite-plugin';

export default defineConfig({
  plugins: [
    pithyPlugin(),
    htmlTransformPlugin(),
    pithyRouter({ routesDir: 'src/routes' }),
  ],
});
```

```ts
// pithy.config.ts
import { defineConfig } from '@pithyjs/ssr/client';

export default defineConfig({ app: '/src/App' });
```

```ts
// src/App.ts
import { html } from '@pithyjs/core';

export default function App() {
  return html`<main><div @routerOutlet></div></main>`;
}
```

```ts
// src/routes/page.ts: the route for /
import { html } from '@pithyjs/core';

export default function Page() {
  return html`<h1>Home</h1>`;
}
```

```html
<!-- index.html -->
<div id="app"></div>
<script type="module" src="/src/main.ts"></script>
```

```ts
// src/main.ts
import { bootstrap } from '@pithyjs/ssr/client';
import { routes } from 'virtual:pithy/routes.gen';
import config from '../pithy.config';
import App from './App';

// Not a top-level await: Vite's default browser target rejects one.
bootstrap({ App, routes, config }).catch(console.error);
```

Then run the export from the app's directory, through package scripts so npm
runs the installed command:

```bash
npm pkg set scripts.export="pithy-ssg" "scripts.export:hydrate=pithy-ssg --hydrate"
```

Then run one of the two modes. Static HTML, no JavaScript:

```bash
npm run export
```

Or the same HTML plus the client bundle, which hydrates it:

```bash
npm run export:hydrate
```

Both write the pages to `out/`, so the second replaces the first. A route that fails to render makes the
command exit non-zero; `--allow-partial` keeps the pages that did render and
exits 0.

## Entry points

| Import | For |
| --- | --- |
| `@pithyjs/ssr` | `head()` for titles and meta tags, plus the shared types |
| `@pithyjs/ssr/client` | `bootstrap()`, `hydrate()`, `defineConfig()` |
| `@pithyjs/ssr/server` | `renderToString()` and `htmlShell()`, for your own server |
| `@pithyjs/ssr/build` | `collectStaticPaths()` and `collectCss()`, for your own build |
| `@pithyjs/ssr/browser` | Helpers that are safe to bundle for the browser |

```ts
import { head } from '@pithyjs/ssr';

head({
  title: 'Pricing',
  meta: [{ name: 'description', content: 'Plans and prices' }],
});
```

## More detail

- [Static export pipeline](https://github.com/ganolmc/pithyjs/blob/main/packages/ssr/src/build/README.md)
- [Server rendering](https://github.com/ganolmc/pithyjs/blob/main/packages/ssr/src/server/README.md)
- [Hydration](https://github.com/ganolmc/pithyjs/blob/main/packages/ssr/src/client/README.md)
- [Head management](https://github.com/ganolmc/pithyjs/blob/main/packages/ssr/src/shared/README.md)

## License

MIT
