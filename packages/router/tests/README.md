# Router Package Test Strategy

**Created**: 2025-10-15
**Phase**: 1.0 - Pre-Phase Setup
**Purpose**: Define comprehensive testing strategy for router refactoring

## Overview

This document outlines the testing strategy for Phase 1 of the router refactoring. The goal is to establish a comprehensive test suite that locks the current behavior before any code restructuring begins in Phase 2.

## Testing Philosophy

### Zero Regression Principle

Every test must pass on the current (legacy) codebase. If a test fails, it means:
1. The test is wrong (fix the test)
2. The current code has a bug (document as known issue)

**Never proceed to Phase 2 until all tests pass 100%.**

### Test Priorities

Tests are prioritized by:
1. **Critical Path** - Features that break everything if they fail
2. **Integration** - End-to-end user flows
3. **UX Behavior** - User-visible features
4. **Edge Cases** - Rare but important scenarios

## Test Priority Order

### Priority 1: Critical Path (Week 1, ~20 hours)

These tests MUST be written first because they validate the core state machine:

#### 1.1 Navigation State Machine
**File**: `tests/navigation.test.ts`
**Why Critical**: All features depend on navigation working

**Tests**:
- `navigate()` updates path signal reactively
- `navigate()` with replace option updates history correctly
- Rapid navigation cancels previous transaction (abort controller)
- `back()`/`forward()` trigger popstate navigation
- Transaction IDs increment monotonically
- Query params and route params parsed correctly

**Edge Cases**:
- Navigation to same path (should be no-op or reload depending on config)
- Navigation during another navigation (abort previous)
- Navigation with invalid path (404 handling)

#### 1.2 Guard System
**File**: `tests/guards.test.ts`
**Why Critical**: Security/auth depends on guards blocking navigation before DOM mutation

**Tests**:
- Guards execute BEFORE any DOM mutation
- Guard execution order matches configuration
- Guard `allow` result permits navigation
- Guard `redirect` result changes target route
- Guard `block` result prevents navigation and restores URL
- Async guards wait for resolution
- Guard abort on superseded navigation

**Edge Cases**:
- Guard throws error (should block navigation)
- Guard returns invalid result (should block)
- Multiple guards with different results (first blocker wins)

#### 1.3 Loader System
**File**: `tests/loader.test.ts`
**Why Critical**: Data fetching is core to most applications

**Tests**:
- Loader executes after guards pass
- Loader results cached with SWR strategy
- Loader abort cancels pending fetch
- Loader error triggers error boundary
- Cache TTL respected (stale-while-revalidate)
- Multiple loaders deduplicated by URL

**Edge Cases**:
- Loader returns `undefined` vs `LOADER_FAILED`
- Loader throws error
- Loader takes >5 seconds (timeout?)
- Cache invalidation

### Priority 2: Integration (Week 2, ~15 hours)

These tests validate complete user flows:

#### 2.1 Full Navigation Flow
**File**: `tests/integration/routing.test.ts`
**Why Important**: Proves all systems work together

**Tests**:
- Link click → guard → loader → mount → scroll (complete flow)
- Popstate navigation respects `popstateLoading: "none"`
- Nested routes mount in correct order
- Route params flow to all nested segments
- Hash anchors scroll after DOM renders

#### 2.2 Outlet Management
**File**: `tests/outlet.test.ts`
**Why Important**: Component mounting is how routes render

**Tests**:
- Outlet registers and mounts components
- Nested outlets maintain parent-child relationships
- Outlet cleanup called on unmount
- Outlet snapshot recovery if DOM cleared

#### 2.3 Error Boundary Resolution
**File**: `tests/errors.test.ts`
**Why Important**: Error handling must be deterministic

**Tests**:
- Error resolution order: route → outlet host → global
- Loader errors caught by nearest boundary
- Guard errors handled correctly
- Mount errors trigger error boundaries

### Priority 3: UX Behavior (Week 2, ~10 hours)

