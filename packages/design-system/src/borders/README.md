# Borders Module

Complete border design token system with semantic borders, ring focus indicators, preset themes, and CSS-only support.

## Features

- **Two-Layer Token System** - Primitive tokens (width/style) + semantic tokens (card, control, divider)
- **Ring System** - Box-shadow based focus rings with zero layout shift
- **4 Theme Presets** - minimal, subtle, standard, strong
- **11 Semantic Borders** - Context-aware borders for cards, controls, dividers, states
- **5 Width Levels** - none, hairline (1px), thin (2px), medium (3px), thick (4px)
- **5 Border Styles** - none, solid, dashed, dotted, double
- **5 Ring Widths** - none (0px), sm (1px), default (2px), md (3px), lg (4px)
- **4 Ring Offsets** - none (0px), sm (1px), default (2px), md (4px)
- **Gradient Borders** - Background-clip technique for gradient borders
- **Responsive Borders** - CSS clamp() based fluid scaling
- **Component Bundles** - Pre-built border patterns for common components
- **CSS Variables** - All tokens exposed as `--border-*` and `--ring-*`
- **Runtime Updates** - Change presets on the fly
- **CSS-Only Mode** - Works without JavaScript via SCSS

## Quick Start

### JavaScript/TypeScript

```typescript
import { initBorders, getBorderManager } from '@pithyjs/design-system/borders';

// Initialize with a preset
initBorders({ preset: 'standard' });

// Get manager for runtime control
const manager = getBorderManager();

// Get a semantic border value
const cardBorder = manager?.getBorder('card');
// => "2px solid var(--color-border)"

// Switch presets at runtime
manager?.setPreset('minimal');
```

### CSS-Only

```scss
@use '@pithyjs/design-system/borders/styles';

.my-card {
  border: var(--border-card);
}

.my-input {
  border: var(--border-control);
}

.my-input:focus {
  border: var(--border-control-focus);
}

.divider {
  border-top: var(--border-divider);
}
```

## Border Tokens

### Semantic Borders (11)

| Token | Usage | Standard Preset |
|-------|-------|-----------------|
| `divider` | Horizontal/vertical separators | `2px solid var(--color-divider)` (thin) |
| `card` | Card containers | `2px solid var(--color-border)` (thin) |
| `control` | Inputs, buttons, selects | `2px solid var(--color-border)` (thin) |
| `control-hover` | Control hover state | `2px solid var(--color-primary)` (thin) |
| `control-focus` | Control focus state | `3px solid var(--color-focus-ring)` (medium) |
| `control-disabled` | Disabled controls | `2px solid var(--color-border)` (thin) |
| `focus-ring` | Focus indicators | `3px solid var(--color-focus-ring)` (medium) |
| `error` | Error state | `2px solid var(--color-danger)` (thin) |
| `success` | Success state | `2px solid var(--color-success)` (thin) |
| `warning` | Warning state | `2px solid var(--color-warning)` (thin) |
| `info` | Info state | `2px solid var(--color-info)` (thin) |

### Primitive Width Tokens (5)

| Level | Value | CSS Variable |
|-------|-------|--------------|
| `none` | 0px | `--border-width-none` |
| `hairline` | 1px | `--border-width-hairline` |
| `thin` | 2px | `--border-width-thin` |
| `medium` | 3px | `--border-width-medium` |
| `thick` | 4px | `--border-width-thick` |

### Primitive Style Tokens (5)

| Style | Value | CSS Variable |
|-------|-------|--------------|
| `none` | none | `--border-style-none` |
| `solid` | solid | `--border-style-solid` |
| `dashed` | dashed | `--border-style-dashed` |
| `dotted` | dotted | `--border-style-dotted` |
| `double` | double | `--border-style-double` |

### Ring Width Tokens (5)

| Level | Value | CSS Variable |
|-------|-------|--------------|
| `none` | 0px | `--ring-width-none` |
| `sm` | 1px | `--ring-width-sm` |
| `default` | 2px | `--ring-width` |
| `md` | 3px | `--ring-width-md` |
| `lg` | 4px | `--ring-width-lg` |

