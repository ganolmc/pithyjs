# A11y Module

Accessibility and interaction token system providing consistent control sizes, focus indicators, interaction states, and OS preference detection.

## Features

- **Control Sizing** - Consistent 44px touch targets (WCAG 2.5.5), size variants (sm/md/lg)
- **Focus Ring System** - Box-shadow based focus indicators with zero layout shift
- **State Opacities** - Semantic opacity tokens for hover, pressed, selected, disabled states
- **OS Preference Detection** - Auto-detect reduced motion, high contrast, forced colors
- **3 Presets** - default, strict (WCAG AAA), compact
- **Timing Tokens** - Toast durations, tooltip delays, debounce values
- **CSS Variables** - All tokens exposed as custom properties
- **SCSS Mixins** - Reusable patterns for focus, sizing, states
- **SSR Support** - Works in server-side rendering environments
- **Runtime Updates** - Change presets and settings on the fly

## Quick Start

### JavaScript/TypeScript

```typescript
import { initA11y, getA11yManager } from '@pithyjs/design-system/a11y';

// Initialize with default preset
initA11y();

// Or with options
initA11y({
  preset: 'strict',      // 'default' | 'strict' | 'compact'
  controlSize: 'lg',     // 'sm' | 'md' | 'lg'
  focusMode: 'always',   // 'auto' | 'always'
  highContrast: false,
});

// Get manager for runtime control
const manager = getA11yManager();

// Change settings at runtime
manager?.setPreset('compact');
manager?.setControlSize('sm');
manager?.setFocusMode('always');

// Check OS preferences
if (manager?.prefersReducedMotion()) {
  // Disable animations
}
```

### CSS-Only

```scss
@use '@pithyjs/design-system/a11y/styles';

.my-button {
  min-width: var(--control-min-width);
  min-height: var(--control-min-height);
  padding: var(--control-padding-y) var(--control-padding-x);
  gap: var(--control-gap);
}

.my-button:focus-visible {
  outline: none;
  box-shadow:
    0 0 0 var(--focus-ring-offset) var(--color-surface),
    0 0 0 calc(var(--focus-ring-offset) + var(--focus-ring-width)) var(--ring-color-primary);
}

.my-button:hover {
  background-color: color-mix(in oklch, currentColor calc(var(--state-hover-opacity) * 100%), transparent);
}

.my-button:disabled {
  opacity: var(--state-disabled-opacity);
}
```

### With SCSS Mixins

```scss
@use '@pithyjs/design-system/a11y/styles/mixins' as a11y;

.my-button {
  @include a11y.control-size(md);
  @include a11y.focus-ring-visible;
  @include a11y.interactive-states(var(--color-primary));
}

.skip-link {
  @include a11y.skip-link;
}

.sr-only {
  @include a11y.visually-hidden;
}
```

## Presets

| Preset | Control Size | Focus Mode | Use Case |
|--------|--------------|------------|----------|
| `default` | md | auto | General purpose, most applications |
| `strict` | lg | always | WCAG AAA compliance, accessibility-focused |
| `compact` | sm | auto | Dense UIs, data tables (use with caution) |

## CSS Variables

### Control Tokens

| Variable | Default | Description |
|----------|---------|-------------|
| `--control-min-width` | 2.75rem | Minimum width (44px touch target) |
| `--control-min-height` | 2.75rem | Minimum height (44px touch target) |
| `--control-min-touch` | 2.75rem | Minimum touch target size |
| `--control-padding-x` | (dynamic) | Horizontal padding (follows preset) |
| `--control-padding-y` | (dynamic) | Vertical padding (follows preset) |
| `--control-gap` | (dynamic) | Gap between items (follows preset) |
| `--control-padding-x-sm` | 0.75rem | Small horizontal padding |
| `--control-padding-x-md` | 1rem | Medium horizontal padding |
| `--control-padding-x-lg` | 1.25rem | Large horizontal padding |

### State Tokens

| Variable | Value | Description |
|----------|-------|-------------|
| `--state-hover-opacity` | 0.08 | Hover state overlay opacity |
| `--state-pressed-opacity` | 0.12 | Pressed/active state opacity |
| `--state-selected-opacity` | 0.16 | Selected state opacity |
| `--state-dragged-opacity` | 0.16 | Dragged state opacity |
| `--state-disabled-opacity` | 0.38 | Disabled element opacity |
| `--state-disabled-surface-opacity` | 0.12 | Disabled surface opacity |

