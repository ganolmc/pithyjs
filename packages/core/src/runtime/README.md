# Runtime System

**Module**: `@pithyjs/core/runtime`
**Category**: Core Runtime

## Overview

The runtime system provides utilities for component execution, lazy loading, async state, and module caching. It bridges the gap between compiled templates and the reactive signal system.

## Lazy Loading

Lazy loading allows you to defer loading of components until they're needed, improving initial page load performance. Components are loaded on-demand based on visibility or conditional triggers.

### Core Concepts

1. **LazyHandle** - A wrapper around a dynamic import that tracks loading state
2. **@defer directive** - Template directive that triggers lazy loading
3. **Module cache** - Caches loaded modules to prevent duplicate fetches

### Basic Usage

```typescript
import { lazy, preloadLazy } from '@pithyjs/core';

// Create a lazy-loaded component
const HeavyChart = lazy(() => import('./HeavyChart.pithy'));

// Use in template with @defer directive
html`
  <div @defer="visible" @load="HeavyChart">
    <div slot="placeholder">Loading chart...</div>
  </div>
`;
```

### The `lazy()` Function

Creates a `LazyHandle` that wraps a dynamic import.

```typescript
import { lazy } from '@pithyjs/core';

// Basic usage
const MyComponent = lazy(() => import('./MyComponent.pithy'));

// With options
const HeavyComponent = lazy(() => import('./Heavy.pithy'), {
  key: 'lazy-heavy',           // Custom cache key
  timeoutMs: 10000,            // Timeout (default: 30s)
  priority: 'high',            // 'high' | 'low' (default: 'low')
  onError: (err) => {          // Error callback
    console.error('Load failed:', err);
  }
});
```

#### LazyOptions

| Option      | Type              | Default        | Description                                       |
| ----------- | ----------------- | -------------- | ------------------------------------------------- |
| `key`       | `string`          | auto-generated | Custom cache key (should start with `lazy-`)      |
| `timeoutMs` | `number`          | `30000`        | Timeout before load fails                         |
| `priority`  | `'high' \| 'low'` | `'low'`        | Loading priority (low uses `requestIdleCallback`) |
| `onError`   | `(err) => void`   | -              | Callback when loading fails                       |

### LazyHandle API

The `lazy()` function returns a `LazyHandle` with these properties:

```typescript
interface LazyHandle<T> {
  // Unique key for module cache
  readonly key: string;

  // Trigger the load (idempotent, returns cached promise)
  load: () => Promise<T>;

  // Reactive loading state signal
  state: Signal<'idle' | 'loading' | 'loaded' | 'error'>;

  // Resolved module (undefined until loaded)
  module: T | undefined;

  // Error if load failed
  error: Error | undefined;

  // Cancel an in-flight load
  cancel: () => void;

  // Retry after an error
  retry: () => Promise<T>;

  // Loading priority
  readonly priority: 'high' | 'low';
}
```

#### Reactive State

The `state` signal enables reactive UI updates:

```typescript
const Chart = lazy(() => import('./Chart.pithy'));

effect(() => {
  const currentState = Chart.state();
  console.log('Chart loading state:', currentState);
  // 'idle' -> 'loading' -> 'loaded' (or 'error')
});
```

### The `@defer` Directive

Controls when lazy components load. Requires `@load` to specify the LazyHandle.

#### Visibility Trigger

Load when element scrolls into viewport (uses IntersectionObserver):

```typescript
html`
  <div @defer="visible" @load="HeavyChart">
    <div slot="placeholder">
      <div class="skeleton-chart"></div>
    </div>
    <div slot="error">Failed to load chart</div>
  </div>
`;
```

#### Conditional Trigger

Load when a boolean condition becomes true:

```typescript
const showDetails = signal(false);

html`
  <button @click="() => showDetails.set(true)">Show Details</button>

  <div @defer="when" @when="showDetails()" @load="DetailsPanel">
    <div slot="placeholder">Loading...</div>
  </div>
`;
```

**Important**: When `@when` condition becomes `false`, the component is destroyed (not hidden). The next time the condition becomes `true`, a new instance is created (the chunk is cached, so this is fast).

#### Directive Attributes