### Ring Offset Tokens (4)

| Level | Value | CSS Variable |
|-------|-------|--------------|
| `none` | 0px | `--ring-offset-none` |
| `sm` | 1px | `--ring-offset-sm` |
| `default` | 2px | `--ring-offset` |
| `md` | 4px | `--ring-offset-md` |

### Ring Color Tokens

| Color | CSS Variable Reference |
|-------|----------------------|
| `default` | `var(--color-focus-ring)` |
| `primary` | `var(--color-primary)` |
| `secondary` | `var(--color-secondary)` |
| `danger` | `var(--color-danger)` |
| `success` | `var(--color-success)` |
| `warning` | `var(--color-warning)` |
| `info` | `var(--color-info)` |

## Presets

### Minimal
Nearly invisible borders, shadows-first design.
- **Best for:** Modern SaaS, shadow-heavy designs, minimalist UIs
- Cards and dividers have no borders
- Controls use hairline (1px) borders

### Subtle
Light borders for structure without visual weight.
- **Best for:** Professional apps, content platforms, business tools
- Hairline (1px) borders throughout
- Medium (3px) for focus states

### Standard (Default)
Balanced borders for clear structure.
- **Best for:** General purpose, most applications
- Thin (2px) borders for most elements
- Medium (3px) for focus states
- Good default for new projects

### Strong
Prominent borders for clear visual hierarchy.
- **Best for:** Data tables, enterprise dashboards, technical tools
- Medium (3px) borders for cards and controls
- Thick (4px) for focus states
- Very clear visual structure

## API Reference

### Initialization

#### `initBorders(options?: BorderOptions): BorderManager`
Initialize the border system globally.

```typescript
const manager = initBorders({
  preset: 'standard',           // minimal | subtle | standard | strong
  target: document.documentElement,
  overrides: {
    card: { width: 'thick', style: 'dashed', colorVar: 'var(--custom)' }
  }
});
```

#### `getBorderManager(): BorderManager | null`
Get the global BorderManager instance.

```typescript
const manager = getBorderManager();
manager?.setPreset('minimal');
```

### BorderManager Class

```typescript
class BorderManager {
  // Set a preset (resets any custom overrides)
  setPreset(preset: BorderPreset): void;

  // Get current preset name ('custom' if overrides applied)
  getPreset(): BorderPreset | 'custom';

  // Get formatted border value for a semantic token
  getBorder(semantic: SemanticBorder): string;

  // Ring API
  setRingWidth(width: RingWidthLevel): void;
  setRingOffset(offset: RingOffsetLevel): void;
  setRingColor(color: RingColor): void;
  setRingColorCustom(color: string): void;
  setRingOffsetColor(color: string): void;
}
```

### Ring API

The BorderManager includes a ring API for controlling box-shadow based focus rings:

```typescript
const manager = getBorderManager();

// Set ring width (none, sm, default, md, lg)
manager?.setRingWidth('md');

// Set ring offset/gap (none, sm, default, md)
manager?.setRingOffset('sm');

// Set ring color (default, primary, secondary, danger, success, warning, info)
manager?.setRingColor('primary');

// Set custom ring color
manager?.setRingColorCustom('#ff0000');
manager?.setRingColorCustom('oklch(70% 0.15 250)');

// Set ring offset color (background behind the ring)
manager?.setRingOffsetColor('var(--color-surface-raised)');
```

## SCSS Usage

### Helper Functions

```scss
@use '@pithyjs/design-system/borders/styles/tokens' as *;

.card {
  // Semantic border
  border: border(card);

  // Width with fallback
  border-width: border-width(thin);

  // Style with fallback
  border-style: border-style(solid);
}
```

### Preset Mixins

