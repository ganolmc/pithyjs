# Route Guards System

The guards system provides **zero-flash navigation** by executing route guards **before** any DOM mutation or history changes. Guards enable authorization, authentication checks, and conditional redirects without showing the destination page first.

## Overview

The guards system consists of two key modules:

1. **[engine.ts](engine.ts)** - Pure guard execution logic with cancellation support
2. **[index.ts](index.ts)** - GuardManager for orchestrating guard execution

## Architecture

### Zero-Flash Navigation

Guards execute in the **guard phase** of the navigation pipeline, which occurs **before**:
- History updates
- Loader execution
- Component mounting
- DOM mutations

This ensures that users never see a flash of unauthorized content before being redirected.

### Navigation Pipeline Order

```
1. Guard Phase    ← Guards execute here (zero-flash)
       ↓
2. History Phase  ← Only after guards pass
       ↓
3. Loader Phase   ← Data fetching
       ↓
4. Commit Phase   ← Router state update
       ↓
5. Mount Phase    ← Component rendering
```

## Key Components

### GuardExecution (engine.ts)

Pure guard execution wrapper with individual cancellation support:

```typescript
class GuardExecution {
  constructor(guard: GuardFunction, context: GuardContext, index: number)

  abort(): void                    // Cancel this guard
  getPromise(): Promise<{          // Get execution promise
    result: any;
    error: Error | null;
  }>
}
```

**Features:**
- Individual abort controller per guard
- Combined signal chaining (parent + local)
- Error handling with proper error objects
- Promise-based async execution

### GuardManager (index.ts)

Orchestrates guard execution for navigations:

```typescript
class GuardManager {
  executeGuards(
    guards: GuardFunction[],
    context: GuardContext
  ): Promise<GuardExecutionResult>

  cancelGuards(navId: NavigationId): void
}
```

**Responsibilities:**
- Manage active guard sets per navigation
- Execute guards in parallel
- Process results in order (first failure wins)
- Abort remaining guards on first failure
- Clean up after execution

## Guard Execution Flow

```
Navigation Starts
       ↓
   Guards Defined?
       ↓ Yes
Create GuardExecution for each guard
       ↓
Execute All Guards in Parallel
       ↓
Wait for All Promises
       ↓
Process Results Sequentially:
  - First error → abort remaining, return error
  - First false → abort remaining, deny navigation
  - First redirect → abort remaining, redirect
  - All true → allow navigation
       ↓
Clean Up Guard Executions
       ↓
Return GuardExecutionResult
```

### Sequential Processing (First Failure Wins)

Although guards execute in **parallel** for performance, results are processed **sequentially** to ensure deterministic behavior:

1. Guards start executing simultaneously
2. All guard promises are awaited with `Promise.all()`
3. Results are checked in order (index 0, 1, 2, ...)
4. First non-true result (error, false, redirect) wins
5. Remaining guards are aborted immediately

This provides:
- ✅ Fast execution (parallel)
- ✅ Deterministic order (sequential processing)
- ✅ Early cancellation (abort on first failure)

## Guard Function API

### Guard Context

Guards receive a context object with navigation information:

```typescript
interface GuardContext {
  navId: NavigationId;        // Unique navigation ID
  from: RouterState | null;   // Current route state
  to: {                       // Target route information
    path: string;             // Target path
    params: Record<string, string>;
    query: URLSearchParams;
    routeId: string;
  };
  signal: AbortSignal;        // Cancellation signal
  router: Router;             // Router instance
}
```

### Guard Result Types

Guards can return:

1. **`true`** - Allow navigation
2. **`false`** - Deny navigation (silent fail)
3. **`string`** - Redirect to path
4. **`RedirectConfig`** - Redirect with options

```typescript
type GuardResult =
  | boolean
  | string
  | RedirectConfig
  | Promise<boolean | string | RedirectConfig>;

interface RedirectConfig {
  redirect: string;   // Target path
  replace?: boolean;  // Replace history entry (default: false)
}
```

### Guard Execution Result

Internal result type returned by GuardManager:

```typescript
interface GuardExecutionResult {
  allowed: boolean;
  redirect?: RedirectConfig;
  error?: Error;
}
```

## Usage Examples

### Basic Authentication Guard

```typescript
// guards/auth.ts
import type { GuardFunction } from '@pithyjs/router';

export const authGuard: GuardFunction = async ({ to, signal }) => {
  const isAuthenticated = await checkAuth(signal);

  if (!isAuthenticated) {
    // Redirect to login with return URL
    return `/login?returnUrl=${encodeURIComponent(to.path)}`;
  }

  return true; // Allow navigation
};
```

### Role-Based Authorization

```typescript
// guards/role.ts
import type { GuardFunction } from '@pithyjs/router';

export const adminGuard: GuardFunction = async ({ signal }) => {
  const user = await getCurrentUser(signal);

  if (!user || user.role !== 'admin') {
    return false; // Deny navigation (silent fail)
  }

  return true;
};
```

### Redirect with Replace

```typescript
// guards/redirect.ts
import type { GuardFunction } from '@pithyjs/router';

export const legacyRedirect: GuardFunction = ({ to }) => {
  if (to.path.startsWith('/old-path')) {
    return {
      redirect: to.path.replace('/old-path', '/new-path'),
      replace: true // Don't add to history
    };
  }

  return true;
};
```

