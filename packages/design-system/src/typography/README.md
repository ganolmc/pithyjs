# Typography Module

Fluid typography system with automatic viewport scaling, modular type scales, and variable font support.

## Features

- **Fluid Typography** - Smooth scaling with CSS `clamp()` and viewport units
- **Modular Type Scales** - Consistent hierarchies (Major Third, Perfect Fourth, etc.)
- **Variable Font Support** - Single-file fonts with multiple weights/widths
- **WCAG 2.x Compliance** - Accessibility-first with automatic validation
- **Google Fonts Integration** - Seamless Google Fonts API integration
- **Custom Font Upload** - WOFF2 file support with validation
- **CSS Variables** - All type settings as custom properties
- **Utility Classes** - Pre-built classes for rapid development

## Quick Start

### Basic Usage

```typescript
import { initTypography } from '@pithyjs/design-system/typography';

// Initialize with defaults
initTypography();

// Or with custom configuration
initTypography({
  baseFontSize: 16,
  scaleRatio: 1.25,      // Major Third
  lineHeight: 1.5,
  families: {
    primary: '"Inter", sans-serif',
    secondary: '"Merriweather", serif',
    monospace: '"Fira Code", monospace'
  }
});
```

### CSS-Only Mode

```typescript
// Import static styles
import '@pithyjs/design-system/typography/styles';

// Or in SCSS
@use '@pithyjs/design-system/typography/styles';
```

### Fluid Typography

The typography system supports two fluid modes:

#### Proportional Mode (Recommended for Site Builders)

All text scales proportionally with viewport width using a simple formula: `calc(base + ratio * vw)`.
Controlled by a single ratio slider - perfect for visual site builders.

```typescript
import { initTypography } from '@pithyjs/design-system/typography';

// Simplest usage - fluid is enabled by default with proportional mode
initTypography();

// Or with custom configuration
initTypography({
  fluid: {
    enabled: true,
    mode: 'proportional',
    ratio: 0.35,             // 0.15 (subtle) to 0.5 (dramatic)
    headingAmplification: 3, // Headings scale 3x more than body
  }
});
```

#### Modular Mode (Traditional Approach)

Uses modular scale ratios at min/max viewports. More complex but offers precise control.

```typescript
initTypography({
  fluid: {
    enabled: true,
    mode: 'modular',
    minViewport: 320,
    maxViewport: 1920,
    minScale: 1.2,    // Scale at mobile
    maxScale: 1.333,  // Scale at desktop
  }
});
```

## Type Scale

Default scale steps (with Major Third ratio 1.25):

```
display-3:  3.052rem  (48.83px)
display-2:  2.441rem  (39.06px)
display-1:  1.953rem  (31.25px)
h1:         1.563rem  (25.00px)
h2:         1.250rem  (20.00px)
h3:         1.000rem  (16.00px) - base
h4:         0.800rem  (12.80px)
h5:         0.640rem  (10.24px)
h6:         0.512rem  (8.19px)
```

## Font Loading

### Google Fonts

```typescript
import { loadGoogleFont } from '@pithyjs/design-system/typography/fonts';

await loadGoogleFont('Inter', {
  weights: [400, 500, 600, 700],
  display: 'swap'
});
```

### Variable Fonts

```typescript
import { loadVariableFont } from '@pithyjs/design-system/typography/fonts';

await loadVariableFont('Inter', {
  url: 'https://fonts.googleapis.com/css2?family=Inter:wght@100..900',
  variableAxes: {
    weight: { min: 100, max: 900 }
  }
});
```

### Custom Fonts

```typescript
import { loadFontFromFile } from '@pithyjs/design-system/typography/fonts';

await loadFontFromFile('MyFont', './fonts/MyFont.woff2', {
  weight: 400,
  style: 'normal'
});
```

## API Reference

### Core API

#### `initTypography(config?: TypographyConfig): TypographyManager`
Initialize typography system with configuration.