```scss
@use '@pithyjs/design-system/borders/styles/tokens' as *;

// Apply a preset to a scope
.admin-panel {
  @include border-preset-strong;
}

.minimal-mode {
  @include border-preset-minimal;
}
```

### Data Attribute Presets

```html
<!-- Preset via data attribute -->
<div data-borders="minimal">
  <!-- All borders in this scope use minimal preset -->
</div>

<div data-borders="strong">
  <!-- All borders in this scope use strong preset -->
</div>
```

### Ring Functions and Mixins

```scss
@use '@pithyjs/design-system/borders/styles/tokens' as *;

.button {
  // Apply ring configuration
  @include apply-ring(md, sm, primary);

  &:focus {
    // Use the computed ring() function
    box-shadow: ring();
  }
}

.custom-focus {
  // Individual ring functions
  --ring-width: #{ring-width(md)};
  --ring-offset: #{ring-offset(sm)};
  --ring-color: #{ring-color(danger)};

  &:focus {
    box-shadow: ring();
  }
}
```

### Gradient Borders

```scss
@use '@pithyjs/design-system/borders/styles/tokens' as *;

// Using preset gradients
.fancy-card {
  @include gradient-border("purple-pink", thin, var(--color-surface), 8px);
}

// Using theme colors
.branded-card {
  @include gradient-border("primary-secondary", medium);
}

// Custom gradient
.custom-card {
  @include gradient-border(
    linear-gradient(135deg, #667eea 0%, #764ba2 100%),
    thin,
    var(--color-surface),
    var(--radius-md)
  );
}
```

**Available gradient presets:**
- `purple-pink` - Purple to pink
- `blue-cyan` - Blue to cyan
- `orange-red` - Orange to red
- `green-teal` - Green to teal
- `rainbow` - Rainbow spectrum
- `primary-secondary` - Theme primary to secondary
- `primary-tertiary` - Theme primary to tertiary

### Responsive Borders

```scss
@use '@pithyjs/design-system/borders/styles/tokens' as *;

// Fluid border width using clamp()
.adaptive-card {
  border: responsive-border-preset("standard");
}

// Custom min/max
.custom-fluid {
  border-width: responsive-border-width(1px, 3px);
}

// With mixin
.dashboard-widget {
  @include responsive-border(1.5px, 4px, solid, var(--color-primary));
}
```

**Responsive presets:**
- `subtle` - 1px to 2px
- `standard` - 2px to 3px
- `strong` - 2px to 4px
- `display` - 2px to 5px

## Utility Classes

### Semantic Utilities
```html
<div class="u-border-card">Card border</div>
<div class="u-border-control">Control border</div>
<div class="u-border-error">Error border</div>
```

### Width Utilities
```html
<div class="u-border-hairline">1px border</div>
<div class="u-border-thin">2px border</div>
<div class="u-border-medium">3px border</div>
<div class="u-border-thick">4px border</div>
```

### Side-Specific Utilities
```html
<div class="u-border-t-thin">Top border only</div>
<div class="u-border-b-divider">Bottom divider</div>
<div class="u-border-x-hairline">Left and right borders</div>
<div class="u-border-y-thin">Top and bottom borders</div>
```

### Logical Property Utilities (i18n Support)
Use these instead of physical properties for RTL language support:
```html
<!-- Axis utilities (adapt to writing direction) -->
<div class="u-border-inline-thin">Inline axis (left+right in LTR, swapped in RTL)</div>
<div class="u-border-block-thin">Block axis (top+bottom)</div>

<!-- Edge utilities (adapt to writing direction) -->
<div class="u-border-inline-start-thin">Inline start (left in LTR, right in RTL)</div>
<div class="u-border-inline-end-thin">Inline end (right in LTR, left in RTL)</div>
<div class="u-border-block-start-thin">Block start (top)</div>
<div class="u-border-block-end-thin">Block end (bottom)</div>
```

