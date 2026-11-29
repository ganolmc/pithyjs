# Router Error Handling Guide

**Last Updated**: 2025-01-20
**Status**: Production-Ready Error Taxonomy ✅

## Overview

The PithyJS router implements a comprehensive, production-ready error handling system with:

- **Canonical error codes** for deterministic error categorization
- **Severity levels** for prioritizing error handling
- **Recovery strategies** for automated error recovery
- **Error boundary resolution** with deterministic parent chain lookup
- **User-friendly error messages** with retryability information

## Error Taxonomy

### Error Code Categories

Errors are organized into 5 main categories with distinct numeric prefixes:

| Category | Code Range | Examples |
|----------|-----------|----------|
| **Loader Errors** | 1xxx | LOADER_EXECUTION_ERROR, LOADER_TIMEOUT |
| **Guard Errors** | 2xxx | GUARD_EXECUTION_ERROR, GUARD_DENIED |
| **Component Errors** | 3xxx | COMPONENT_FACTORY_ERROR, COMPONENT_RENDER_ERROR |
| **Navigation Errors** | 4xxx | ROUTE_NOT_FOUND, NAVIGATION_ABORTED |
| **Error Boundary Errors** | 5xxx | ERROR_BOUNDARY_LOAD_ERROR |
| **Unknown/Generic** | 9xxx | UNKNOWN_ERROR |

### Error Codes

```typescript
import { RouterErrorCode } from '@pithyjs/router';

// Loader Errors (1xxx)
RouterErrorCode.LOADER_EXECUTION_ERROR  // Loader function threw error
RouterErrorCode.LOADER_TIMEOUT          // Loader exceeded timeout
RouterErrorCode.LOADER_ABORTED          // Loader cancelled by navigation
RouterErrorCode.LOADER_FAILED_SENTINEL  // Loader returned LOADER_FAILED

// Guard Errors (2xxx)
RouterErrorCode.GUARD_EXECUTION_ERROR   // Guard function threw error
RouterErrorCode.GUARD_TIMEOUT           // Guard exceeded timeout
RouterErrorCode.GUARD_ABORTED           // Guard cancelled by navigation
RouterErrorCode.GUARD_DENIED            // Guard returned false

// Component Errors (3xxx)
RouterErrorCode.COMPONENT_FACTORY_ERROR     // Component factory failed
RouterErrorCode.COMPONENT_RENDER_ERROR      // Component render failed
RouterErrorCode.COMPONENT_LOAD_ERROR        // Component module load failed
RouterErrorCode.COMPONENT_LIFECYCLE_ERROR   // Component lifecycle hook failed

// Navigation Errors (4xxx)
RouterErrorCode.ROUTE_NOT_FOUND         // No matching route
RouterErrorCode.NAVIGATION_ABORTED      // Navigation cancelled
RouterErrorCode.NAVIGATION_SUPERSEDED   // Newer navigation started
RouterErrorCode.CIRCULAR_REDIRECT       // Redirect loop detected

// Error Boundary Errors (5xxx)
RouterErrorCode.ERROR_BOUNDARY_LOAD_ERROR    // Error component failed to load
RouterErrorCode.ERROR_BOUNDARY_RENDER_ERROR  // Error component failed to render

// Unknown/Generic (9xxx)
RouterErrorCode.UNKNOWN_ERROR           // Uncategorized error
```

## Error Severity

Each error has a severity level that determines how it should be handled:

```typescript
enum ErrorSeverity {
  CRITICAL = "critical",  // Blocks navigation, requires immediate attention
  ERROR = "error",        // Navigation failed but recoverable
  WARNING = "warning",    // Operation completed with issues
  INFO = "info",          // Informational message about state
}
```

### Severity Examples

- **CRITICAL**: `GUARD_EXECUTION_ERROR`, `ERROR_BOUNDARY_LOAD_ERROR`, `CIRCULAR_REDIRECT`
- **ERROR**: `LOADER_EXECUTION_ERROR`, `COMPONENT_RENDER_ERROR`, `ROUTE_NOT_FOUND`
- **WARNING**: `GUARD_DENIED`
- **INFO**: `LOADER_ABORTED`, `NAVIGATION_ABORTED`

