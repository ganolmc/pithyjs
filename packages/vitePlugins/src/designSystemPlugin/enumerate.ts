/** @codex
{
  "id": "pithy.vite-plugin-design-system.enumerate",
  "title": "All Utility Enumerator",
  "category": "plugin",
  "description": "Enumerates all possible utility class names from the design system token definitions.",
  "since": "0.0.1",
  "stability": "experimental",
  "testing": {
    "unit": { "required": false, "covered": false },
    "integration": { "required": true, "covered": true, "file": "integration.test.ts" },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import {
  ALL_TOKENS,
  TEXT_COLOR_TOKENS,
  STATE_VARIANT_TOKENS,
  COLOR_STATES,
} from '@pithyjs/design-system/colors';
import {
  SPACING_SIZES,
  SEMANTIC_PADDING,
  SEMANTIC_GAP,
} from '@pithyjs/design-system/spacing';
import { CONTAINER_BREAKPOINT_NAMES } from '@pithyjs/design-system/layout';
import {
  SEMANTIC_BORDERS,
  BORDER_WIDTH_LEVELS,
  BORDER_STYLE_TYPES,
  RING_WIDTH_LEVELS,
  RING_OFFSET_LEVELS,
  RING_COLOR_LEVELS,
} from '@pithyjs/design-system/borders';
import {
  FONT_FAMILIES,
  FONT_SIZES,
  FONT_WEIGHTS,
  LINE_HEIGHTS,
  LETTER_SPACINGS,
  TEXT_ALIGNS,
  TEXT_WRAPS,
  WHITESPACES,
  VERTICAL_ALIGNS,
  PROSE_SIZES,
} from '@pithyjs/design-system/typography';
import {
  DISPLAY_VALUES,
  FLEX_DIRECTION_VALUES,
  FLEX_WRAP_VALUES,
  JUSTIFY_VALUES,
  ALIGN_ITEMS_VALUES,
  ALIGN_CONTENT_VALUES,
  ALIGN_SELF_VALUES,
  FLEX_SHORTHAND_VALUES,
  GRID_FLOW_VALUES,
  PLACE_CONTENT_VALUES,
  PLACE_ITEMS_VALUES,
  PLACE_SELF_VALUES,
  CURSOR_VALUES,
} from './patterns/layout';
import { RADIUS_SIZES } from '@pithyjs/design-system/radius';
import {
  ICON_SIZE_LEVELS,
  ICON_BUTTON_LEVELS,
  ICON_STROKE_LEVELS,
} from '@pithyjs/design-system/iconography';
import { SHADOW_LEVELS, SHADOW_SIZES } from '@pithyjs/design-system/shadows';
import {
  DURATION_LEVELS,
  EASING_NAMES,
  ANIMATION_PATTERNS,
  TRANSITION_PROPERTIES,
} from '@pithyjs/design-system/motion';
import { CONTROL_SIZES } from './patterns/a11y';
import { LIFT_SIZES } from './patterns/shadows';
import { DELAY_LEVELS } from './patterns/motion';

/**
 * Enumerate all possible utility class names from the design system tokens.
 *
 * Used to generate "full" CSS for bundle size comparison against tree-shaken output.
 * This is computed once and cached.
 */
