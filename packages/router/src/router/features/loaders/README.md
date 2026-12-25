# Route Loader System

The loader system provides **data fetching for routes** with caching, cancellation support, and stale-while-revalidate (SWR) strategies. Loaders execute **after guards pass** and **before component mounting** to ensure data is ready before rendering.

## Overview

The loader system consists of three key modules:

1. **[index.ts](index.ts)** - LoaderManager for orchestrating loader execution
2. **[engine.ts](engine.ts)** - Pure utility functions (query key generation)
3. **[cache.ts](cache.ts)** - ResourceCache for caching loader results

## Architecture

### Navigation Pipeline Order

```
1. Guard Phase    ← Guards execute
       ↓
2. History Phase  ← History updates
       ↓
3. Loader Phase   ← Loaders execute here (with caching)
       ↓
4. Commit Phase   ← Router state update
       ↓
5. Mount Phase    ← Components render (data ready)
```

### Cache Strategies

The loader system supports three caching strategies:

| Strategy | Behavior | Use Case |
|----------|----------|----------|
| **`swr`** (default) | Return cached data immediately, revalidate in background | Best for most use cases, balances freshness and speed |
| **`cache-first`** | Return cached data if valid, fetch only if expired | Static/semi-static data that rarely changes |
| **`no-store`** | Always fetch fresh data, never cache | Real-time data, user-specific sensitive data |

### Cache Key Generation

Cache keys are generated from:
- **Route ID** - Unique route identifier
- **Params** - Route parameters (e.g., `/users/:id`)
- **Query** - Query string parameters (stable sorted for consistency)

```typescript
// Example cache key
{
  routeId: "user-profile",
  params: JSON.stringify({ id: "123" }),
  queryKey: "filter=active&sort=name"  // From generateQueryKey(query)
}
```

## Key Components

### LoaderManager (index.ts)

Orchestrates loader execution with caching and cancellation:

```typescript
class LoaderManager {
  executeLoader<T>(
    routeId: string,
    loader: LoaderFunction<T>,
    context: LoaderContext,
    options?: CacheOptions
  ): Promise<T>

  private revalidateInBackground<T>(...): Promise<void>
}
```

**Responsibilities:**
- Check cache before executing loader
- Manage active loaders per route
- Handle loader cancellation
- Implement stale-while-revalidate strategy
- Store results in cache

### ResourceCache (cache.ts)

LRU cache with TTL support:

```typescript
class ResourceCache {
  constructor(maxSize = 100, defaultTTL = 300000)

  get<T>(key: CacheKey): T | null
  set<T>(key: CacheKey, data: T, navId: NavigationId, options?: CacheOptions): void
  clear(): void
}
```

**Features:**
- **TTL (Time-to-Live)** - Automatic expiration of cached data
- **LRU Eviction** - Removes oldest entries when maxSize reached
- **Validity Checking** - Automatically removes expired entries
- **Type-Safe** - Generic type support for cached data

### Engine Utilities (engine.ts)

Pure utility functions:

```typescript
function generateQueryKey(query: QueryParams): string
function combineAbortSignals(signals: AbortSignal[]): AbortSignal
```

**`generateQueryKey`**:
- Stable sorting of query parameter keys
- Names and values are percent-encoded, so different queries never share a key; no query gives `''`
- Repeated values keep their URL order, so `?f=a&f=b` and `?f=b&f=a` are separate entries

## Loader Execution Flow

```
Navigation Reaches Loader Phase
       ↓
Generate Cache Key
  (routeId + params + query)
       ↓
Check Cache (unless no-store)
       ↓
   Cache Hit?
       ↓ Yes (with SWR)
Return Cached Data Immediately
       ↓
Revalidate in Background
       ↓
Update Cache with Fresh Data
       ↓
Continue Navigation
```

```
   Cache Miss?
       ↓ Yes
Cancel Existing Loader (if any)
       ↓
Create New AbortController
       ↓
Combine AbortSignals
  (parent + loader-specific)
       ↓
Execute Loader Function
       ↓
   Success?
       ↓ Yes
Store Result in Cache
       ↓
Return Result
       ↓
Continue Navigation
```

## Loader Function API

### Loader Context

Loaders receive a context object with request information:

```typescript
interface LoaderContext {
  navId: NavigationId;        // Unique navigation ID
  routeId: string;            // Route ID
  path: string;               // Current path
  params: Record<string, string>;  // Route parameters
  query: QueryParams;         // Query parameters
  signal: AbortSignal;        // Cancellation signal
  router: Router;             // Router instance
}
```

### Loader Function Signature

```typescript
type LoaderFunction<T = any> = (context: LoaderContext) => Promise<T> | T;
```