### Guard with Cancellation

```typescript
// guards/expensive-check.ts
import type { GuardFunction } from '@pithyjs/router';

export const expensiveCheckGuard: GuardFunction = async ({ signal }) => {
  try {
    const result = await fetch('/api/check', { signal });
    const data = await result.json();
    return data.allowed;
  } catch (err) {
    // If aborted, navigation was cancelled
    if (signal.aborted) {
      return false;
    }
    throw err; // Other errors
  }
};
```

### Combining Multiple Guards

```typescript
// +config.ts
import { authGuard } from './guards/auth';
import { adminGuard } from './guards/role';
import { rateLimitGuard } from './guards/rate-limit';

export const guards = [
  authGuard,      // Check authentication first
  adminGuard,     // Then check role
  rateLimitGuard  // Finally check rate limits
];
```

## Advanced Features

### AuthProvider Interface

Optional interface for implementing authentication providers:

```typescript
interface AuthProvider {
  isAuthenticated(): Promise<boolean> | boolean;
  getUserRole(): Promise<string | null> | string | null;
  getUserPermissions(): Promise<string[]> | string[];
}

// Example implementation
class MyAuthProvider implements AuthProvider {
  async isAuthenticated() {
    const token = localStorage.getItem('auth_token');
    return !!token && await this.validateToken(token);
  }

  async getUserRole() {
    const user = await this.getCurrentUser();
    return user?.role ?? null;
  }

  async getUserPermissions() {
    const user = await this.getCurrentUser();
    return user?.permissions ?? [];
  }
}
```

### Cancellation Handling

Guards are automatically cancelled when:
- A newer navigation starts (superseded)
- User navigates back/forward (popstate)
- Guard execution fails/redirects

Each guard receives a combined AbortSignal:
- Parent signal (from navigation transaction)
- Local signal (for individual guard cancellation)

```typescript
const guard: GuardFunction = async ({ signal }) => {
  // Check cancellation before expensive operations
  if (signal.aborted) return false;

  const data = await fetch('/api/check', { signal });

  // Signal.aborted may change during async operations
  if (signal.aborted) return false;

  return data.allowed;
};
```

## Error Handling

Guards can fail in two ways:

### 1. Return `false` (Silent Fail)

```typescript
const guard: GuardFunction = async ({ signal }) => {
  const allowed = await checkPermission(signal);
  return allowed; // false = silent fail, no error
};
```

Result: Navigation blocked, no error thrown

### 2. Throw Error

```typescript
const guard: GuardFunction = async ({ signal }) => {
  const result = await fetch('/api/check', { signal });

  if (!result.ok) {
    throw new Error('Permission check failed');
  }

  return true;
};
```

Result: Navigation blocked, error returned in `GuardExecutionResult`

The router wraps guard errors in `RouterError` with:
- Code: `RouterErrorCode.GUARD_EXECUTION_ERROR`
- Severity: `ErrorSeverity.CRITICAL`
- Recovery: `ErrorRecoveryStrategy.REDIRECT_FALLBACK`

## Best Practices

1. **Keep Guards Fast** - Guards block navigation, so keep them lightweight
2. **Handle Cancellation** - Always check `signal.aborted` before/after async operations
3. **Order Matters** - Put fast guards first (e.g., auth check before expensive API calls)
4. **Use Redirects for Auth** - Return redirect URLs to preserve intended destination
5. **Use `replace: true` for Redirects** - Avoid cluttering history with intermediate redirects
6. **Return `false` for Silent Denials** - Use for expected authorization failures
7. **Throw Errors for Unexpected Failures** - Use for API failures, network errors, etc.

## Performance Characteristics

- **Parallel Execution** - All guards run simultaneously
- **Early Cancellation** - Remaining guards abort on first failure
- **Zero Flash** - No DOM mutations until guards pass
- **Individual Cancellation** - Each guard has its own abort controller
- **Signal Chaining** - Combined parent + local abort signals

## Integration Points

The guards system integrates with:

- **Navigation Pipeline** - Guards execute in guard phase (before history/loaders/mount)
- **Router Core** - Router provides guard context and handles results
- **Error System** - Guard failures wrapped in RouterError with appropriate codes
- **History Management** - Guards prevent history changes on denial
- **Transaction System** - Guards participate in navigation transaction lifecycle

## Public API

### Types
- `GuardFunction` - Guard function signature
- `GuardContext` - Context passed to guards
- `GuardResult` - Guard return type (boolean | string | RedirectConfig)
- `SyncGuardResult` - Synchronous guard result
- `RedirectConfig` - Redirect configuration
- `GuardExecutionResult` - Internal result type
- `AuthProvider` - Optional auth provider interface

### Classes
- `GuardManager` - Main guard orchestration
- `GuardExecution` - Individual guard execution wrapper (internal)

### Functions
- `executeGuards(guards, context)` - Execute guards for navigation
- `cancelGuards(navId)` - Cancel guards for navigation
- `abortRemainingGuards(executions, startIndex)` - Abort guards after failure (internal)

## See Also

- [Navigation Pipeline](../../core/README.md#navigation-pipeline) - How guards fit into navigation
- [Error Handling](../errors/README.md) - How guard errors are handled
- [Loader System](../loaders/README.md) - Data loading after guards pass
- [Router Core](../../core/README.md) - Main router orchestration
