# Spacing Module

Fluid spacing system with container-driven responsiveness and density control.

## Quick Start

```typescript
import { initSpacing, getSpacingManager } from '@pithyjs/design-system/spacing';

// Initialize with defaults
initSpacing();

// Or with a density preset
initSpacing({ density: 'compact' });

// Runtime control
const manager = getSpacingManager();
manager?.setDensity('spacious');
```

## CSS Usage

```css
/* Size levels */
.card {
  padding: var(--space-md);
  margin-bottom: var(--space-lg);
}

/* Semantic tokens */
.button {
  padding: var(--space-squish);
}

.grid {
  gap: var(--space-gutter);
}

/* Negative spacing */
.avatar-stack > * + * {
  margin-left: var(--space-sm-neg);
}
```

## Features

- **5 spacing levels** - xs, sm, md, lg, xl (geometric scale)
- **7 semantic tokens** - inline, stack, inset, squish, stretch, gutter, section
- **3 density presets** - compact (0.9x), comfortable (1.0x), spacious (1.25x)
- **Fluid scaling** - CSS clamp() with container query units
- **Negative spacing** - For overlap effects
- **CSS-only mode** - Works without JavaScript

## API

### `initSpacing(options?)`

Initialize the spacing system.

```typescript
initSpacing({
  density?: 'compact' | 'comfortable' | 'spacious',
  scale?: Partial<SpacingScale>,
  target?: HTMLElement,
});
```

### `getSpacingManager()`

Get the global SpacingManager instance.

```typescript
const manager = getSpacingManager();
manager?.setDensity('compact');
manager?.getDensity();     // 'compact'
manager?.getSpacing('md'); // '0.9rem'
manager?.getVariables();   // All CSS variables
```

### `applyElementDensity(el, ratio)`

Apply a density ratio to a specific element. Sets `--space-density-ratio` and re-declares the fluid `--space-*` tokens so the browser re-evaluates `clamp()` formulas with the local ratio.

```typescript
import { applyElementDensity } from '@pithyjs/design-system/spacing';

// Make a container's spacing compact (0.9x)
const container = document.querySelector('.sidebar') as HTMLElement;
applyElementDensity(container, 0.9);

// Or relaxed (1.25x)
applyElementDensity(container, 1.25);
```

Used internally by `<SmartContainer>` to apply per-element density scaling.

## Documentation

- **[Full Documentation](../../../../docs/design-system/spacing/README.md)** - Complete guide
- **[Implementation Plan](../../../../docs/design-system/spacing/implementation-plan.md)** - Architecture
- **[Progress Tracker](../../../../docs/design-system/spacing/progress-tracker.md)** - Status