## Recovery Strategies

Each error code has a default recovery strategy:

```typescript
enum ErrorRecoveryStrategy {
  SHOW_ERROR_UI = "show-error-ui",        // Display error boundary with retry
  REDIRECT_FALLBACK = "redirect-fallback", // Redirect to safe route
  SILENT_FAIL = "silent-fail",             // Log but don't show UI
  AUTO_RETRY = "auto-retry",               // Automatically retry operation
  BUBBLE_UP = "bubble-up",                 // Throw to parent error boundary
}
```

### Strategy Usage

| Strategy | When to Use | Example Codes |
|----------|-------------|---------------|
| **SHOW_ERROR_UI** | Retryable errors requiring user action | LOADER_EXECUTION_ERROR, COMPONENT_RENDER_ERROR |
| **REDIRECT_FALLBACK** | Critical failures requiring safe route | GUARD_EXECUTION_ERROR, ROUTE_NOT_FOUND |
| **SILENT_FAIL** | Expected failures (cancellations) | LOADER_ABORTED, GUARD_DENIED |
| **AUTO_RETRY** | Transient failures | LOADER_TIMEOUT (future enhancement) |
| **BUBBLE_UP** | Error boundary failures | ERROR_BOUNDARY_LOAD_ERROR |

## Error Boundary Resolution Order

The router uses a **deterministic parent chain lookup** to resolve error boundaries:

### Resolution Algorithm

```
1. Start at route node where error occurred
2. Check if current route has error.ts component
3. If yes → Use this error component
4. If no → Move to parent route in hierarchy
5. Repeat steps 2-4 until error component found
6. If no error component found → Use global error fallback
```

### Example Hierarchy

```
/                       → error.ts (root error boundary)
  /dashboard            → layout.ts, error.ts (dashboard error boundary)
    /dashboard/profile  → page.ts (inherits dashboard error boundary)
    /dashboard/settings → page.ts, error.ts (settings-specific error boundary)
```

**Error Resolution Examples**:

| Error Location | Resolved Error Component | Reason |
|----------------|-------------------------|--------|
| `/dashboard/profile` (loader error) | `/dashboard/error.ts` | Profile has no error.ts, walks to parent |
| `/dashboard/settings` (render error) | `/dashboard/settings/error.ts` | Settings has error.ts, uses local |
| `/dashboard` (guard error) | `/dashboard/error.ts` | Dashboard has error.ts, uses local |
| `/about` (component error) | `/error.ts` | About has no error.ts, walks to root |

### Error Boundary Priority

The resolution order is:

1. **Route-level error component** (e.g., `/dashboard/settings/error.ts`)
2. **Parent route error component** (e.g., `/dashboard/error.ts`)
3. **Root error component** (e.g., `/error.ts`)
4. **Global fallback** (built-in default error UI)

## Using RouterError

### Creating Errors

```typescript
import { RouterError, RouterErrorCode } from '@pithyjs/router';

// In a loader
export async function loader({ signal }) {
  try {
    const data = await fetchData(signal);
    return data;
  } catch (err) {
    throw new RouterError(
      'Failed to load user data',
      {
        navId: '123',
        routeId: 'dashboard',
        routePath: '/dashboard',
        code: RouterErrorCode.LOADER_EXECUTION_ERROR,
        ts: Date.now()
      },
      err, // Original error as cause
      RouterErrorCode.LOADER_EXECUTION_ERROR
    );
  }
}
```

### RouterError Methods

```typescript
const error = new RouterError(message, context, cause, code);

// Check if error is retryable
error.isRetryable(); // boolean

// Get user-friendly message
error.getUserMessage(); // string

// Get severity level
error.getSeverity(); // ErrorSeverity

// Get recommended recovery strategy
error.getRecoveryStrategy(); // ErrorRecoveryStrategy
```

## Error State Management

### Global Error State

```typescript
import { setRouteError, clearRouteError, clearAllRouteErrors } from '@pithyjs/router';

// Set error for a route
setRouteError('dashboard', routerError);

// Clear error for a route
clearRouteError('dashboard');

// Clear all route errors
clearAllRouteErrors();
```

