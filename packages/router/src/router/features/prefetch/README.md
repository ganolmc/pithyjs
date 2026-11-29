# Prefetch System

The prefetch system provides **intelligent resource prefetching** with multiple strategies (hover, visible, intent) to improve perceived performance by loading routes and data before users navigate.

## Overview

The prefetch system is implemented in [index.ts](index.ts) with the `PrefetchManager` class and supporting utilities.

## Architecture

### Prefetch Strategies

The system supports four prefetch strategies:

| Strategy | Trigger | Use Case | Performance Impact |
|----------|---------|----------|-------------------|
| **`none`** | Never | Disable prefetching | None (default fallback) |
| **`hover`** | Mouse hover (with delay) | Primary navigation links | Low (user-initiated) |
| **`visible`** | Link enters viewport | Below-the-fold links | Medium (automatic) |
| **`intent`** | Pointer moving toward link | Predicted navigation | Low (velocity-gated) |

### Prefetch Priority

Resources are prefetched in order of importance:

1. **Module Code** - Component JavaScript (dynamic imports)
2. **Loader Data** - Route loader execution (API calls)

This ensures code is available before data, minimizing wait time during navigation.

### Intelligent Heuristics

**Hover Strategy:**
- Delay: 200ms (configurable)
- Prevents accidental triggers
- Cancels on mouse leave

**Visible Strategy:**
- Uses IntersectionObserver
- Root margin: 200px (prefetch before fully visible)
- Cancels when leaving viewport

**Intent Strategy:**
- Tracks pointer velocity and direction
- Proximity threshold: 200px from link center
- Velocity threshold: 100px/s (configurable)
- Direction samples: 3 (configurable)
- Only triggers when moving toward link

## Key Components

### PrefetchManager

Main orchestrator for prefetch operations:

```typescript
class PrefetchManager {
  constructor(config?: PrefetchConfig)

  registerLink(element: HTMLElement, strategy: PrefetchStrategy): void
  unregisterLink(element: HTMLElement): void
  prefetchRoute(href: string, strategy: PrefetchStrategy): Promise<void>
  cancelPrefetch(href: string): void
  dispose(): void
}
```

**State Management:**
- `activeRequests` - Map of href → AbortController (active prefetches)
- `hoverTimers` - Map of element → timeout (hover delay timers)
- `intentTracking` - Map of element → PointerTracker (intent tracking)
- `intersectionObserver` - Global IntersectionObserver (visible strategy)

### PointerTracker

Tracks pointer movement for intent detection:

```typescript
class PointerTracker {
  constructor(velocityThreshold: number, sampleCount: number)

  update(x: number, y: number, targetX: number, targetY: number): boolean
}
```

**Algorithm:**
1. Record pointer positions with timestamps
2. Keep last N samples (sliding window)
3. Calculate velocity: `distance / time`
4. Check if velocity exceeds threshold
5. Calculate dot product of movement vector and target vector
6. Return true if moving toward target

### Configuration

```typescript
interface PrefetchConfig {
  hoverDelay?: number;              // Hover delay in ms (default: 200)
  visibleMargin?: string;           // Intersection observer margin (default: "200px")
  cacheTTL?: number;                // Cache TTL for prefetched resources (default: 300000 = 5min)
  intentVelocityThreshold?: number; // Velocity threshold px/s (default: 100)
  intentDirectionSamples?: number;  // Direction samples count (default: 3)
}
```

## Usage Examples

### Register Link for Hover Prefetch

```typescript
import { getPrefetchManager } from '@pithyjs/router';

const prefetchManager = getPrefetchManager();
const linkElement = document.querySelector('a[href="/products"]');

// Register for hover prefetching
prefetchManager.registerLink(linkElement, 'hover');
```

### Register Link for Visible Prefetch

```typescript
const linkElement = document.querySelector('a[href="/about"]');

// Register for visibility-based prefetching
prefetchManager.registerLink(linkElement, 'visible');

// Link will be prefetched when it enters viewport
```

### Register Link for Intent Prefetch

```typescript
const linkElement = document.querySelector('a[href="/dashboard"]');

// Register for intent-based prefetching
prefetchManager.registerLink(linkElement, 'intent');

// Link will be prefetched when pointer moves toward it with sufficient velocity
```

### Manual Prefetch

```typescript
// Manually trigger prefetch for a route
await prefetchManager.prefetchRoute('/products', 'hover');
```

### Cancel Prefetch

```typescript
// Cancel in-progress prefetch
prefetchManager.cancelPrefetch('/products');
```

### Unregister Link

```typescript
// Clean up when link is removed from DOM
prefetchManager.unregisterLink(linkElement);
```

### Custom Configuration