These tests validate user experience features:

#### 3.1 Scroll Management
**File**: `tests/scroll.test.ts`

**Tests**:
- Scroll position saved per history entry
- Hash anchors take precedence over saved position
- Scroll restoration waits for DOM ready
- Manual scroll control via config

#### 3.2 Focus Management
**File**: `tests/focus.test.ts`

**Tests**:
- Focus moves to `[role="main"]` or `h1` after navigation
- No focus steal if user on interactive element
- Focus uses `preventScroll: true`
- `a11y: false` disables auto-focus

#### 3.3 View Transitions
**File**: `tests/view-transitions.test.ts`

**Tests**:
- Transitions execute when enabled
- Graceful fallback when unsupported
- Skip transitions for HMR
- Loading UI not made transition target

#### 3.4 Prefetch
**File**: `tests/prefetch.test.ts`

**Tests**:
- Prefetch on hover initiates loader
- Prefetch on viewport (intersection observer)
- Abort on navigate
- Deduplication by URL

#### 3.5 HMR
**File**: `tests/hmr.test.ts`

**Tests**:
- Route module swap preserves router state
- Scroll position preserved across HMR
- Outlets remount with updated components

## Test Helpers

### Core Helpers (`tests/helpers/setup.ts`)

```typescript
/**
 * Create a test router instance with automatic cleanup
 */
export function createTestRouter(
  routes: RouteNode[],
  config?: RouterConfig
): TestRouterContext {
  const container = document.createElement('div');
  container.id = 'test-root';
  document.body.appendChild(container);

  const router = createRouter(routes, config);
  router.mount(container);

  return {
    router,
    container,
    cleanup: () => {
      router.destroy?.();
      container.remove();
    }
  };
}

/**
 * Wait for a condition to be true with timeout
 */
export async function waitFor(
  assertion: () => void | Promise<void>,
  timeout = 1000
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      await assertion();
      return;
    } catch (e) {
      await new Promise(r => setTimeout(r, 16)); // ~60fps
    }
  }
  throw new Error(`waitFor timeout after ${timeout}ms`);
}

/**
 * Wait for router navigation to complete
 */
export async function waitForNavigation(
  router: Router,
  timeout = 1000
): Promise<void> {
  await waitFor(() => {
    if (router.state().isNavigating) {
      throw new Error('Still navigating');
    }
  }, timeout);
}
```

### Fixtures (`tests/helpers/fixtures.ts`)

```typescript
/**
 * Simple route configuration for basic tests
 */
export const simpleRoutes: RouteNode[] = [
  {
    id: 'home',
    pattern: '/',
    path: '/pages/index',
    segments: [],
    params: [],
    imports: {
      page: async () => ({ default: () => '<div>Home</div>' }),
    },
    children: [],
    metadata: { isStatic: true, isDynamic: false, isCatchAll: false, isGroup: false },
  },
  {
    id: 'about',
    pattern: '/about',
    path: '/pages/about',
    segments: ['about'],
    params: [],
    imports: {
      page: async () => ({ default: () => '<div>About</div>' }),
    },
    children: [],
    metadata: { isStatic: true, isDynamic: false, isCatchAll: false, isGroup: false },
  },
];

/**
 * Nested route configuration for testing layouts
 */
export const nestedRoutes: RouteNode[] = [
  {
    id: 'products',
    pattern: '/products',
    path: '/pages/products',
    segments: ['products'],
    params: [],
    imports: {
      layout: async () => ({ default: () => '<div class="products-layout"><outlet></outlet></div>' }),
    },
    children: [
      {
        id: 'products-detail',
        pattern: '/products/[id]',
        path: '/pages/products/[id]',
        segments: ['products', '[id]'],
        params: ['id'],
        imports: {
          page: async () => ({ default: () => '<div class="product-detail">Product</div>' }),
        },
        children: [],
        metadata: { isStatic: false, isDynamic: true, isCatchAll: false, isGroup: false },
      },
    ],
    metadata: { isStatic: true, isDynamic: false, isCatchAll: false, isGroup: false, hasLayout: true },
  },
];

/**
 * Routes with guards for testing navigation protection
 */
export const guardedRoutes: RouteNode[] = [
  {
    id: 'public',
    pattern: '/public',
    path: '/pages/public',
    segments: ['public'],
    params: [],
    imports: {
      page: async () => ({ default: () => '<div>Public</div>' }),
    },
    children: [],
    metadata: { isStatic: true, isDynamic: false, isCatchAll: false, isGroup: false },
  },
  {
    id: 'protected',
    pattern: '/protected',
    path: '/pages/protected',
    segments: ['protected'],
    params: [],
    imports: {
      page: async () => ({ default: () => '<div>Protected</div>' }),
      config: async () => ({
        guards: [
          async () => ({ redirect: '/login', replace: true })
        ]
      }),
    },
    children: [],
    metadata: { isStatic: true, isDynamic: false, isCatchAll: false, isGroup: false },
  },
];
```

