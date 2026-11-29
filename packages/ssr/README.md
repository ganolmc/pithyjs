# @pithyjs/ssr

Server-side rendering and static site generation for PithyJS.

`pithy-ssg` prerenders every static route of a PithyJS app to HTML. The output
works with JavaScript off. With `--hydrate`, the client bundle then runs the app
again and replaces the prerendered DOM with the live tree, so node identity,
focus and anything typed before it starts are not kept.

## Installation

```bash
npm install @pithyjs/ssr happy-dom parse5
npm install -D vite
```

`happy-dom` (20 or later) is the DOM the pages render into, and `parse5` is the
template compiler the export uses. npm 7 and later install both for you as
peer dependencies. Node 20.19+ or 22.12+ is required: happy-dom 20 is an ES
module, and earlier versions cannot `require()` one.

## Static export

An app needs three things: the PithyJS Vite plugins, a `pithy.config.ts` that
names the root component, and a client entry that calls `bootstrap()`.

```ts
// vite.config.ts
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
import { defineConfig } from '@pithyjs/shared';

export default defineConfig({ app: '/src/App' });
```

```ts
// src/main.ts
import { bootstrap } from '@pithyjs/ssr/client';
import { routes } from 'virtual:pithy/routes.gen';
import config from '../pithy.config';
import App from './App';

await bootstrap({ App, routes, config });
```

Then run the export from the app's directory:

```bash
npx pithy-ssg            # static HTML, no JavaScript
npx pithy-ssg --hydrate  # also build the client bundle and hydrate it
```

The pages are written to `out/`. A route that fails to render makes the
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

- [Static export pipeline](https://github.com/PithyJS/pithyjs/blob/master/packages/ssr/src/build/README.md)
- [Server rendering](https://github.com/PithyJS/pithyjs/blob/master/packages/ssr/src/server/README.md)
- [Hydration](https://github.com/PithyJS/pithyjs/blob/master/packages/ssr/src/client/README.md)
- [Head management](https://github.com/PithyJS/pithyjs/blob/master/packages/ssr/src/shared/README.md)

## License

MIT
