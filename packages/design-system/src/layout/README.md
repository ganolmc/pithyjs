# Layout Module

CSS-only utility classes and tokens for display, flexbox, grid, z-index layers, and blur effects.

## Quick Start

```scss
// Import all layout utilities (includes z-index and blur)
@use '@pithyjs/design-system/layout/styles';

// Or import specific modules
@use '@pithyjs/design-system/layout/styles/utilities';
@use '@pithyjs/design-system/layout/styles/zindex';
@use '@pithyjs/design-system/layout/styles/blur';
```

## Utilities

### Display

```html
<div class="u-block">Block</div>
<div class="u-flex">Flex container</div>
<div class="u-grid">Grid container</div>
<div class="u-hidden">Hidden</div>
```

| Class | CSS |
|-------|-----|
| `.u-block` | `display: block` |
| `.u-inline` | `display: inline` |
| `.u-inline-block` | `display: inline-block` |
| `.u-flex` | `display: flex` |
| `.u-inline-flex` | `display: inline-flex` |
| `.u-grid` | `display: grid` |
| `.u-inline-grid` | `display: inline-grid` |
| `.u-hidden` | `display: none` |
| `.u-contents` | `display: contents` |

### Flex Direction

```html
<div class="u-flex u-flex-col">
  <div>Item 1</div>
  <div>Item 2</div>
</div>
```

| Class | CSS |
|-------|-----|
| `.u-flex-row` | `flex-direction: row` |
| `.u-flex-row-reverse` | `flex-direction: row-reverse` |
| `.u-flex-col` | `flex-direction: column` |
| `.u-flex-col-reverse` | `flex-direction: column-reverse` |

### Flex Wrap

| Class | CSS |
|-------|-----|
| `.u-flex-wrap` | `flex-wrap: wrap` |
| `.u-flex-nowrap` | `flex-wrap: nowrap` |
| `.u-flex-wrap-reverse` | `flex-wrap: wrap-reverse` |

### Justify Content

```html
<div class="u-flex u-justify-between">
  <span>Left</span>
  <span>Right</span>
</div>
```

| Class | CSS |
|-------|-----|
| `.u-justify-start` | `justify-content: flex-start` |
| `.u-justify-end` | `justify-content: flex-end` |
| `.u-justify-center` | `justify-content: center` |
| `.u-justify-between` | `justify-content: space-between` |
| `.u-justify-around` | `justify-content: space-around` |
| `.u-justify-evenly` | `justify-content: space-evenly` |

### Align Items

```html
<div class="u-flex u-items-center" style="height: 100px">
  <span>Vertically centered</span>
</div>
```

| Class | CSS |
|-------|-----|
| `.u-items-start` | `align-items: flex-start` |
| `.u-items-end` | `align-items: flex-end` |
| `.u-items-center` | `align-items: center` |
| `.u-items-baseline` | `align-items: baseline` |
| `.u-items-stretch` | `align-items: stretch` |

### Align Content

| Class | CSS |
|-------|-----|
| `.u-content-start` | `align-content: flex-start` |
| `.u-content-end` | `align-content: flex-end` |
| `.u-content-center` | `align-content: center` |
| `.u-content-between` | `align-content: space-between` |
| `.u-content-around` | `align-content: space-around` |
| `.u-content-evenly` | `align-content: space-evenly` |

### Align Self

```html
<div class="u-flex u-items-start" style="height: 100px">
  <span>Top</span>
  <span class="u-self-end">Bottom</span>
</div>
```

| Class | CSS |
|-------|-----|
| `.u-self-auto` | `align-self: auto` |
| `.u-self-start` | `align-self: flex-start` |
| `.u-self-end` | `align-self: flex-end` |
| `.u-self-center` | `align-self: center` |
| `.u-self-baseline` | `align-self: baseline` |
| `.u-self-stretch` | `align-self: stretch` |

### Flex Grow / Shrink

```html
<div class="u-flex">
  <div class="u-shrink-0">Fixed</div>
  <div class="u-grow">Takes remaining space</div>
</div>
```

