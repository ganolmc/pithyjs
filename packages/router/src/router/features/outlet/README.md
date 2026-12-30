# Outlet Component Mounting System

The outlet system manages **component mounting** for route segments with **two-phase mounting**, **diff-based updates**, and **nested layout** support. It ensures atomic DOM updates and prevents memory leaks through proper cleanup.

## Overview

The outlet system consists of four key modules:

1. **[index.ts](index.ts)** - OutletManager for orchestrating component mounting
2. **[mount.ts](mount.ts)** - Two-phase mounting logic (build off-DOM, commit atomically)
3. **[segment-chain.ts](segment-chain.ts)** - Route segment chain builder with diff detection
4. **[errors.ts](errors.ts)** - Error UI rendering with error boundary resolution

## Architecture

### Two-Phase Mounting

The outlet system uses a **two-phase mounting strategy** for atomic DOM updates:

```
Phase 1: Preload (abortable)
  - Load every layout, page and error module the route needs
  - Refuse a segment with nothing to render (a page segment without a page,
    a layout segment without a layout); a page or layout that fails to load is
    built as the route's error view
  - A newer navigation aborts here; nothing on screen is touched
       ↓
Phase 2: Commit turn (one mount at a time, never aborted)
  - Diff against the segments actually mounted
  - Run the disposers of the segments that changed, children first
  - Build the new segments off-DOM, then replace them in one operation
  - A newer navigation waits for this turn, then replaces it
```

**Benefits:**

- ✅ **Atomic Updates** - User never sees intermediate states
- ✅ **Rollback Safety** - Failed builds don't corrupt DOM
- ✅ **Memory Safety** - Proper cleanup registration
- ✅ **Performance** - Batch DOM mutations

### Segment Diffing

Only changed segments are remounted, preserving parent layouts:

```
Previous: [Layout A] → [Layout B] → [Page X]
New:      [Layout A] → [Layout B] → [Page Y]
                                        ↑
                              Only this remounts
```

**Change Detection:**

- Route ID, segment kind or params changed → remount from there
- Unchanged → preserve (skip mount)

### Nested Layout Support

A chain is each ancestor's layout (never its page), then the route's own
layout, then its page (`segment.kind`: `'layout'` or `'page'`):

```
/dashboard/settings/account →
  [layout dashboard] → [layout settings] → [page account]
```

Each segment is built into the outlet of the layout segment before it. A
layout segment carries only the params its own pattern declares, so it stays
mounted while those params do. A layout with no `[data-router-outlet]` renders
its error view and nothing is built below it.

## Key Components

### OutletManager (index.ts)

Orchestrates component mounting and cleanup:

```typescript
class OutletManager {
  async mountSegments(
    segmentChain: RouteSegmentChain[],
    navId: NavigationId,
    rootElement: HTMLElement
  ): Promise<boolean>

  setRouter(router: RouterInstance): void
  dispose(): void
}
```

**State Tracking:**

