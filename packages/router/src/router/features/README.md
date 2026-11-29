# Router Features

This directory contains the **feature modules** that provide advanced functionality for the PithyJS router. Each feature is designed to work independently while integrating seamlessly with the core navigation pipeline.

## Architecture Overview

The router features are organized into six main categories:

```
features/
├── errors/          Error handling and boundary resolution
├── guards/          Route protection and authorization
├── loaders/         Data fetching and caching
├── outlet/          Component mounting and lifecycle
├── prefetch/        Intelligent resource prefetching
└── ux/              User experience enhancements
```

### Feature Integration in Navigation Pipeline

```
┌─────────────────────────────────────────────────────┐
│                  NAVIGATION START                    │
└─────────────────────────────────────────────────────┘
                        ↓
┌─────────────────────────────────────────────────────┐
│ GUARD PHASE                                          │
│ • Guards execute before any DOM/history changes      │
│ • Zero-flash navigation (no content flicker)         │
│ • Return boolean | redirect | throw error            │
└─────────────────────────────────────────────────────┘
                        ↓
┌─────────────────────────────────────────────────────┐
│ HISTORY PHASE                                        │
│ • Update browser history (only after guards pass)    │
│ • Save scroll position to history.state              │
└─────────────────────────────────────────────────────┘
                        ↓
┌─────────────────────────────────────────────────────┐
│ LOADER PHASE                                         │
│ • Execute route loaders with caching (SWR)           │
│ • Show loading UI (atomic swap or overlay)           │
│ • Prefetch can populate loader cache                 │
└─────────────────────────────────────────────────────┘
                        ↓
┌─────────────────────────────────────────────────────┐
│ COMMIT PHASE                                         │
│ • Update router state (reactive signal)              │
│ • Trigger outlet manager to mount components         │
└─────────────────────────────────────────────────────┘
                        ↓
┌─────────────────────────────────────────────────────┐
│ MOUNT PHASE                                          │
│ • Outlet: Two-phase mounting (build off-DOM, commit) │
│ • Outlet: Diff-based updates (only changed segments) │
│ • Outlet: Error boundary resolution                  │
│ • UX: View transitions wrap DOM update               │
└─────────────────────────────────────────────────────┘
                        ↓
┌─────────────────────────────────────────────────────┐
│ POST-MOUNT UX                                        │
│ • UX: Scroll restoration or anchor scrolling         │
│ • UX: Focus management (keyboard accessibility)      │
│ • UX: Screen reader announcements                    │
└─────────────────────────────────────────────────────┘
                        ↓
┌─────────────────────────────────────────────────────┐
│               NAVIGATION COMPLETE                    │
└─────────────────────────────────────────────────────┘
```

## Feature Modules

### [errors/](errors/README.md) - Error Handling System

**Purpose:** Production-ready error management with deterministic error categorization and boundary resolution.

**Key Features:**
- Canonical error codes with severity levels (CRITICAL, ERROR, WARNING, INFO)
- Recovery strategies (SHOW_ERROR_UI, REDIRECT_FALLBACK, SILENT_FAIL, etc.)
- Error boundary resolution via parent chain walking
- Global error state management with reactive signals
- User-friendly error messages with retryability information

**Integration Points:**
- **Guards** - Guard failures → `GUARD_EXECUTION_ERROR` or `GUARD_DENIED`
- **Loaders** - Loader failures → `LOADER_EXECUTION_ERROR` or `LOADER_TIMEOUT`
- **Outlet** - Component failures → `COMPONENT_LOAD_ERROR` or `COMPONENT_RENDER_ERROR`
- **Router** - Navigation failures → `ROUTE_NOT_FOUND` or `NAVIGATION_ABORTED`

**Public API:**
- `RouterError` - Error class with context and metadata
- `RouterErrorCode` - Enum of all error codes
- `setRouteError()`, `clearRouteError()`, `clearAllRouteErrors()` - Error state management
- `resolveErrorImport()` - Error boundary resolution

---

### [guards/](guards/README.md) - Route Guard System

**Purpose:** Zero-flash navigation with authorization checks before DOM mutations.

