# PithyJS Router Vite Plugin

Vite plugin for file-based routing with automatic route generation, TypeScript support, and HMR integration.

## Features

- **File-Based Route Discovery** - Automatic scanning of route files
- **Route Manifest Generation** - Generates typed route manifest with dynamic imports
- **TypeScript Support** - Full type generation for routes
- **Hot Module Replacement** - Live route updates during development
- **Route Validation** - Compile-time validation of route structure
- **CLI Output** - Visual route tree in console (debug mode)

## Installation

```bash
pnpm add -D @pithyjs/vite-plugin-router
```

## Usage

### Basic Setup

```typescript
// vite.config.ts
import { defineConfig } from 'vite';
import { pithyRouter } from '@pithyjs/vite-plugin-router';

export default defineConfig({
  plugins: [
    pithyRouter({
      routesDir: 'src/routes',  // Routes directory
      extensions: ['ts', 'js'],  // File extensions
      typescript: true,          // Enable TypeScript
      debug: false              // Debug logging
    })
  ]
});
```

### Import Routes

```typescript
// src/main.ts
import { createRouter } from '@pithyjs/router';
import { routes } from 'virtual:pithy/routes.gen';

const router = createRouter(routes);
```

## Route File Conventions

The plugin scans for these special files:

| File Pattern      | Purpose           | Export            | Example                                                       |
| ----------------- | ----------------- | ----------------- | ------------------------------------------------------------- |
| `page.{ts,js}`    | Page component    | `default`         | `export default function HomePage() { ... }`                  |
| `layout.{ts,js}`  | Layout wrapper    | `default`         | `export default function Layout() { ... }`                    |
| `error.{ts,js}`   | Error boundary    | `default`         | `export default function ErrorPage({ error, retry }) { ... }` |
| `loading.{ts,js}` | Loading component | `default`         | `export default function Loading() { ... }`                   |
| `loader.ts`       | Data loader       | `loader`          | `export const loader = async ({ params }) => { ... }`         |
| `config.ts`       | Route config      | `guards`, `cache` | `export const guards = [authGuard];`                          |

## Route Patterns

### Static Routes

```
src/routes/
├── page.ts                      # /
├── about/
│   └── page.ts                  # /about
└── products/
    └── page.ts                  # /products
```

### Dynamic Routes

```
src/routes/
└── products/
    └── [id]/
        └── page.ts              # /products/:id
```

### Nested Layouts

```
src/routes/
├── layout.ts                    # Root layout: wraps every route
├── page.ts                      # /
├── dashboard/
│   ├── layout.ts                # Dashboard layout
│   ├── page.ts                  # /dashboard (root + dashboard layouts)
│   └── profile/
│       └── page.ts              # /dashboard/profile (root + dashboard layouts)
└── (app)/
    ├── layout.ts                # Layout-only group: wraps /settings, adds no URL
    └── settings/
        └── page.ts              # /settings (root + (app) layouts)
```

A `layout.ts` wraps every route at or below its directory, its own page
included. The layout's default export is a component factory whose element
contains a `@routerOutlet` element; the child route renders there. Each route
is nested under the nearest ancestor directory that has a layout, so the
manifest's `children` carry the layout hierarchy. A directory with a layout
but no page is a layout-only node: it wraps its descendants but is never a
navigation target (a layout that wraps no page is dropped).

Guards (`config.ts`) and loaders (`loader.ts`) run for the matched page route
only, never for the layouts above it. Beside a layout with no page they never
run, and the plugin warns about them in dev and build; put them next to the
page they protect or feed.

At runtime, layouts persist: navigating between routes that share a layout
keeps that layout mounted (same element, `destroy` not called) and swaps only
what is below it. Leaving the layout's subtree destroys it; a param change
rebuilds from the first layout whose own pattern declares that param.

### Optional Parameters

```
src/routes/
└── users/
    └── [id?]/
        └── page.ts              # /users or /users/:id
```