| Attribute         | Values                  | Description                                |
| ----------------- | ----------------------- | ------------------------------------------ |
| `@defer`          | `"visible"` \| `"when"` | Trigger mode                               |
| `@load`           | `LazyHandle`            | Component to load                          |
| `@when`           | `boolean expression`    | Condition for `@defer="when"`              |
| `@placeholder`    | `string \| Component`   | Loading placeholder (deprecated, use slot) |
| `@defer-priority` | `"high"` \| `"low"`     | Override loading priority                  |
| `@defer-timeout`  | `number`                | Override timeout (ms)                      |

#### Slots

Use named slots for placeholder and error content:

```typescript
html`
  <div @defer="visible" @load="MyComponent">
    <!-- Shown while loading -->
    <div slot="placeholder">
      <span class="spinner"></span>
      Loading...
    </div>

    <!-- Shown on error -->
    <div slot="error">
      <p>Failed to load component</p>
      <button @click="MyComponent.retry()">Retry</button>
    </div>
  </div>
`;
```

### Preloading

Preload components before they're triggered (e.g., on hover):

```typescript
import { lazy, preloadLazy } from '@pithyjs/core';

const UserProfile = lazy(() => import('./UserProfile.pithy'));

// Preload on link hover
html`
  <a
    href="/profile"
    @mouseenter="() => preloadLazy(UserProfile)"
  >
    View Profile
  </a>
`;
```

### Integration with Router

The router can prefetch lazy chunks when prefetching routes:

```typescript
// routes/dashboard/+config.ts
import { lazy } from '@pithyjs/core';

// Lazy components used in this route
const Analytics = lazy(() => import('./Analytics.pithy'), { key: 'lazy-analytics' });
const Reports = lazy(() => import('./Reports.pithy'), { key: 'lazy-reports' });

// Prefetch these chunks when route is prefetched
export const prefetchChunks = [
  () => Analytics.load(),
  () => Reports.load()
];
```

When the router prefetches `/dashboard`, it will also prefetch the Analytics and Reports chunks.

### Loading Priority

Control when lazy loads execute:

```typescript
// High priority - loads immediately
const Critical = lazy(() => import('./Critical.pithy'), {
  priority: 'high'
});

// Low priority - uses requestIdleCallback (default)
const NonCritical = lazy(() => import('./NonCritical.pithy'), {
  priority: 'low'
});
```

You can also override priority in the template:

```typescript
html`
  <div @defer="visible" @load="MyComponent" @defer-priority="high">
    <div slot="placeholder">Loading...</div>
  </div>
`;
```

### Error Handling

#### Using Error Slot

```typescript
html`
  <div @defer="visible" @load="RiskyComponent">
    <div slot="placeholder">Loading...</div>
    <div slot="error">
      <p>Something went wrong</p>
      <button @click="RiskyComponent.retry()">Try Again</button>
    </div>
  </div>
`;
```

#### Using Error Boundary

Lazy loading errors propagate to the nearest `@error` boundary:

```typescript
const errorSignal = signal<Error | null>(null);

html`
  <div @error="errorSignal">
    <div @defer="visible" @load="MayFailComponent">
      <div slot="placeholder">Loading...</div>
    </div>

    <div @fallback>
      Error: {{ errorSignal()?.message }}
    </div>
  </div>
`;
```

#### Using onError Callback

```typescript
const Chart = lazy(() => import('./Chart.pithy'), {
  onError: (error) => {
    // Log to error tracking service
    errorTracker.capture(error);
  }
});
```

### Events

Lazy loading dispatches custom events:

```typescript
html`
  <div
    @defer="visible"
    @load="MyComponent"
    @loaded="handleLoaded"
    @error="handleError"
  >
    <div slot="placeholder">Loading...</div>
  </div>
`;
```

```typescript
function handleLoaded(event: CustomEvent) {
  const { ttiMs, chunkId } = event.detail;
  console.log(`Loaded ${chunkId} in ${ttiMs}ms`);
}

function handleError(event: CustomEvent) {
  const { error, retry } = event.detail;
  console.error('Load failed:', error);
  // event.detail.retry() to retry
}
```

### Module Cache

The module cache prevents duplicate fetches and stores loaded modules:

```typescript
import { getModuleRecord, invalidateModule, clearModuleCache } from '@pithyjs/core';

// Check if a module is cached
const record = getModuleRecord('component:lazy-chart');
if (record?.status === 'resolved') {
  console.log('Chart is cached:', record.value);
}

// Invalidate a specific module (forces re-fetch)
invalidateModule('component:lazy-chart');

// Clear entire cache (useful for HMR)
clearModuleCache();
```