| Class | CSS |
|-------|-----|
| `.u-grow` | `flex-grow: 1` |
| `.u-grow-0` | `flex-grow: 0` |
| `.u-shrink` | `flex-shrink: 1` |
| `.u-shrink-0` | `flex-shrink: 0` |

### Flex Basis

| Class | CSS |
|-------|-----|
| `.u-basis-auto` | `flex-basis: auto` |
| `.u-basis-0` | `flex-basis: 0` |
| `.u-basis-full` | `flex-basis: 100%` |

### Flex Shorthand

| Class | CSS |
|-------|-----|
| `.u-flex-1` | `flex: 1 1 0%` |
| `.u-flex-auto` | `flex: 1 1 auto` |
| `.u-flex-initial` | `flex: 0 1 auto` |
| `.u-flex-none` | `flex: none` |

### Grid Columns

```html
<div class="u-grid u-grid-cols-3 u-gap-md">
  <div>Col 1</div>
  <div>Col 2</div>
  <div>Col 3</div>
</div>
```

| Class | CSS |
|-------|-----|
| `.u-grid-cols-1` ... `.u-grid-cols-12` | `grid-template-columns: repeat(n, minmax(0, 1fr))` |
| `.u-grid-cols-none` | `grid-template-columns: none` |

### Grid Column Span

```html
<div class="u-grid u-grid-cols-4">
  <div class="u-col-span-2">Spans 2 columns</div>
  <div>Col 3</div>
  <div>Col 4</div>
</div>
```

| Class | CSS |
|-------|-----|
| `.u-col-span-1` ... `.u-col-span-12` | `grid-column: span n / span n` |
| `.u-col-span-full` | `grid-column: 1 / -1` |
| `.u-col-auto` | `grid-column: auto` |
| `.u-col-start-1` ... `.u-col-start-13` | `grid-column-start: n` |
| `.u-col-start-auto` | `grid-column-start: auto` |
| `.u-col-end-1` ... `.u-col-end-13` | `grid-column-end: n` |
| `.u-col-end-auto` | `grid-column-end: auto` |

### Grid Rows

| Class | CSS |
|-------|-----|
| `.u-grid-rows-1` ... `.u-grid-rows-6` | `grid-template-rows: repeat(n, minmax(0, 1fr))` |
| `.u-grid-rows-none` | `grid-template-rows: none` |
| `.u-row-span-1` ... `.u-row-span-6` | `grid-row: span n / span n` |
| `.u-row-span-full` | `grid-row: 1 / -1` |
| `.u-row-auto` | `grid-row: auto` |
| `.u-row-start-1` ... `.u-row-start-7` | `grid-row-start: n` |
| `.u-row-start-auto` | `grid-row-start: auto` |
| `.u-row-end-1` ... `.u-row-end-7` | `grid-row-end: n` |
| `.u-row-end-auto` | `grid-row-end: auto` |

### Grid Auto Flow

| Class | CSS |
|-------|-----|
| `.u-grid-flow-row` | `grid-auto-flow: row` |
| `.u-grid-flow-col` | `grid-auto-flow: column` |
| `.u-grid-flow-dense` | `grid-auto-flow: dense` |
| `.u-grid-flow-row-dense` | `grid-auto-flow: row dense` |
| `.u-grid-flow-col-dense` | `grid-auto-flow: column dense` |

### Place Content / Items / Self

```html
<div class="u-grid u-place-items-center">
  <div>Centered in cell</div>
</div>
```

| Class | CSS |
|-------|-----|
| `.u-place-content-*` | `place-content: *` |
| `.u-place-items-*` | `place-items: *` |
| `.u-place-self-*` | `place-self: *` |

Values: `start`, `end`, `center`, `stretch`, `between`, `around`, `evenly`

### Order

```html
<div class="u-flex">
  <div class="u-order-last">Appears last</div>
  <div class="u-order-first">Appears first</div>
</div>
```