### Reading Error State

```typescript
import { routeErrors } from '@pithyjs/router';

// Reactive signal with all route errors
const errors = routeErrors(); // Map<string, RouterError>

// Get error for specific route
const dashboardError = errors.get('dashboard');
```

## Error Component API

Error components receive error context as props:

```typescript
// error.ts
import type { RouterError } from '@pithyjs/router';

interface ErrorProps {
  error: RouterError;
  retry: () => void;
}

export default function ErrorComponent({ error, retry }: ErrorProps) {
  return html`
    <div class="error-boundary">
      <h1>Error: ${error.getUserMessage()}</h1>
      <p>Severity: ${error.getSeverity()}</p>

      ${error.isRetryable() ? html`
        <button @click=${retry}>Retry</button>
      ` : null}

      <details>
        <summary>Error Details</summary>
        <pre>${JSON.stringify(error.ctx, null, 2)}</pre>
      </details>
    </div>
  `;
}
```

## Error Metadata Utilities

```typescript
import {
  getErrorMetadata,
  isRetryable,
  getUserMessage,
  getErrorSeverity,
  getRecoveryStrategy
} from '@pithyjs/router';

// Get complete metadata
const metadata = getErrorMetadata(RouterErrorCode.LOADER_EXECUTION_ERROR);
// {
//   code: RouterErrorCode.LOADER_EXECUTION_ERROR,
//   severity: ErrorSeverity.ERROR,
//   defaultStrategy: ErrorRecoveryStrategy.SHOW_ERROR_UI,
//   userMessage: "Failed to load data for this page",
//   retryable: true
// }

// Quick checks
isRetryable(RouterErrorCode.LOADER_EXECUTION_ERROR); // true
getUserMessage(RouterErrorCode.GUARD_DENIED); // "You don't have permission to access this page"
getErrorSeverity(RouterErrorCode.CIRCULAR_REDIRECT); // ErrorSeverity.CRITICAL
getRecoveryStrategy(RouterErrorCode.ROUTE_NOT_FOUND); // ErrorRecoveryStrategy.REDIRECT_FALLBACK
```

## Best Practices

### 1. Use Specific Error Codes

```typescript
// ✅ Good - specific error code
throw new RouterError(
  'User API timeout',
  context,
  err,
  RouterErrorCode.LOADER_TIMEOUT
);

// ❌ Bad - generic error code
throw new RouterError(
  'User API timeout',
  context,
  err,
  RouterErrorCode.UNKNOWN_ERROR
);
```

### 2. Provide Context

```typescript
// ✅ Good - includes all context
throw new RouterError(
  'Failed to load user profile',
  {
    navId: navigationId,
    routeId: 'user-profile',
    routePath: '/users/:id',
    code: RouterErrorCode.LOADER_EXECUTION_ERROR,
    ts: Date.now()
  },
  originalError
);

// ❌ Bad - missing context
throw new Error('Failed to load user profile');
```

### 3. Chain Original Errors

```typescript
// ✅ Good - preserves error chain
try {
  await apiCall();
} catch (err) {
  throw new RouterError(
    'API call failed',
    context,
    err, // ← Original error preserved
    RouterErrorCode.LOADER_EXECUTION_ERROR
  );
}

// ❌ Bad - loses original error
try {
  await apiCall();
} catch (err) {
  throw new RouterError(
    'API call failed',
    context,
    undefined, // ← Lost original error
    RouterErrorCode.LOADER_EXECUTION_ERROR
  );
}
```

### 4. Create Error Boundaries at Appropriate Levels

```typescript
// ✅ Good - error boundaries at logical groupings
/
  /dashboard/
    error.ts          ← Catches all dashboard errors
    layout.ts
    /profile/
      page.ts
    /settings/
      error.ts        ← Settings-specific error handling
      page.ts

// ❌ Bad - error.ts at every route (over-granular)
/
  error.ts
  /dashboard/
    error.ts
    layout.ts
    /profile/
      error.ts        ← Too many boundaries
      page.ts
```

### 5. Handle Expected Errors Gracefully

