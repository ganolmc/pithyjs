# Error Handling System

The error handling system provides production-ready error management for the PithyJS router with deterministic error categorization, severity levels, recovery strategies, and error boundary resolution.

## Overview

The error system consists of five key modules:

1. **[error-codes.ts](error-codes.ts)** - Canonical error taxonomy with severity and recovery metadata
2. **[error-types.ts](error-types.ts)** - RouterError class and context definitions
3. **[router-errors.ts](router-errors.ts)** - Global error state management
4. **[error-resolution.ts](error-resolution.ts)** - Error boundary component resolution
5. **[global-error-fallback.ts](global-error-fallback.ts)** - Default error UI component

## Architecture

### Error Taxonomy

Errors are organized into 5 main categories with distinct prefixes:

| Category | Code Range | Examples |
|----------|-----------|----------|
| **Loader Errors** | 1xxx | LOADER_EXECUTION_ERROR, LOADER_TIMEOUT |
| **Guard Errors** | 2xxx | GUARD_EXECUTION_ERROR, GUARD_DENIED |
| **Component Errors** | 3xxx | COMPONENT_FACTORY_ERROR, COMPONENT_RENDER_ERROR |
| **Navigation Errors** | 4xxx | ROUTE_NOT_FOUND, NAVIGATION_ABORTED |
| **Error Boundary Errors** | 5xxx | ERROR_BOUNDARY_LOAD_ERROR |
| **Unknown/Generic** | 9xxx | UNKNOWN_ERROR |

### Error Severity Levels

Each error has a severity level that determines handling priority:

```typescript
enum ErrorSeverity {
  CRITICAL = "critical",  // Blocks navigation, requires immediate attention
  ERROR = "error",        // Navigation failed but recoverable
  WARNING = "warning",    // Operation completed with issues
  INFO = "info",          // Informational message about state
}
```

### Recovery Strategies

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

## Key Components

### error-codes.ts

Defines the complete error taxonomy with metadata:

- **RouterErrorCode** - Enum of all canonical error codes
- **ErrorSeverity** - Error severity levels
- **ErrorRecoveryStrategy** - Recovery strategy options
- **ERROR_TAXONOMY** - Map of error codes to metadata (severity, strategy, user message, retryability)
- **getErrorMetadata(code)** - Retrieve metadata for an error code

### error-types.ts

Defines the RouterError class and related types:

- **ErrorContext** - Context information for errors (navId, routeId, routePath, source, code, timestamp)
- **RouterError** - Main error class extending native Error with:
  - `isRetryable()` - Check if error can be retried
  - `getUserMessage()` - Get user-friendly error message
  - `getSeverity()` - Get error severity level
  - `getRecoveryStrategy()` - Get recommended recovery strategy

### router-errors.ts

Global error state management using reactive signals:

- **routeErrors** - Signal holding Map<routeId, RouterError>
- **setRouteError(routeId, err)** - Set error for a specific route
- **clearRouteError(routeId)** - Clear error for a route
- **clearAllRouteErrors()** - Reset all error states

Errors are stored per route ID and trigger reactive updates to re-render affected outlets with error UI.

### error-resolution.ts

Error boundary component resolution via parent chain walking:

- **resolveErrorImport(node, getParent)** - Walk parent chain to find nearest error.ts component
- **hasErrorComponent(node)** - Check if route has error component

Resolution algorithm:

1. Start at route node where error occurred
2. Check if current route has error.ts component
3. If yes → use this error component
4. If no → move to parent route in hierarchy
5. Repeat until error component found
6. If none found → use global error fallback

### global-error-fallback.ts

Default error UI when no route-specific error.ts exists:

- **GlobalErrorFallback({ error, retry })** - Renders error UI with:
  - User-friendly error message
  - Severity-based styling (color-coded border)
  - Retry button (if error is retryable)
  - Error details (in dev mode)
  - Stack trace (in dev mode)

## Error Flow

```
Navigation Phase Executes
       ↓
   Error Occurs
       ↓
   Create RouterError with:
   - Error code
   - Context (navId, routeId, routePath)
   - Original cause
       ↓
   Store in Global Error State (setRouteError)
       ↓
   Resolve Error Component:
   1. Check current route for error.ts
   2. Walk parent chain
   3. Use global fallback if none found
       ↓
   Render Error Component with:
   - error: RouterError instance
   - retry: Function to retry operation
       ↓
   User Takes Action:
   - Retry (if retryable)
   - Navigate away
   - Stay on error page
```

