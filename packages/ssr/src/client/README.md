# SSR Client Hydration

The client module provides **hydration** capabilities - attaching interactivity to server-rendered HTML. This module is designed to be **minimal** for small bundle impact.

## Overview

When a page is server-rendered (SSR), the browser receives complete HTML that displays immediately. The client module then:

1. **Reads serialized state** from the HTML (loader data, URL, etc.)
2. **Hydrates** the page - re-runs the component tree, replacing SSR content with a live DOM
3. **Marks hydration complete** - enables full client-side navigation

```
┌─────────────────────────────────────────────────────────────┐
│                     HYDRATION FLOW                          │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  1. Browser receives HTML (already rendered)                │
│     ┌──────────────────────────────────────────────────┐   │
│     │  <html>                                          │   │
│     │    <body>                                        │   │
│     │      <div id="app"><!-- SSR content --></div>    │   │
│     │      <script>window.__PITHY__ = {...}</script> │   │
│     │      <script src="entry-client.js"></script>     │   │
│     │    </body>                                       │   │
│     │  </html>                                         │   │
│     └──────────────────────────────────────────────────┘   │
│                    ↓                                        │
│  2. entry-client.js executes                               │
│                    ↓                                        │
│  3. hydrate(App, { target }) runs:                         │
│     a. Reads state from window.__PITHY__                 │
│     b. Sets __PITHY_HYDRATING__ = true                   │
│     c. Executes App() → gets live DOM tree                 │
│     d. Replaces SSR content with live tree                 │
│     e. Waits for the route, if a router outlet is named  │
│     f. Sets __PITHY_HYDRATED__ = true                    │
│     g. Dispatches 'pithy:hydrated' event                 │
│                    ↓                                        │
│  4. App is now fully interactive                           │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

## Key Concepts

### Replay Hydration

PithyJS uses a **replay** strategy rather than DOM-walking hydration:

1. The full `App()` component is re-executed on the client
2. This produces a live DOM tree with signal bindings and event listeners
3. The SSR-rendered content is replaced with this live tree

This approach is simpler and more reliable than walking existing DOM nodes. The trade-off is a brief flash where SSR content is swapped for the live tree, but since both render the same markup, this is visually imperceptible.

### Serialized State

The server embeds state in the HTML as a script tag:

```html
<script>
  window.__PITHY__ = {
    "url": "/dashboard",
    "params": { "id": "123" },
    "loaderData": {
      "user": { "name": "Alice" },
      "posts": [...]
    },
    "timestamp": 1706123456789,
    "version": "0.1.0"
  };
</script>
```

This allows the client to:
- Skip re-fetching data that was already loaded on server
- Initialize signals with correct values
- Avoid hydration mismatches

### Hydration Markers

Three global flags track hydration state:

| Flag | Meaning |
|------|---------|
| `window.__PITHY__` | SSR state exists (page was server-rendered) |
| `globalThis.__PITHY_HYDRATING__` | Hydration is in progress (component being executed) |
| `window.__PITHY_HYDRATED__` | Hydration is complete |

The `__PITHY_HYDRATING__` flag is set **only** during the `App()` call inside `hydrate()`. Components can check this flag to behave differently during hydration vs normal client-side rendering.

## API

### hydrate(App, options)

Hydrate SSR-rendered HTML with interactivity.

**Signature:** `(App: Component, options: HydrateOptions) => void`

```typescript
import { hydrate } from '@pithyjs/ssr/client';
import App from './App';