### Catch-All Routes

```
src/routes/
└── docs/
    └── [...path]/
        └── page.ts              # /docs/* (matches all paths)
```

### Route Groups (Non-URL)

```
src/routes/
└── (marketing)/                  # Group doesn't affect URL
    ├── about/
    │   └── page.ts              # /about (not /(marketing)/about)
    └── contact/
        └── page.ts              # /contact
```

## Generated Manifest

The plugin generates a typed route manifest:

```typescript
// virtual:pithy/routes.gen
import type { RouteNode } from '@pithyjs/router';

export const routes: RouteNode[] = [
  {
    id: 'root',
    pattern: '/',
    imports: {
      layout: () => import('./src/routes/layout.ts'),
      page: () => import('./src/routes/page.ts')
    },
    children: [
      {
        id: 'products',
        pattern: '/products',
        imports: {
          layout: () => import('./src/routes/products/layout.ts'),
          page: () => import('./src/routes/products/page.ts'),
          loader: () => import('./src/routes/products/loader.ts')
        },
        // nested here because products/ has a layout.ts
        children: [
          {
            id: 'products.:id',
            pattern: '/products/:id',
            imports: {
              page: () => import('./src/routes/products/[id]/page.ts'),
              loader: () => import('./src/routes/products/[id]/loader.ts'),
              error: () => import('./src/routes/products/[id]/error.ts')
            }
          }
        ]
      }
    ]
  }
];

export type RouteManifest = typeof routes;
```

## Plugin Architecture

### Module Overview

| Module                     | Purpose                                        |
| -------------------------- | ---------------------------------------------- |
| [plugin.ts](plugin.ts)     | Main Vite plugin implementation                |
| [scanner.ts](scanner.ts)   | File system scanning and route discovery       |
| [manifest.ts](manifest.ts) | Route manifest generation with dynamic imports |

### Processing Flow

```
┌─────────────────────────────────────────┐
│ Vite Build Start                         │
└─────────────────────────────────────────┘
              ↓
┌─────────────────────────────────────────┐
│ Scanner: Scan Routes Directory           │
│ • Use fast-glob to find route files      │
│ • Parse file paths into RouteFile[]      │
└─────────────────────────────────────────┘
              ↓
┌─────────────────────────────────────────┐
│ Scanner: Build Route Tree                │
│ • Group files by directory               │
│ • Build hierarchical RouteNode tree      │
│ • Extract dynamic parameters             │
└─────────────────────────────────────────┘
              ↓
┌─────────────────────────────────────────┐
│ Validator: Validate Routes               │
│ • Check for duplicate routes             │
│ • Validate route patterns                │
│ • Check for missing page components      │
└─────────────────────────────────────────┘
              ↓
┌─────────────────────────────────────────┐
│ Manifest: Generate Code                  │
│ • Create dynamic imports                 │
│ • Generate TypeScript types              │
│ • Cache manifest                         │
└─────────────────────────────────────────┘
              ↓
┌─────────────────────────────────────────┐
│ Vite: Serve Virtual Module               │
│ • Resolve 'virtual:pithy/routes.gen'   │
│ • Return generated manifest              │
└─────────────────────────────────────────┘
```

### HMR Integration

```
File Change in src/routes/
        ↓
Vite Watcher Detects Change
        ↓
Plugin Regenerates Manifest
        ↓
Invalidate Virtual Module
        ↓
Router Receives HMR Update
        ↓
Re-render Current Route
```

## Configuration Options

```typescript
interface PithyRouterPluginOptions {
  /**
   * Routes directory relative to project root
   * @default 'src/routes'
   */
  routesDir?: string;

  /**
   * File extensions to scan (without leading dot)
   * @default ['ts', 'js']
   */
  extensions?: string[];

  /**
   * Enable TypeScript support
   * @default true
   */
  typescript?: boolean;

  /**
   * Enable debug logging (route tree visualization)
   * @default false
   */
  debug?: boolean;
}
```