Loaders can return:
- **Promise<T>** - Async data fetching
- **T** - Synchronous data (will be wrapped in Promise)

### Cache Options

Configure caching behavior per route:

```typescript
interface CacheOptions {
  ttl?: number;              // Time-to-live in milliseconds
  strategy?: CacheStrategy;  // 'swr' | 'cache-first' | 'no-store'
}

type CacheStrategy = 'swr' | 'cache-first' | 'no-store';
```

## Usage Examples

### Basic Data Fetching

```typescript
// +loader.ts
import type { LoaderFunction } from '@pithyjs/router';

interface User {
  id: string;
  name: string;
  email: string;
}

export const loader: LoaderFunction<User> = async ({ params, signal }) => {
  const response = await fetch(`/api/users/${params.id}`, { signal });

  if (!response.ok) {
    throw new Error(`Failed to load user: ${response.statusText}`);
  }

  return response.json();
};
```

### With Query Parameters

```typescript
// +loader.ts
export const loader: LoaderFunction = async ({ query, signal }) => {
  const sort = query.sort || 'name';
  const filter = query.filter || 'all';

  const response = await fetch(
    `/api/users?sort=${sort}&filter=${filter}`,
    { signal }
  );

  return response.json();
};
```

### Custom Cache Configuration

```typescript
// +config.ts
export const cache = {
  strategy: 'swr' as const,
  ttl: 60000 // 1 minute
};

// +loader.ts
export const loader: LoaderFunction = async ({ params, signal }) => {
  // This loader will use the cache config above
  const response = await fetch(`/api/products/${params.id}`, { signal });
  return response.json();
};
```

### No Caching for Sensitive Data

```typescript
// +config.ts
export const cache = {
  strategy: 'no-store' as const // Always fetch fresh
};

// +loader.ts
export const loader: LoaderFunction = async ({ signal }) => {
  // Always fetches fresh user session data
  const response = await fetch('/api/me', { signal });
  return response.json();
};
```

### Handling Cancellation

```typescript
// +loader.ts
export const loader: LoaderFunction = async ({ signal }) => {
  try {
    const response = await fetch('/api/data', { signal });
    return response.json();
  } catch (err) {
    // Check if request was cancelled
    if (signal.aborted) {
      console.log('Loader cancelled');
      throw err; // Re-throw to be handled by router
    }

    // Handle other errors
    throw new Error(`Failed to load data: ${err.message}`);
  }
};
```

### Multiple Data Sources

```typescript
// +loader.ts
export const loader: LoaderFunction = async ({ params, signal }) => {
  // Fetch multiple resources in parallel
  const [user, posts, comments] = await Promise.all([
    fetch(`/api/users/${params.id}`, { signal }).then(r => r.json()),
    fetch(`/api/users/${params.id}/posts`, { signal }).then(r => r.json()),
    fetch(`/api/users/${params.id}/comments`, { signal }).then(r => r.json())
  ]);

  return { user, posts, comments };
};
```

### Conditional Loading

```typescript
// +loader.ts
export const loader: LoaderFunction = async ({ params, query, signal }) => {
  const baseData = await fetch(`/api/items/${params.id}`, { signal })
    .then(r => r.json());

  // Only load details if requested
  if (query.details === 'true') {
    const details = await fetch(`/api/items/${params.id}/details`, { signal })
      .then(r => r.json());

    return { ...baseData, details };
  }

  return baseData;
};
```

## Advanced Features

### Stale-While-Revalidate (SWR)

The default `swr` strategy provides the best user experience:

1. **Immediate Response** - Return cached data instantly
2. **Background Revalidation** - Fetch fresh data in background
3. **Silent Update** - Update cache without blocking navigation
4. **Automatic Retry** - Silently retry on failure

```typescript
// Route config with SWR
export const cache = {
  strategy: 'swr' as const,
  ttl: 300000 // 5 minutes
};
```

**Behavior:**
- First visit: Fetch data (cache miss)
- Second visit: Return cached data + revalidate in background
- Third visit: Return fresh data from background revalidation
- After TTL: Cache expired, fetch fresh data

### Manual Cache Management

Access the global resource cache. Build `queryKey` with `generateQueryKey`: it is `''` without a query, and names and values are percent-encoded. A load that started before your write, or before `clear()`, does not store its result; one that starts later does.

```typescript
import { generateQueryKey, getResourceCache } from '@pithyjs/router';

const cache = getResourceCache();

// Clear all cached data
cache.clear();

// Manually get cached data
const data = cache.get({
  routeId: 'user-profile',
  params: JSON.stringify({ id: '123' }),
  queryKey: ''
});

// Manually set cached data
cache.set(
  {
    routeId: 'user-profile',
    params: JSON.stringify({ id: '123' }),
    queryKey: generateQueryKey({ tab: 'main' }) // 'tab=main'
  },
  userData,
  navigationId,
  { ttl: 60000, strategy: 'swr' }
);
```