hydrate(App, {
  target: document.getElementById('app')!,
  state: readState(),
  onHydrated: () => console.log('Ready!'),
  onError: (err) => console.error('Hydration failed:', err),
});
```

**Parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `App` | `Component` | Root component function `() => { el: HTMLElement }` |
| `options.target` | `HTMLElement` | Container element to hydrate into |
| `options.state` | `SerializedState?` | Explicit state (falls back to `readState()`) |
| `options.outletSelector` | `string?` | The outlet of a router you mount after hydration. It keeps its server-rendered content until the router replaces it, unless `App` has already filled it. `bootstrap` sets this for you |
| `options.onHydrated` | `() => unknown?` | Called once the app is mounted. Mount your router here and return its `ready()`, so that `pithy:hydrated` waits for the route |
| `options.onError` | `(error: Error) => void?` | Called on hydration failure |

**Behavior:**

1. **State resolution** - Uses explicit `options.state` if provided, otherwise calls `readState()`. The resolved state is written to `window.__PITHY__` so `App()` and helpers can read it.
2. **Double-hydration guard** - If `__PITHY_HYDRATED__` is already `true`, logs a warning and returns early
3. **Safety warnings** - In development, warns on version mismatch or stale state (older than 1 hour)
4. **SSR snapshot** - Saves `target.innerHTML` before modifying DOM
5. **Component execution** - Sets `__PITHY_HYDRATING__` flag, calls `App()`, mounts result. With `outletSelector`, the server-rendered content stays in the empty outlet until the router replaces it: with the page, or, on a route that has a loader and the default `loadingPolicy: 'replace'`, first with its loading view. Give such a route a `loading.ts` that matches the server-rendered content, or another `loadingPolicy`, to avoid a visible change
6. **Completion** (isolated from hydration try/catch) - Sets `__PITHY_HYDRATED__`, dispatches `pithy:hydrated`, then calls `onHydrated`. With `outletSelector`, the page is not live until the router fills the outlet, even if the server left it empty, so `onHydrated` runs first, and the flag and the event wait for the promise it returns. A promise that resolves to `false` (the page never went live) sends no event. A throwing `onHydrated` propagates to the caller and a rejected promise is logged with `console.error`; neither triggers SSR rollback, and with `outletSelector` neither sends the event, so the app may be started again. The next start destroys the app this one mounted.

`await bootstrap(...)` does not wait for that moment: it resolves once the app is mounted, because a page's chunk may import the entry that is waiting. To run code when the page is interactive, check `isHydrated()` and, if it is still `false`, listen for `pithy:hydrated` ([example](#waiting-for-hydration)): the event is sent once, so a listener added later misses it. If a navigation replaces the first one and shows no page (a guard denies it, or no route matches), the router opens the first page again, at most three times. If the page still has not shown, or its own guard denies it, no event is sent and the app may be started again. The router keeps running, so the next link the visitor follows works. If no route matches the first URL, as on a static `404.html`, the exported content stays as it is and the event is sent.

**Error handling:**

```
hydrate() fails
     ↓