### SSR Considerations

A template compiled ahead of time never starts a load on the server. It renders the pending state:

| Trigger | Server output |
| --- | --- |
| `@defer="visible"` | the placeholder |
| `@defer="when"` | nothing; the client shows the placeholder when it starts loading |

A component `@placeholder` renders like any other component: if it crashes, the nearest `@error` boundary handles it, or the render fails. So does an error in the expression itself, such as `@placeholder="user.Skeleton"` when `user` is null; an expression with no component renders nothing. With `when` it does not run. A template compiled at runtime can still start a load on the server, with `@defer="when"`, a true condition and high priority.

A slot written as an `@if`, `@for` or `@switch` keeps updating while the component loads, and `@placeholder` shows while that slot is empty. Put `slot` on the branch, loop or case itself, or on an element around it; one nested in another branch or loop is taken as it first renders.

In a table, the server puts a text or component placeholder in the row and cell it needs, so the parsed page keeps it there. A `<p @fallback>` cannot hold a placeholder with a block element such as `<section>`: parsing ends the paragraph there, and the placeholder shows outside the hidden fallback. Use a `<div @fallback>`; dev warns.

The error slot is hidden in both. `data-defer-id` and `data-defer-state` are written as on the client. A static page without `--hydrate` keeps the placeholder, because nothing loads the component.

## Async State (`createResource` / `createAction`)

Two primitives turn an async call into reactive state, so templates bind to
loading and error states instead of the app hand-rolling `isLoading` booleans
around every `await`.

- **`createResource`** — a _read_ (query). Runs on creation, re-runs on `refetch()`.
- **`createAction`** — a _write_ (mutation). Never runs on its own; only `run()` triggers it.

They share one internal engine (`resource/engine.ts`); everything that differs
between them is a default. `createAction` is deliberately not called
`createMutation` — "mutation" already means something else in the site-builder
vocabulary.

### `createResource`

```ts
import { createResource, onDestroy } from '@pithyjs/core';

const user = createResource(signal =>
  fetch('/api/me', { signal }).then(r => r.json())
);

// Reactive reads — usable directly in a template
user.status(); // 'idle' | 'loading' | 'success' | 'error'
user.loading(); // boolean
user.data(); // User | undefined
user.error(); // unknown | undefined

await user.refetch();

// Required teardown
onDestroy(() => user.destroy());
```

`ResourceOptions`:

| Option             | Default | Meaning                                                                                                  |
| ------------------ | ------- | -------------------------------------------------------------------------------------------------------- |
| `immediate`        | `true`  | Fetch as soon as the resource is created                                                                 |
| `keepPreviousData` | `false` | Keep the last successful `data` readable while a refetch is in flight — **and after that refetch fails** |

`keepPreviousData` retention survives failure, not just latency: a failed refetch
sets `status` to `'error'` and populates `error`, but leaves the previous success
value in `data()`. Only a later success or an explicit `reset()` clears it. Render
on `status`, not on `data() !== undefined`, or a view will show stale content
beside a fresh error without meaning to. This is what makes a transient refetch
failure non-destructive, but it has to be handled on purpose.

The fetcher receives an `AbortSignal` that is aborted on refetch, `reset()` and
`destroy()`. Forwarding it is a courtesy optimisation only — correctness comes
from a generation counter, so a stale response loses even if the fetcher ignores
aborts entirely.

### `createAction`

```ts
import { createAction, onDestroy } from '@pithyjs/core';

const save = createAction((draft: Draft) =>
  fetch('/api/posts', { method: 'POST', body: JSON.stringify(draft) })
);

const result = await save.run(draft); // never rejects
if (result.ok) toast('Saved');
else if (!result.dropped) toast(String(result.error));

save.pending(); // boolean, reactive
onDestroy(() => save.destroy());
```

`ActionOptions`:

| Option             | Default  | Meaning                                                                                                                                                                                        |
| ------------------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `overlap`          | `'drop'` | `'drop'` ignores a `run()` issued while one is in flight (a double-clicked submit fires once); `'restart'` supersedes the older run                                                            |
| `keepPreviousData` | `true`   | Keep the last successful `data` readable while the next run is in flight — **and after that run fails**, since a failure never clears `data`. Only a subsequent success or `reset()` clears it |

### Results are resolved, not thrown

