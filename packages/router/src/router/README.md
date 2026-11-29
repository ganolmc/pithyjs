# PithyJS Router Implementation

This directory contains the complete router implementation organized into three main layers: **core engine**, **feature modules**, and **integration layer**.

## Architecture

```
router/
├── core/           Router engine (navigation pipeline, matching, state machine)
├── features/       Feature modules (guards, loaders, outlet, errors, prefetch, ux)
└── integration/    External integrations (directives, HMR, link interception)
```

### Layer Responsibilities

#### [Core Engine](core/README.md)

The foundational router with navigation state machine:

- **Router class** - Main navigation orchestrator
- **Navigation pipeline** - Multi-phase navigation (guard → history → loader → commit → mount)
- **Route matching** - Pattern matching and parameter extraction
- **History management** - Browser history API wrapper
- **Type definitions** - All TypeScript interfaces

**Key Files:**

- [router.ts](core/router.ts) - Main Router class (2000+ lines)
- [pipeline.ts](core/pipeline.ts) - Navigation pipeline orchestration
- [matcher.ts](core/matcher.ts) - Route pattern matching
- [types.ts](core/types.ts) - Type definitions

#### [Feature Modules](features/README.md)

Advanced functionality that integrates with the core pipeline:

- **[errors/](features/errors/README.md)** - Error handling with boundary resolution
- **[guards/](features/guards/README.md)** - Route protection (zero-flash navigation)
- **[loaders/](features/loaders/README.md)** - Data fetching with SWR caching
- **[outlet/](features/outlet/README.md)** - Two-phase component mounting
- **[prefetch/](features/prefetch/README.md)** - Intelligent resource prefetching
- **[ux/](features/ux/README.md)** - Scroll, focus, accessibility, transitions

**Feature Integration:**

```
Navigation Pipeline:
Guard Phase → guards/
History Phase → core/ + ux/
Loader Phase → loaders/
Commit Phase → core/
Mount Phase → outlet/ + ux/
Error Handling → errors/ (all phases)
Prefetch → prefetch/ (background)
```

#### [Integration Layer](integration/README.md)

External integrations for real-world usage:

- **[directives.ts](integration/directives.ts)** - `routerLink`, `routerActive` directives
- **[link-interceptor.ts](integration/link-interceptor.ts)** - Client-side navigation for links
- **[hmr.ts](integration/hmr.ts)** - Hot Module Replacement support
- **[history-adapter.ts](integration/history-adapter.ts)** - Browser/memory history

## Navigation Flow

```
┌─────────────────────────────────────────────────────────┐
│ User Action (click link, navigate(), back/forward)      │
└─────────────────────────────────────────────────────────┘
                           ↓
┌─────────────────────────────────────────────────────────┐
│ Router Core: Create Navigation Transaction              │
│ • Generate unique navigation ID                         │
│ • Create AbortController                                │
│ • Match route pattern                                   │
└─────────────────────────────────────────────────────────┘
                           ↓
┌─────────────────────────────────────────────────────────┐
│ PHASE 1: Guards (features/guards/)                      │
│ • Execute guards in parallel                            │
│ • Process results sequentially (first failure wins)     │
│ • Abort on deny/redirect                                │
└─────────────────────────────────────────────────────────┘
                           ↓ (guards pass)
┌─────────────────────────────────────────────────────────┐
│ PHASE 2: History (core/ + features/ux/)                 │
│ • Save scroll position to history.state                 │
│ • Push/replace history entry                            │
└─────────────────────────────────────────────────────────┘
                           ↓
┌─────────────────────────────────────────────────────────┐
│ PHASE 3: Loaders (features/loaders/)                    │
│ • Check cache (SWR strategy)                            │
│ • Execute loader if cache miss                          │
│ • Show loading UI (atomic swap or overlay)              │
└─────────────────────────────────────────────────────────┘
                           ↓
┌─────────────────────────────────────────────────────────┐
│ PHASE 4: Commit (core/)                                 │
│ • Update router state signal                            │
│ • Trigger reactive re-renders                           │
└─────────────────────────────────────────────────────────┘
                           ↓
┌─────────────────────────────────────────────────────────┐
│ PHASE 5: Mount (features/outlet/ + features/ux/)        │
│ • View transition starts (ux/transitions)               │
│ • Build segment chain with diff detection               │
│ • Phase 1: Build components off-DOM                     │
│ • Phase 2: Commit to DOM atomically                     │
│ • View transition ends                                  │
│ • Scroll restoration/anchor scrolling (ux/scroll)       │
│ • Focus management (ux/focus)                           │
│ • Screen reader announcements (ux/live-region)          │
└─────────────────────────────────────────────────────────┘
                           ↓
┌─────────────────────────────────────────────────────────┐
│ Navigation Complete                                      │
└─────────────────────────────────────────────────────────┘

(Errors at any phase → features/errors/ for boundary resolution)
```