| Class | CSS |
|-------|-----|
| `.u-order-first` | `order: -9999` |
| `.u-order-last` | `order: 9999` |
| `.u-order-none` | `order: 0` |
| `.u-order-1` ... `.u-order-12` | `order: n` |

### Visibility

| Class | CSS |
|-------|-----|
| `.u-visible` | `visibility: visible` |
| `.u-invisible` | `visibility: hidden` |
| `.u-sr-only` | Visually hidden, accessible to screen readers |
| `.u-not-sr-only` | Undo `.u-sr-only` |

### Common Patterns

```html
<!-- Center content -->
<div class="u-center">Centered horizontally and vertically</div>

<!-- Vertical stack -->
<div class="u-vstack u-gap-md">
  <div>Item 1</div>
  <div>Item 2</div>
</div>

<!-- Horizontal stack -->
<div class="u-hstack u-gap-sm">
  <button>Action 1</button>
  <button>Action 2</button>
</div>
```

| Class | CSS |
|-------|-----|
| `.u-center` | `display: flex; align-items: center; justify-content: center` |
| `.u-vstack` | `display: flex; flex-direction: column` |
| `.u-hstack` | `display: flex; flex-direction: row` |

## Cursor

```html
<button class="u-cursor-pointer">Clickable</button>
<div class="u-cursor-not-allowed">Disabled</div>
<div class="u-cursor-grab">Draggable</div>
```

| Class | CSS |
|-------|-----|
| `.u-cursor-auto` | `cursor: auto` |
| `.u-cursor-default` | `cursor: default` |
| `.u-cursor-pointer` | `cursor: pointer` |
| `.u-cursor-wait` | `cursor: wait` |
| `.u-cursor-text` | `cursor: text` |
| `.u-cursor-move` | `cursor: move` |
| `.u-cursor-help` | `cursor: help` |
| `.u-cursor-not-allowed` | `cursor: not-allowed` |
| `.u-cursor-none` | `cursor: none` |
| `.u-cursor-grab` | `cursor: grab` |
| `.u-cursor-grabbing` | `cursor: grabbing` |

## Pointer Events

```html
<div class="u-pointer-events-none">Click through me</div>
<div class="u-pointer-events-auto">Normal clicking</div>
```

| Class | CSS |
|-------|-----|
| `.u-pointer-events-none` | `pointer-events: none` |
| `.u-pointer-events-auto` | `pointer-events: auto` |

## User Select

```html
<p class="u-select-none">Can't select this text</p>
<code class="u-select-all">Select all on click</code>
```

| Class | CSS |
|-------|-----|
| `.u-select-none` | `user-select: none` |
| `.u-select-text` | `user-select: text` |
| `.u-select-all` | `user-select: all` |
| `.u-select-auto` | `user-select: auto` |

## Gap Utilities

Gap utilities are in the **spacing module**:

```scss
@use '@pithyjs/design-system/spacing/styles';
```

```html
<div class="u-flex u-gap-md">...</div>
<div class="u-grid u-gap-lg">...</div>
<div class="u-row-gap-sm u-col-gap-md">...</div>
```

## Examples

### Card Layout

```html
<article class="u-flex u-flex-col u-gap-sm">
  <img src="..." alt="..." />
  <div class="u-grow">Content fills available space</div>
  <footer class="u-flex u-justify-between">
    <span>Left</span>
    <span>Right</span>
  </footer>
</article>
```

### Responsive Grid

```html
<div class="u-grid u-grid-cols-3 u-gap-lg">
  <aside>Sidebar</aside>
  <main class="u-col-span-2">Main content</main>
</div>
```

### Navigation

```html
<nav class="u-flex u-justify-between u-items-center">
  <a href="/" class="u-shrink-0">Logo</a>
  <ul class="u-hstack u-gap-md">
    <li><a href="/about">About</a></li>
    <li><a href="/contact">Contact</a></li>
  </ul>
</nav>
```

### Holy Grail Layout