## Coverage Targets

### Minimum Required Coverage

- **Critical Path Tests**: 100% of public API
- **Integration Tests**: 90% of user flows
- **UX Behavior Tests**: 85% of features
- **Edge Cases**: 70% of known edge cases

### Line Coverage Targets

- **Overall**: >90%
- **router.ts**: >85% (large file, some paths are HMR-only)
- **guards.ts**: >95% (critical for security)
- **loader.ts**: >95% (critical for data)
- **matcher.ts**: 100% (pure functions, easy to test)

## Test Execution

### Running Tests

```bash
# Run all tests
pnpm test

# Run tests in watch mode
pnpm test:watch

# Run specific test file
pnpm vitest run tests/navigation.test.ts

# Run with coverage
pnpm test --coverage
```

### CI Integration

Tests must pass in CI before merging any PR:

```yaml
# .github/workflows/test.yml
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: pnpm/action-setup@v2
      - run: pnpm install
      - run: pnpm test
      - run: pnpm test --coverage
```

## Known Issues / Limitations

### Test Environment

- **jsdom** - Not a real browser, some DOM APIs may behave differently
- **Timing** - Tests may be flaky if they depend on precise timing
- **Async** - Must use `waitFor()` helper for all async operations

### Workarounds

If a test fails due to jsdom limitations:
1. Document the limitation
2. Add a comment explaining why it's acceptable
3. Consider adding a manual test in the demo app

## Success Criteria

Phase 1 is complete when:

✅ All critical path tests pass (100%)
✅ All integration tests pass (100%)
✅ All UX behavior tests pass (100%)
✅ Test helpers are documented and reusable
✅ Coverage report shows >90% for critical paths
✅ No flaky tests (all deterministic)
✅ Tests run in <10 seconds total

## Phase 2+ Testing Strategy

After refactoring begins:

1. **Run full test suite after every code move**
2. **Never commit if tests fail**
3. **Add new tests for any new behavior discovered**
4. **Update tests if public API intentionally changes (rare)**
5. **Keep test suite fast** (<10 seconds) for rapid feedback

## Resources

- **Vitest Docs**: https://vitest.dev
- **jsdom Docs**: https://github.com/jsdom/jsdom
- **Testing Library**: Consider adding @testing-library/dom for better assertions
- **MSW**: Consider Mock Service Worker for loader testing

---

## Next Steps

1. ✅ Review this strategy with team
2. 🔄 Set up Vitest configuration
3. 🔄 Create test helpers (setup.ts, fixtures.ts)
4. 🔄 Start with Priority 1: Critical Path Tests
5. 🔄 Move to Priority 2: Integration Tests
6. 🔄 Complete Priority 3: UX Behavior Tests
7. 🔄 Build demo app for smoke tests
8. 🔄 Verify 100% test pass rate
9. ✅ Proceed to Phase 2 refactoring