┌─ onError provided? ─────────────────────────────┐
│                                                   │
│  YES                          NO                  │
│   ↓                            ↓                  │
│  Restore SSR HTML          Restore SSR HTML       │
│  Call onError(err)         Re-throw error         │
│   ↓                        (caller's problem)     │
│  Attempt fresh App()                              │
│   ↓                                               │
│  ┌─ Success? ──────────┐                         │
│  │ YES → Mount, mark   │                         │
│  │       hydrated       │                         │
│  │ NO  → Restore SSR   │                         │
│  │       HTML (static)  │                         │
│  └─────────────────────┘                         │
└───────────────────────────────────────────────────┘
```

When `onError` is provided, hydration failure triggers automatic recovery:
1. SSR content is restored as a safety net
2. `onError` is called with the error
3. A **fresh client-side remount** is attempted (without the `__PITHY_HYDRATING__` flag)
4. If the remount succeeds, the app becomes fully interactive
5. If the remount also fails, SSR content is restored so the user sees the static page

### readState()

Read the serialized state from `window.__PITHY__`.

```typescript
import { readState } from '@pithyjs/ssr/client';

const state = readState();
if (state) {
  console.log('SSR state found:', state.url);
  console.log('Loader data:', state.loaderData);
}
```

Returns `undefined` if no state is present or if called on the server (`typeof window === 'undefined'`).

### isHydrating()

Check if the app is currently in hydration mode (SSR state exists but hydration hasn't completed).

```typescript
import { isHydrating } from '@pithyjs/ssr/client';

if (isHydrating()) {
  // Skip certain client-only operations during hydration
  console.log('Hydrating from SSR...');
}
```

Returns `true` when `window.__PITHY__` exists and `window.__PITHY_HYDRATED__` is not yet `true`.

### isHydrated()

Check if hydration has completed.

```typescript
import { isHydrated } from '@pithyjs/ssr/client';

if (isHydrated()) {
  // App is fully interactive
  console.log('Hydration complete!');
}
```

## Events

### `pithy:hydrated`

A `CustomEvent` dispatched on `window` when hydration completes successfully. This fires both on normal hydration success and on successful fallback remount after a hydration error.

```typescript
window.addEventListener('pithy:hydrated', () => {
  // Safe to initialize third-party scripts, analytics, etc.
  analytics.init();
});
```

## Usage Examples

### Entry Client File

```typescript
// entry-client.ts
import { hydrate, readState } from '@pithyjs/ssr/client';
import App from './App';

const state = readState();

if (state) {
  // Server-rendered page - hydrate
  hydrate(App, {
    target: document.getElementById('app')!,
    state,
    onHydrated: () => {
      console.log('App hydrated successfully');
    },
    onError: (err) => {
      // Log error - hydrate() will attempt recovery automatically
      console.error('Hydration failed, attempting recovery:', err);
    },
  });
} else {
  // Client-only rendering (fallback)
  const result = App();
  document.getElementById('app')!.appendChild(result.el);
}
```

### Conditional Logic Based on Hydration

```typescript
import { isHydrating, isHydrated } from '@pithyjs/ssr/client';

function MyComponent() {
  // Skip animations during hydration
  if (isHydrating()) {
    return html`<div class="no-animation">...</div>`;
  }

  // Full animations after hydration
  return html`<div class="animated">...</div>`;
}
```

### Waiting for Hydration

```typescript
import { isHydrated } from '@pithyjs/ssr/client';

function initAnalytics() {
  // Wait for hydration before initializing analytics
  if (!isHydrated()) {
    window.addEventListener('pithy:hydrated', initAnalytics);
    return;
  }

  // Safe to initialize
  analytics.init();
}
```

### Error Handling with Logging

```typescript
import { hydrate } from '@pithyjs/ssr/client';
import App from './App';

hydrate(App, {
  target: document.getElementById('app')!,
  onError: (err) => {
    // Report to error tracking service
    errorTracker.report(err, { context: 'ssr-hydration' });
    // hydrate() will attempt a fresh client remount after this callback
  },
  onHydrated: () => {
    // This fires on success OR on successful fallback remount
    performance.mark('hydration-complete');
  },
});
```

## Bundle Size Considerations

This module is designed to be **minimal**:

| Target | Size |
|--------|------|
| Client hydration code | <2KB gzipped |

We achieve this by:
- No heavy dependencies
- Tree-shakeable exports
- Separating server/client code paths

## Implementation Status

| Feature | Status |
|---------|--------|
| readState() | ✅ Implemented |
| isHydrating() | ✅ Implemented |
| isHydrated() | ✅ Implemented |
| hydrate() | ✅ Implemented |
| Signal restoration | ✅ Via replay |
| Event listener attachment | ✅ Via replay |
| Error recovery (fallback remount) | ✅ Implemented |
| Double-hydration prevention | ✅ Implemented |
| Version mismatch warnings | ✅ Implemented |
| Stale state warnings | ✅ Implemented |

## Types

```typescript
interface SerializedState {
  url: string;
  params: Record<string, string>;
  query: Record<string, string>;
  loaderData: Record<string, unknown>;
  timestamp: number;
  version: string;
}

interface HydrateOptions {
  target: HTMLElement;
  state?: SerializedState;
  outletSelector?: string;
  onHydrated?: () => unknown;
  onError?: (error: Error) => void;
}
```

The `Component` type from `@pithyjs/core`:

```typescript
type Component = () => { el: Node; destroy?: () => void };
```

`el` is any DOM node, not only an element or fragment — a component returning
`document.createTextNode('hi')` has always rendered correctly, and the type now
says so.

## Constants

| Constant | Value | Purpose |
|----------|-------|---------|
| `STATE_VAR_NAME` | `'__PITHY__'` | Window property for serialized state |
| `HYDRATED_FLAG` | `'__PITHY_HYDRATED__'` | Window property for completion flag |
| `SSR_VERSION` | `'0.1.0'` | Version for state compatibility |
| `STALE_THRESHOLD_MS` | `3600000` (1 hour) | Max age before state is warned as stale, in development |

## Best Practices

1. **Always provide `onError`** - Without it, hydration errors are re-thrown and unhandled. With it, automatic fallback recovery kicks in.
2. **Check for SSR state first** - Decide hydration vs client-only rendering based on `readState()`.
3. **Skip expensive operations during hydration** - Use `isHydrating()` to defer animations, analytics, third-party scripts.
4. **Listen for `pithy:hydrated`** - Use the custom event for lazy initialization that should wait until the app is interactive.
5. **Match server/client versions** - A version mismatch warning indicates the server-rendered HTML and client code may be out of sync.

## See Also

- [Shared Module](../shared/README.md) - Head API and shared types
- [Server Runtime](../server/README.md) - Server-side rendering
- [SSG Build Pipeline](../build/README.md) - Static Site Generation (produces HTML that hydration consumes)
- [Types](../shared/types.ts) - Type definitions
- [Implementation Plan](../../../../docs/ssr/implementation-plan.md) - Full SSR roadmap