```html
<div class="u-grid u-grid-rows-3" style="min-height: 100vh">
  <header>Header</header>
  <main class="u-grow">Content</main>
  <footer>Footer</footer>
</div>
```

## Z-Index Tokens

Semantic z-index layer system with extensibility gaps.

### Layer Scale

| Token | CSS Variable | Value | Usage |
|-------|-------------|-------|-------|
| base | `--z-base` | `0` | Default document flow |
| raised | `--z-raised` | `10` | Sticky headers, elevated cards |
| sticky | `--z-sticky` | `20` | Sticky elements in scroll containers |
| dropdown | `--z-dropdown` | `100` | Dropdown menus, select options |
| popover | `--z-popover` | `150` | Floating panels, toolbars |
| tooltip | `--z-tooltip` | `200` | Tooltips, hints |
| toast | `--z-toast` | `300` | Notifications, snackbars |
| overlay | `--z-overlay` | `400` | Backdrops, scrims |
| modal | `--z-modal` | `500` | Modal dialogs, sheets |
| critical | `--z-critical` | `600` | Skip links, a11y announcements |

### Offset Utilities

| Token | CSS Variable | Value |
|-------|-------------|-------|
| below | `--z-below` | `-1` |
| above | `--z-above` | `1` |

### Z-Index Utility Classes

```html
<div class="u-z-modal">Modal content</div>
<div class="u-z-overlay">Backdrop</div>
<div class="u-isolate">Isolated stacking context</div>
```

### SCSS Functions

```scss
@use '@pithyjs/design-system/layout/styles/zindex' as z;

.modal {
  // Get raw value
  z-index: z.z(modal);  // → 500

  // Or use CSS variable reference
  z-index: z.z-var(modal);  // → var(--z-modal)
}
```

## Blur Tokens

Backdrop blur levels for glassmorphism effects.

### Blur Levels

| Token | CSS Variable | Value |
|-------|-------------|-------|
| none | `--blur-none` | `0px` |
| xs | `--blur-xs` | `2px` |
| sm | `--blur-sm` | `4px` |
| md | `--blur-md` | `8px` |
| lg | `--blur-lg` | `16px` |
| xl | `--blur-xl` | `24px` |

### Semantic Aliases

| Token | CSS Variable | Value |
|-------|-------------|-------|
| content | `--blur-content` | `4px` |
| backdrop | `--blur-backdrop` | `var(--blur-md)` |
| glass | `--blur-glass` | `var(--blur-lg)` |

### Blur Utility Classes

```html
<div class="u-blur-md">Frosted glass</div>
<div class="u-blur-glass">Heavy glassmorphism</div>
<div class="u-content-blur">Blurred content (loading state)</div>
```

### SCSS Functions & Mixins

```scss
@use '@pithyjs/design-system/layout/styles/blur' as blur;

.glass-card {
  // Use the backdrop mixin (includes webkit prefix)
  @include blur.backdrop(lg);

  // Or get raw value
  backdrop-filter: blur(blur.blur(md));  // → blur(8px)

  // Or use CSS variable reference
  backdrop-filter: blur(blur.blur-var(glass));  // → blur(var(--blur-glass))
}
```

### Accessibility

Blur is automatically disabled for users with `prefers-reduced-motion: reduce`:

```scss
@media (prefers-reduced-motion: reduce) {
  :root {
    --blur-xs: 0px;
    --blur-sm: 0px;
    // ... all blur tokens reset to 0
  }
}
```

## Examples

### Modal with Glassmorphic Backdrop

```html
<div class="u-z-overlay u-blur-backdrop" style="position: fixed; inset: 0; background: rgba(0,0,0,0.4)">
  <div class="u-z-modal" style="position: fixed; ...">
    Modal content
  </div>
</div>
```

### Floating Navigation

```scss
.floating-nav {
  position: fixed;
  @include blur.backdrop(md);
  background: rgba(255, 255, 255, 0.9);
  z-index: z.z-var(raised);
}
```