### Divide Utilities
```html
<ul class="u-divide-y">
  <li>Item 1</li>
  <li>Item 2</li> <!-- has border-top -->
  <li>Item 3</li> <!-- has border-top -->
</ul>

<div class="u-divide-x">
  <span>Col 1</span>
  <span>Col 2</span> <!-- has border-left -->
</div>
```

### Ring Utilities (Box-Shadow Based)
```html
<!-- Basic ring on focus -->
<button class="u-ring">Button with focus ring</button>

<!-- Always visible ring -->
<div class="u-ring-visible">Always visible ring</div>

<!-- Ring width modifiers -->
<button class="u-ring u-ring-sm">Small ring (1px)</button>
<button class="u-ring u-ring-md">Medium ring (3px)</button>
<button class="u-ring u-ring-lg">Large ring (4px)</button>

<!-- Ring with offset (gap) -->
<button class="u-ring u-ring-offset">Default offset (2px)</button>
<button class="u-ring u-ring-offset-sm">Small offset (1px)</button>
<button class="u-ring u-ring-offset-md">Medium offset (4px)</button>

<!-- Ring colors -->
<button class="u-ring u-ring-primary">Primary colored ring</button>
<button class="u-ring u-ring-danger">Danger colored ring</button>
<button class="u-ring u-ring-success">Success colored ring</button>

<!-- Ring offset color (background behind ring) -->
<button class="u-ring u-ring-offset u-ring-offset-color-surface">Surface offset</button>
<button class="u-ring u-ring-offset u-ring-offset-color-transparent">Transparent offset</button>

<!-- Inset ring (inside element) -->
<div class="u-ring-inset">Inset ring on focus</div>
<div class="u-ring-inset-visible">Always visible inset ring</div>
```

### Gradient Border Utilities
```html
<!-- Gradient presets -->
<div class="u-gradient-border-purple-pink">Purple to pink</div>
<div class="u-gradient-border-blue-cyan">Blue to cyan</div>
<div class="u-gradient-border-rainbow">Rainbow</div>
<div class="u-gradient-border-primary-secondary">Theme colors</div>

<!-- Width modifiers -->
<div class="u-gradient-border-purple-pink u-gradient-border-medium">Medium width</div>
<div class="u-gradient-border-rainbow u-gradient-border-thick">Thick width</div>

<!-- Animated gradient -->
<div class="u-gradient-border-animated">Shimmer effect</div>
```

### Component Border Bundles
Pre-built border patterns for common components:

```html
<!-- Buttons -->
<button class="u-cb-button">Standard button</button>
<button class="u-cb-button-ghost">Ghost button</button>

<!-- Inputs -->
<input class="u-cb-input" placeholder="Input with states">
<input class="u-cb-input is-error" placeholder="Error state">
<input class="u-cb-input is-success" placeholder="Success state">

<!-- Cards -->
<div class="u-cb-card">Standard card</div>
<div class="u-cb-card-interactive">Clickable card</div>
<div class="u-cb-card-flat">Flat card (no shadow)</div>

<!-- Modals & Dropdowns -->
<div class="u-cb-modal">Modal dialog</div>
<div class="u-cb-dropdown">Dropdown menu</div>

<!-- Tabs -->
<button class="u-cb-tab">Tab</button>
<button class="u-cb-tab is-active">Active tab</button>
<div class="u-cb-tab-panel">Tab panel</div>

<!-- Badges -->
<span class="u-cb-badge">Default</span>
<span class="u-cb-badge-primary">Primary</span>
<span class="u-cb-badge-danger">Danger</span>

<!-- Alerts -->
<div class="u-cb-alert">Default alert</div>
<div class="u-cb-alert-danger">Danger alert</div>
<div class="u-cb-alert-success">Success alert</div>
<div class="u-cb-alert-warning">Warning alert</div>

<!-- Tables -->
<table class="u-cb-table">...</table>
<table class="u-cb-table-striped">...</table>

<!-- Chips -->
<span class="u-cb-chip">Chip</span>
<span class="u-cb-chip is-selected">Selected</span>
<span class="u-cb-chip-removable">Removable</span>

<!-- Other -->
<div class="u-cb-tooltip">Tooltip</div>
<div class="u-cb-popover">Popover</div>
<img class="u-cb-avatar" src="..." alt="Avatar">
```