```typescript
import { PrefetchManager } from '@pithyjs/router';

const customManager = new PrefetchManager({
  hoverDelay: 300,              // 300ms hover delay
  visibleMargin: '100px',       // Smaller viewport margin
  cacheTTL: 600000,             // 10 minute cache
  intentVelocityThreshold: 150, // Higher velocity required
  intentDirectionSamples: 5     // More samples for accuracy
});
```

## Prefetch Flow

### Hover Strategy Flow

```
User Hovers Link
       ↓
Start Timer (hoverDelay)
       ↓
   Still Hovering?
       ↓ Yes
Prefetch Route
  1. Prefetch Module Code
  2. Prefetch Loader Data
       ↓
   Mouse Leaves?
       ↓ Yes
Cancel Timer + Prefetch
```

### Visible Strategy Flow

```
Link Element Created
       ↓
Register with IntersectionObserver
       ↓
Link Enters Viewport (with margin)
       ↓
Prefetch Route
  1. Prefetch Module Code
  2. Prefetch Loader Data
       ↓
Link Leaves Viewport
       ↓
Cancel Prefetch
```

### Intent Strategy Flow

```
Mouse Moves Near Link (<200px)
       ↓
Track Pointer Position
  - Record x, y, timestamp
  - Keep last N samples
       ↓
Calculate Velocity & Direction
  - velocity = distance / time
  - direction = dot product with target vector
       ↓
   High Velocity + Moving Toward?
       ↓ Yes
Prefetch Route
  1. Prefetch Module Code
  2. Prefetch Loader Data
       ↓
Remove Listener (one-time trigger)
```

## Integration with Router

The prefetch manager delegates actual prefetching to the router:

```typescript
// Router must implement these methods:
interface RouterPrefetchAPI {
  prefetchRoute(href: string, signal: AbortSignal): Promise<void>;
  prefetchLoader(href: string, signal: AbortSignal): Promise<void>;
}

// Accessed via global:
const router = (globalThis as any).router;
await router.prefetchRoute(href, signal);
await router.prefetchLoader(href, signal);
```

**Router Responsibilities:**
- Match route pattern
- Load component modules (dynamic imports)
- Execute loaders with cache
- Handle errors gracefully

## Performance Characteristics

- **Hover Delay** - Prevents accidental triggers, reduces unnecessary prefetches
- **Cancellation** - AbortSignal stops in-flight requests
- **Cache Integration** - Prefetched data stored in loader cache (SWR)
- **Priority** - Code before data (faster navigation)
- **Intersection Observer** - Native browser API, highly optimized
- **Intent Detection** - Minimal overhead, only when pointer near link

## Best Practices

1. **Use Hover for Primary Navigation** - Main menu, key CTAs
2. **Use Visible for Secondary Links** - Footer, sidebar, below-fold
3. **Use Intent for Predicted Links** - High-traffic routes
4. **Tune Hover Delay** - Lower for fast users, higher for exploratory browsing
5. **Monitor Cache Size** - Adjust `cacheTTL` based on data volatility
6. **Test on Slow Connections** - Ensure prefetch doesn't block main navigation
7. **Cleanup on Unmount** - Always `unregisterLink()` when removing elements

## Accessibility Considerations

- **No Impact on Keyboard Navigation** - Prefetch doesn't interfere with keyboard focus
- **Screen Reader Safe** - Prefetch is transparent to assistive technology
- **No Visual Feedback** - Prefetch happens silently in background

## Browser Support

- **IntersectionObserver** - Chrome 51+, Firefox 55+, Safari 12.1+, Edge 15+
- **AbortController** - Chrome 66+, Firefox 57+, Safari 12.1+, Edge 16+
- **Dynamic Imports** - Chrome 63+, Firefox 67+, Safari 11.1+, Edge 79+

Graceful degradation: If IntersectionObserver unsupported, visible strategy is no-op.

## Integration Points

The prefetch system integrates with:

- **Router Core** - Router provides `prefetchRoute()` and `prefetchLoader()` methods
- **Loader System** - Prefetched data stored in resource cache
- **Link Directives** - `routerLink` directive auto-registers prefetch
- **Navigation Pipeline** - Prefetched resources used during navigation

## Public API

### Types
- `PrefetchStrategy` - 'none' | 'hover' | 'visible' | 'intent'
- `PrefetchConfig` - Configuration options
- `ViewTransitionType` - Transition type for navigation
- `ViewTransitionOptions` - Per-navigation transition options

### Classes
- `PrefetchManager` - Main prefetch orchestration
- `PointerTracker` - Intent detection (internal)

### Functions
- `getPrefetchManager()` - Get global prefetch manager instance

### Constants
- `globalPrefetchManager` - Global singleton instance

## See Also

- [Loader System](../loaders/README.md) - How prefetched data is cached
- [Router Core](../../core/README.md) - Route matching and navigation
- [Link Directives](../../integration/README.md#directives) - Auto-prefetch integration