### Focus Tokens

| Variable | Value | Description |
|----------|-------|-------------|
| `--focus-ring-width` | 2px | Focus ring thickness |
| `--focus-ring-offset` | 2px | Gap between element and ring |
| `--focus-ring-style` | solid | Focus ring style |

### Timing Tokens

| Variable | Value | Description |
|----------|-------|-------------|
| `--a11y-timing-toast-duration` | 5000ms | Default toast duration |
| `--a11y-timing-toast-duration-long` | 8000ms | Long toast duration |
| `--a11y-timing-tooltip-delay` | 300ms | Tooltip show delay |
| `--a11y-timing-debounce` | 150ms | Default debounce time |

### A11y Hook Flags

| Variable | Values | Description |
|----------|--------|-------------|
| `--a11y-high-contrast-mode` | 0/1 | High contrast mode enabled |
| `--a11y-focus-visible-always` | 0/1 | Always show focus rings |
| `--a11y-reduced-motion` | 0/1 | User prefers reduced motion |
| `--a11y-increased-contrast` | 0/1 | User prefers more contrast |
| `--a11y-forced-colors` | 0/1 | Forced colors mode active |

## SCSS Mixins Reference

### Focus Mixins

```scss
// Box-shadow focus ring
@include focus-ring($color, $width, $offset);

// Focus ring only on :focus-visible
@include focus-ring-visible($color, $width, $offset);

// Inset focus ring
@include focus-ring-inset($color, $width);

// Outline focus ring (no layout shift; use where the element sets its own box-shadow)
@include focus-outline($color, $width, $offset);
```

### Control Size Mixins

```scss
// Fixed size variant
@include control-size(sm);  // or md, lg

// Dynamic size (follows CSS variables)
@include control-size-dynamic;

// Minimum touch target
@include touch-target;

// Touch target via pseudo-element
@include touch-target-pseudo;
```

### State Mixins

```scss
// State background overlay
@include state-background(hover, $color);

// Hover state
@include state-hover($color);

// Pressed/active state
@include state-pressed($color);

// Selected state
@include state-selected($color);

// Disabled state
@include state-disabled;

// All interactive states
@include interactive-states($color);
```

### Accessibility Mixins

```scss
// Visually hidden (screen reader only)
@include visually-hidden;

// Undo visually-hidden
@include visually-hidden-undo;

// Skip link pattern
@include skip-link;
```

### Motion Mixins

```scss
// Only when motion is allowed
@include motion-safe {
  transition: transform 200ms;
}

// Only when reduced motion preferred
@include motion-reduced {
  transition: none;
}

// Safe transition wrapper
@include safe-transition(background-color, 150ms, ease);
```

### High Contrast Mixins

```scss
// High contrast mode styles
@include high-contrast {
  border-width: 2px;
}

// Forced colors mode styles
@include forced-colors {
  border: 1px solid ButtonText;
}

// Prevent forced color adjustment
@include forced-colors-visible;
```

## Utility Classes

All utility classes use the `u-` prefix for tree-shaking support.

```html
<!-- Screen reader only -->
<span class="u-sr-only">Hidden text</span>

<!-- Skip link -->
<a href="#main" class="u-skip-link">Skip to main content</a>

<!-- Focus ring -->
<button class="u-focus-ring">Button</button>

<!-- Control sizes -->
<button class="u-control-sm">Small</button>
<button class="u-control-md">Medium</button>
<button class="u-control-lg">Large</button>

<!-- States (see Disabled Elements section below) -->
<button class="u-is-disabled" disabled>Disabled</button>

<!-- Preset via data attribute -->
<div data-a11y-preset="strict">...</div>
```

## Disabled Elements Best Practices

CSS utility classes alone cannot prevent keyboard navigation. For proper accessibility:

### Buttons and Form Inputs

Always use the native `disabled` attribute:

```html
<!-- ✅ Correct: native disabled attribute prevents focus and clicks -->
<button class="u-is-disabled" disabled>Submit</button>
<input class="u-is-disabled" disabled />

<!-- ❌ Incorrect: CSS class alone - still keyboard focusable -->
<button class="u-is-disabled">Submit</button>
```

