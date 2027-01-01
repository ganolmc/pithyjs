# UX Enhancement Features

The UX system provides **enhanced navigation experience** through scroll restoration, focus management, accessibility announcements, and view transitions. These features work together to create smooth, accessible navigation.

## Overview

The UX system consists of five key modules:

1. **[scroll.ts](scroll.ts)** - Scroll position restoration
2. **[focus.ts](focus.ts)** - Focus management for accessibility
3. **[live-region.ts](live-region.ts)** - Screen reader announcements
4. **[transitions.ts](transitions.ts)** - View Transitions API integration
5. **[scroll-focus.ts](scroll-focus.ts)** - Combined manager (convenience wrapper)

## Architecture

### Feature Integration

```
Navigation Event
       ↓
┌──────────────────────┐
│ View Transition      │ ← Wraps entire navigation
│  (optional)          │
└──────────────────────┘
       ↓
┌──────────────────────┐
│ Scroll Management    │ ← Restore/save scroll position
└──────────────────────┘
       ↓
┌──────────────────────┐
│ Focus Management     │ ← Move focus to main content
└──────────────────────┘
       ↓
┌──────────────────────┐
│ Live Region          │ ← Announce to screen readers
└──────────────────────┘
```

## Key Components

### ScrollManager (scroll.ts)

Manages scroll position restoration and hash anchor scrolling:

```typescript
class ScrollManager {
  constructor(config?: ScrollConfig)

  scrollToTop(options?: { behavior?: ScrollBehavior }): void
  scrollToAnchor(hash: string, options?: {
    delay?: number;
    retries?: number;
    behavior?: ScrollBehavior;
    onTarget?: (target: Element) => void;
    isCurrent?: () => boolean;
    onScroll?: (target: Element) => void;
  }): Promise<void>
  restoreFromHistory(options?: {
    behavior?: ScrollBehavior;
    navId?: number;
  }): void
  updateConfig(config: Partial<ScrollConfig>): void
}
```

**Features:**
- **Automatic Saving** - Scroll position saved to `history.state`
- **Popstate Restoration** - Scroll restored during back/forward navigation
- **Hash Anchor Support** - Smooth scroll to `#id` anchors with retry logic; an instant jump under `prefers-reduced-motion: reduce`, even with a CSS `scroll-behavior: smooth`
- **Smooth Scrolling** - Configurable scroll behavior
- **Manual Control** - Per-navigation scroll override

**Configuration:**
```typescript
interface ScrollConfig {
  enableAutoScroll?: boolean;    // Auto-scroll on navigation (default: true)
  scrollBehavior?: ScrollBehavior; // 'auto' | 'smooth' (default: 'smooth')
  anchorScrollDelay?: number;    // Delay before anchor scroll (default: 100ms)
  anchorScrollRetries?: number;  // Retries for missing anchors (default: 3)
}
```

### FocusManager (focus.ts)

Manages keyboard focus for accessibility:

```typescript
class FocusManager {
  constructor(config?: FocusConfig)

  manageFocus(options?: { preventScroll?: boolean }): void
  updateConfig(config: Partial<FocusConfig>): void
}
```

**Focus Target Priority:**
1. Element with `[data-focus-target]` attribute
2. First `<h1>` element
3. First heading (`<h1>` through `<h6>`)
4. Main content container with `[role="main"]`
5. Document body (fallback)

**Features:**
- **Intelligent Targeting** - Finds most semantically appropriate focus target
- **Fragment Targets** - A push or replace to `/path#id` focuses `#id` instead, and takes focus from the link or button that navigated, but not from a field or a control the user moved to meanwhile
- **Opt-Out** - `createRouter(routes, { a11y: false })` stops all focus moves and announcements; the scroll still runs
- **Temporary `tabindex`** - The `tabindex="-1"` added to a focused element is removed when it loses focus
- **Accessibility** - Ensures keyboard users can navigate
- **Configurable** - Custom focus target selectors
- **Prevent Scroll** - Option to focus without scrolling

**Configuration:**
```typescript
interface FocusConfig {
  enableAutoFocus?: boolean;     // Auto-focus after navigation (default: true)
  focusTarget?: string;          // CSS selector for focus target
  preventScroll?: boolean;       // Prevent scroll on focus (default: false)
}
```

### LiveRegionManager (live-region.ts)

Announces navigation events to screen readers:

```typescript
class LiveRegionManager {
  constructor(config?: LiveRegionConfig)

  announceRouteChange(): void
  announceLoading(message?: string): void
  announceError(message: string): void
  announceGuardDenied(message?: string): void
  updateConfig(config: Partial<LiveRegionConfig>): void
}
```

