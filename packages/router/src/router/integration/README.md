# Router Integration Layer

The integration layer provides **external integrations** for the router including directives, HMR support, link interception, and history adapters.

## Module Overview

| Module | Purpose |
|--------|---------|
| **[directives.ts](directives.ts)** | Router directives (`@routerLink`, `routerActive`) for templates |
| **[link-interceptor.ts](link-interceptor.ts)** | Intercept link clicks for client-side navigation |
| **[hmr.ts](hmr.ts)** | Hot Module Replacement support for development |
| **[history-adapter.ts](history-adapter.ts)** | Browser and memory history implementations |

## Directives (directives.ts)

### routerLink Directive

Enables declarative navigation in templates:

```html
<a href="/products" @routerLink>Products</a>
<a href="/users/123" @routerLink>User 123</a>
<button @routerLink="/dashboard">Go to Dashboard</button>
```

**Features:**

- Works on `<a>` and `<button>` elements
- Automatic `href` attribute for `<a>` (SEO-friendly)
- Prevents default click behavior
- Programmatic navigation via `router.navigate()`
- Auto-registers prefetch (if configured)

### routerActive Directive

Adds CSS class to active route links:

```html
<a href="/products" @routerLink routerActive="active">Products</a>
<nav>
  <a href="/home" @routerLink routerActive="nav-active">Home</a>
  <a href="/about" @routerLink  routerActive="nav-active">About</a>
</nav>
```

**Features:**

- Reactive - updates when route changes
- Exact match or prefix match
- Custom CSS class name
- Works with any element

**Usage:**

```typescript
// Exact match (default)
<a routerLink="/products" routerActive="active">

// Prefix match
<a routerLink="/products" routerActive="active" routerActiveExact="false">
```

## Link Interceptor (link-interceptor.ts)

Intercepts clicks on `<a>` elements for client-side navigation:

**Interception Logic:**

```
User Clicks <a> Element
       ↓
   Has href?
       ↓ Yes
   Same origin?
       ↓ Yes
   No modifier keys?
       ↓ Yes
   preventDefault()
       ↓
   router.navigate(href)
```

**Skip Interception If:**

- `target="_blank"` - Opens in new tab
- External URL (different origin)
- Modifier keys pressed (Ctrl, Cmd, Shift, Alt)
- `download` attribute present
- `rel="external"` attribute

**Setup:**

```typescript
import { setupLinkInterceptor } from '@pithyjs/router';

const router = createRouter(routes);
setupLinkInterceptor(router);
```

**Cleanup:**

```typescript
const cleanup = setupLinkInterceptor(router);

// Later...
cleanup(); // Removes event listener
```

## HMR Support (hmr.ts)

Hot Module Replacement for development:

**Features:**

- Preserve scroll position during HMR
- Re-render current route with updated components
- Clear segment chain to force full remount
- Skip view transitions for HMR (prevent race conditions)

**Integration:**

```typescript
if (import.meta.hot) {
  import.meta.hot.accept(() => {
    // HMR logic automatically handled by router
  });
}
```

**HMR Flow:**

```
File Changed (*.ts)
       ↓
Vite Hot Update
       ↓
Router Receives HMR Event
       ↓
Save Current Scroll Position
       ↓
Clear Segment Chain
       ↓
Re-Navigate to Current Route
  (skip view transitions)
       ↓
Components Remounted
       ↓
Scroll Restored
```

## History Adapters (history-adapter.ts)

Abstracts browser history API for testability:

### BrowserHistoryAdapter

Production implementation using browser APIs:

```typescript
class BrowserHistoryAdapter implements HistoryAdapter {
  push(path: string, state?: any): void
  replace(path: string, state?: any): void
  back(): void
  forward(): void
  listen(callback: (location: Location) => void): () => void
}
```

**Usage:**

```typescript
const adapter = new BrowserHistoryAdapter();
const router = createRouter(routes, { history: adapter });
```

### MemoryHistoryAdapter

Testing implementation without browser APIs:

```typescript
class MemoryHistoryAdapter implements HistoryAdapter {
  constructor(initialPath: string = '/')

  push(path: string, state?: any): void
  replace(path: string, state?: any): void
  back(): void
  forward(): void
  listen(callback: (location: Location) => void): () => void
}
```

**Usage (Testing):**

```typescript
const adapter = new MemoryHistoryAdapter('/initial');
const router = createRouter(routes, { history: adapter });

// Simulate navigation
adapter.push('/products');
adapter.back();
```

## Integration Patterns

### Directive Usage in Components

```typescript
// +page.ts
import { html } from '@pithyjs/core';

export default function Navigation() {
  return html`
    <nav>
      <a href="/" @routerLink routerActive="active">Home</a>
      <a href="/products" @routerLink routerActive="active">Products</a>
      <a href="/about" @routerLink routerActive="active">About</a>
    </nav>
  `;
}
```

### Link Interception Setup

```typescript
// main.ts
import { createRouter } from '@pithyjs/router';
import { setupLinkInterceptor } from '@pithyjs/router/integration';
import routes from './routes';

const router = createRouter(routes);

// Enable link interception
const cleanup = setupLinkInterceptor(router);

// Cleanup on app teardown
window.addEventListener('beforeunload', cleanup);
```

### HMR Setup (Automatic)

HMR is automatically enabled in development when using Vite:

```typescript
// No manual setup required
// Router automatically handles HMR events
```

### Custom History Adapter

```typescript
class CustomHistoryAdapter implements HistoryAdapter {
  push(path: string, state?: any): void {
    // Custom implementation
  }

  replace(path: string, state?: any): void {
    // Custom implementation
  }

  back(): void {
    // Custom implementation
  }

  forward(): void {
    // Custom implementation
  }

  listen(callback: (location: Location) => void): () => void {
    // Custom implementation
    return () => {
      // Cleanup
    };
  }
}

const adapter = new CustomHistoryAdapter();
const router = createRouter(routes, { history: adapter });
```

## Best Practices

1. **Always Setup Link Interception** - Enables client-side navigation for all links
2. **Use routerLink for Buttons** - Works on both `<a>` and `<button>`
3. **Use routerActive for Nav Highlighting** - Automatic active state management
4. **Test with MemoryHistoryAdapter** - Easier to test without browser dependencies
5. **Let HMR Handle Itself** - HMR is automatic, no manual intervention needed
6. **Skip External Links** - Add `rel="external"` to bypass interception

## Performance Characteristics

- **Link Interception** - O(1) event delegation on document
- **Directive Updates** - O(1) per directive on route change
- **HMR** - Fast remount with scroll preservation

## Integration Points

The integration layer works with:

- **Router Core** - All integrations call router methods
- **Prefetch System** - routerLink auto-registers prefetch
- **UX Features** - HMR preserves scroll position
- **Component System** - Directives used in templates

## Public API

### Directives

- `@routerLink` - Navigation directive
- `routerActive` - Active route highlighting (NOT STABLE)
- `routerParams` - Dynamic parameters for routerLink (NOT STABLE)
- `routerActiveExact` - Exact match flag for routerActive (NOT STABLE)

### Functions

- `setupLinkInterceptor(router)` - Enable link interception
- `handleHMR(router, event)` - Handle HMR events (automatic)

### Classes

- `BrowserHistoryAdapter` - Browser history implementation
- `MemoryHistoryAdapter` - In-memory history for testing

### Types

- `HistoryAdapter` - History adapter interface
- `Location` - Location object

## See Also

- [Router Core](../core/README.md) - Main router engine
- [Features Overview](../features/README.md) - Feature modules
- [Package README](../../README.md) - Package-level documentation