### Non-Form Elements (divs, spans, custom components)

Use `tabindex="-1"`, `aria-disabled="true"`, and optionally `inert`:

```html
<!-- ✅ Correct: not keyboard focusable, announces as disabled -->
<div class="u-is-disabled" tabindex="-1" aria-disabled="true">
  Custom widget
</div>

<!-- ✅ Best: inert prevents all interaction (modern browsers) -->
<div class="u-is-disabled" inert>
  Custom widget
</div>

<!-- ❌ Incorrect: still keyboard focusable -->
<div class="u-is-disabled" tabindex="0">
  Custom widget
</div>
```

### Surface Containers

For disabled surfaces containing interactive children, use `inert`:

```html
<!-- ✅ Correct: inert disables all children -->
<div class="u-is-disabled-surface" inert>
  <button>Won't be focusable</button>
  <input type="text" />
</div>
```

### Summary

| Element Type | Required Attributes |
|--------------|---------------------|
| `<button>`, `<input>` | `disabled` |
| Custom interactive | `tabindex="-1"` + `aria-disabled="true"` |
| Container with children | `inert` |

The CSS utilities provide visual styling and `pointer-events: none`, but proper HTML attributes are required to prevent keyboard focus.

## API Reference

### `initA11y(options?)`

Initialize the global A11y manager.

```typescript
interface A11yOptions {
  target?: HTMLElement;      // Default: document.documentElement
  preset?: A11yPreset;       // Default: 'default'
  controlSize?: ControlSize; // Default: from preset
  focusMode?: FocusMode;     // Default: from preset
  highContrast?: boolean;    // Default: false
  listenToPreferences?: boolean; // Default: true
}
```

### `getA11yManager()`

Get the global A11y manager instance (or null if not initialized).

### `destroyA11y()`

Destroy the global manager and clean up CSS variables.

### `A11yManager` Class

```typescript
class A11yManager {
  // Presets
  setPreset(preset: A11yPreset): void;
  getPreset(): A11yPreset;
  reset(): void;

  // Control size
  setControlSize(size: ControlSize): void;
  getControlSize(): ControlSize;

  // Focus mode
  setFocusMode(mode: FocusMode): void;
  getFocusMode(): FocusMode;

  // High contrast
  setHighContrastMode(enabled: boolean): void;
  isHighContrastMode(): boolean;

  // OS preferences (read-only)
  prefersReducedMotion(): boolean;
  prefersIncreasedContrast(): boolean;
  isForcedColorsMode(): boolean;

  // State
  getState(): Readonly<A11yState>;

  // Cleanup
  destroy(): void;
}
```

## SSR Support

The A11y module works in server-side rendering environments:

```typescript
// Safe to call in SSR - target will be null
const manager = initA11y();

// All methods work without throwing
manager.setPreset('strict');
manager.getState(); // Returns state object

// OS preferences default to false in SSR
manager.prefersReducedMotion(); // false
```

## File Structure

```
a11y/
├── _generated/
│   ├── tokens.ts          # Auto-generated types and constants
│   └── _tokens.scss       # Auto-generated SCSS variables
├── _scripts/
│   └── generate.mjs       # Token generator
├── styles/
│   ├── _tokens.scss       # Token functions and CSS variable mixins
│   ├── _mixins.scss       # Reusable accessibility patterns
│   ├── _utilities.scss    # Utility classes
│   └── index.scss         # Entry point
├── tests/
│   ├── tokens.test.ts     # Token tests
│   └── a11y-manager.test.ts # Manager tests (incl. SSR)
├── a11y-manager.ts        # Runtime manager
├── types.ts               # TypeScript interfaces
├── tokens.json            # Token definitions (source of truth)
├── index.ts               # Public API
└── README.md              # This file
```

## Documentation

- **[Implementation Plan](../../../docs/design-system/a11y-interaction/implementation-plan.md)** - Technical architecture
- **[Contracts](../../../docs/design-system/a11y-interaction/contracts.md)** - Component behavior requirements
- **[Progress Tracker](../../../docs/design-system/a11y-interaction/progress-tracker.md)** - Development status