**Announcement Types:**
- **Route Change** - "Navigated to [page title]"
- **Loading** - "Loading..." (configurable)
- **Error** - Error message
- **Guard Denied** - "Access denied" (configurable)

**Features:**
- **ARIA Live Regions** - Uses `aria-live="polite"` for announcements
- **Polite Interruption** - Doesn't interrupt current screen reader speech
- **Customizable Messages** - Configure announcement templates
- **Auto-Cleanup** - Clears announcements after delay

**Configuration:**
```typescript
interface LiveRegionConfig {
  enableAnnouncements?: boolean;  // Enable screen reader announcements (default: true)
  loadingMessage?: string;        // Loading message template
  guardDeniedMessage?: string;    // Guard denial message template
}
```

### ViewTransitionManager (transitions.ts)

Integrates View Transitions API for smooth animations:

```typescript
class ViewTransitionManager {
  constructor(config?: ViewTransitionConfig)

  executeTransition<T>(
    updateCallback: () => Promise<T> | T,
    options?: ViewTransitionOptions
  ): Promise<T>
  isAvailable(): boolean
  updateConfig(config: Partial<ViewTransitionConfig>): void
}
```

**Transition Presets:**
- **`fade`** - Crossfade between pages (default)
- **`slide`** - Slide animation
- **`none`** - No transition
- **`custom`** - Custom transition with `data-transition-name`

**Features:**
- **Graceful Fallback** - Works without View Transitions API support
- **Preset Animations** - Built-in slide and fade transitions
- **Custom Animations** - Element-specific transitions via `data-transition-name`
- **Configurable Duration** - Adjust animation speed
- **Per-Navigation Override** - Skip transitions for specific navigations

**Configuration:**
```typescript
interface ViewTransitionConfig {
  enabled?: boolean;                 // Enable transitions (default: true)
  defaultTransition?: 'slide' | 'fade' | 'none'; // Default preset
  duration?: number;                 // Duration in ms (default: 400)
  easing?: string;                   // Easing function (default: 'ease-in-out')
}
```

**Browser Support:**
- Chrome 111+
- Edge 111+
- Not yet supported in Firefox/Safari (graceful fallback)

### ScrollFocusManager (scroll-focus.ts)

Combined manager providing unified API:

```typescript
class ScrollFocusManager {
  constructor(config?: ScrollFocusConfig)

  scrollToTop(options?: { behavior?: ScrollBehavior }): void
  scrollToAnchor(hash: string, options?: {...}): Promise<void>
  manageFocus(options?: { preventScroll?: boolean }): void
  restoreFromHistory(options?: {...}): void
  announceLoading(message?: string): void
  announceError(message: string): void
  announceGuardDenied(message?: string): void
  updateConfig(config: Partial<ScrollFocusConfig>): void
}
```

**Convenience wrapper combining:**
- ScrollManager
- FocusManager
- LiveRegionManager

## Usage Examples

### Basic Scroll Management

```typescript
import { scrollFocusManager } from '@pithyjs/router';

// Scroll to top
scrollFocusManager.scrollToTop({ behavior: 'smooth' });

// Scroll to anchor
await scrollFocusManager.scrollToAnchor('#section-2', {
  delay: 100,
  retries: 3,
  behavior: 'smooth'
});

// Restore from history (back/forward)
scrollFocusManager.restoreFromHistory({ behavior: 'smooth' });
```

### Focus Management

```typescript
import { scrollFocusManager } from '@pithyjs/router';

// Manage focus after navigation
scrollFocusManager.manageFocus({ preventScroll: false });

// Focus without scrolling
scrollFocusManager.manageFocus({ preventScroll: true });
```

### Accessibility Announcements

```typescript
import { scrollFocusManager } from '@pithyjs/router';

// Announce route change (automatic)
scrollFocusManager.manageFocus(); // Also triggers announcement

// Announce loading state
scrollFocusManager.announceLoading('Loading product details...');

// Announce error
scrollFocusManager.announceError('Failed to load page');

// Announce guard denial
scrollFocusManager.announceGuardDenied('You do not have permission');
```

### View Transitions

```typescript
import { ViewTransitionManager } from '@pithyjs/router';

const transitionManager = new ViewTransitionManager({
  enabled: true,
  defaultTransition: 'fade',
  duration: 300,
  easing: 'ease-in-out'
});

// Execute transition
await transitionManager.executeTransition(async () => {
  // DOM update happens here
  await updateDOM();
}, {
  type: 'fade',
  skipTransition: false
});

// Check availability
if (transitionManager.isAvailable()) {
  // View Transitions API supported and enabled
}
```

### Custom Transition Names

```html
<!-- Mark elements for custom transitions -->
<div data-transition-name="hero-image">
  <img src="/hero.jpg" alt="Hero">
</div>
```