/** @codexApi {"parent":"pithy.vite-plugin-design-system.enumerate","name":"enumerateAllUtilities","stability":"experimental","signature":"() => Set<string>"} */
export function enumerateAllUtilities(): Set<string> {
  const all = new Set<string>();

  // ── Colors ──────────────────────────────────────────────
  //
  // Backgrounds from ALL_TOKENS, text from TEXT_COLOR_TOKENS — the same split
  // `$text-color-tokens` makes in the SCSS emitter, from the same `textSafe`
  // flag in tokens.json.
  //
  // This used to build both from ALL_TOKENS, which made the plugin a SECOND
  // utility emitter that disagreed with the first: the six
  // `u-text-categorical-*` classes were removed from the SCSS for being a
  // utility whose only purpose is to set text to a colour solved against a
  // non-text floor, and this path kept shipping them — the path every app uses.
  for (const token of ALL_TOKENS) {
    all.add(`u-bg-${token}`);
  }
  for (const token of TEXT_COLOR_TOKENS) {
    all.add(`u-text-${token}`);
  }

  // Transparent background
  all.add('u-bg-transparent');

  // Border color tokens (exclude overlapping semantic borders)
  const semanticBorderSet = new Set<string>(SEMANTIC_BORDERS);
  for (const token of ALL_TOKENS) {
    if (!semanticBorderSet.has(token)) {
      all.add(`u-border-${token}`);
    }
  }

  // State variant colors
  for (const state of COLOR_STATES) {
    for (const token of STATE_VARIANT_TOKENS) {
      all.add(`u-${state}:bg-${token}`);
      all.add(`u-${state}:text-${token}`);
      all.add(`u-${state}:border-${token}`);
    }
  }

  // ── Spacing ─────────────────────────────────────────────
  const sides = ['t', 'r', 'b', 'l'] as const;
  const axes = ['x', 'y'] as const;
  const negSizes = ['xs', 'sm', 'md', 'lg'] as const;

  for (const size of SPACING_SIZES) {
    all.add(`u-p-${size}`);
    all.add(`u-m-${size}`);
    all.add(`u-gap-${size}`);
    all.add(`u-row-gap-${size}`);
    all.add(`u-col-gap-${size}`);
    for (const s of sides) {
      all.add(`u-p${s}-${size}`);
      all.add(`u-m${s}-${size}`);
    }
    for (const a of axes) {
      all.add(`u-p${a}-${size}`);
      all.add(`u-m${a}-${size}`);
    }
  }

  // Semantic padding
  for (const sem of SEMANTIC_PADDING) {
    all.add(`u-p-${sem}`);
  }

  // Auto margins
  all.add('u-m-auto');
  for (const s of sides) all.add(`u-m${s}-auto`);
  for (const a of axes) all.add(`u-m${a}-auto`);

  // Negative margins
  for (const s of sides) {
    for (const size of negSizes) {
      all.add(`u-m${s}-${size}-neg`);
    }
  }

  // Semantic gap
  for (const sem of SEMANTIC_GAP) {
    all.add(`u-gap-${sem}`);
  }

  // Stack and inline flow
  for (const size of ['xs', 'sm', 'md', 'lg', 'xl']) {
    all.add(`u-stack-${size}`);
  }
  all.add('u-stack');

  for (const size of ['xs', 'sm', 'md', 'lg']) {
    all.add(`u-inline-${size}`);
  }
  all.add('u-inline');

  // Section
  all.add('u-section');
  all.add('u-section-top');
  all.add('u-section-bottom');

  // ── Borders ─────────────────────────────────────────────
  for (const sem of SEMANTIC_BORDERS) {
    all.add(`u-border-${sem}`);
  }

  for (const width of BORDER_WIDTH_LEVELS) {
    all.add(`u-border-${width}`);
    for (const s of sides) all.add(`u-border-${s}-${width}`);
    for (const a of axes) all.add(`u-border-${a}-${width}`);
    for (const la of ['inline', 'block']) all.add(`u-border-${la}-${width}`);
    for (const le of [
      'inline-start',
      'inline-end',
      'block-start',
      'block-end',
    ]) {
      all.add(`u-border-${le}-${width}`);
    }
  }

  // Side-specific semantic borders
  for (const s of sides) {
    for (const sem of SEMANTIC_BORDERS) {
      all.add(`u-border-${s}-${sem}`);
    }
  }

  // Border styles
  for (const style of BORDER_STYLE_TYPES) {
    if (style !== 'none') all.add(`u-border-style-${style}`);
  }

  // Divide
  all.add('u-divide-y');
  all.add('u-divide-x');
  for (const width of BORDER_WIDTH_LEVELS) {
    all.add(`u-divide-y-${width}`);
    all.add(`u-divide-x-${width}`);
  }

  // Ring
  all.add('u-ring');
  all.add('u-ring-visible');
  all.add('u-ring-inset');
  all.add('u-ring-inset-visible');
  all.add('u-ring-offset');

  for (const w of RING_WIDTH_LEVELS) {
    if (w !== 'none' && w !== 'default') all.add(`u-ring-${w}`);
  }
  for (const o of RING_OFFSET_LEVELS) {
    if (o !== 'default') all.add(`u-ring-offset-${o}`);
  }
  for (const c of RING_COLOR_LEVELS) {
    all.add(`u-ring-${c}`);
  }
  // Aliases added to the ring-color pattern beyond RING_COLOR_LEVELS
  all.add('u-ring-danger');
  all.add('u-ring-secondary');
  all.add('u-ring-tertiary');

  // Border color utilities
  for (const c of [
    'default',
    'divider',
    'primary',
    'secondary',
    'tertiary',
    'danger',
    'success',
    'warning',
    'info',
    'focus',
  ]) {
    all.add(`u-border-color-${c}`);
  }

  // Border reset
  all.add('u-border-0');
  for (const s of sides) all.add(`u-border-${s}-0`);

  // ── Typography ──────────────────────────────────────────
  for (const f of FONT_FAMILIES) all.add(`u-font-${f}`);
  for (const s of FONT_SIZES) all.add(`u-text-${s}`);
  for (const w of FONT_WEIGHTS) all.add(`u-font-${w}`);
  for (const h of LINE_HEIGHTS) all.add(`u-leading-${h}`);
  for (const s of LETTER_SPACINGS) all.add(`u-tracking-${s}`);
  for (const a of TEXT_ALIGNS) all.add(`u-text-${a}`);
  for (const w of TEXT_WRAPS) all.add(`u-text-${w}`);
  for (const w of WHITESPACES) all.add(`u-whitespace-${w}`);
  for (const a of VERTICAL_ALIGNS) all.add(`u-align-${a}`);

  // Text transforms
  all.add('u-uppercase');
  all.add('u-lowercase');
  all.add('u-capitalize');
  all.add('u-normal-case');

  // Text decoration
  all.add('u-underline');
  all.add('u-line-through');
  all.add('u-no-underline');

  // Truncation & clamping
  all.add('u-truncate');
  for (let i = 1; i <= 4; i++) all.add(`u-line-clamp-${i}`);

  // Word break
  all.add('u-break-normal');
  all.add('u-break-words');
  all.add('u-break-all');

  // Display text
  for (let i = 1; i <= 4; i++) all.add(`u-display-${i}`);

  // Prose
  all.add('u-prose');
  all.add('u-not-prose');
  for (const s of PROSE_SIZES) all.add(`u-prose-${s}`);

  // Text utility states
  all.add('u-text-muted');
  all.add('u-text-disabled');

  // Font smoothing
  all.add('u-antialiased');
  all.add('u-subpixel-antialiased');

  // ── Layout ────────────────────────────────────────────
  // Display
  for (const key of Object.keys(DISPLAY_VALUES)) all.add(`u-${key}`);

  // Flex direction, wrap, shorthand
  for (const key of Object.keys(FLEX_DIRECTION_VALUES))
    all.add(`u-flex-${key}`);
  for (const key of Object.keys(FLEX_WRAP_VALUES)) all.add(`u-flex-${key}`);
  for (const key of Object.keys(FLEX_SHORTHAND_VALUES))
    all.add(`u-flex-${key}`);

  // Justify, align items/content/self
  for (const key of Object.keys(JUSTIFY_VALUES)) all.add(`u-justify-${key}`);
  for (const key of Object.keys(ALIGN_ITEMS_VALUES)) all.add(`u-items-${key}`);
  for (const key of Object.keys(ALIGN_CONTENT_VALUES))
    all.add(`u-content-${key}`);
  for (const key of Object.keys(ALIGN_SELF_VALUES)) all.add(`u-self-${key}`);

  // Flex grow/shrink/basis
  all.add('u-grow');
  all.add('u-grow-0');
  all.add('u-shrink');
  all.add('u-shrink-0');
  all.add('u-basis-auto');
  all.add('u-basis-0');
  all.add('u-basis-full');

  // Grid columns (1-12, none)
  for (let i = 1; i <= 12; i++) all.add(`u-grid-cols-${i}`);
  all.add('u-grid-cols-none');

  // Container type
  all.add('u-container-inline');

  // Auto-fit / auto-fill
  all.add('u-grid-auto-fit');
  all.add('u-grid-auto-fill');

  // Responsive container-query columns (sm/md/lg/xl × 1-12)
  for (const bp of CONTAINER_BREAKPOINT_NAMES) {
    for (let i = 1; i <= 12; i++) all.add(`u-grid-cols-${bp}-${i}`);
  }

  // Column span (1-12, full, auto)
  for (let i = 1; i <= 12; i++) all.add(`u-col-span-${i}`);
  all.add('u-col-span-full');
  all.add('u-col-auto');

  // Column start/end (1-13, auto)
  for (let i = 1; i <= 13; i++) {
    all.add(`u-col-start-${i}`);
    all.add(`u-col-end-${i}`);
  }
  all.add('u-col-start-auto');
  all.add('u-col-end-auto');

  // Grid rows (1-6, none)
  for (let i = 1; i <= 6; i++) all.add(`u-grid-rows-${i}`);
  all.add('u-grid-rows-none');

  // Row span (1-6, full, auto)
  for (let i = 1; i <= 6; i++) all.add(`u-row-span-${i}`);
  all.add('u-row-span-full');
  all.add('u-row-auto');

  // Row start/end (1-7, auto)
  for (let i = 1; i <= 7; i++) {
    all.add(`u-row-start-${i}`);
    all.add(`u-row-end-${i}`);
  }
  all.add('u-row-start-auto');
  all.add('u-row-end-auto');

  // Grid auto flow
  for (const key of Object.keys(GRID_FLOW_VALUES))
    all.add(`u-grid-flow-${key}`);

  // Place content/items/self
  for (const key of Object.keys(PLACE_CONTENT_VALUES))
    all.add(`u-place-content-${key}`);
  for (const key of Object.keys(PLACE_ITEMS_VALUES))
    all.add(`u-place-items-${key}`);
  for (const key of Object.keys(PLACE_SELF_VALUES))
    all.add(`u-place-self-${key}`);

  // Order (first, last, none, 1-12)
  all.add('u-order-first');
  all.add('u-order-last');
  all.add('u-order-none');
  for (let i = 1; i <= 12; i++) all.add(`u-order-${i}`);

  // Visibility
  all.add('u-visible');
  all.add('u-invisible');

  // Screen reader
  all.add('u-sr-only');
  all.add('u-not-sr-only');

  // Layout patterns
  all.add('u-center');
  all.add('u-vstack');
  all.add('u-hstack');

  // SmartContainer recipes & child controls
  all.add('u-sc-stack-to-row');
  all.add('u-sc-sidebar');
  all.add('u-sc-child-span');
  all.add('u-sc-child-collapse');

  // Cursor
  for (const key of Object.keys(CURSOR_VALUES)) all.add(`u-cursor-${key}`);

  // Pointer events
  all.add('u-pointer-events-none');
  all.add('u-pointer-events-auto');

  // Overflow
  for (const v of ['hidden', 'visible', 'auto', 'scroll', 'clip']) {
    all.add(`u-overflow-${v}`);
  }

  // User select
  all.add('u-select-none');
  all.add('u-select-text');
  all.add('u-select-all');
  all.add('u-select-auto');

  // ── Radius ────────────────────────────────────────────
  for (const size of RADIUS_SIZES) all.add(`u-radius-${size}`);
  all.add('u-radius-circle');
  all.add('u-radius-full');

  const radiusSides = ['t', 'b', 'l', 'r'] as const;
  const radiusCorners = ['tl', 'tr', 'bl', 'br'] as const;
  for (const side of radiusSides) {
    for (const size of RADIUS_SIZES) all.add(`u-radius-${side}-${size}`);
  }
  for (const corner of radiusCorners) {
    for (const size of RADIUS_SIZES) all.add(`u-radius-${corner}-${size}`);
  }

  // ── Iconography ───────────────────────────────────────
  for (const level of ICON_SIZE_LEVELS) all.add(`u-icon-${level}`);
  for (const level of ICON_BUTTON_LEVELS) all.add(`u-icon-button-${level}`);
  for (const level of ICON_STROKE_LEVELS) all.add(`u-icon-stroke-${level}`);

  // ── A11y ──────────────────────────────────────────────
  all.add('u-sr-only-focusable');
  all.add('u-skip-link');
  all.add('u-focus-ring');
  all.add('u-focus-ring-always');
  all.add('u-focus-ring-inset');
  all.add('u-focus-none');
  for (const size of CONTROL_SIZES) all.add(`u-control-${size}`);
  all.add('u-control');
  all.add('u-touch-target');
  all.add('u-is-disabled');
  all.add('u-is-disabled-surface');
  all.add('u-motion-safe');
  all.add('u-motion-none');
  all.add('u-forced-colors-visible');
  all.add('u-interactive');

  // ── Shadows ───────────────────────────────────────────
  for (const size of SHADOW_SIZES) all.add(`u-shadow-${size}`);
  for (const level of SHADOW_LEVELS) all.add(`u-shadow-inset-${level}`);
  all.add('u-shadow-transition');
  all.add('u-shadow-transition-fast');
  all.add('u-shadow-transition-slow');
  for (const key of Object.keys(LIFT_SIZES)) all.add(`u-lift-${key}`);
  all.add('u-lift-transition');
  all.add('u-lift-transition-fast');
  all.add('u-lift-transition-slow');
  all.add('u-shadow-lift-transition');
  all.add('u-shadow-lift-transition-fast');
  all.add('u-shadow-lift-transition-slow');

  // ── Motion ────────────────────────────────────────────
  for (const level of DURATION_LEVELS) all.add(`u-motion-${level}`);
  for (const name of EASING_NAMES) all.add(`u-ease-${name}`);
  for (const pattern of ANIMATION_PATTERNS) all.add(`u-animate-${pattern}`);
  for (const prop of TRANSITION_PROPERTIES) all.add(`u-transition-${prop}`);
  all.add('u-transition-interactive');
  all.add('u-transition-all');
  all.add('u-transition-none');
  all.add('u-animation-paused');
  all.add('u-animation-running');
  all.add('u-animation-none');
  for (const level of DELAY_LEVELS) all.add(`u-delay-${level}`);

  return all;
}