### Responsive Border Utilities
```html
<!-- Responsive preset borders (fluid scaling) -->
<div class="u-border-responsive">Standard (2px-3px)</div>
<div class="u-border-responsive-subtle">Subtle (1px-2px)</div>
<div class="u-border-responsive-strong">Strong (2px-4px)</div>
<div class="u-border-responsive-display">Display (2px-5px)</div>

<!-- Responsive with colors -->
<div class="u-border-responsive-primary">Primary color</div>
<div class="u-border-responsive-danger">Danger color</div>

<!-- Responsive styles -->
<div class="u-border-responsive-dashed">Dashed</div>
<div class="u-border-responsive-dotted">Dotted</div>

<!-- Responsive single sides -->
<div class="u-border-responsive-t">Top only</div>
<div class="u-border-responsive-b">Bottom only</div>
<div class="u-border-responsive-x">Left and right</div>
<div class="u-border-responsive-y">Top and bottom</div>

<!-- Responsive dividers -->
<ul class="u-divide-responsive-y">
  <li>Item 1</li>
  <li>Item 2</li>
</ul>
```

### Border Color Utilities
```html
<div class="u-border-medium u-border-color-default">Default border color</div>
<div class="u-border-medium u-border-color-primary">Primary border color</div>
<div class="u-border-medium u-border-color-secondary">Secondary border color</div>
<div class="u-border-medium u-border-color-tertiary">Tertiary border color</div>
<div class="u-border-medium u-border-color-danger">Danger border color</div>
<div class="u-border-medium u-border-color-success">Success border color</div>
<div class="u-border-medium u-border-color-warning">Warning border color</div>
<div class="u-border-medium u-border-color-info">Info border color</div>
<div class="u-border-medium u-border-color-focus">Focus border color</div>
```

### Reset Utilities
```html
<div class="u-border-0">Remove all borders</div>
<div class="u-border-t-0">Remove top border</div>
<div class="u-border-r-0">Remove right border</div>
<div class="u-border-b-0">Remove bottom border</div>
<div class="u-border-l-0">Remove left border</div>
```

## File Structure

```
borders/
├── types.ts              # Type definitions
├── presets.ts            # Preset configurations
├── tokens.ts             # Token generation
├── border-manager.ts     # Runtime manager
├── index.ts              # Public exports
├── styles/
│   ├── _tokens.scss           # CSS variables, preset mixins, ring tokens
│   ├── _utilities.scss        # Primitive utility classes
│   ├── _component-utilities.scss  # Component border bundles
│   └── index.scss             # Entry point
└── tests/
    ├── tokens.test.ts
    ├── presets.test.ts
    ├── border-manager.test.ts
    └── ring.test.ts
```

## Documentation

- **[Implementation Plan](../../../docs/design-system/borders/implementation-plan.md)** - Technical architecture
- **[Progress Tracker](../../../docs/design-system/borders/progress-tracker.md)** - Development status

## Testing

The borders module has comprehensive test coverage:

- **Presets** - Preset configurations, deep copy protection
- **Tokens** - Token generation, formatting, CSS variables
- **Ring** - Ring token generation, color variables
- **Border Manager** - Runtime API, preset switching, ring API

All tests validate both API behavior and output correctness.

## Color Integration

Border and ring colors come from the colors module tokens:
- `--color-border` - General borders
- `--color-divider` - Dividers
- `--color-focus-ring` - Focus indicators and default ring color
- `--color-primary` - Primary brand color (hover states, rings)
- `--color-secondary` - Secondary brand color (rings)
- `--color-tertiary` - Tertiary brand color
- `--color-danger/success/warning/info` - Status borders and rings
- `--color-surface` - Ring offset background color

This ensures borders and rings automatically adapt to light/dark mode changes.