- `loadingStates` - Map of route ID → loading state
- `outletElements` - per root: segment key → outlet element of each mounted layout segment; written after a successful build, dropped for every segment a commit replaces. A commit at index `i` goes into the outlet of segment `i - 1`, else the root
- `outletFor(chain, root)` - the outlet a mount of `chain` would commit into (for an unchanged chain, such as a query-only navigation, the deepest kept layout's outlet); the router shows the `replace` loading view there, so kept layouts stay on screen
- `disposers` - Map of outlet key → one disposer slot per mounted segment index

### buildSegmentsOffDOM (mount.ts)

Phase 1: Build components in DocumentFragment

```typescript
async function buildSegmentsOffDOM(
  segmentChain: RouteSegmentChain[],
  firstChangedIndex: number,
  navId: NavigationId,
  router: RouterInstance | null
): Promise<BuildResult>
```

**Process:**

1. Find first changed segment (skip unchanged segments)
2. For each changed segment:
   - Check if navigation still active (superseded check)
   - Build segment off-DOM
   - Append to the previous layout segment's outlet (the fragment for the first)
   - Collect disposers for cleanup
3. Return fragment + one disposer slot per built segment (`disposers[k]` belongs to segment `firstChangedIndex + k`)

**Early Exit:**

- Navigation superseded → return failure; `OutletManager` runs the disposers built so far, children first
- Segment build failed → return failure; same

### buildSegmentOffDOM (mount.ts)

Build individual segment with layout + page composition:

```typescript
async function buildSegmentOffDOM(
  segment: RouteSegmentChain,
  navId: NavigationId,
  router: RouterInstance | null
): Promise<SegmentBuildResult>
```

**Logic:**

**Layout segment** (`kind: 'layout'`): create the layout, find its outlet,
return both; the next segment is built into that outlet.

**Page segment** (`kind: 'page'`): Case 2 below.

**Segment without a kind** (hand-built chains), Case 1: Route has layout

1. Load layout module
2. Create layout instance
3. Find `[data-router-outlet]` in layout
4. Load page component via `loadComponent()`
5. Insert page into layout's outlet
6. Return layout element (contains page)
7. Collect both layout + page disposers; they run page first, then the layout's `destroy()`, then the layout's setup root

**Case 2: Route has page only**

1. Load page component via `loadComponent()`
2. Return page element
3. Collect page disposer

### loadComponent (mount.ts)

Load component with error handling and loader data injection:

```typescript
async function loadComponent(
  segment: RouteSegmentChain,
  navId: NavigationId,
  outletElement: HTMLElement | null,
  router: RouterInstance | null
): Promise<RouteComponentInstance | null>
```

**Process:**

1. **Check for route errors** - If error exists, render error UI
2. **Dynamic import** - Load component module
3. **Superseded check** - Ensure navigation still active
4. **Get loader data** - Retrieve loader data from router
5. **Build props** - Combine params + loader data
6. **Instantiate component** - Call component factory with props
7. **Error handling** - Wrap failures in RouterError, show error UI

**Error Cases:**

- Component instantiation failed → `COMPONENT_RENDER_ERROR`
- Component load failed → `COMPONENT_LOAD_ERROR`
- Both → Set route error + show error UI (no throw)

### commitSegmentsToDOM (mount.ts)

Phase 2: Atomically commit DocumentFragment to DOM

```typescript
function commitSegmentsToDOM(
  fragment: DocumentFragment,
  firstChangedIndex: number,
  segmentChain: RouteSegmentChain[],
  rootElement: HTMLElement,
  outletElements: Map<string, HTMLElement>
): CommitResult
```

**Process:**

1. Find container to replace (first changed segment's parent outlet)
2. If `firstChangedIndex > 0`, use previous segment's outlet
3. Otherwise, use root element
4. **Atomic replace:** `containerToReplace.replaceChildren(fragment)`
5. Returns success/failure and `replacedFrom`, the first segment index whose DOM the commit removed (`0` when it fell back to the root element)

### buildSegmentChain (segment-chain.ts)

Build route segment chain with diff detection:

```typescript
function buildSegmentChain(
  routes: RouteNode[],
  matchedPath: string,
  params: RouteParams,
  previousChain?: RouteSegmentChain[]
): RouteSegmentChain[]
```

**Process:**

1. Find the page-bearing route matching the path
2. Emit a layout segment for each ancestor with a layout, then the route's own layout, then its page
3. Give each layout the params its own pattern declares, the page all of them
4. Mark changes against `previousChain` (node id, kind, params)
5. Link parent-child relationships

**Change Detection:**

```typescript
const hasChanged =
  !prev ||
  prev.node.id !== part.node.id ||
  prev.kind !== part.kind ||
  JSON.stringify(prev.params) !== JSON.stringify(part.params);
```

## Data Structures

### RouteSegmentChain

```typescript
interface RouteSegmentChain {
  node: RouteNode;              // Route configuration
  params: RouteParams;          // Merged params (inherited + local)
  hasChanged: boolean;          // Diff flag for mounting
  parent?: RouteSegmentChain;   // Parent segment
  children: RouteSegmentChain[]; // Child segments
}
```

### RouteComponentInstance

```typescript
interface RouteComponentInstance {
  element: HTMLElement;         // Rendered element
  cleanup?: () => void;         // Cleanup function (destroy)
  navId: NavigationId;          // Navigation that created this
  route: RouteNode;             // Route configuration
  failed?: boolean;             // Rendered the error view instead of the page
}
```

### RouterInstance

```typescript
interface RouterInstance {
  getActiveNavId(): NavigationId;
  isNavActive(navId: NavigationId): boolean;
  loaderData(): () => any;
}
```

## Component Mounting Flow

```
Navigation Commits to Router State
       ↓
Build Segment Chain (with diff detection)
  - Flatten route tree
  - Get ancestor chain
  - Merge params
  - Detect changes
       ↓
OutletManager.mountSegments()
       ↓
Find First Changed Segment
  - Skip unchanged parents
       ↓
Phase 1: buildSegmentsOffDOM()
  - For each changed segment:
    - Check navigation active
    - Build segment off-DOM
      - Load layout (if exists)
      - Find outlet in layout
      - Load page component
      - Inject loader data
      - Insert page into layout outlet
    - Append to DocumentFragment
    - Collect disposers
       ↓
   Success?
       ↓ No
   Run Disposers, Return Failure
       ↓ Yes
Phase 2: commitSegmentsToDOM()
  - Find container (previous segment's outlet)
  - Atomic replace with fragment
  - Run replaced segments' disposers (children first)
  - Register the new disposers
       ↓
Components Rendered
```

## Usage Examples

### Basic Route Component

```typescript
// page.ts
import { html } from '@pithyjs/core';

export default function HomePage() {
  return html`
    <div>
      <h1>Home Page</h1>
    </div>
  `;
}
```

### Component with Params

```typescript
// routes/users/[id]/page.ts
import { html } from '@pithyjs/core';

export default function UserProfile({ id }) {
  return html`
    <div>
      <h1>User Profile: {{ id }}</h1>
    </div>
  `;
}
```

### Component with Loader Data

```typescript
// page.ts
import { html } from '@pithyjs/core';

export default function ProductPage({ id, loaderData }) {
  const product = loaderData; // Data from +loader.ts

  return html`
    <div>
      <h1>{{ product.name }}</h1>
      <p>{{ product.description }}</p>
    </div>
  `;
}
```

### Layout with Outlet

```typescript
// layout.ts
import { html } from '@pithyjs/core';

export default function DashboardLayout() {
  return html`
    <div class="dashboard">
      <nav>
        <a href="/dashboard">Overview</a>
        <a href="/dashboard/profile">Profile</a>
      </nav>

      <!-- Child pages render here -->
      <div @routerOutlet></div>
    </div>
  `;
}
```

### Nested Layouts

```
/dashboard
  layout.ts → Dashboard layout
  /settings
    layout.ts → Settings layout (inside dashboard)
    /account
      page.ts → Account page (inside settings → inside dashboard)
```

Result DOM:

```html
<div class="dashboard">
  <nav>...</nav>
  <div data-router-outlet>
    <div class="settings">
      <aside>...</aside>
      <div data-router-outlet>
        <div class="account">Account Page</div>
      </div>
    </div>
  </div>
</div>
```

## Error Handling

### Component Load Errors

If component module fails to load:

```typescript
// Automatic error handling
try {
  const module = await node.imports.page();
} catch (error) {
  // Wrapped in RouterError
  setRouteError(node.id, new RouterError(
    'Component load error',
    context,
    error,
    RouterErrorCode.COMPONENT_LOAD_ERROR
  ));

  // Error UI shown instead
  return buildErrorUI(segment, navId, error, retryHandler);
}
```

### Component Render Errors

If component factory throws:

```typescript
try {
  const instance = componentFactory(props);
} catch (error) {
  // Wrapped in RouterError
  setRouteError(node.id, new RouterError(
    'Component render error',
    context,
    error,
    RouterErrorCode.COMPONENT_RENDER_ERROR
  ));

  // Error UI shown instead
  return buildErrorUI(segment, navId, error, retryHandler);
}
```

### Error Boundary Resolution

See [errors.ts](errors.ts) for error boundary component resolution:

1. Check current route for `error.ts`
2. Walk parent chain via `getParent()`
3. Use first error component found
4. Fall back to global error fallback

## Memory Management

### Disposer Pattern

```typescript
const cleanups: Array<(() => void) | undefined> = [];

cleanups.push(disposeLayoutSetup);
cleanups.push(layoutInstance.destroy);
cleanups.push(pageComponent.cleanup);

// Page first, then the layout's destroy(), then its setup root
return {
  dispose: () => runAll([...cleanups].reverse()),
};
```

### OutletManager Cleanup

```typescript
dispose() {
  for (const disposers of this.disposers.values()) {
    runAll([...disposers].reverse());
  }

  this.loadingStates.clear();
  this.outletElements.clear();
  this.disposers.clear();
}
```

## Performance Characteristics

- **Diff-Based Mounting** - Only changed segments remount
- **Parent Preservation** - A chain is each ancestor's layout, the route's own layout, then its page; layouts shared with the mounted route stay mounted and the rest commits into the deepest kept layout's outlet
- **Atomic DOM Updates** - Single `replaceChildren()` call
- **DocumentFragment** - Off-DOM building for performance
- **Lazy Loading** - Dynamic imports for code splitting
- **Superseded Checks** - Early exit for cancelled navigations

## Best Practices

1. **Always Provide Cleanup** - Return `destroy` function from components
2. **Use `data-router-outlet`** - Mark outlet containers explicitly
3. **Handle Loader Data** - Accept `loaderData` prop if using loaders
4. **Accept Route Params** - Destructure params from props
5. **Keep Layouts Minimal** - Only common UI in layouts, specifics in pages
6. **Test Error States** - Ensure components handle missing loader data
7. **Avoid Side Effects in Factories** - Component factories should be pure
8. **Do Not Look Up Reused Elements by Id While Building** - The outgoing page has no ids while the next one is built, so that the new page can use the same ones. They are put back after the swap. A factory that returns the elements it built before must keep references to them, not call `cached.querySelector('#name')`

## Integration Points

The outlet system integrates with:

- **Router Core** - Router provides segment chains and triggers mounting
- **Loader System** - Loader data injected into component props
- **Error System** - Error boundaries resolved and rendered
- **Navigation Pipeline** - Mounting occurs in mount phase
- **Component System** - Components instantiated and managed
- **Cleanup System** - Disposers registered and executed

## Public API

### Classes

- `OutletManager` - Main outlet orchestration

### Functions

- `buildSegmentsOffDOM(chain, firstChanged, navId, router)` - Phase 1 mounting
- `buildSegmentOffDOM(segment, navId, router)` - Build individual segment
- `loadComponent(segment, navId, outlet, router)` - Load component with error handling
- `commitSegmentsToDOM(fragment, firstChanged, chain, root, outlets)` - Phase 2 commit
- `buildSegmentChain(routes, path, params, prevChain)` - Build segment chain with diff

### Types

- `RouterInstance` - Router interface for navigation checking
- `RouteSegmentChain` - Segment chain structure
- `RouteComponentInstance` - Component instance structure

## See Also

- [Error Handling](../errors/README.md) - How error boundaries work
- [Loader System](../loaders/README.md) - How loader data is provided
- [Navigation Pipeline](../../core/README.md#navigation-pipeline) - When mounting occurs
- [Component System](../../../../core/README.md) - Component lifecycle