**Key Features:**
- Guards execute **before** history updates, loaders, and component mounting
- Parallel execution with sequential result processing (first failure wins)
- Individual abort controllers for cancellation
- Support for redirects with `{ redirect: '/path', replace: true }`
- Silent failures vs explicit errors

**Integration Points:**
- **Router** - Guards execute in guard phase (earliest phase)
- **Errors** - Guard failures wrapped in `RouterError`
- **History** - Guards prevent history updates on denial
- **Loaders** - Loaders only execute after guards pass

**Public API:**
- `GuardManager` - Main orchestration class
- `GuardFunction` - Guard function signature `(context) => boolean | string | RedirectConfig`
- `executeGuards()` - Execute guards for navigation
- `cancelGuards()` - Cancel guards for navigation

---

### [loaders/](loaders/README.md) - Data Loading System

**Purpose:** Data fetching for routes with caching, cancellation, and stale-while-revalidate (SWR) strategies.

**Key Features:**
- Three cache strategies: `swr` (default), `cache-first`, `no-store`
- LRU cache with TTL expiration
- Loader data injected into component props
- Background revalidation for SWR
- Automatic cancellation on navigation superseded

**Integration Points:**
- **Router** - Loaders execute in loader phase (after guards, before mount)
- **Outlet** - Loader data passed to components via props
- **Prefetch** - Prefetch uses same loader execution + cache
- **Errors** - Loader failures wrapped in `RouterError`

**Public API:**
- `LoaderManager` - Main orchestration class
- `ResourceCache` - LRU cache with TTL
- `LoaderFunction` - Loader signature `(context) => Promise<T> | T`
- `executeRouteLoader()` - Execute loader with caching
- `getResourceCache()` - Get global cache instance

---

### [outlet/](outlet/README.md) - Component Mounting System

**Purpose:** Two-phase atomic component mounting with diff-based updates and nested layout support.

**Key Features:**
- **Two-phase mounting** - Build off-DOM → commit atomically
- **Diff-based updates** - Only changed segments remount
- **Nested layouts** - Support for layout → outlet → page composition
- **Error boundary resolution** - Walk parent chain for error components
- **Memory safety** - Proper cleanup with disposer pattern

**Integration Points:**
- **Router** - Mounting triggered in mount phase
- **Loaders** - Loader data injected into component props
- **Errors** - Error boundaries resolved and rendered
- **Components** - Components instantiated with `factory(props)`

**Public API:**
- `OutletManager` - Main orchestration class
- `buildSegmentChain()` - Build segment chain with diff detection
- `mountSegments()` - Two-phase mounting
- `buildSegmentsOffDOM()`, `commitSegmentsToDOM()` - Phase 1 & 2

---

### [prefetch/](prefetch/README.md) - Prefetch System

**Purpose:** Intelligent resource prefetching to improve perceived performance.

**Key Features:**
- Four strategies: `none`, `hover`, `visible`, `intent`
- Hover strategy with configurable delay (200ms default)
- Visible strategy with IntersectionObserver
- Intent strategy with pointer velocity/direction tracking
- Priority: module code first, then loader data

**Integration Points:**
- **Router** - Router provides `prefetchRoute()` and `prefetchLoader()` methods
- **Loaders** - Prefetched data stored in loader cache
- **Link Directives** - `routerLink` auto-registers prefetch

**Public API:**
- `PrefetchManager` - Main orchestration class
- `PrefetchStrategy` - 'none' | 'hover' | 'visible' | 'intent'
- `registerLink()`, `unregisterLink()` - Link registration
- `prefetchRoute()`, `cancelPrefetch()` - Manual prefetch control

---

### [ux/](ux/README.md) - UX Enhancement Features

**Purpose:** Enhanced navigation experience through scroll restoration, focus management, accessibility, and view transitions.

**Key Features:**
- **Scroll management** - Position restoration, anchor scrolling
- **Focus management** - Intelligent focus targeting for keyboard users
- **Live regions** - Screen reader announcements for route changes
- **View transitions** - Smooth animations with View Transitions API
- **Accessibility** - WCAG 2.1 compliance (Focus Order, Status Messages, Bypass Blocks)

