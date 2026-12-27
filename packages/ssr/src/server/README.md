# SSR Server Runtime

The server runtime provides **Server-Side Rendering (SSR)** capabilities for PithyJS applications. It handles request isolation, context management, and HTML generation on the server.

## Overview

The server module consists of:

1. **[context.ts](context.ts)** - Request-scoped context using AsyncLocalStorage
2. **[environment.ts](environment.ts)** - DOM environment using happy-dom
3. **[router-adapter.ts](router-adapter.ts)** - History adapter for server-side routing
4. **[loaders.ts](loaders.ts)** - SSR loader execution and cache hints
5. **[serialization.ts](serialization.ts)** - Loader data serialization for hydration
6. **[render.ts](render.ts)** - Core renderToString function
7. **[render-route.ts](render-route.ts)** - High-level route rendering pipeline (`renderRoute()`)
8. **[html-shell.ts](html-shell.ts)** - Complete HTML document generation
9. **[../build/ssg.ts](../build/ssg.ts)** - Static Site Generation pipeline
10. **[worker-pool.ts](worker-pool.ts)** - Worker thread pool for concurrent SSR
11. **[app.ts](app.ts)** - PithyApp class (Request → Response boundary)
12. **[index.ts](index.ts)** - Public exports

## Architecture

### Request Isolation with AsyncLocalStorage

SSR must handle multiple concurrent requests without data leaking between them. We use Node.js `AsyncLocalStorage` to create isolated "boxes" for each request:

```
┌─────────────────────────────────────────────────────────────┐
│                        SERVER                                │
│                                                              │
│   Request A ──────────────────────────────────────────────►  │
│   ┌──────────────────────────────────────────────────────┐  │
│   │ 📦 Context A: { url: '/dashboard', user: 'Alice' }   │  │
│   │    └─ All code for Request A sees this context       │  │
│   └──────────────────────────────────────────────────────┘  │
│                                                              │
│   Request B ──────────────────────────────────────────────►  │
│   ┌──────────────────────────────────────────────────────┐  │
│   │ 📦 Context B: { url: '/profile', user: 'Bob' }       │  │
│   │    └─ All code for Request B sees this context       │  │
│   └──────────────────────────────────────────────────────┘  │
│                                                              │
│   Contexts are ISOLATED - no data leaks between requests!   │
└─────────────────────────────────────────────────────────────┘
```

### SSR Request Flow