## Usage Examples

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
        navId: navigationId,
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

### Using Error Metadata

```typescript
import { getErrorMetadata, RouterErrorCode } from '@pithyjs/router';

const metadata = getErrorMetadata(RouterErrorCode.LOADER_EXECUTION_ERROR);
// {
//   code: RouterErrorCode.LOADER_EXECUTION_ERROR,
//   severity: ErrorSeverity.ERROR,
//   defaultStrategy: ErrorRecoveryStrategy.SHOW_ERROR_UI,
//   userMessage: "Failed to load data for this page",
//   retryable: true
// }
```

### Creating Custom Error Components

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
      <h1>Error: {{ error.getUserMessage() }}</h1>
      <p>Severity: {{ error.getSeverity() }}</p>

      ${error.isRetryable() ? html`
        <button @click={{ retry }}>Retry</button>
      ` : null}

      <details>
        <summary>Error Details</summary>
        <pre>{{ JSON.stringify(error.ctx, null, 2) }}</pre>
      </details>
    </div>
  `;
}
```

## Best Practices

1. **Use Specific Error Codes** - Choose the most specific RouterErrorCode rather than UNKNOWN_ERROR
2. **Provide Context** - Include all context fields (navId, routeId, routePath, source, code, timestamp)
3. **Chain Original Errors** - Always pass the original error as the cause parameter
4. **Create Error Boundaries at Logical Groupings** - Don't create error.ts at every route, use parent chain resolution
5. **Handle Expected Errors Gracefully** - Use SILENT_FAIL for expected cancellations (aborted navigations)

## Error Boundary Hierarchy

```
/                       → error.ts (root error boundary)
  /dashboard            → layout.ts, error.ts (dashboard error boundary)
    /dashboard/profile  → page.ts (inherits dashboard error boundary)
    /dashboard/settings → page.ts, error.ts (settings-specific error boundary)
```

Error resolution examples:

| Error Location | Resolved Error Component | Reason |
|----------------|-------------------------|--------|
| `/dashboard/profile` (loader error) | `/dashboard/error.ts` | Profile has no error.ts, walks to parent |
| `/dashboard/settings` (render error) | `/dashboard/settings/error.ts` | Settings has error.ts, uses local |
| `/dashboard` (guard error) | `/dashboard/error.ts` | Dashboard has error.ts, uses local |
| `/about` (component error) | `/error.ts` | About has no error.ts, walks to root |

## Integration Points

The error system integrates with:

- **Router Core** - Errors thrown during navigation are caught and wrapped in RouterError
- **Guard Manager** - Guards that fail/throw create RouterError with GUARD_* codes
- **Loader Manager** - Loader failures create RouterError with LOADER_* codes
- **Outlet Manager** - Component load/render failures create RouterError with COMPONENT_* codes
- **Navigation Pipeline** - Error boundaries are resolved and rendered during commit phase

## Public API

### Types

- `RouterErrorCode` - Enum of all error codes
- `ErrorSeverity` - Severity levels
- `ErrorRecoveryStrategy` - Recovery strategies
- `ErrorContext` - Error context type
- `RouterError` - Main error class

### Functions

- `getErrorMetadata(code)` - Get metadata for error code
- `setRouteError(routeId, error)` - Set error for route
- `clearRouteError(routeId)` - Clear route error
- `clearAllRouteErrors()` - Clear all errors
- `resolveErrorImport(node, getParent)` - Resolve error component (internal)
- `hasErrorComponent(node)` - Check for error component (internal)

### Signals

- `routeErrors` - Global reactive error state

### Components

- `GlobalErrorFallback` - Default error UI component

## See Also

- [Error Handling Guide](../../../ERROR_HANDLING.md) - Complete guide with examples and best practices
- [Guard System](../guards/README.md) - How guards throw errors
- [Loader System](../loaders/README.md) - How loaders handle errors
- [Outlet System](../outlet/README.md) - How outlets render error boundaries