## Key Design Principles

1. **Separation of Concerns** - Core, features, and integration are independent
2. **Multi-Phase Pipeline** - Guards → History → Loaders → Commit → Mount
3. **Zero-Flash Navigation** - Guards execute before DOM/history mutations
4. **Atomic Operations** - DOM updates are atomic (two-phase mounting)
5. **Transaction Safety** - Navigation IDs prevent race conditions
6. **Cancellable by Default** - All async operations support AbortSignal
7. **Diff-Based Updates** - Only changed segments remount
8. **Progressive Enhancement** - Features degrade gracefully

## Public API Entry Points

### Router Creation

```typescript
import { createRouter } from '@pithyjs/router';

const router = createRouter(routes, {
  // Core options
  basePath: '/',

  // Feature options
  guards: [authGuard, roleGuard],
  cache: { strategy: 'swr', ttl: 300000 },
  loadingPolicy: 'replace',

  // UX options
  scroll: { enableAutoScroll: true },
  focus: { enableAutoFocus: true },
  transitions: { enabled: true, defaultTransition: 'fade' },

  // Integration options
  history: new BrowserHistoryAdapter()
});
```

### Navigation

```typescript
// Programmatic navigation
router.navigate('/products/123');

// With options
router.navigate('/products/123', {
  replace: true,
  skipScroll: true,
  state: { from: 'search' }
});

// History navigation
router.back();
router.forward();
```

### State Access

```typescript
// Get router state (reactive signal)
const state = router.getState();
effect(() => {
  const currentState = state();
  console.log('Current route:', currentState.path);
});

// Get loader data
const loaderData = router.loaderData();
```

### Prefetching

```typescript
// Manual prefetch
await router.prefetchRoute('/products');

// Directive-based (automatic)
<a href="/products" @routerLink data-prefetch="hover">Products</a>
```

## Performance Characteristics

| Operation | Complexity | Notes |
|-----------|-----------|-------|
| Route Matching | O(n) | where n = number of routes |
| Guard Execution | O(g) | where g = number of guards (parallel) |
| Loader Cache Lookup | O(1) | LRU cache with TTL |
| Component Mounting | O(m) | where m = changed segments (diff-based) |
| Prefetch Registration | O(1) | Per link |

## Testing

The router is comprehensively tested:

- **Unit tests** - Pure function logic
- **Integration tests** - Feature interactions
- **E2E tests** - Full navigation flows
- **Demo app** - Real-world usage examples

See `packages/router/tests/` for test files.

## Documentation Index

### Core Documentation

- [Core Engine](core/README.md) - Router engine and navigation pipeline
  - [Router Class](core/router.ts) - Main router implementation
  - [Navigation Pipeline](core/pipeline.ts) - Multi-phase navigation
  - [Route Matching](core/matcher.ts) - Pattern matching logic
  - [Type Definitions](core/types.ts) - All TypeScript types

### Feature Documentation

- [Features Overview](features/README.md) - Feature orchestration
  - [Error Handling](features/errors/README.md) - Error boundaries and codes
  - [Route Guards](features/guards/README.md) - Authorization and protection
  - [Data Loaders](features/loaders/README.md) - Data fetching with caching
  - [Outlet System](features/outlet/README.md) - Component mounting
  - [Prefetch System](features/prefetch/README.md) - Resource prefetching
  - [UX Features](features/ux/README.md) - Scroll, focus, accessibility

### Integration Documentation

- [Integration Layer](integration/README.md) - External integrations
  - [Directives](integration/directives.ts) - Template directives
  - [Link Interception](integration/link-interceptor.ts) - Client-side links
  - [HMR Support](integration/hmr.ts) - Hot module replacement
  - [History Adapters](integration/history-adapter.ts) - History implementations

## See Also

- [Package README](../README.md) - Package-level documentation
- [Error Handling Guide](../ERROR_HANDLING.md) - Complete error handling guide
- [Vite Plugin](../../vitePlugins/src/routerPlugin/README.md) - Router Vite plugin