### Loader Cancellation

Loaders are automatically cancelled when:
- A newer navigation starts (superseded)
- User navigates back/forward (popstate)
- Guard denies navigation

Each loader receives a combined AbortSignal:
- Parent signal (from navigation transaction)
- Local signal (for individual loader cancellation)

```typescript
const loader: LoaderFunction = async ({ signal }) => {
  // Signal is automatically aborted on cancellation
  const controller = new AbortController();

  // Listen for parent cancellation
  signal.addEventListener('abort', () => {
    controller.abort();
  });

  const response = await fetch('/api/data', {
    signal: controller.signal
  });

  return response.json();
};
```

## Error Handling

Loaders can fail in two ways:

### 1. Return LOADER_FAILED Sentinel

```typescript
import { LOADER_FAILED } from '@pithyjs/router';

const loader: LoaderFunction = async ({ signal }) => {
  const response = await fetch('/api/data', { signal });

  if (!response.ok) {
    return LOADER_FAILED; // Handled as error
  }

  return response.json();
};
```

Result: Navigation blocked, error boundary rendered

### 2. Throw Error

```typescript
const loader: LoaderFunction = async ({ signal }) => {
  const response = await fetch('/api/data', { signal });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  }

  return response.json();
};
```

Result: Navigation blocked, error wrapped in RouterError

The router wraps loader errors in `RouterError` with:
- Code: `RouterErrorCode.LOADER_EXECUTION_ERROR`
- Severity: `ErrorSeverity.ERROR`
- Recovery: `ErrorRecoveryStrategy.SHOW_ERROR_UI`
- Retryable: `true`

## Performance Characteristics

- **Cache Hit Latency** - ~1ms (memory lookup)
- **SWR Background Revalidation** - Non-blocking, silent updates
- **LRU Eviction** - Automatic cleanup when maxSize reached
- **TTL Expiration** - Lazy cleanup on access
- **Parallel Execution** - Multiple loaders execute concurrently (nested routes)
- **Cancellation** - Immediate abort of in-flight requests

## Best Practices

1. **Use SWR for Most Cases** - Best balance of freshness and speed
2. **Set Appropriate TTL** - Match data volatility (1min for volatile, 5min for semi-static, 15min for static)
3. **Handle Cancellation** - Always respect AbortSignal
4. **Return Typed Data** - Use TypeScript for type-safe loader results
5. **Avoid Side Effects** - Loaders should be pure data fetching (no DOM mutations)
6. **Use no-store for Sensitive Data** - User sessions, personal data, real-time data
7. **Combine Related Fetches** - Use `Promise.all()` for parallel fetching
8. **Validate Response** - Check `response.ok` before parsing JSON
9. **Provide Error Context** - Include helpful error messages for debugging

## Integration Points

The loader system integrates with:

- **Navigation Pipeline** - Loaders execute in loader phase (after guards, before mount)
- **Router Core** - Router provides loader context and handles results
- **Error System** - Loader failures wrapped in RouterError with appropriate codes
- **Outlet Manager** - Loader data available to components via `loaderData` signal
- **Prefetch System** - Prefetch uses same loader execution with cache
- **Loading UI** - Loading policies control UI during loader execution

## Public API

### Types
- `LoaderFunction<T>` - Loader function signature
- `LoaderContext` - Context passed to loaders
- `CacheOptions` - Cache configuration options
- `CacheStrategy` - Cache strategy enum ('swr' | 'cache-first' | 'no-store')
- `CacheKey` - Cache key structure
- `RouteCacheOptions` - Route-level cache configuration

### Classes
- `LoaderManager` - Main loader orchestration
- `ResourceCache` - LRU cache with TTL

### Functions
- `executeRouteLoader(routeId, loader, context, options)` - Execute loader with caching
- `getResourceCache()` - Get global cache instance
- `generateQueryKey(query)` - Generate stable query cache key
- `combineAbortSignals(signals)` - Combine multiple abort signals

### Constants
- `globalResourceCache` - Global ResourceCache instance
- `globalLoaderManager` - Global LoaderManager instance

## See Also

- [Navigation Pipeline](../../core/README.md#navigation-pipeline) - How loaders fit into navigation
- [Error Handling](../errors/README.md) - How loader errors are handled
- [Guard System](../guards/README.md) - Guards execute before loaders
- [Outlet System](../outlet/README.md) - How components access loader data
- [Prefetch System](../prefetch/README.md) - Prefetching with loaders