**Recommended:** Use `renderRoute()` — it orchestrates all steps automatically. See [Route Rendering Pipeline](#route-rendering-pipeline) for details.

**Manual orchestration:** Use the lower-level APIs directly when you need full control:

```
1. REQUEST ARRIVES
   ↓
   Server receives: GET /dashboard?tab=stats

2. CREATE CONTEXT
   ↓
   createSSRContext({ url: '/dashboard', query: { tab: 'stats' } })

3. SETUP ENVIRONMENT
   ↓
   setupEnvironment() - Create fake DOM (window, document)

4. CREATE ROUTER ADAPTER
   ↓
   new SSRHistoryAdapter('/dashboard?tab=stats')
   Router now knows "we're at /dashboard"

5. RUN WITH CONTEXT
   ↓
   runWithSSRContext(context, async () => {

     6. EXECUTE LOADERS ✅
        ↓
        executeSSRLoaders() runs route loaders
        Data serialized via serializeLoaderData()
        Stored in context via setLoaderData()

     7. CHECK FOR REDIRECTS
        ↓
        If guard called adapter.push('/login')
        → Set redirect, skip rendering

     8. RENDER COMPONENTS ✅
        ↓
        renderToString() invokes App component
        Components call head(), getSSRContext(), etc.

     9. GENERATE HTML ✅
        ↓
        Component output serialized to HTML string
        Head state and loader data collected
   })

10. SEND RESPONSE
    ↓
    If adapter.hasRedirect() → HTTP 302 redirect
    Otherwise → Return HTML with status code
```

## Key Components

### SSRContext

The context object holds all request-specific data:

```typescript
interface SSRContext {
  url: string;                        // URL being rendered
  params: Record<string, string>;     // Route parameters
  query: Record<string, string>;      // Query parameters
  head: HeadState;                    // Collected SEO tags
  loaderData: Record<string, unknown>; // Data from loaders
  isSSR: true;                        // SSR mode flag
  status: number;                     // HTTP status code
  redirectTo?: string;                // Redirect URL (if set)
}
```

### Context Functions

| Function | Purpose |
|----------|---------|
| `createSSRContext(options)` | Create new context for a request |
| `runWithSSRContext(ctx, fn)` | Execute sync code with context |
| `runWithSSRContextAsync(ctx, fn)` | Execute async code with context |
| `getSSRContext()` | Get current context (or undefined) |
| `requireSSRContext()` | Get current context (throws if none) |
| `isSSR()` | Check if currently in SSR mode |

### Context Mutation Functions

| Function | Purpose |
|----------|---------|
| `updateSSRContext(updates)` | Update multiple context properties |
| `setLoaderData(key, data)` | Store loader result |
| `getLoaderData<T>(key)` | Retrieve loader result |
| `setRedirect(url, status?)` | Set redirect response |
| `setStatus(code)` | Set HTTP status code |

## Usage Examples

### Basic SSR Handler

The recommended approach uses `renderRoute()` for the full pipeline:

```typescript
import { renderRoute, htmlShell } from '@pithyjs/ssr/server';
import App from './App';
import { routes } from './routes';

async function handleRequest(url: string): Promise<Response> {
  const result = await renderRoute({ url, App, routes });

  if (result.redirectTo) {
    return Response.redirect(result.redirectTo, result.status);
  }

  const html = htmlShell({
    html: result.html,
    head: result.head,
    state: result.state,
    scripts: ['/entry-client.js'],
  });

  return new Response(html, {
    status: result.status,
    headers: {
      'Content-Type': 'text/html',
      ...(result.cacheControl && { 'Cache-Control': result.cacheControl }),
    },
  });
}
```

For manual orchestration with lower-level APIs:

```typescript
import { renderToString, htmlShell } from '@pithyjs/ssr/server';

async function handleRequest(url: string): Promise<Response> {
  const result = await renderToString({ url, App });

  if (result.redirectTo) {
    return Response.redirect(result.redirectTo, result.status);
  }

  const html = htmlShell({
    html: result.html,
    head: result.head,
    state: result.state,
    scripts: ['/entry-client.js'],
  });

  return new Response(html, {
    status: result.status,
    headers: { 'Content-Type': 'text/html' },
  });
}
```

### Accessing Context in Components

```typescript
import { getSSRContext, isSSR } from '@pithyjs/ssr/server';

function MyComponent() {
  if (isSSR()) {
    const ctx = getSSRContext();
    console.log('Rendering:', ctx?.url);
  }

  // ... component logic
}
```

### Setting Loader Data

```typescript
import { setLoaderData, getLoaderData } from '@pithyjs/ssr/server';

// In loader execution
async function executeLoader() {
  const userData = await fetchUser();
  setLoaderData('user', userData);
}

// In component
function UserProfile() {
  const user = getLoaderData<User>('user');
  // ... render user
}
```

### Handling Redirects

```typescript
import { setRedirect, requireSSRContext } from '@pithyjs/ssr/server';

function AuthGuard() {
  const ctx = requireSSRContext();

  if (!ctx.loaderData.user) {
    setRedirect('/login', 302);
    return;
  }

  // Continue rendering...
}
```

### Setting HTTP Status

```typescript
import { setStatus } from '@pithyjs/ssr/server';

function NotFoundPage() {
  setStatus(404);

  return html`<h1>Page Not Found</h1>`;
}
```

## Why AsyncLocalStorage?

Before AsyncLocalStorage, frameworks had limited options:

```typescript
// ❌ Option 1: Global variable (BROKEN with concurrent requests)
let currentContext = null;  // Race conditions!

// ❌ Option 2: Pass through every function (tedious)
function a(ctx) { b(ctx); }
function b(ctx) { c(ctx); }
function c(ctx) { /* finally use ctx */ }
```

AsyncLocalStorage provides:
- **Automatic propagation** across function calls and await boundaries
- **Zero race conditions** between concurrent requests
- **No prop drilling** - access context from anywhere
- **Built-in to Node.js** - no external dependencies

This is the same approach used by Next.js 13+, Nuxt 3, and Solid Start.

## DOM Environment

Server-side JavaScript (Node.js) has no browser, so DOM APIs like `document` and `window` don't exist. The environment module provides a lightweight "fake browser" using **happy-dom**.

### Why We Need It

```typescript
// ❌ Without environment - CRASHES on server
const div = document.createElement('div');  // Error: document is not defined

// ✅ With environment - WORKS
const env = setupEnvironment();
const div = document.createElement('div');  // Works!
env.cleanup();
```

### How It Works

```
┌─────────────────────────────────────────────────────────────┐
│                    setupEnvironment()                        │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  1. Create happy-dom Window                                  │
│     └─ Lightweight DOM implementation (~10x faster than jsdom)│
│                                                              │
│  2. Set global variables                                     │
│     ├─ globalThis.document = happy-dom document              │
│     ├─ globalThis.window = happy-dom window                  │
│     ├─ globalThis.HTMLElement = happy-dom HTMLElement        │
│     ├─ globalThis.Element = ...                              │
│     └─ ... (Node, Text, Event, etc.)                         │
│                                                              │
│  3. Create app container                                     │
│     └─ <div id="app"></div> in document.body                 │
│                                                              │
│  4. Return cleanup function                                  │
│     └─ Removes all globals, closes window                    │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

### Environment Functions

| Function | Purpose |
|----------|---------|
| `setupEnvironment(options?)` | Create DOM environment with global APIs |
| `isEnvironmentSetup()` | Check if environment is currently active |
| `withEnvironment(fn)` | Run sync function with auto-cleanup |
| `withEnvironmentAsync(fn)` | Run async function with auto-cleanup |

### Usage Examples

#### Basic Setup/Cleanup

```typescript
import { setupEnvironment } from '@pithyjs/ssr/server';

const env = setupEnvironment();

try {
  // DOM APIs now work!
  const div = document.createElement('div');
  div.innerHTML = '<h1>Hello SSR</h1>';
  document.getElementById('app')?.appendChild(div);

  const html = document.getElementById('app')?.innerHTML;
} finally {
  env.cleanup();  // Always cleanup!
}
```

#### Using withEnvironment (Recommended)

```typescript
import { withEnvironment } from '@pithyjs/ssr/server';

// Auto-cleanup even if error occurs
const html = withEnvironment((env) => {
  const div = env.document.createElement('div');
  div.textContent = 'Hello';
  env.document.getElementById('app')?.appendChild(div);
  return env.document.getElementById('app')?.innerHTML ?? '';
});
```

#### Async Version

```typescript
import { withEnvironmentAsync } from '@pithyjs/ssr/server';

const html = await withEnvironmentAsync(async (env) => {
  await loadData();
  renderComponents();
  return env.document.getElementById('app')?.innerHTML ?? '';
});
```

#### Custom Options

```typescript
const env = setupEnvironment({
  url: 'https://example.com/page',  // Base URL for document
  appId: 'root',                     // Container ID (default: 'app')
});
```

### Available DOM APIs

When environment is active, these globals work:

| Global | Description |
|--------|-------------|
| `document` | DOM document with full API |
| `window` | Browser window object |
| `HTMLElement` | Base element class |
| `HTMLDivElement`, `HTMLSpanElement`, etc. | Specific element types |
| `Element`, `Node`, `Text` | DOM node classes |
| `DocumentFragment` | Fragment for batch operations |
| `Event`, `CustomEvent` | Event classes |
| `MutationObserver` | DOM mutation observer |
| `IntersectionObserver` | Viewport intersection observer |

### Important Rules

1. **One environment at a time** - Cannot nest `setupEnvironment()` calls
2. **Always cleanup** - Memory leaks if you forget
3. **Use helpers** - `withEnvironment()` handles cleanup automatically
4. **Globals are temporary** - Only exist between setup and cleanup

```typescript
// ❌ WRONG - nested environments
const env1 = setupEnvironment();
const env2 = setupEnvironment();  // Throws error!

// ✅ CORRECT - sequential environments
const env1 = setupEnvironment();
env1.cleanup();
const env2 = setupEnvironment();  // Works!
env2.cleanup();
```

### DOM Environment Concurrency Limitation

**Important:** The DOM environment uses global variables (`document`, `window`, etc.) that **cannot be isolated per-request** within a single Node.js thread. While AsyncLocalStorage isolates JavaScript state (SSR context, component context), it cannot isolate global DOM mutations.

```text
┌─────────────────────────────────────────────────────────────┐
│               SINGLE-THREADED SSR LIMITATION                 │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  Request A starts rendering:                                 │
│    document.getElementById('app').innerHTML = '<div>A</div>' │
│                                                              │
│  Request B starts rendering concurrently:                    │
│    document.getElementById('app').innerHTML = '<div>B</div>' │
│                                                              │
│  ❌ Request A now sees B's content!                          │
│                                                              │
│  AsyncLocalStorage cannot help because 'document' is a       │
│  global variable, not a JavaScript context value.            │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

**Solution Options:**

1. **Sequential Processing** - Process one SSR request at a time (simple, but slow)
2. **Worker Pool** - Use worker threads for true isolation (recommended for high concurrency)

See the [Worker Pool for Concurrent SSR](#worker-pool-for-concurrent-ssr) section for the recommended solution.

### Environment Performance

| Metric | Target | Actual |
|--------|--------|--------|
| Environment setup | <5ms | <10ms |
| Environment cleanup | <2ms | <5ms |

## Router Adapter

On the server, there's no browser History API (`window.history`, `window.location`). The `SSRHistoryAdapter` provides a "fake" history that tells the router what URL we're rendering.

### Why We Need It

```typescript
// In the browser, router uses real history:
const location = window.location;  // Works!
history.pushState(null, '', '/new-page');  // Works!

// On server - NO BROWSER!
const location = window.location;  // Error: window is not defined
```

The SSRHistoryAdapter solves this:

```typescript
import { SSRHistoryAdapter } from '@pithyjs/ssr/server';

// Create adapter with the request URL
const adapter = new SSRHistoryAdapter('/dashboard?tab=settings');

// Router can now ask "where are we?"
adapter.getLocation();
// → { path: '/dashboard', search: '?tab=settings', hash: '' }
```

### How It Works

```
┌─────────────────────────────────────────────────────────────┐
│                   SSRHistoryAdapter                          │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  Input: '/dashboard?tab=settings#section'                    │
│                                                              │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │  URL Parsing (internal)                                  │ │
│  │                                                          │ │
│  │  /dashboard?tab=settings#section                         │ │
│  │      │           │            │                          │ │
│  │      ▼           ▼            ▼                          │ │
│  │  path: '/dashboard'                                      │ │
│  │  search: '?tab=settings'                                 │ │
│  │  hash: '#section'                                        │ │
│  └─────────────────────────────────────────────────────────┘ │
│                                                              │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │  Redirect Tracking                                       │ │
│  │                                                          │ │
│  │  adapter.push('/login')  → Stores redirect, doesn't     │ │
│  │                             actually navigate            │ │
│  │  adapter.hasRedirect()   → true                          │ │
│  │  adapter.getLastRedirect() → { url: '/login', ... }     │ │
│  └─────────────────────────────────────────────────────────┘ │
│                                                              │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │  No-Op Methods (browser-only, do nothing on server)     │ │
│  │                                                          │ │
│  │  adapter.back()              → Does nothing              │ │
│  │  adapter.forward()           → Does nothing              │ │
│  │  adapter.saveScrollPosition() → Does nothing             │ │
│  │  adapter.onPop(callback)     → Returns empty unsubscribe│ │
│  └─────────────────────────────────────────────────────────┘ │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

### SSRHistoryAdapter API

| Method | Purpose |
|--------|---------|
| `constructor(url)` | Create adapter with URL string or options object |
| `getLocation()` | Get parsed URL as `{ path, search, hash }` |
| `push(url, state?)` | Track a redirect (from navigation/guard) |
| `replace(url, state?)` | Track a redirect with replace semantics |
| `hasRedirect()` | Check if any redirects occurred |
| `getRedirects()` | Get all tracked redirects |
| `getLastRedirect()` | Get most recent redirect |
| `clearRedirects()` | Clear redirect history |

### Usage Examples

#### Basic Usage

```typescript
import { SSRHistoryAdapter } from '@pithyjs/ssr/server';

const adapter = new SSRHistoryAdapter('/users/123?tab=profile');

const location = adapter.getLocation();
// { path: '/users/123', search: '?tab=profile', hash: '' }
```

#### With Options

```typescript
const adapter = new SSRHistoryAdapter({
  url: '/dashboard',
  trackRedirects: false,  // Disable redirect tracking
});
```

#### Handling Redirects

```typescript
const adapter = new SSRHistoryAdapter('/protected-page');

// During SSR, a guard might redirect:
function authGuard() {
  if (!user) {
    adapter.push('/login');  // Tracked, not actual navigation
  }
}

// After rendering, check for redirects:
if (adapter.hasRedirect()) {
  const redirect = adapter.getLastRedirect();
  // redirect = { url: '/login', replace: false, state: undefined }

  // Send HTTP redirect instead of HTML
  return Response.redirect(redirect.url, 302);
}
```

#### Integration with Router

```typescript
import { createRouter } from '@pithyjs/router';
import { SSRHistoryAdapter } from '@pithyjs/ssr/server';

async function handleSSR(requestUrl: string) {
  const historyAdapter = new SSRHistoryAdapter(requestUrl);

  const router = createRouter(routes, {
    historyAdapter,  // Router uses our SSR adapter
  });

  // Router now works on the server!
  await router.runLoaders();

  if (historyAdapter.hasRedirect()) {
    return Response.redirect(historyAdapter.getLastRedirect()!.url, 302);
  }

  // ... continue with rendering
}
```

#### Full SSR Example

> **Note:** For most use cases, `renderRoute()` handles routing automatically. The `SSRHistoryAdapter` is useful when you need the router's guard system or want full control over the navigation pipeline.

```typescript
import { renderRoute, htmlShell } from '@pithyjs/ssr/server';
import App from './App';
import { routes } from './routes';

async function handleRequest(req: Request): Promise<Response> {
  const url = new URL(req.url).pathname + new URL(req.url).search;

  const result = await renderRoute({ url, App, routes });

  if (result.redirectTo) {
    return Response.redirect(result.redirectTo, result.status);
  }

  return new Response(
    htmlShell({
      html: result.html,
      head: result.head,
      state: result.state,
      scripts: ['/entry-client.js'],
    }),
    {
      status: result.status,
      headers: {
        'Content-Type': 'text/html',
        ...(result.cacheControl && { 'Cache-Control': result.cacheControl }),
      },
    }
  );
}
```

### Browser vs Server Comparison

| Feature | Browser | Server (SSRHistoryAdapter) |
|---------|---------|---------------------------|
| Get current URL | `window.location` | `adapter.getLocation()` |
| Navigate | Actually changes URL | Tracks as redirect |
| Back/Forward | Uses browser history | No-op (does nothing) |
| Scroll position | Saved/restored | No-op (no scrolling) |
| Popstate events | Fires on back/forward | Never fires |

### Adapter Performance

| Metric | Target | Actual |
|--------|--------|--------|
| Adapter creation | <0.1ms | <0.01ms |
| getLocation() | <0.01ms | <0.001ms |

## Loader Integration

During SSR, route loaders must execute on the server to fetch data before rendering. The loader module provides:

- **Loader execution** with timeout and abort support
- **Data serialization** for client hydration
- **Cache hints** for HTTP Cache-Control headers

### Why Loaders Are Different on Server

```
┌─────────────────────────────────────────────────────────────┐
│                    CLIENT (Browser)                          │
├─────────────────────────────────────────────────────────────┤
│  User navigates → Router runs loader → Data arrives         │
│  - Loader can take 2-3 seconds (shows loading UI)          │
│  - No timeout concerns (user can cancel/navigate)          │
│  - Data stays in memory as JavaScript objects              │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│                    SERVER (SSR)                              │
├─────────────────────────────────────────────────────────────┤
│  Request arrives → Must render quickly → Send response      │
│  - Strict timeout (30s default) to prevent hanging requests│
│  - Sequential execution (parent → child loaders)           │
│  - Data must be SERIALIZED to JSON for hydration           │
│  - Cache hints determine HTTP caching behavior             │
└─────────────────────────────────────────────────────────────┘
```

### The Serialization Problem

JavaScript has many types that JSON doesn't understand:

```typescript
// Loader returns this on server:
const loaderData = {
  user: { name: 'Alice' },
  createdAt: new Date('2024-01-15'),      // Date object
  permissions: new Set(['read', 'write']), // Set object
  metadata: new Map([['key', 'value']]),   // Map object
};

// JSON.stringify() would give:
// { "user": { "name": "Alice" }, "createdAt": "2024-01-15T00:00:00.000Z", ... }
// ❌ Lost type information! Client can't restore Date, Set, Map
```

Our serialization adds **type markers** to preserve types:

```typescript
// serializeLoaderData() produces:
{
  "user": { "name": "Alice" },
  "createdAt": { "$ssr$date": "2024-01-15T00:00:00.000Z" },
  "permissions": { "$ssr$set": ["read", "write"] },
  "metadata": { "$ssr$map": [["key", "value"]] }
}

// deserializeLoaderData() on client restores original types!
```

### Supported Special Types

| Type | Marker | Example |
|------|--------|---------|
| `Date` | `$ssr$date` | `{ "$ssr$date": "2024-01-15T00:00:00.000Z" }` |
| `BigInt` | `$ssr$bigint` | `{ "$ssr$bigint": "9007199254740993" }` |
| `Map` | `$ssr$map` | `{ "$ssr$map": [["key", "value"]] }` |
| `Set` | `$ssr$set` | `{ "$ssr$set": [1, 2, 3] }` |
| `RegExp` | `$ssr$regexp` | `{ "$ssr$regexp": { "source": "\\d+", "flags": "gi" } }` |
| `Error` | `$ssr$error` | `{ "$ssr$error": { "name": "Error", "message": "..." } }` |

The `$ssr$` prefix ensures markers don't collide with user data that might have keys like `__date__`.

**Non-serializable types** (functions, symbols) are filtered out with warnings.
**Circular references** are detected and filtered with warnings.

### Loader Execution

```typescript
import { executeSSRLoaders, type SSRRouteSegment } from '@pithyjs/ssr/server';

// Define route segments with loaders
const segments: SSRRouteSegment[] = [
  {
    id: 'root',
    loader: async (ctx) => {
      return { config: await fetchConfig() };
    },
  },
  {
    id: 'dashboard',
    loader: async (ctx) => {
      return { stats: await fetchStats(ctx.params.userId) };
    },
    cacheOptions: { strategy: 'swr', ttl: 60000 },
  },
];

// Execute loaders
const result = await executeSSRLoaders({
  segments,
  params: { userId: '123' },
  query: { tab: 'overview' },
  timeout: 30000,  // Optional: default is 30s
});

if (result.success) {
  // result.loaderData = { root: {...}, dashboard: {...} }
  console.log('All loaders succeeded');
} else {
  // result.firstError contains error details
  console.error('Loader failed:', result.firstError?.message);
}
```

### Loader Execution Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `segments` | `SSRRouteSegment[]` | Required | Route segments with loaders |
| `params` | `Record<string, string>` | Required | Route parameters |
| `query` | `Record<string, string>` | Required | Query parameters |
| `timeout` | `number` | `30000` | Timeout in milliseconds |
| `signal` | `AbortSignal` | - | External abort signal |
| `continueOnError` | `boolean` | `false` | Continue executing after error |

### Serialization API

```typescript
import {
  serializeLoaderData,
  deserializeLoaderData,
} from '@pithyjs/ssr/server';

// On server: serialize for JSON embedding
const serialized = serializeLoaderData({
  user: { name: 'Alice' },
  joinDate: new Date('2024-01-01'),
});

// serialized.data - ready for JSON.stringify()
// serialized.warnings - any non-serializable values found

// On client: restore original types
const restored = deserializeLoaderData(serialized.data);
// restored.joinDate is a Date object again!
```

### Cache Control Headers

Loaders can specify cache options that are aggregated into HTTP headers:

```typescript
import { executeSSRLoaders, generateCacheControlHeader } from '@pithyjs/ssr/server';

const result = await executeSSRLoaders({
  segments: [
    {
      id: 'user',
      loader: fetchUser,
      cacheOptions: {
        public: false,   // Private cache (user-specific data)
        ttl: 60000,      // 60 seconds
      },
    },
    {
      id: 'products',
      loader: fetchProducts,
      cacheOptions: {
        public: true,    // CDN cacheable
        ttl: 300000,     // 5 minutes
        swr: 60,         // Stale-while-revalidate: 60s
      },
    },
  ],
  params: {},
  query: {},
});

// Generate Cache-Control header (most restrictive wins)
const cacheControl = generateCacheControlHeader(result.cacheHints);
// → "private, max-age=60" (private wins, shorter TTL wins)

res.setHeader('Cache-Control', cacheControl);
```

### Cache Aggregation Rules

When multiple loaders have cache options, the **most restrictive** wins:

| Rule | Example |
|------|---------|
| Any `no-store` → all `no-store` | User loader errors → no caching |
| Any `private` → all `private` | User data → can't cache on CDN |
| Shortest `max-age` wins | 60s + 300s → 60s |
| Shortest `swr` wins | 30s + 60s → 30s |

### Loader Result Structure

```typescript
interface ExecuteLoadersResult {
  // All loader results (including failed ones)
  results: SSRLoaderResult[];

  // Combined loader data (keyed by segment ID)
  loaderData: Record<string, unknown>;

  // Whether all loaders succeeded
  success: boolean;

  // First error encountered (if any)
  firstError?: SSRLoaderError;

  // Total execution time in milliseconds
  totalTiming: number;

  // Aggregated cache hints for HTTP headers
  cacheHints: SSRCacheHints;
}
```

### Integration with SSR Context

Loader data is automatically stored in the SSR context:

```typescript
import {
  createSSRContext,
  runWithSSRContextAsync,
  executeSSRLoaders,
  getSSRContext,
} from '@pithyjs/ssr/server';

const ctx = createSSRContext({ url: '/dashboard' });

await runWithSSRContextAsync(ctx, async () => {
  await executeSSRLoaders({
    segments: [{ id: 'dashboard', loader: dashboardLoader }],
    params: {},
    query: {},
  });

  // Data is now in context!
  const ssrCtx = getSSRContext();
  console.log(ssrCtx?.loaderData);
  // → { dashboard: { ... } }
});
```

### Full SSR Example with Loaders

> **Note:** For most use cases, `renderRoute()` handles all of this automatically. See [Route Rendering Pipeline](#route-rendering-pipeline). The manual approach below is for cases where you need full control over each step.

```typescript
import {
  createSSRContext,
  runWithSSRContextAsync,
  setupEnvironment,
  SSRHistoryAdapter,
  executeSSRLoaders,
  serializeLoaderData,
  generateCacheControlHeader,
} from '@pithyjs/ssr/server';

async function handleRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname + url.search;

  const context = createSSRContext({ url: path });

  return await runWithSSRContextAsync(context, async () => {
    const env = setupEnvironment();

    try {
      const historyAdapter = new SSRHistoryAdapter(path);

      // 1. Execute loaders
      const loaderResult = await executeSSRLoaders({
        segments: routeSegments,
        params: extractParams(path),
        query: Object.fromEntries(url.searchParams),
      });

      // 2. Check for redirects
      if (historyAdapter.hasRedirect()) {
        return Response.redirect(
          historyAdapter.getLastRedirect()!.url,
          context.status || 302
        );
      }

      // 3. Handle loader errors
      if (!loaderResult.success) {
        context.status = 500;
        // Render error page...
      }

      // 4. Serialize loader data for hydration
      const serialized = serializeLoaderData(loaderResult.loaderData);

      // 5. Render HTML with embedded data (planned)
      const html = `
        <!DOCTYPE html>
        <html>
          <head>...</head>
          <body>
            <div id="app">...</div>
            <script>
              window.__LOADER_DATA__ = ${JSON.stringify(serialized.data)};
            </script>
          </body>
        </html>
      `;

      // 6. Set cache headers
      const headers = new Headers({
        'Content-Type': 'text/html',
        'Cache-Control': generateCacheControlHeader(loaderResult.cacheHints),
      });

      return new Response(html, {
        status: context.status,
        headers,
      });
    } finally {
      env.cleanup();
    }
  });
}
```

### Loader Performance

| Metric | Target | Actual |
|--------|--------|--------|
| Loader context creation | <0.01ms | <0.01ms |
| Serialization (1KB data) | <1ms | <0.5ms |
| Cache header generation | <0.01ms | <0.001ms |

## Component Rendering (renderToString)

The `renderToString()` function renders PithyJS components to HTML strings. It handles DOM environment setup, SSR context creation, component invocation, and state serialization.

For the recommended high-level API that adds automatic route matching and loader execution, see [Route Rendering Pipeline](#route-rendering-pipeline).

### Rendering Process

```text
┌─────────────────────────────────────────────────────────────┐
│                    renderToString()                          │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  Input: { url, App, context?, appId?, params?, query?,        │
│          loaderData?, head?, status? }                        │
│                                                              │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │  1. Setup DOM Environment                                │ │
│  │     └─ happy-dom provides document, window, etc.         │ │
│  └─────────────────────────────────────────────────────────┘ │
│                        ↓                                      │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │  2. Create SSR Context                                   │ │
│  │     └─ AsyncLocalStorage isolates request data           │ │
│  └─────────────────────────────────────────────────────────┘ │
│                        ↓                                      │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │  3. Run Within Context                                   │ │
│  │     ├─ Set component context on globalThis               │ │
│  │     ├─ Invoke App() → { el, destroy }                    │ │
│  │     ├─ Append el to app container                        │ │
│  │     └─ Extract innerHTML as HTML string                  │ │
│  └─────────────────────────────────────────────────────────┘ │
│                        ↓                                      │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │  4. Collect & Cleanup                                    │ │
│  │     ├─ Serialize state (url, params, loaderData)         │ │
│  │     ├─ Collect head state (title, meta, links)           │ │
│  │     ├─ Call component destroy() for cleanup              │ │
│  │     └─ Cleanup DOM environment                           │ │
│  └─────────────────────────────────────────────────────────┘ │
│                                                              │
│  Output: { html, head, state, status, redirectTo, timing }   │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

### renderToString API

```typescript
import { renderToString } from '@pithyjs/ssr/server';

const result = await renderToString({
  url: '/dashboard',                       // URL being rendered
  App: MyAppComponent,                     // Root component function
  context: { user: userData },            // Optional: data for components
  appId: 'app',                            // Optional: container ID (default: 'app')
  params: { id: '123' },                  // Optional: pre-parsed route params
  query: { tab: 'settings' },             // Optional: pre-parsed query params
  loaderData: { dashboard: { stats } },   // Optional: pre-fetched loader data
  head: { title: 'Dashboard' },           // Optional: initial head state
  status: 200,                             // Optional: initial HTTP status (default: 200)
});

// Result structure:
result.html;        // Rendered HTML string
result.head;        // Collected head state (title, meta, links)
result.state;       // Serialized state for hydration
result.status;      // HTTP status code (default: 200)
result.redirectTo;  // Redirect URL if set during render
result.timing;      // Performance timing breakdown
```

### Usage Example

```typescript
import { renderToString, htmlShell } from '@pithyjs/ssr/server';
import App from './App';

async function handleRequest(req: Request): Promise<Response> {
  const reqUrl = new URL(req.url);
  // Include both pathname and search to preserve query parameters
  const url = reqUrl.pathname + reqUrl.search;

  const result = await renderToString({
    url,
    App,
    context: { user: await getUser(req) },
  });

  // Handle redirect
  if (result.redirectTo) {
    return Response.redirect(result.redirectTo, result.status);
  }

  // Build full HTML document using htmlShell (recommended)
  // htmlShell properly escapes state to prevent XSS and script breakout
  const html = htmlShell({
    html: result.html,
    head: result.head,
    state: result.state,
    scripts: ['/client.js'],
  });

  return new Response(html, {
    status: result.status,
    headers: { 'Content-Type': 'text/html' },
  });
}
```

### Component Requirements

Components must follow the PithyJS component contract:

```typescript
type Component = () => {
  el: Node; // any DOM node, not only an element or fragment
  destroy?: () => void; // Optional cleanup function
};
```

A component returning `document.createTextNode('hi')` has always rendered
correctly through `replaceWith`; the declared type was narrower than the runtime
and is now aligned. A node that cannot be inserted at its position — a
`Document`, say — still fails at insertion and is reported as a failed render,
rather than being excluded by type.

During SSR, the `destroy()` function is called after rendering to clean up any resources.

### head() Integration

The `head()` function from `@pithyjs/ssr` collects SEO metadata during rendering:

```typescript
import { head } from '@pithyjs/ssr';

function MyPage() {
  head({
    title: 'Dashboard',
    meta: [
      { name: 'description', content: 'User dashboard' },
    ],
  });

  return html`<div>Dashboard content</div>`;
}
```

The collected head state is returned in `result.head`.

### SSR Feature Support

- Text interpolations work correctly
- Signal bindings evaluate to their current value
- Structural directives (`@if/@else`, `@switch/@case/@default`, `@for`) work correctly (SSR-aware mode added in Task 11)
- Event handlers are stripped (expected for SSR — reattached during hydration)
- Component nesting works correctly
- `head()` calls are collected during rendering

See [progress-tracker.md](../../../../docs/ssr/progress-tracker.md) for the full roadmap.

## Route Rendering Pipeline

`renderRoute()` is the **recommended high-level entry point** for SSR. It orchestrates the complete pipeline: URL parsing, route matching, loader execution, component rendering, and cache header generation — all in a single call.

For manual control over each step, use `renderToString()` and the lower-level APIs directly.

### Why renderRoute()?

Without `renderRoute()`, every server handler must manually:

1. Parse the URL into path and query
2. Match the URL against the route tree
3. Extract route parameters
4. Find and execute the correct loaders
5. Handle loader errors and timeouts
6. Feed all collected data into `renderToString()`
7. Determine the correct HTTP status code
8. Generate cache control headers

`renderRoute()` does all of this automatically.

### How It Works

```text
┌─────────────────────────────────────────────────────────────┐
│                      renderRoute()                            │
├─────────────────────────────────────────────────────────────┤
│                                                               │
│  Input: { url, App, routes }                                  │
│                                                               │
│  ┌──────────────────────────────────────────────────────────┐ │
│  │  1. Parse URL                                             │ │
│  │     '/users/42?tab=posts'                                 │ │
│  │       → path: '/users/42'                                 │ │
│  │       → query: { tab: 'posts' }                           │ │
│  └──────────────────────────────────────────────────────────┘ │
│                         ↓                                      │
│  ┌──────────────────────────────────────────────────────────┐ │
│  │  2. Match Route (via @pithyjs/router)                      │ │
│  │     flattenRouteTree() → findMatchingEntry()              │ │
│  │     Pattern '/users/:id' matches → params: { id: '42' }  │ │
│  │     No match → render with 404, skip loaders              │ │
│  └──────────────────────────────────────────────────────────┘ │
│                         ↓                                      │
│  ┌──────────────────────────────────────────────────────────┐ │
│  │  3. Execute Loaders                                       │ │
│  │     extractLoadersFromRouteTree() → parent-to-child chain │ │
│  │     executeSSRLoaders() runs them sequentially             │ │
│  │     Supports timeout, abort signal, continueOnError       │ │
│  └──────────────────────────────────────────────────────────┘ │
│                         ↓                                      │
│  ┌──────────────────────────────────────────────────────────┐ │
│  │  4. Render Component (delegates to renderToString)        │ │
│  │     Passes: url, params, query, loaderData, head, status  │ │
│  └──────────────────────────────────────────────────────────┘ │
│                         ↓                                      │
│  ┌──────────────────────────────────────────────────────────┐ │
│  │  5. Generate Cache Headers                                │ │
│  │     generateCacheControlHeader() from loader cache hints  │ │
│  └──────────────────────────────────────────────────────────┘ │
│                                                               │
│  Output: { html, head, state, status, timing,                 │
│            routeMatch, loaderResult, cacheControl }            │
│                                                               │
└─────────────────────────────────────────────────────────────┘
```

### renderRoute API

```typescript
import { renderRoute } from '@pithyjs/ssr/server';

const result = await renderRoute({
  url: '/users/42?tab=posts',  // URL to render
  App: MyAppComponent,         // Root component
  routes: routeTree,           // Route tree from router manifest
});
```

### RenderRouteOptions

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `url` | `string` | Required | URL to render (e.g., `/dashboard?tab=settings`) |
| `App` | `Component` | Required | Root component to render |
| `routes` | `RouteNode[]` | Required | Route tree from the router manifest |
| `context` | `Record<string, unknown>` | `{}` | Additional context passed to components |
| `appId` | `string` | `'app'` | App container element ID |
| `head` | `Partial<HeadState>` | - | Initial head state (can be overridden by `head()` calls) |
| `status` | `number` | `200` | Initial HTTP status code. When not explicitly set, defaults to 404 if no route matches or 500 on loader error. A caller-provided status is preserved. |
| `loaderTimeout` | `number` | `30000` | Loader execution timeout in milliseconds |
| `continueOnError` | `boolean` | `false` | Whether to continue executing remaining loaders after one fails |
| `signal` | `AbortSignal` | - | Abort signal for cancellation (e.g., client disconnect) |

### RenderRouteResult

Extends `RenderResult` with route-specific fields:

| Field | Type | Description |
|-------|------|-------------|
| `html` | `string` | Rendered HTML string |
| `head` | `HeadState` | Collected SEO tags (title, meta, links) |
| `state` | `SerializedState` | Serialized state for client hydration |
| `status` | `number` | HTTP status code |
| `redirectTo` | `string?` | Redirect URL if set during rendering |
| `timing` | `RenderTiming` | Performance timing breakdown |
| `routeMatch` | `RouteMatch?` | Matched route info (pattern, params). Undefined if no route matched (404). |
| `loaderResult` | `ExecuteLoadersResult?` | Loader execution details. Undefined if no loaders ran. |
| `cacheControl` | `string?` | Generated `Cache-Control` header value from loader cache hints. |

### Status Code Logic

| Condition | Status |
|-----------|--------|
| Route matched, loaders succeeded | `200` (or custom `status` option) |
| No route matched | `404` (or custom `status` option) |
| Loader failed (no custom status) | `500` |
| Loader failed (custom status set) | Custom status preserved |
| Redirect set during render | Redirect status (e.g., `302`) |

### Usage Examples

#### Basic Server Handler

```typescript
import { renderRoute, htmlShell } from '@pithyjs/ssr/server';
import App from './App';
import { routes } from './routes';

app.get('*', async (req, res) => {
  const result = await renderRoute({
    url: req.url,
    App,
    routes,
  });

  if (result.redirectTo) {
    return res.redirect(result.status, result.redirectTo);
  }

  if (result.cacheControl) {
    res.setHeader('Cache-Control', result.cacheControl);
  }

  res.status(result.status).send(htmlShell({
    html: result.html,
    head: result.head,
    state: result.state,
    scripts: ['/entry-client.js'],
  }));
});
```

#### With Timeout and Abort

```typescript
import { renderRoute, htmlShell } from '@pithyjs/ssr/server';

app.get('*', async (req, res) => {
  // Abort if client disconnects
  const controller = new AbortController();
  req.on('close', () => controller.abort());

  const result = await renderRoute({
    url: req.url,
    App,
    routes,
    loaderTimeout: 5000,       // 5s timeout for loaders
    signal: controller.signal, // Cancel on disconnect
  });

  if (result.redirectTo) {
    return res.redirect(result.status, result.redirectTo);
  }

  res.status(result.status).send(htmlShell({
    html: result.html,
    head: result.head,
    state: result.state,
    scripts: ['/entry-client.js'],
  }));
});
```

#### Inspecting Route Match

```typescript
const result = await renderRoute({ url: '/users/42', App, routes });

if (result.routeMatch) {
  console.log('Matched:', result.routeMatch.pattern);  // '/users/:id'
  console.log('Params:', result.routeMatch.params);     // { id: '42' }
} else {
  console.log('No route matched (404)');
}
```

#### Inspecting Loader Results

```typescript
const result = await renderRoute({ url: '/dashboard', App, routes });

if (result.loaderResult) {
  console.log('Loaders succeeded:', result.loaderResult.success);
  console.log('Loader data:', result.loaderResult.loaderData);
  console.log('Execution time:', result.loaderResult.totalTiming, 'ms');

  if (result.loaderResult.firstError) {
    console.error('First error:', result.loaderResult.firstError.message);
    console.error('Timeout?', result.loaderResult.firstError.isTimeout);
  }
}
```

### renderRoute vs renderToString

| | `renderRoute()` | `renderToString()` |
|---|---|---|
| **Use when** | You have a route tree and want automatic matching + loaders | You want manual control or don't use file-based routing |
| **Route matching** | Automatic | You handle it |
| **Loader execution** | Automatic | You call `executeSSRLoaders()` yourself |
| **Cache headers** | Automatic | You call `generateCacheControlHeader()` yourself |
| **Status code logic** | Automatic (200/404/500) | You set it |
| **URL parsing** | Automatic | You parse query/params yourself |

### Performance

| Metric | Target | Actual |
|--------|--------|--------|
| Simple page (static route, no loaders) | <5ms | ~2.5ms |
| Complex page (50 elements, nested route) | <20ms | ~5.9ms |
| Memory per render | <20MB | ~2MB |

*Measured with 20 iterations after 5 warmup runs. See [benchmark.test.ts](tests/benchmark.test.ts).*

## HTML Shell Generation

The `htmlShell()` function assembles the final HTML document from rendered content, head state, and assets.

### Why a Separate Shell Function?

```
┌─────────────────────────────────────────────────────────────┐
│                renderToString() Output                       │
├─────────────────────────────────────────────────────────────┤
│  html: "<div>Welcome</div>"        ← App content only       │
│  head: { title, meta, links... }   ← Collected head state   │
│  state: { url, loaderData... }     ← Serialized state       │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    htmlShell() Output                        │
├─────────────────────────────────────────────────────────────┤
│  <!DOCTYPE html>                                             │
│  <html lang="en">                                            │
│  <head>                                                      │
│    <meta charset="UTF-8">                                    │
│    <title>Page Title</title>                                 │
│    <link rel="stylesheet" href="/styles.css">                │
│    <style>.hero { ... }</style>  ← Critical CSS              │
│  </head>                                                     │
│  <body>                                                      │
│    <div id="app"><div>Welcome</div></div>                    │
│    <script>window.__PITHY__ = {...};</script>              │
│    <script type="module" src="/entry.js"></script>           │
│  </body>                                                     │
│  </html>                                                     │
└─────────────────────────────────────────────────────────────┘
```

This separation provides:
- **Flexibility**: Add assets, preloads, critical CSS per-route
- **Composability**: Same render result, different shell configurations
- **Clarity**: Rendering logic vs. document assembly are distinct concerns

### htmlShell API

```typescript
import { htmlShell, type ShellOptions } from '@pithyjs/ssr/server';

const html = htmlShell({
  // Required: From renderToString()
  html: result.html,
  head: result.head,
  state: result.state,

  // Optional: Assets
  scripts: ['/entry-client.js'],
  styles: ['/styles.css'],

  // Optional: Performance
  preloads: [
    { href: '/fonts/inter.woff2', as: 'font', type: 'font/woff2' },
    { href: '/hero.jpg', as: 'image' },
  ],
  criticalCss: '.hero { background: blue; }',

  // Optional: Customization
  lang: 'en',              // Override head.htmlAttrs.lang
  bodyAttrs: { class: 'dark' },  // Merge with head.bodyAttrs
  appId: 'app',            // Container element ID
});
```

### ShellOptions Reference

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `html` | `string` | Required | Rendered app HTML |
| `head` | `HeadState` | Required | Collected head state |
| `state` | `SerializedState` | Required | Hydration state |
| `scripts` | `string[]` | `[]` | Entry scripts (added as `type="module"`) |
| `styles` | `string[]` | `[]` | Stylesheets |
| `preloads` | `PreloadHint[]` | `[]` | Resource preload hints |
| `criticalCss` | `string` | - | Inline critical CSS |
| `lang` | `string` | `'en'` | Document language |
| `bodyAttrs` | `Record<string, string>` | `{}` | Body attributes |
| `appId` | `string` | `'app'` | Container element ID |

### PreloadHint Structure

```typescript
interface PreloadHint {
  href: string;           // Resource URL
  as: string;             // Resource type: 'font', 'image', 'script', 'style'
  type?: string;          // MIME type (e.g., 'font/woff2')
  crossorigin?: string;   // CORS mode
}
```

### Usage Example

```typescript
import { renderToString, htmlShell } from '@pithyjs/ssr/server';

async function handleRequest(req: Request): Promise<Response> {
  // 1. Render app content
  const result = await renderToString({
    url: new URL(req.url).pathname,
    App: MyApp,
  });

  // 2. Handle redirects
  if (result.redirectTo) {
    return Response.redirect(result.redirectTo, result.status);
  }

  // 3. Generate complete HTML document
  const html = htmlShell({
    html: result.html,
    head: result.head,
    state: result.state,
    scripts: ['/entry-client.js'],
    styles: ['/app.css'],
    preloads: [
      { href: '/fonts/inter.woff2', as: 'font', type: 'font/woff2', crossorigin: 'anonymous' },
    ],
    criticalCss: getRouteCriticalCss(result.state.url),
  });

  return new Response(html, {
    status: result.status,
    headers: { 'Content-Type': 'text/html' },
  });
}
```

### Security Features

The shell includes XSS prevention:

1. **HTML Escaping**: All dynamic content is escaped via `escapeHtml()`
2. **State Serialization**: `</script` sequences in state are escaped to prevent script injection
3. **Attribute Escaping**: All attribute values are properly escaped

```typescript
// State containing malicious content is safely escaped:
const state = { data: '</script><script>alert("xss")' };

// Rendered as:
// window.__PITHY__ = {"data":"<\\/script><script>alert(\"xss\")"};
// The \/ escaping prevents breaking out of the script tag
```

### Document Structure

The generated HTML follows this order:

```
<!DOCTYPE html>
<html {lang} {htmlAttrs}>
<head>
  <!-- 1. Essential meta (always first) -->
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">

  <!-- 2. Preload hints (early for browser discovery) -->
  <link rel="preload" href="..." as="...">

  <!-- 3. What describes the page: link previews read only its start -->
  <title>...</title>
  <meta name="..." content="...">
  <link rel="canonical" href="...">

  <!-- 4. Stylesheets -->
  <link rel="stylesheet" href="...">

  <!-- 5. Critical CSS (inline) -->
  <style>...</style>

  <!-- 6. The rest of head(): base, http-equiv, other links, scripts -->
  <link rel="icon" href="...">
</head>
<body {bodyAttrs}>
  <!-- 7. App container -->
  <div id="{appId}">{html}</div>

  <!-- 8. State script (before entry for access) -->
  <script>window.__PITHY__ = {...};</script>

  <!-- 9. Entry scripts -->
  <script type="module" src="..."></script>
</body>
</html>
```

### Performance

| Metric | Measured |
|--------|----------|
| Simple shell generation | ~0.003ms |
| Complex shell (20 meta, 10 preloads) | ~0.032ms |
| Shell overhead (minimal content) | ~316 bytes |

See [html-shell.ts](html-shell.ts) for implementation details.

## Overall Performance

| Metric | Target | Actual |
|--------|--------|--------|
| Context creation | <0.1ms | <0.1ms |
| Context access | <0.01ms | <0.01ms |

AsyncLocalStorage has minimal overhead - context access is essentially a Map lookup.

## Implementation Status

| Feature | Status |
|---------|--------|
| Context creation | ✅ Implemented |
| Request isolation | ✅ Implemented |
| Context access | ✅ Implemented |
| Loader data storage | ✅ Implemented |
| Redirect handling | ✅ Implemented |
| Status code setting | ✅ Implemented |
| Head API (SEO) | ✅ Implemented |
| DOM Environment | ✅ Implemented |
| Router Adapter | ✅ Implemented |
| Loader Integration | ✅ Implemented |
| renderToString() | ✅ Implemented |
| renderRoute() | ✅ Implemented |
| htmlShell() | ✅ Implemented |
| generateStaticSite() | ✅ Implemented |
| PithyApp / createApp() | ✅ Implemented |
| Worker Pool | ✅ Implemented |

## Best Practices

1. **Always use runWithSSRContext** - Ensures proper isolation and cleanup
2. **Check isSSR() for conditional code** - Some code should only run on server
3. **Use requireSSRContext() when context is required** - Fails fast with clear error
4. **Set status codes explicitly** - Don't rely on defaults for error pages
5. **Store all request data in context** - Don't use module-level variables

## Public API

### Types
- `SSRContext` - Context object structure
- `CreateSSRContextOptions` - Options for createSSRContext()
- `HeadState` - Collected head/SEO tags
- `SSRHistoryAdapterOptions` - Options for SSRHistoryAdapter constructor
- `SSRRedirect` - Redirect object structure

### Classes
- `SSRHistoryAdapter` - History adapter for server-side routing

### Context Functions
- `createSSRContext(options)` - Create new context
- `runWithSSRContext(ctx, fn)` - Run sync code with context
- `runWithSSRContextAsync(ctx, fn)` - Run async code with context
- `getSSRContext()` - Get current context or undefined
- `requireSSRContext()` - Get current context or throw
- `isSSR()` - Check if in SSR mode
- `updateSSRContext(updates)` - Update context properties
- `setLoaderData(key, data)` - Store loader data
- `getLoaderData<T>(key)` - Get loader data
- `setRedirect(url, status?)` - Set redirect
- `setStatus(code)` - Set HTTP status

### Environment Functions

- `setupEnvironment(options?)` - Create DOM environment
- `isEnvironmentSetup()` - Check if environment is active
- `withEnvironment(fn)` - Run sync function with auto-cleanup
- `withEnvironmentAsync(fn)` - Run async function with auto-cleanup

### Loader Functions

- `executeSSRLoaders(options)` - Execute route loaders with timeout/abort support
- `serializeLoaderData(data)` - Serialize loader data for JSON embedding
- `deserializeLoaderData(data)` - Restore types from serialized data
- `generateCacheControlHeader(hints)` - Generate Cache-Control header value

### Loader Types

- `SSRRouteSegment` - Route segment with loader and cache options
- `ExecuteLoadersOptions` - Options for executeSSRLoaders()
- `ExecuteLoadersResult` - Result from loader execution
- `SSRCacheHints` - Aggregated cache hints for HTTP headers
- `SerializedLoaderData` - Serialized data with optional warnings

### Render Functions

- `renderRoute(options)` - **Recommended.** Render a route with automatic matching, loaders, and cache headers. See [Route Rendering Pipeline](#route-rendering-pipeline).
- `renderToString(options)` - Lower-level: render a component to HTML string (no route matching or loaders)
- `htmlShell(options)` - Generate complete HTML document from render result

### Render Types

- `RenderRouteOptions` - Options for renderRoute()
- `RenderRouteResult` - Result from renderRoute() (extends RenderResult with routeMatch, loaderResult, cacheControl)
- `RenderToStringOptions` - Options for renderToString()
- `RenderResult` - Result from component rendering (html, head, state, timing)
- `RenderTiming` - Performance timing breakdown
- `ShellOptions` - Options for htmlShell()
- `PreloadHint` - Resource preload hint structure

### PithyApp Functions

- `createApp(options)` - Create a new PithyApp instance
- `PithyApp.use(middleware)` - Add middleware to the rendering pipeline
- `PithyApp.render(request)` - Render a Web Standard Request to a Response
- `PithyApp.warmup()` - Pre-warm the application (reserved for future use)
- `PithyApp.shutdown()` - Release resources and reject future renders
- `PithyApp.getStats()` - Get worker pool statistics (if pool enabled)

### PithyApp Types

- `PithyAppOptions` - Options for createApp()
- `PithyMiddleware` - Middleware function type `(request: Request, next: () => Promise<Response>) => Promise<Response>`

### SSG Functions

- `generateStaticSite(options)` - Pre-render routes to static HTML files at build time

### SSG Types

- `GenerateStaticSiteOptions` - Options for generateStaticSite()

See [SSG Build Pipeline](../build/README.md) for full API documentation, usage examples, and implementation details.

### Worker Pool Functions

- `createSSRWorkerPool(options?)` - Create a worker pool for concurrent SSR
- `SSRWorkerPool.render(options)` - Render using a worker
- `SSRWorkerPool.shutdown()` - Terminate all workers
- `SSRWorkerPool.getStats()` - Get pool statistics

### Worker Pool Types

- `SSRWorkerPoolOptions` - Options for createSSRWorkerPool()
- `WorkerRenderOptions` - Options for worker render requests

## Worker Pool for Concurrent SSR

For high-concurrency SSR scenarios, the worker pool provides true isolation by running each render in a separate worker thread with its own DOM environment.

### Why Worker Threads?

The DOM environment uses global variables (`document`, `window`) that cannot be isolated per-request using AsyncLocalStorage. Worker threads provide true isolation - each worker has its own global scope.

```text
┌─────────────────────────────────────────────────────────────┐
│                    WORKER POOL ARCHITECTURE                  │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  Main Thread                                                 │
│  ┌────────────────────────────────────────────────────────┐ │
│  │  SSRWorkerPool                                          │ │
│  │  ├─ Request Queue                                       │ │
│  │  └─ Worker Management                                   │ │
│  └────────────────────────────────────────────────────────┘ │
│           │                                                  │
│           ├──────────────────┬──────────────────┐           │
│           ▼                  ▼                  ▼           │
│  ┌──────────────┐   ┌──────────────┐   ┌──────────────┐    │
│  │  Worker 1    │   │  Worker 2    │   │  Worker 3    │    │
│  │  ┌────────┐  │   │  ┌────────┐  │   │  ┌────────┐  │    │
│  │  │ DOM A  │  │   │  │ DOM B  │  │   │  │ DOM C  │  │    │
│  │  └────────┘  │   │  └────────┘  │   │  └────────┘  │    │
│  │  Request A   │   │  Request B   │   │  Request C   │    │
│  └──────────────┘   └──────────────┘   └──────────────┘    │
│                                                              │
│  ✅ Each worker has isolated DOM - no cross-request leaks!  │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

### Worker Pool Usage

```typescript
import { createSSRWorkerPool } from '@pithyjs/ssr/server';

// Create a pool (defaults to os.availableParallelism() workers)
const pool = createSSRWorkerPool();

// Express/Fastify handler
app.get('*', async (req, res) => {
  try {
    const result = await pool.render({
      url: req.url,
      // Path to compiled JS (workers can't import .ts without a loader)
      componentPath: './dist/App.js',
      context: { user: req.user },
    });

    if (result.redirectTo) {
      return res.redirect(result.status, result.redirectTo);
    }

    res.status(result.status).send(result.html);
  } catch (error) {
    res.status(500).send('SSR Error');
  }
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  await pool.shutdown();
  process.exit(0);
});
```

### Worker Pool Options

| Option | Type | Default | Description |
| ------ | ---- | ------- | ----------- |
| `poolSize` | `number` | `os.availableParallelism()` | Number of workers in the pool |
| `renderTimeout` | `number` | `30000` | Max render time (ms) before timeout |
| `maxRendersPerWorker` | `number` | `1000` | Renders before worker recycling |

### Worker Pool Features

- **Request Queuing** - Requests queue when all workers are busy
- **Worker Recycling** - Workers are replaced after max renders to prevent memory leaks
- **Timeout Handling** - Stuck workers are terminated and replaced
- **Graceful Shutdown** - All pending requests are rejected cleanly
- **Statistics** - Monitor pool health via `getStats()`

### When to Use Worker Pool

| Scenario | Recommendation |
| -------- | -------------- |
| Low traffic (<10 req/s) | Use `renderToString()` directly |
| Medium traffic (10-100 req/s) | Consider worker pool |
| High traffic (>100 req/s) | Use worker pool |
| Serverless (Lambda, Vercel) | Use `renderToString()` (cold starts) |

## PithyApp (Request → Response Boundary)

`PithyApp` wraps the entire SSR pipeline (`renderRoute()` + `htmlShell()`) behind a Web Standard `Request → Response` interface. This is the **top-level public API** that framework adapters (Node.js, serverless) and `@pithyjs/server` (V0.2) consume.

For architectural decisions and the three-layer server design, see [Server Architecture](../../../../docs/ssr/server-architecture.md).

### Why PithyApp?

Without `PithyApp`, every server handler must manually call `renderRoute()`, check for redirects, call `htmlShell()`, build response headers, and handle errors. `PithyApp` does all of this in a single `render()` call, with middleware support for cross-cutting concerns (auth, timing, logging).

### How It Works

```text
Request
  │
  ▼
┌──────────────────────────────────────────────┐
│  Middleware Chain (Koa onion model)           │
│                                              │
│  middleware[0] → middleware[1] → coreRender() │
│  (first added = outermost)                   │
└──────────────────────┬───────────────────────┘
                       │
                       ▼
┌──────────────────────────────────────────────┐
│  coreRender()                                │
│                                              │
│  1. Extract URL from request                 │
│  2. renderRoute() or pool.render()           │
│  3. Redirect? → Response(302, Location)      │
│  4. Else → htmlShell() → Response(200, HTML) │
│  5. Set Cache-Control, X-Render-Time headers │
└──────────────────────────────────────────────┘
                       │
                       ▼
                   Response
```

### createApp API

```typescript
import { createApp } from '@pithyjs/ssr/server';

const app = createApp({
  routes,                             // Route tree from router manifest
  App,                                // Root component
  entryClient: '/entry-client.js',    // Client hydration script
  styles: ['/styles.css'],            // Optional stylesheets
  preloads: [                         // Optional resource hints
    { href: '/fonts/inter.woff2', as: 'font', type: 'font/woff2' },
  ],
  defaultHead: { title: 'My App' },   // Site-wide head defaults
  appId: 'app',                       // Container ID (default: 'app')
  loaderTimeout: 30000,               // Loader timeout in ms
  continueOnError: false,             // Stop on loader error
  workerPool: false,                  // Enable worker pool for concurrency
});
```

### PithyAppOptions

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `routes` | `RouteNode[]` | Required | Route tree from router manifest |
| `App` | `Component` | Required | Root component to render |
| `entryClient` | `string` | Required | Client entry script path |
| `styles` | `string[]` | `[]` | Stylesheets to include |
| `preloads` | `PreloadHint[]` | `[]` | Resource preload hints |
| `defaultHead` | `Partial<HeadState>` | - | Site-wide head defaults (merged with per-route `head()` calls) |
| `appId` | `string` | `'app'` | App container element ID |
| `workerPool` | `boolean \| SSRWorkerPoolOptions` | `false` | Enable worker pool for concurrent rendering |
| `loaderTimeout` | `number` | `30000` | Loader execution timeout (ms) |
| `continueOnError` | `boolean` | `false` | Continue rendering after loader error |
| `componentPath` | `string` | - | Path to App module (required when `workerPool` is enabled) |
| `routeManifestPath` | `string` | - | Path to route manifest module (recommended with `workerPool`) |

### PithyApp Methods

| Method | Signature | Description |
|--------|-----------|-------------|
| `use` | `(middleware: PithyMiddleware) => this` | Add middleware (chainable) |
| `render` | `(request: Request) => Promise<Response>` | Render a request to a Response |
| `warmup` | `() => Promise<void>` | Pre-warm (no-op currently, reserved for future use) |
| `shutdown` | `() => Promise<void>` | Release resources (safe to call multiple times) |
| `getStats` | `() => WorkerPoolStats \| undefined` | Worker pool stats (undefined if no pool) |

### Middleware

Middlewares follow a Koa-style onion model. Each receives the request and a `next()` function:

```typescript
// Authentication
app.use(async (request, next) => {
  const session = await getSession(request);
  if (!session && isProtectedRoute(request.url)) {
    return new Response(null, {
      status: 302,
      headers: { Location: '/login' },
    });
  }
  return next();
});

// Timing
app.use(async (request, next) => {
  const start = Date.now();
  const response = await next();
  console.log(`${request.url} took ${Date.now() - start}ms`);
  return response;
});
```

### Error Handling

- **Shutdown guard**: `render()` after `shutdown()` **throws** (programming error)
- **Runtime errors**: Caught and returned as `Response(500, text/plain)`
- **Middleware errors**: Caught by the same boundary → 500 Response

### Usage with Adapters

```typescript
import { createApp } from '@pithyjs/ssr/server';

// 1. Create app
const app = createApp({ routes, App, entryClient: '/entry-client.js' });

// 2. Handle requests (in a Node.js adapter, for example)
const response = await app.render(new Request('http://localhost/dashboard'));

// 3. Graceful shutdown
await app.shutdown();
```

For production deployment patterns, see [Server Architecture: Layer 3](../../../../docs/ssr/server-architecture.md#layer-3-production-adapters).

### Component Context Isolation

In addition to DOM isolation, the SSR runtime provides **component context isolation** using AsyncLocalStorage. This ensures that component-level data (props, signals, imported components) doesn't leak between concurrent requests.

```typescript
// The core html() function automatically uses isolated context in SSR:
// 1. AsyncLocalStorage provides the base context (per-request)
// 2. Global context handles nested component updates within a render
// 3. Local context from html() call takes priority

// This is handled automatically - just use html() normally:
function MyComponent() {
  return html`<Button label="Click me" />`;
}
```

The component context isolation uses:

- `runWithComponentContext()` - Wraps each render in isolated context
- `getComponentContext()` - Accesses the current request's context
- An internal component context getter that is installed automatically when `context.ts` is loaded (no manual setup required)

## Dev Workflow (Vite SSR Plugin)

During development, the `pithySSR` Vite plugin bridges the dev server and the SSR runtime. It intercepts HTML requests, loads `entry-server.ts` with HMR support, and serves rendered HTML.

### How It Works

```text
Browser Request (GET /)
  │
  ▼
Vite Dev Server
  │
  ├─ Static assets (.js, .css, .png) → Served by Vite
  ├─ Vite internals (/@vite/, /@fs/) → Handled by Vite
  │
  └─ HTML requests (Accept: text/html or */*) → SSR middleware
       │
       ▼
  ┌────────────────────────────────────┐
  │  1. ssrLoadModule(entry-server.ts) │  ← HMR-aware loading
  │  2. module.render(url)             │  ← Calls renderRoute()
  │  3. transformIndexHtml(url, html)  │  ← Injects /@vite/client
  │  4. Send response                 │
  └────────────────────────────────────┘
```

### Setup

```typescript
// vite.config.ts
import { pithySSR } from '@pithyjs/vite-plugin';

export default defineConfig({
  plugins: [
    // Conditionally enable SSR via environment variable
    ...(process.env.SSR === 'true'
      ? [pithySSR({
          entry: 'src/entry-server.ts', // default
          exclude: ['/api/'],           // skip SSR for API routes
          debug: true,                  // log SSR requests
        })]
      : []),
  ],
});
```

```jsonc
// package.json scripts
{
  "dev": "vite",          // Normal client-side dev server
  "dev:ssr": "SSR=true vite" // Dev server with SSR enabled
}
```

### entry-server.ts Contract

The entry module loaded by `ssrLoadModule()` must export a `render` function:

```typescript
// src/entry-server.ts
import { renderRoute, htmlShell } from '@pithyjs/ssr/server';

export async function render(url: string): Promise<{
  html: string;
  status: number;
  headers: Record<string, string>;
}> {
  const result = await renderRoute({ url, App, routes });

  if (result.redirectTo) {
    return { html: '', status: result.status, headers: { Location: result.redirectTo } };
  }

  const html = htmlShell({
    html: result.html,
    head: result.head,
    state: result.state,
    scripts: ['/src/entry-client.ts'],
  });

  return { html, status: result.status, headers: {} };
}
```

### Key Features

- **HMR support**: `ssrLoadModule()` reloads the entry on file changes — no server restart needed
- **Pre-middleware pattern**: SSR runs BEFORE Vite's SPA fallback; `shouldSkipSSR()` delegates assets and Vite internals to Vite's built-in handlers
- **Error overlay**: Styled dark-theme error page with stack trace and troubleshooting hints
- **Smart request filtering**: Skips Vite internals, file extensions, and non-HTML requests automatically

See [Vite SSR Plugin](../../../../packages/vitePlugins/src/ssrPlugin/plugin.ts) for the implementation.

## See Also

- [SSG Build Pipeline](../build/README.md) - Static Site Generation (pre-render at build time)
- [Main Entry](../../index.ts) - `head()`, `renderHead()`, `renderHtmlAttrs()` (import from `@pithyjs/ssr`)
- [Client Hydration](../client/README.md) - Client-side hydration
- [Types](../shared/types.ts) - Type definitions
- [Implementation Plan](../../../../docs/ssr/implementation-plan.md) - Full SSR roadmap