`run()` and `refetch()` always **resolve** an `ActionResult`:

```ts
type ActionResult<T, E = unknown> =
  | { ok: true; data: T }
  | { ok: false; dropped: false; error: E }
  | { ok: false; dropped: true };
```

`dropped: true` means no state was written: the run was superseded, dropped by
the overlap policy, issued after `destroy()`, or suppressed under **any** server
render — static generation _and_ per-request dynamic SSR alike (see
[Server-rendering behaviour](#server-rendering-behaviour)). Errors are carried
**by reference** with `E = unknown` — a thrown string, `Response`, or typed
failure envelope survives unwrapped.

This diverges from the router's `executeLoader()`, which rejects on failure. A
failed request here is an ordinary UI state, not an exception; rejections stay
reserved for bugs.

### Two guarantees that are easy to assume and easy to break

**A throwing subscriber cannot corrupt the result.** Signal writes re-enter your
code — `set()` invokes `.subscribe()` listeners synchronously, and `batch()`
flushes effects on its way out — and a throw from an effect or listener
propagates back into the engine once the rest have been notified. Those writes are isolated: a successful fetch
still reports success, the promise still resolves, and the throw is reported via
`console.error` rather than re-raised (an uncaught exception would take down the
host over a fault the engine has already contained). Fix the subscriber; the
resource is fine.

**`reset()` does not disarm `overlap: 'drop'`.** Resetting abandons the
_result_, but it cannot recall a request already sent — an action's performer
never receives the `AbortSignal`. So while the performer is still running, a
further `run()` is still dropped:

```ts
save.run();            // POST in flight
save.reset();          // status back to 'idle' — but the POST is still out there
const r = await save.run();
r.dropped; // true — guarded, so no duplicate record
```

Once the performer genuinely settles, the guard disarms and the next `run()`
proceeds. `status` and the drop guard answer different questions: what the UI
should show, and whether user code is still executing.

### Server-rendering behaviour

Under **any** server render `createResource` does **not** call its fetcher and
stays at `'idle'` — deliberately not `'loading'`, so a prerendered page ships idle
markup rather than a spinner frozen into the HTML. `refetch()` is inert there too,
resolving `{ ok: false, dropped: true }`.

**This covers static generation _and_ per-request dynamic SSR.** The gate is
`isSSRMode()`; `@pithyjs/ssr` sets `__PITHY_SSR__` inside `setupEnvironment()`,
which every `renderToString()` runs, not only the SSG build.

Suppression is correct for both, because component-level fetching was never the
server data path. The renderer awaits **route loaders**, which it discovers
declaratively from the route tree (`extractLoadersFromRouteTree`) and serializes
into the HTML. A resource constructed inside a component body during a render is
invisible to it, so a resource that did fire could never contribute to the output
— it would only stall the render or, at build time, bake session-less data into a
shared static file. **Server-side data belongs in a loader.**

The flag is read at call time, never cached in a module const, because it toggles
per render while modules stay cached across renders in one process.

`createAction` has no static-generation special case: it only runs from an
explicit call, and prerendering never issues one.

### `destroy()` is required

Both handles expose `destroy()`, and calling it from the owning component's
cleanup is part of the contract, not an optimisation:

- `onCleanup()` outside an effect is a **silent no-op**, so a primitive created
  in a plain component body gets no automatic teardown. (Both primitives still
  register `onCleanup(destroy)` as best effort for the case where construction
  happens inside an effect.)
- Disposing an effect does **not** stop an in-flight promise from writing signals
  afterwards.

After `destroy()` the engine aborts the in-flight request, guarantees no signal
is ever written again, and leaves `data`/`error` frozen so a surviving
subscriber sees no phantom value change. `status` is the one exception: a
`destroy()` mid-flight settles it from `'loading'` to `'idle'` rather than
leaving it stuck forever (a surviving subscriber would otherwise show a
spinner that never clears, and `reset()` can't fix it post-destroy since it
early-returns once destroyed). Further `run()`/`refetch()` calls resolve
`{ ok: false, dropped: true }`.

`reset()` is the non-terminal counterpart: it abandons anything in flight and
returns the handle to `'idle'` with `data` and `error` cleared.

#### `onCleanup(destroy)` fires on a re-run as well as on the disposer

The best-effort `onCleanup(destroy)` registered internally runs when the owning
effect re-runs **and** when it is disposed — whichever comes first. A
resource/action constructed inside an effect body is therefore destroyed when
that body re-runs, rather than leaking one instance per re-run. It also means
the handle must not be expected to outlive the run that built it.

If it must outlive the run, do **not** wrap the effect body in `createRoot` — a
root is detached from the enclosing run, so a root created inside a re-running
effect is never disposed and you have traded one leak for another. Create the
root **once, outside** the effect, or keep its disposer and call it before
replacing the handle and on unmount.

```ts
// STILL A BUG: re-runs on every `id()` change, firing a fresh fetch each time.
// The prior resource is destroyed rather than leaked, but the churn remains.
effect(() => {
  const user = createResource(() => fetch(`/api/u/${id()}`).then(r => r.json()));
});
```

Also note: a fetcher's _synchronous_ prologue (everything before its first
`await`) runs inside the caller's tracking context, so signal reads there
(like `id()` above) genuinely ARE tracked by an enclosing effect — this is
what makes the pattern above re-run in the first place. Construct
`createResource`/`createAction` once, outside the effect, and read reactive
inputs from inside the fetcher via `refetch()`/`run()` instead.

This is interim guidance rather than a fix: `createResource(fetcher, options)`
has no reactive-source parameter, so the churn cannot be patched out from
inside. The durable fix is a `createResource(source, fetcher)` overload that
refetches instead of being rebuilt — tracked in the
[release-0.1 follow-ups](../../../../docs/site-builder/release-0.1/follow-ups.md).

#### Inside a caller's `batch()`

`refetch()`/`run()`/`reset()` can be called inside a caller's own
`batch(() => { ... })`: `batch()` nests, so the state writes join the caller's
batch and effects run once, when the outermost batch ends. A failure in one of
those effects is then thrown by the caller's `batch()`, not reported by the
resource. An effect that reacts to `'loading'` by calling `reset()` or
`destroy()` also runs only after the task has been invoked, so it cannot stop
the task from firing; use `.subscribe()` when a reaction must pre-empt it.

### Not in v1

- **No cache.** There is no keyed cache and no deduplication across handles.
  (The router's `ResourceCache` is `get`/`set`/`clear` only — no per-key
  invalidation — so there was no correct cache to reuse.)
- **No caller-supplied `AbortSignal`.** Nothing needs it yet.
- Actions do not receive an `AbortSignal`: a variadic argument tuple leaves no
  unambiguous slot for one, and the generation counter already guarantees
  correctness.

## Dynamic JIT Compiler Loading

By default, PithyJS does **not** bundle the HTML parser (parse5, 45.6 KB gzip). When all templates are AOT-compiled, parse5 is completely absent from the production bundle.

For apps that still use runtime `html()` templates, parse5 must be loaded explicitly before first use:

```typescript
import { loadJITCompiler } from '@pithyjs/core/compile/parseHtml';

// At app startup — before any html`` calls
await loadJITCompiler();
```

### API

| Function            | Signature             | Description                                                                                    |
| ------------------- | --------------------- | ---------------------------------------------------------------------------------------------- |
| `loadJITCompiler()` | `() => Promise<void>` | Dynamically imports parse5 and caches it. Idempotent — resolves immediately if already loaded. |
| `isJITLoaded()`     | `() => boolean`       | Returns `true` if parse5 has been loaded. Internal use.                                        |

### Behavior

- **First call:** Triggers `import("parse5")`, caches the result, returns a promise
- **Concurrent calls:** Returns the same in-flight promise (no duplicate imports)
- **After loaded:** Returns `Promise.resolve()` immediately
- **On failure:** Rejects with an actionable error (`"Failed to load parse5. Install it (pnpm add parse5)..."`). Resets internal state so a retry can succeed after installing the dependency.

### When to use

- **JIT (dev/hybrid):** Call `loadJITCompiler()` at app startup before any `html()` calls
- **Full AOT (production):** Never call it — parse5 is tree-shaken from the bundle entirely

**Implementation:** [`../compile/parseHtml.ts`](../compile/parseHtml.ts)

## AOT Binding Applicator

The `__applyBindings` function connects pre-built DOM fragments (from AOT factory functions) with reactive bindings at runtime. It is consumed by AOT-generated code via a direct subpath import — it is **not** part of the `@pithyjs/core` public barrel export.

```typescript
// Generated by the Babel plugin (AOT path) — not user-facing
import { __applyBindings } from '@pithyjs/core/runtime/applyBindings';
```

**Related:** [AOT Codegen README](../../../../packages/template-transform/src/aotCodegen/README.md) | [Babel Plugin README](../../../../packages/template-transform/src/babelPlugin/README.md) | [Progress Tracker](../../../../docs/ssr/aot/progress-tracker.md)

### API

```typescript
__applyBindings(
  fragment: DocumentFragment,
  bindings: BindingDescriptor[],
  context: Record<string, any>,
  ownsDestroyCallbacks?: boolean
): { el: DocumentFragment; destroy: () => void }
```

- **`fragment`** — DOM fragment created by an AOT factory function (`createElement`/`createTextNode` calls). Elements carry `data-pid` attributes for O(1) lookup; structural directive positions are marked by comment anchors (`<!-- if:pid -->`, `<!-- for:pid -->`, `<!-- slot:name -->`).
- **`bindings`** — Array of compact descriptor objects emitted by `generateBindings.ts`. Each descriptor has a `t` type discriminant and a `pid` referencing the target element.
- **`context`** — Reactive context with signals, methods, and component references. Babel-injected at the call site (e.g., `__f_hash({ count, increment, MyComponent })`).
- **`ownsDestroyCallbacks`** — Default `true`: take the pending `onDestroy()` callbacks and run them from `destroy()`. Codegen passes `false` for `@if`/`@for`/`@switch` branches and slot fallbacks, which run no author code, so the callbacks stay with the component whose template drains them. A component's children factory keeps the default, because a component may return it as its own template. Called after its component has returned, as `<For>` does for an item a later write adds, it runs against an empty pending queue, so it takes only the callbacks it registers.

Returns `{ el, destroy }` matching the `compileTemplate()` contract. `destroy()` stops all effects, removes all event listeners, cleans up structural directive DOM, and is idempotent (safe to call multiple times).

### How It Works

1. **Context merging** — Because AOT factories bypass `html()`, the binder merges parent component context (`__pithyComponentContext`) and async SSR context (`__getComponentContext`) into the explicit context. This mirrors `html.ts`'s merging logic.

2. **Lookup map construction** — Two O(1) maps are built from the fragment:

   - `pidMap`: `data-pid` attribute → `Element` (via `TreeWalker` over elements)
   - `commentMap`: comment text → `Comment` node (via `TreeWalker` over comments)

3. **Descriptor grouping** — Descriptors are grouped by type into a `Map<string, Desc[]>` for ordered processing.

4. **Binding application** — Descriptors are applied in a fixed order matching the JIT pipeline (`bindTemplateDirectives` in `compileTemplate.ts`):

   - **Structural (shape-changing):** `switch` → `if` → `for`
   - **Non-structural:** `ref` → `error` → `proj` → `comp` → `bind` → `interp` → `event` → `class` → `classes` → `style` → `bound` → custom directives → `defer`
   - **On the server**, a component `@placeholder` renders after what its `@defer` holds, and what an `@error` fallback holds, `@if`, `@for`, `@switch` and `<slot>` included, renders after the content of its boundary, so it sees the error.
   - **Custom directives** (`registerDirectiveBinder`, e.g. the router's `@routerLink`) have no descriptor — codegen only emits their `data-*` marker — so they run on every fragment, including one with no descriptors.

5. **Cleanup** — All effects, listeners, and DOM insertions register disposers. The returned `destroy()` runs them all.

### Descriptor Types

| Type           | Discriminant  | Purpose                                         | Key Fields                                      |
| -------------- | ------------- | ----------------------------------------------- | ----------------------------------------------- |
| Event          | `t:'event'`   | `@click`, `@input`, etc. with modifiers         | `event`, `expr`, `mods?`                        |
| Interpolation  | `t:'interp'`  | `{{ expr }}` in text nodes                      | `parts: ({s} \| {e})[]`                         |
| Class          | `t:'class'`   | `[class.name]="expr"` toggle                    | `name`, `expr`                                  |
| Class group    | `t:'classes'` | `[classes]="{ a: cond }"` / `["a"]` / `"'a b'"` | `expr`                                          |
| Style          | `t:'style'`   | `[style.prop]="expr"`                           | `prop`, `expr`                                  |
| Bound attr     | `t:'bound'`   | `[attr]="expr"`                                 | `attr`, `expr`                                  |
| Ref            | `t:'ref'`     | `@ref="name"`                                   | `name`                                          |
| Two-way bind   | `t:'bind'`    | `@bind="signal"` on inputs                      | `expr`                                          |
| Component      | `t:'comp'`    | Custom component mount + replace                | `tag`, `props`                                  |
| If/else        | `t:'if'`      | `@if`/`@else-if`/`@else` chains                 | `branches: {expr?, factory}[]`                  |
| For loop       | `t:'for'`     | `@for="item of items"`                          | `item`, `expr`, `factory`, `index?`, `trackBy?` |
| Switch/case    | `t:'switch'`  | `@switch`/`@case`/`@default`                    | `expr`, `cases: {val?, factory}[]`              |
| Error boundary | `t:'error'`   | `@error="signal"`                               | `expr`                                          |
| Projection     | `t:'proj'`    | Slot content / fallback                         | `name`, `fallback?`                             |
| Defer          | `t:'defer'`   | `@defer="visible\|when"`                        | `trigger`, `load`, `when?`                      |

### Handler Details

**Structural directives** use comment anchors as insertion points. Sub-factories (generated at build time) are called to produce DOM for each branch/item. Reactive effects re-evaluate conditions and swap DOM nodes.

- **`@if`** — Evaluates branch expressions in order, calls the matching factory, inserts nodes after `<!-- if:pid -->`. Re-evaluates reactively; swaps branches on change.
- **`@for`** — Evaluates the collection expression and hands rows to `createLoopManager`, the same reconciler the dev path uses: rows are keyed by `track` (by index without it), a kept row's item and index signals update in place, and only added or removed rows are built or destroyed. Each row's context exposes the item accessor, the named index, and `count`, `first`, `last`, `even`, `odd`.
- **`@switch`** — Evaluates switch expression, matches against case values, renders matching factory inside the container element.

**Component mounting** (`applyComponent`) resolves the component function from context via case-insensitive lookup, evaluates prop expressions, collects slot content from children, sets up `__pithyComponentContext` for nested resolution, and replaces the placeholder element with rendered output. Guards against native HTML tags via `nativeTags` set.

**Event binding** (`applyEvent`) includes per-element idempotency guards (prevents double-binding), modifier support (`prevent`, `stop`, `self`, `capture`, `passive`, `once`), and error boundary integration.

**Two-way bind** (`applyBind`) infers the bindable property (`value` or `checked`) from the element type, coerces number inputs, and wires both signal→DOM and DOM→signal directions.

**Error boundary** (`applyError`) delegates to `registerBoundary()` from `bindErrorBoundary.ts` — a targeted function that registers a single element (unlike `bindErrorBoundary()` which scans children via `querySelectorAll`).

## Visibility Observer

The `observeVisibilityOnce` utility triggers a callback when an element enters the viewport:

```typescript
import { observeVisibilityOnce, DEFAULT_VISIBILITY_MARGIN } from '@pithyjs/core';

const element = document.querySelector('.lazy-section');

const stopObserving = observeVisibilityOnce(
  element,
  () => {
    console.log('Element is now visible!');
    loadContent();
  },
  { rootMargin: DEFAULT_VISIBILITY_MARGIN } // '200px' by default
);

// Later: stop observing early
stopObserving();
```

## Performance Characteristics

| Operation            | Complexity | Notes                              |
| -------------------- | ---------- | ---------------------------------- |
| `lazy()` creation    | O(1)       | Just creates wrapper object        |
| Module cache lookup  | O(1)       | Map-based lookup                   |
| First load           | O(n)       | Network fetch + parse              |
| Subsequent loads     | O(1)       | Returns cached promise             |
| IntersectionObserver | O(1)       | Browser-optimized visibility check |

### Best Practices

1. **Use meaningful keys** - Makes debugging easier and enables predictable chunk names
2. **Provide placeholders** - Prevent layout shift during loading
3. **Handle errors** - Always provide error slots or boundaries
4. **Preload on intent** - Use hover/focus to preload for faster perceived load
5. **Use router prefetchChunks** - Prefetch route-specific lazy components

## Related Documentation

- **[Compilation System](../compile/README.md)** - Template compilation and directive binding
- **[Signals](../../../signals/README.md)** - Reactive state management
- **[Router Prefetching](../../../router/src/router/features/prefetch/README.md)** - Route prefetching with lazy chunks