```typescript
// ✅ Good - silent fail for expected cancellations
if (signal.aborted) {
  throw new RouterError(
    'Loader cancelled',
    context,
    undefined,
    RouterErrorCode.LOADER_ABORTED  // ← SILENT_FAIL strategy
  );
}

// ❌ Bad - showing error UI for cancellations
if (signal.aborted) {
  throw new RouterError(
    'Loader cancelled',
    context,
    undefined,
    RouterErrorCode.LOADER_EXECUTION_ERROR  // ← SHOW_ERROR_UI (wrong)
  );
}
```

## Testing Error Boundaries

### Unit Test Example

```typescript
import { describe, it, expect } from 'vitest';
import { resolveErrorImport } from '@pithyjs/router';

describe('Error Boundary Resolution', () => {
  it('should resolve error component from parent chain', () => {
    const childRoute = {
      id: 'child',
      pattern: '/parent/child',
      imports: { page: () => import('./child/page') }
    };

    const parentRoute = {
      id: 'parent',
      pattern: '/parent',
      imports: {
        layout: () => import('./parent/layout'),
        error: () => import('./parent/error')  // ← Error boundary here
      }
    };

    const getParent = (node) => node.id === 'child' ? parentRoute : undefined;

    const errorImport = resolveErrorImport(childRoute, getParent);

    expect(errorImport).toBe(parentRoute.imports.error);
  });
});
```

## Error Flow Diagram

```
Navigation Starts
       ↓
   Guards Execute
       ↓
    Pass? ────────── No → RouterError(GUARD_DENIED/GUARD_EXECUTION_ERROR)
       ↓                          ↓
      Yes                   Resolve Error Boundary
       ↓                          ↓
  Loaders Execute            Render Error UI
       ↓
 Success? ────────── No → RouterError(LOADER_EXECUTION_ERROR)
       ↓                          ↓
      Yes                   Resolve Error Boundary
       ↓                          ↓
 Component Load               Render Error UI
       ↓
 Success? ────────── No → RouterError(COMPONENT_LOAD_ERROR)
       ↓                          ↓
      Yes                   Resolve Error Boundary
       ↓                          ↓
 Component Render             Render Error UI
       ↓
 Success? ────────── No → RouterError(COMPONENT_RENDER_ERROR)
       ↓                          ↓
      Yes                   Resolve Error Boundary
       ↓                          ↓
  Navigation Complete        Render Error UI
```

## Error Resolution Chain Example

```
Error occurs at: /dashboard/settings/page.ts (COMPONENT_RENDER_ERROR)
                         ↓
           Check: /dashboard/settings/error.ts
                         ↓
                  Found? ────── Yes → Use /dashboard/settings/error.ts
                         ↓
                        No
                         ↓
           Check: /dashboard/error.ts
                         ↓
                  Found? ────── Yes → Use /dashboard/error.ts
                         ↓
                        No
                         ↓
                 Check: /error.ts
                         ↓
                  Found? ────── Yes → Use /error.ts
                         ↓
                        No
                         ↓
            Use Global Error Fallback
```

## Error Code Reference

See [error-codes.ts](./src/router/features/errors/error-codes.ts) for:
- Complete `ERROR_TAXONOMY` with all metadata
- Utility functions: `getErrorMetadata()`, `isRetryable()`, etc.
- Severity levels and recovery strategies

## Summary

The PithyJS router error handling system provides:

✅ **Deterministic error resolution** via parent chain lookup
✅ **Canonical error codes** with severity and recovery metadata
✅ **User-friendly error messages** for all error types
✅ **Retryability information** for automated recovery
✅ **Production-ready taxonomy** covering all error scenarios
✅ **Type-safe error handling** with TypeScript
✅ **Comprehensive error context** for debugging

For implementation details, see:
- [error-codes.ts](./src/router/features/errors/error-codes.ts) - Error taxonomy
- [error-types.ts](./src/router/features/errors/error-types.ts) - RouterError class
- [error-resolution.ts](./src/router/features/errors/error-resolution.ts) - Boundary resolution
- [router-errors.ts](./src/router/features/errors/router-errors.ts) - State management