```typescript
await transitionManager.executeTransition(updateDOM, {
  type: 'custom',
  name: 'hero-image'
});
```

### Custom Configuration

```typescript
import { ScrollFocusManager } from '@pithyjs/router';

const customManager = new ScrollFocusManager({
  scroll: {
    enableAutoScroll: true,
    scrollBehavior: 'smooth',
    anchorScrollDelay: 150,
    anchorScrollRetries: 5
  },
  focus: {
    enableAutoFocus: true,
    focusTarget: '[data-main-content]',
    preventScroll: false
  },
  liveRegion: {
    enableAnnouncements: true,
    loadingMessage: 'Please wait, loading...',
    guardDeniedMessage: 'Access denied. Please log in.'
  }
});
```

### Individual Module Usage

```typescript
// Import specific modules
import { ScrollManager } from '@pithyjs/router/features/ux/scroll';
import { FocusManager } from '@pithyjs/router/features/ux/focus';
import { LiveRegionManager } from '@pithyjs/router/features/ux/live-region';

const scrollMgr = new ScrollManager({ scrollBehavior: 'smooth' });
const focusMgr = new FocusManager({ enableAutoFocus: true });
const liveMgr = new LiveRegionManager({ enableAnnouncements: true });
```

## Navigation Flow with UX Features

```
User Clicks Link
       ↓
Guards Execute
       ↓
Loaders Execute
       ↓
┌─────────────────────────┐
│ executeTransition()     │ ← Wrap entire DOM update
│   ↓                     │
│ Components Mount        │
│   ↓                     │
│ scrollToTop()           │ ← Or restore from history
│   ↓                     │
│ manageFocus()           │ ← Move focus to content
│   ↓                     │
│ announceRouteChange()   │ ← Screen reader notification
└─────────────────────────┘
       ↓
Navigation Complete
```

## Performance Characteristics

- **Scroll Restoration** - Instant (read from `history.state`)
- **Anchor Scrolling** - Retry logic handles CSS loading delays
- **Focus Management** - Minimal overhead, single DOM query
- **Live Regions** - No performance impact (ARIA attributes)
- **View Transitions** - Native browser API, GPU-accelerated

## Best Practices

1. **Enable Auto-Scroll for Most Cases** - Provides expected behavior
2. **Use Smooth Scroll** - Better UX than instant jumps
3. **Always Manage Focus** - Critical for keyboard navigation and accessibility
4. **Enable Announcements** - Essential for screen reader users
5. **Use Transitions Sparingly** - Reserve for key transitions, skip for rapid navigation
6. **Test with Keyboard** - Ensure focus management works correctly
7. **Test with Screen Reader** - Verify announcements are clear and timely
8. **Provide Skip Links** - Allow bypassing repeated content

## Accessibility Features

### WCAG 2.1 Compliance

- **Focus Management** - Meets 2.4.3 Focus Order
- **Live Regions** - Meets 4.1.3 Status Messages
- **Skip Links** - Meets 2.4.1 Bypass Blocks
- **Keyboard Navigation** - Meets 2.1.1 Keyboard

### Screen Reader Support

- **NVDA** - Tested and working
- **JAWS** - Tested and working
- **VoiceOver** - Tested and working
- **TalkBack** - Mobile support

## Integration Points

The UX system integrates with:

- **Router Core** - Router triggers scroll/focus/announcements during navigation
- **Navigation Pipeline** - UX updates occur in mount phase (after DOM update)
- **Outlet Manager** - Components mounted before scroll/focus
- **Error System** - Errors announced via live regions
- **Guard System** - Guard denials announced

## Public API

### Classes
- `ScrollManager` - Scroll position management
- `FocusManager` - Keyboard focus management
- `LiveRegionManager` - Screen reader announcements
- `ViewTransitionManager` - View Transitions API integration
- `ScrollFocusManager` - Combined convenience wrapper

### Types
- `ScrollConfig` - Scroll configuration options
- `FocusConfig` - Focus configuration options
- `LiveRegionConfig` - Live region configuration options
- `ViewTransitionConfig` - Transition configuration options
- `ViewTransitionOptions` - Per-navigation transition options
- `ViewTransitionPreset` - 'slide' | 'fade' | 'none'
- `ViewTransitionType` - Presets + 'custom'

### Global Instances
- `scrollFocusManager` - Global ScrollFocusManager singleton

## See Also

- [Router Core](../../core/README.md) - Main navigation orchestration
- [Navigation Pipeline](../../core/README.md#navigation-pipeline) - When UX features execute
- [Outlet System](../outlet/README.md) - Component mounting before UX updates
- [WCAG 2.1 Guidelines](https://www.w3.org/WAI/WCAG21/quickref/) - Accessibility standards