**Integration Points:**
- **Router** - UX updates occur in mount phase (after DOM update)
- **Outlet** - Components mounted before scroll/focus
- **Errors** - Errors announced via live regions
- **Guards** - Guard denials announced

**Public API:**
- `ScrollManager` - Scroll position management
- `FocusManager` - Keyboard focus management
- `LiveRegionManager` - Screen reader announcements
- `ViewTransitionManager` - View Transitions API
- `ScrollFocusManager` - Combined convenience wrapper

---

## Feature Orchestration

### How Features Work Together

**Example: Navigating from `/dashboard` to `/products/123`**

1. **Guard Phase** (guards/)
   - `authGuard()` checks if user is authenticated
   - `roleGuard()` checks if user has permission
   - If guards pass → continue, else → redirect/deny

2. **History Phase** (core + ux)
   - Save current scroll position to `history.state`
   - Push new history entry
   - Update URL

3. **Loader Phase** (loaders/)
   - Check cache for `/products/123` loader data
   - Cache miss → execute loader
   - Cache hit (SWR) → return cached data + revalidate in background
   - Show loading UI (atomic swap or overlay)

4. **Commit Phase** (router)
   - Update router state signal
   - Trigger outlet manager

5. **Mount Phase** (outlet/ + ux/)
   - **View transition starts** (ux/)
   - Build segment chain with diff detection
   - Phase 1: Build components off-DOM (product page)
   - Phase 2: Commit to DOM atomically
   - **View transition ends** (ux/)

6. **Post-Mount UX** (ux/)
   - Scroll to top (or restore from history)
   - Move focus to `<h1>` or `[data-focus-target]`
   - Announce "Navigated to Product Details" to screen readers

**Error Scenario:**

If loader fails:
1. `setRouteError('products-detail', routerError)` (errors/)
2. Outlet resolves error boundary:
   - Check `/products/123/error.ts`
   - Not found → check `/products/error.ts`
   - Not found → check `/error.ts`
   - Found → render error component
3. Error component receives `{ error, retry }` props
4. User can retry or navigate away

### Cross-Cutting Concerns

**Cancellation:**
- All features support `AbortSignal` for cancellation
- Navigation transactions track active operations
- Superseded navigations abort in-flight requests
- Guards, loaders, outlets check `signal.aborted`

**Reactivity:**
- Router state is a reactive signal
- Loader data is a reactive signal
- Error state is a reactive signal
- Changes trigger component re-mounting

**Memory Management:**
- Outlet disposers for component cleanup
- Prefetch cleanup on link unregister
- UX cleanup on router disposal
- Guard/loader abort controllers

## Design Principles

1. **Separation of Concerns** - Each feature has single responsibility
2. **Independent but Integrated** - Features work alone or together
3. **Progressive Enhancement** - Features degrade gracefully
4. **Atomic Operations** - DOM updates are atomic (no intermediate states)
5. **Cancellable by Default** - All async operations support cancellation
6. **Accessibility First** - WCAG 2.1 compliance built-in
7. **Performance Conscious** - Caching, prefetching, diff-based updates

## Performance Characteristics

| Feature | Time Complexity | Space Complexity | Notes |
|---------|----------------|------------------|-------|
| **Guards** | O(n) guards | O(n) | Parallel execution, sequential processing |
| **Loaders** | O(1) cache lookup | O(maxSize) | LRU eviction at max size |
| **Outlet** | O(m) changed segments | O(total components) | Diff-based, only remount changed |
| **Prefetch** | O(1) per strategy | O(active requests) | Background operations |
| **UX** | O(1) per operation | O(1) | DOM queries cached |

where:
- n = number of guards
- m = number of changed route segments
- maxSize = cache size limit (default 100)

## Testing

Each feature has comprehensive tests:
- **Unit tests** - Pure function logic
- **Integration tests** - Feature interactions
- **E2E tests** - Full navigation flows

See `packages/router/tests/` for test files.

## See Also

- [Router Core](../core/README.md) - Main router engine and navigation pipeline
- [Integration Layer](../integration/README.md) - Directives, HMR, link interceptor
- [Package README](../../README.md) - Package-level documentation
- [Error Handling Guide](../../ERROR_HANDLING.md) - Complete error handling guide