## Route Validation

The plugin validates routes at build time:

**Validation Rules:**

1. **No Duplicate Patterns** - Each route pattern must be unique
2. **Page Component Required** - Every route must have a `page.ts` file (a layout-only directory is exempt while it wraps a route)
3. **Valid Dynamic Segments** - Parameter names must be valid identifiers
4. **No Conflicting Patterns** - Static and dynamic segments can't conflict
5. **Valid File Structure** - Route files must be in correct directories

**Example Validation Errors:**

```
❌ Duplicate route pattern: /products
   Found in: products/page.ts, products/index/page.ts

❌ Invalid parameter name: /users/[user-id]/page.ts
   Parameter names must be valid identifiers (use userId or user_id)
```

## Debug Mode

Enable debug mode to see the route tree:

```typescript
pithyRouter({ debug: true })
```

**Console Output:**

```
[pithy-router] Found 12 route files
[pithy-router] Generated route tree:
/
├── layout.ts
├── page.ts
├── /about
│   └── page.ts
└── /products
    ├── page.ts
    ├── loader.ts
    └── /[id]
        ├── page.ts
        ├── loader.ts
        └── error.ts
```

## Performance

- **Fast Scanning** - Uses `fast-glob` for efficient file discovery
- **Incremental Updates** - Only regenerates on route file changes
- **Cached Manifest** - Manifest cached between builds
- **Lazy Imports** - Dynamic imports for code splitting

## TypeScript Support

### Generated Types

The plugin generates full TypeScript types:

```typescript
// Inferred route parameters
type ProductParams = { id: string };
type DocsParams = { path: string[] };

// Type-safe navigation
router.navigate<ProductParams>('/products/:id', { params: { id: '123' } });
```

### Custom Types

Extend generated types:

```typescript
// route-types.d.ts
import type { RouteManifest } from 'virtual:pithy/routes.gen';

declare module '@pithyjs/router' {
  interface RouterState {
    manifest: RouteManifest;
  }
}
```

## Common Patterns

### Authenticated Routes

```
src/routes/
├── (public)/
│   ├── login/
│   │   └── page.ts
│   └── signup/
│       └── page.ts
└── (protected)/
    ├── config.ts               # guards = [authGuard]
    ├── dashboard/
    │   └── page.ts
    └── profile/
        └── page.ts
```

### Multi-Language Routes

```
src/routes/
├── [lang]/
│   ├── layout.ts              # Language wrapper
│   ├── page.ts                # Home in language
│   └── products/
│       └── page.ts            # /en/products, /es/products
```

### API Routes (Not Supported)

Note: This plugin is for **client-side routing only**. For API routes, use a server framework.

## Troubleshooting

### Routes Not Found

1. Check `routesDir` path is correct
2. Verify file naming follows conventions (`page.ts`, not `page.ts`)
3. Enable `debug: true` to see scanned files
4. Check file extensions match `extensions` option

### HMR Not Working

1. Ensure Vite dev server is running
2. Check browser console for errors
3. Verify virtual module is invalidated (`virtual:pithy/routes.gen`)
4. Try restarting Vite dev server

### TypeScript Errors

1. Ensure `typescript: true` in plugin options
2. Add virtual module type declaration:
   ```typescript
   // vite-env.d.ts
   declare module 'virtual:pithy/routes.gen' {
     export const routes: import('@pithyjs/router').RouteNode[];
   }
   ```

### Build Failures

1. Check validation errors in console
2. Fix route structure issues
3. Ensure all required files exist
4. Verify no circular dependencies

## See Also

- [Router Package](../../../router/README.md) - Main router documentation
- [Router Core](../../../router/src/router/core/README.md) - Router engine
- [Example App](../../../router/tests/demo-app/README.md) - Complete example
