# Router Core

The core module contains the **foundational router engine** including the main Router class, navigation pipeline, route matching, history management, and type definitions.

## Module Overview

| Module | Purpose |
|--------|---------|
| **[router.ts](router.ts)** | Main Router class with navigation state machine |
| **[pipeline.ts](pipeline.ts)** | Navigation pipeline orchestration (guard → history → loader → mount) |
| **[matcher.ts](matcher.ts)** | Route pattern matching and parameter extraction |
| **[params.ts](params.ts)** | URL parameter and query string parsing |
| **[history.ts](history.ts)** | Browser history API management |
| **[route-tree.ts](route-tree.ts)** | Route hierarchy utilities (flatten, build map, ancestor chain) |
| **[config.ts](config.ts)** | Route configuration utilities |
| **[types.ts](types.ts)** | All TypeScript type definitions |
| **[constants.ts](constants.ts)** | Router constants and defaults |
| **[utils.ts](utils.ts)** | Utility functions (combineAbortSignals, etc.) |

## Key Components

### Router Class (router.ts)

The main router class manages navigation state machine and orchestrates all features:

**Core Responsibilities:**

- Navigation transaction management (unique IDs, abort controllers)
- Route matching and parameter extraction
- Navigation pipeline execution (guard → history → loader → commit → mount)
- Router state management (reactive signal)
- Popstate handling (back/forward navigation)
- HMR integration

**Public API:**

- `createRouter(routes, config)` - Factory function
- `navigate(path, options)` - Programmatic navigation
- `ready()` - Resolves when the first navigation has ended; `false` if its page never got to show
- `back()`, `forward()` - History navigation
- `getState()` - Get current router state (signal)
- `getCurrentRoute()` - Get active route
- `prefetchRoute(path)` - Prefetch route
- `dispose()` - Cleanup

### Navigation Pipeline (pipeline.ts)

Orchestrates the multi-phase navigation process:

**Pipeline Phases:**

1. **Guard Phase** - Execute guards before any mutations
2. **History Phase** - Update browser history (only after guards pass)
3. **Loader Phase** - Execute loaders with loading UI
4. **Commit Phase** - Update router state signal
5. **Mount Phase** - Render components via outlet manager

**Loading Policies:**

- `replace` - Atomically swap outlet with loading UI (default)
- `overlay` - Show loading overlay on top of existing content
- `progress-only` - No loading UI, just execute loader
- Back/forward uses `popstateLoading` instead: `"none"` (default) shows no loading UI and keeps the current page until the loader resolves; `"overlay"` / `"replace"` behave as above

### Route Matching (matcher.ts)

Pattern matching and parameter extraction:

**Functions:**

- `matchRoute(pattern, path)` - Match route pattern against path
- `parseRoutePattern(pattern)` - Parse pattern into segments
- `extractParams(pattern, path)` - Extract route parameters
- `scoreRoute(pattern)` - Calculate route specificity score

**Pattern Syntax:**

- `/products` - Static segment
- `/products/:id` - Dynamic parameter
- `/products/:id?` - Optional parameter
- `/files/*` - Catch-all segment

### Parameter Parsing (params.ts)

URL parameter and query string utilities:

**Functions:**

- `extractRouteParams(pattern, path)` - Extract params from matched route
- `parseQueryParams(search)` - Parse `?key=value&foo=bar`
- `serializeQueryParams(params)` - Convert object to query string

### History Management (history.ts)

Browser history API wrapper:

**Features:**

- Push/replace history entries
- Popstate event handling
- Scroll position saving to `history.state`
- Navigation ID tracking

### Route Tree (route-tree.ts)

Route hierarchy utilities:

**Functions:**

- `flattenRouteTree(routes)` - Flatten nested routes into array
- `buildRouteMap(flatRoutes)` - Build Map<routeId, RouteNode>
- `getAncestorChain(routeId, routeMap)` - Get parent chain for route
- `extractAncestorParams(path, chain)` - Extract params per ancestor level
- `mergeAncestorParams(paramsByLevel)` - Merge params cumulatively

### Type Definitions (types.ts)

All TypeScript interfaces and types:

**Core Types:**

- `RouteNode` - Route configuration
- `RouterState` - Current router state
- `RouterConfig` - Router configuration options
- `NavigationTransaction` - Internal navigation tracking
- `RouteParams` - Route parameters
- `QueryParams` - Query parameters

**Feature Types:**

- `GuardFunction`, `GuardContext`, `GuardExecutionResult`
- `LoaderFunction`, `LoaderContext`, `ResourceState`
- `RouteSegmentChain`, `RouteComponentInstance`

## Navigation State Machine

```
┌─────────────────────┐
│   IDLE              │
└─────────────────────┘
         ↓ navigate()
┌─────────────────────┐
│   GUARDS_PENDING    │ ← Execute guards
└─────────────────────┘
         ↓ guards pass
┌─────────────────────┐
│   HISTORY_UPDATED   │ ← Update browser history
└─────────────────────┘
         ↓
┌─────────────────────┐
│   LOADING           │ ← Execute loaders
└─────────────────────┘
         ↓ loaders complete
┌─────────────────────┐
│   COMMITTING        │ ← Update router state
└─────────────────────┘
         ↓
┌─────────────────────┐
│   MOUNTING          │ ← Render components
└─────────────────────┘
         ↓
┌─────────────────────┐
│   IDLE              │ ← Navigation complete
└─────────────────────┘

   (errors at any phase → ERROR state)
```

## Navigation Transaction System

Each navigation gets a unique transaction ID:

**Transaction Lifecycle:**

1. Generate unique navigation ID
2. Create AbortController
3. Track as active transaction
4. Execute pipeline phases
5. Check if still active before each phase
6. Complete or abort transaction
7. Clean up

**Superseded Navigation:**

- New navigation aborts previous transaction
- In-flight guards/loaders cancelled
- Outlet mounting checks transaction active
- Prevents race conditions

## Integration with Features

### Guards Integration

- Router calls `guardManager.executeGuards()` in guard phase
- Guards receive `GuardContext` with router state
- Guard failures prevent history/loader/mount phases

### Loaders Integration

- Router calls `loaderManager.executeLoader()` in loader phase
- Loaders receive `LoaderContext` with route info
- Loader results stored in router state signal

### Outlet Integration

- Router calls `outletManager.mountSegments()` in mount phase
- Outlet receives segment chain from router
- Outlet checks transaction active via `router.isNavActive()`

### UX Integration

- Router wraps mount in view transitions
- Router triggers scroll/focus after mount
- Router provides scroll position to/from history.state

## Performance Characteristics

- **Route Matching** - O(n) where n = number of routes
- **Transaction Tracking** - O(1) lookup by navigation ID
- **State Updates** - O(1) signal updates
- **History Operations** - O(1) browser API calls

## See Also

- [Features Overview](../features/README.md) - Feature module integration
- [Integration Layer](../integration/README.md) - External integrations (HMR, directives, etc.)
- [Package README](../../README.md) - Package-level documentation