```typescript
interface TypographyConfig {
  baseSize?: number;               // Default: 16 (px)
  scale?: ModularScaleRatio;       // Default: 'minor-third' (1.2)
  lineHeight?: number;             // Default: 1.5

  headingFont?: string;            // Heading font family
  bodyFont?: string;               // Body text font family
  monoFont?: string;               // Monospace font family

  fluid?: boolean | FluidConfig;   // Enable fluid typography
}

interface FluidConfig {
  enabled: boolean;
  mode?: 'proportional' | 'modular';  // Default: 'proportional'

  // Proportional mode settings
  ratio?: number;                  // 0.15-0.5, Default: 0.35
  headingAmplification?: number;   // 1-5, Default: 3

  // Modular mode settings
  minViewport?: number;            // Default: 320
  maxViewport?: number;            // Default: 1920
  minScale?: number;               // Scale ratio at minViewport
  maxScale?: number;               // Scale ratio at maxViewport
}
```

#### `getTypography(): TypographyManager`
Get the global typography manager instance.

### Scale Generation

#### `createModularScale(options): TypeScale`
Generate a modular type scale.

```typescript
import { createModularScale } from '@pithyjs/design-system/typography/scales';

const scale = createModularScale({
  base: 16,
  ratio: 1.25,  // Major Third
  steps: [-2, -1, 0, 1, 2, 3, 4, 5]
});
```

#### `createFluidScale(options): TypeScale`
Generate a fluid responsive type scale.

```typescript
import { createFluidScale } from '@pithyjs/design-system/typography/scales';

const scale = createFluidScale({
  minViewport: 320,
  maxViewport: 1440,
  minFontSize: 14,
  maxFontSize: 18,
  steps: [-2, -1, 0, 1, 2, 3]
});
```

### Font Management

#### `loadGoogleFont(family, options): Promise<void>`
Load Google Fonts.

```typescript
await loadGoogleFont('Roboto', {
  weights: [300, 400, 500, 700],
  styles: ['normal', 'italic'],
  display: 'swap'
});
```

#### `loadVariableFont(family, options): Promise<void>`
Load variable fonts with custom axes.

#### `loadFontFromFile(family, url, descriptor): Promise<void>`
Load custom fonts from files.

### TypographyManager Class

```typescript
class TypographyManager {
  // Configuration
  getConfig(): TypographyConfig;
  updateConfig(config: Partial<TypographyConfig>): void;

  // Font sizes
  getFontSize(step: number | string): string;

  // Apply to DOM
  apply(): void;

  // Export/Import
  exportConfig(): string;
  importConfig(json: string): void;
}
```

## Utility Classes

### Font Sizes
```html
<p class="text-xs">Extra small (0.75rem)</p>
<p class="text-sm">Small (0.875rem)</p>
<p class="text-base">Base (1rem)</p>
<p class="text-lg">Large (1.125rem)</p>
<p class="text-xl">Extra large (1.25rem)</p>
<p class="text-2xl">2x large (1.5rem)</p>
```

### Font Weights
```html
<p class="font-thin">Thin (100)</p>
<p class="font-light">Light (300)</p>
<p class="font-normal">Normal (400)</p>
<p class="font-medium">Medium (500)</p>
<p class="font-semibold">Semibold (600)</p>
<p class="font-bold">Bold (700)</p>
<p class="font-black">Black (900)</p>
```

### Display Text
```html
<h1 class="display-1">Hero Headline</h1>
<h2 class="display-2">Large Headline</h2>
<h3 class="display-3">Medium Headline</h3>
```

### Prose (Long-form Content)
```html
<article class="prose">
  <!-- Optimized for readability -->
</article>
```

## Scale Ratios

Common modular scale ratios:

| Name | Ratio | Use Case |
|------|-------|----------|
| Minor Second | 1.067 | Subtle hierarchy |
| Major Second | 1.125 | Compact designs |
| Minor Third | 1.200 | Modern, balanced |
| Major Third | 1.250 | Default, versatile |
| Perfect Fourth | 1.333 | Strong hierarchy |
| Augmented Fourth | 1.414 | Dramatic |
| Perfect Fifth | 1.500 | Bold, expressive |
| Golden Ratio | 1.618 | Classical beauty |

## Documentation

- **[Full Documentation](../../../docs/design-system/typography/README.md)** - Complete guide
- **[Implementation Plan](../../../docs/design-system/typography/implementation-plan.md)** - Technical architecture
- **[Progress Tracker](../../../docs/design-system/typography/progress-tracker.md)** - Development status
- **[Example Demo](../../../docs/design-system/typography/example.html)** - Interactive examples

## Utility Classes (100+ Available)

All typography utilities use the `u-` prefix for consistency with the design system:

### Font Sizes
- `.u-text-xs` through `.u-text-4xl` - 8 size variants
- `.u-display-1` through `.u-display-4` - Display text for heroes

### Font Weights
- `.u-font-thin` through `.u-font-black` - 9 weight variants

### Line Heights
- `.u-leading-none` through `.u-leading-loose` - 6 line height options

### Letter Spacing
- `.u-tracking-tighter` through `.u-tracking-widest` - 6 spacing options

### Text Utilities
- `.u-uppercase`, `.u-lowercase`, `.u-capitalize` - Text transforms
- `.u-underline`, `.u-line-through`, `.u-no-underline` - Decorations
- `.u-text-left`, `.u-text-center`, `.u-text-right`, `.u-text-justify` - Alignment
- `.u-truncate`, `.u-line-clamp-*` - Truncation
- `.u-text-balance`, `.u-text-pretty` - Modern text wrap
- `.u-prose` - Optimized for long-form content

See [_text.scss](./styles/utilities/_text.scss) for complete list.

## SCSS Structure

Professional organization matching the colors system:

```
typography/styles/
├── index.scss              # Main entry point
├── _tokens.scss            # SCSS token maps (forwards _generated/tokens)
├── base/
│   ├── index.scss          # Subpath entry
│   └── _elements.scss      # HTML element styles
├── mixins/
│   ├── index.scss          # Subpath entry
│   ├── _fluid.scss         # Fluid typography mixins
│   └── _scale.scss         # Modular scale functions
└── utilities/
    ├── index.scss
    └── _text.scss          # 100+ utility classes
```

### Using Mixins in Your SCSS

```scss
@use '@pithyjs/design-system/typography/styles/mixins' as type;

.hero-title {
  // Fluid font size that scales from 32px to 56px
  @include type.fluid-font-size(32px, 56px);

  // Or use modular scale
  font-size: type.modular-scale(3, 1rem, 1.25);
}
```

## Current Status

✅ **Production Ready** - All core features implemented and tested

- ✅ 114/114 tests passing (100%)
- ✅ TypeScript API with full type safety
- ✅ Professional SCSS structure with 100+ utilities
- ✅ Typography showcase in theme-studio
- ✅ Accessibility validation (WCAG 2.1 compliance)
- ✅ Google Fonts integration
- ✅ Variable font support
- ✅ Fluid typography with clamp()
- ✅ Proportional fluid mode (site-builder friendly)
- ✅ Modular scale calculations
- ✅ **NEW:** Font Management UI (Google Fonts picker, custom upload, live previews)
- ✅ **NEW:** Interactive Typography Builder (base metrics, scale picker, fluid toggle)

**UI Status (Phase 7):** 60% Complete
- ✅ Font Management UI with Google Fonts search & custom upload
- ✅ Base metrics sliders (font size, line height)
- ✅ Modular scale picker with 6 preset ratios
- ✅ Live preview panel with typography showcase
- 🚧 Variable font axis controls (pending)
- 🚧 Advanced OpenType features (pending)

See [Progress Tracker](../../../docs/design-system/typography/progress-tracker.md) for detailed status.
