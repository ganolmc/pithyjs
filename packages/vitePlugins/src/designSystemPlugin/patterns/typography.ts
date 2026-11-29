/** @codex
{
  "id": "pithy.vite-plugin-design-system.patterns.typography",
  "title": "Typography Utility Patterns",
  "category": "plugin",
  "description": "Typography utility pattern generator for font sizes, weights, and line heights.",
  "since": "0.0.1",
  "stability": "experimental",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "patterns.test.ts" },
    "integration": { "required": false, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import type { UtilityPattern } from '../types';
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
  DISPLAY_SIZES,
  PROSE_SIZES,
  FONT_SIZE_VALUES,
  FONT_WEIGHT_VALUES,
  LINE_HEIGHT_VALUES,
  LETTER_SPACING_VALUES,
  TEXT_WRAP_VALUES,
  WHITESPACE_VALUES,
  VERTICAL_ALIGN_VALUES,
} from '@pithyjs/design-system/typography';

// Build patterns from token arrays
const fontFamilyPattern = FONT_FAMILIES.join('|');
const fontSizePattern = FONT_SIZES.join('|');
const fontWeightPattern = FONT_WEIGHTS.join('|');
const lineHeightPattern = LINE_HEIGHTS.join('|');
const letterSpacingPattern = LETTER_SPACINGS.join('|');
const textAlignPattern = TEXT_ALIGNS.join('|');
const textWrapPattern = TEXT_WRAPS.join('|');
const whitespacePattern = WHITESPACES.join('|');
const verticalAlignPattern = VERTICAL_ALIGNS.join('|');
const displaySizePattern = DISPLAY_SIZES.join('|');
const proseSizePattern = PROSE_SIZES.join('|');

/**
 * Font-size SCALE LEVELS are not always spelled the same as the CSS custom
 * properties the design system emits. The step-0 level is called `base` in
 * `FONT_SIZES` (and in the `u-text-base` class name, which is public API), but
 * `typographyCssVars()` emits it as `--font-size-body`. Emitting
 * `var(--font-size-base)` therefore referenced a property that is never defined,
 * so every `u-text-base` silently fell back to its hardcoded literal.
 *
 * Any level absent from this map emits `--font-size-<level>` unchanged.
 */
const FONT_SIZE_VAR_NAME: Partial<Record<(typeof FONT_SIZES)[number], string>> =
  {
    base: 'body',
  };

/** Resolve a font-size level to the CSS custom property the design system emits. */
function fontSizeVar(size: (typeof FONT_SIZES)[number]): string {
  return `--font-size-${FONT_SIZE_VAR_NAME[size] ?? size}`;
}

/**
 * Subtrees `.u-prose` keeps its hands off: anything marked `.u-not-prose`, plus
 * any nested ui-kit component ROOT and its internals — a component owns its own
 * box. Prose's own `.ui-prose` hook is exempted; it IS the prose root.
 *
 * MIRROR of `$_prose-exclude` in
 * `packages/design-system/src/typography/styles/utilities/_text.scss`, where the
 * five shapes (every term anchored under `.u-prose` / bare + descendant /
 * prefix-anchored attribute match / `:not(:has(.u-prose))` on the descendant
 * terms so a nested `<Prose>` keeps its treatment / the accepted depth bleed)
 * are each explained against the defect they close. Both copies are pinned by
 * `packages/ui-kit/tests/prose-selectors.test.ts` — change one and that suite
 * fails.
 */
const PROSE_EXCLUDE =
  '.u-prose .u-not-prose, .u-prose .u-not-prose *, ' +
  '.u-prose [class^="ui-"]:not(.ui-prose), .u-prose [class*=" ui-"]:not(.ui-prose), ' +
  '.u-prose [class^="ui-"]:not(.ui-prose):not(:has(.u-prose)) *, .u-prose [class*=" ui-"]:not(.ui-prose):not(:has(.u-prose)) *';

/**
 * CSS for the `.u-prose` long-form container.
 *
 * MIRROR — the canonical source is the SCSS utility at
 * `packages/design-system/src/typography/styles/utilities/_text.scss`
 * (`.u-prose`). This generator exists because apps consume utilities through
 * `virtual:pithy-design-system` and never compile that SCSS; the two must be
 * kept in sync, exactly as every other utility in this file mirrors its SCSS
 * counterpart. See the block comment above `.u-prose` there for why the rhythm
 * is expressed in `em` rather than `--space-*` tokens, and why BOTH `:where()`
 * and `PROSE_EXCLUDE` are load-bearing: the first covers the properties a
 * nested component declares, the second the ones it does not.
 */
function proseCSS(className: string): string {
  // Zero-specificity descendant selector, minus the excluded subtrees.
  const el = (selector: string): string =>
    `.${className} :where(${selector}):not(:where(${PROSE_EXCLUDE}))`;

  return `.${className} {
  max-inline-size: 65ch;
  font-size: var(--font-size-body);
  line-height: var(--line-height-body);
}
${el('h1')} { margin-block-start: 0; margin-block-end: 0.75em; }
${el('h2')} { margin-block-start: 1.5em; margin-block-end: 0.75em; }
${el('h3')} { margin-block-start: 1.25em; margin-block-end: 0.5em; }
${el('h4, h5, h6')} { margin-block-start: 1em; margin-block-end: 0.5em; }
${el('p')} { margin-block-end: 1.25em; }
${el('ul, ol')} { margin-block-end: 1.25em; padding-inline-start: 1.5em; }
${el('li')} { margin-block-end: 0.5em; }
${el('li > ul, li > ol')} { margin-block: 0.5em; }
${el('hr')} { margin-block: 2.5em; border: 0; border-block-start: var(--border-width-hairline) var(--border-style-solid) var(--color-divider); }
${el('a')} { color: var(--color-primary); text-decoration: underline; text-decoration-color: var(--color-primary); text-decoration-thickness: var(--border-width-hairline); text-underline-offset: 0.15em; text-decoration-skip-ink: auto; }
${el('a')}:hover, ${el('a')}:focus-visible { color: var(--color-primary-hover); text-decoration-color: var(--color-primary-hover); }
${el('a')}:focus-visible { outline: none; box-shadow: 0 0 0 var(--focus-ring-offset) var(--color-surface, #fff), 0 0 0 calc(var(--focus-ring-offset) + var(--focus-ring-width)) var(--ring-color, var(--color-primary)); }
@media (forced-colors: active) {
  ${el('a')}:focus-visible { outline: var(--focus-ring-width) solid Highlight; outline-offset: var(--focus-ring-offset); }
}
@media (prefers-reduced-motion: no-preference) {
  ${el('a')} { transition: var(--motion-transition-color), text-decoration-color var(--motion-duration-normal) var(--motion-easing-standard); }
}
${el('strong, b')} { font-weight: var(--font-weight-semibold); }
${el('em, i')} { font-style: italic; }
${el('code')} { font-family: var(--font-family-mono); font-size: var(--inline-code-font-size); padding-block: var(--inline-code-padding-block); padding-inline: var(--inline-code-padding-inline); margin-inline: var(--inline-code-margin-inline); background-color: var(--color-surface-variant); border: var(--border-width-hairline) var(--border-style-solid) var(--color-border); border-radius: var(--radius-xs); overflow-wrap: break-word; }
${el('pre code')} { padding: 0; margin-inline: 0; background-color: transparent; border: 0; border-radius: 0; font-size: inherit; }
${el('pre')} { margin-block: 1.5em; padding-block: 1em; padding-inline: 1.25em; font-family: var(--font-family-mono); font-size: 0.875em; background-color: var(--color-surface-variant); border: var(--border-width-hairline) var(--border-style-solid) var(--color-border); border-radius: var(--radius-md); overflow-x: auto; }
${el('blockquote')} { margin-block: 1.5em; margin-inline: 0; padding-block: 0.25em; padding-inline-start: 1.25em; border-inline-start: var(--border-width-medium) var(--border-style-solid) var(--color-primary); color: var(--color-text-muted); font-style: italic; }
${el('blockquote > :last-child')} { margin-block-end: 0; }
${el('img, video')} { display: block; max-inline-size: 100%; block-size: auto; margin-block: 1.5em; border-radius: var(--radius-md); }
${el('figure')} { margin-block: 1.5em; margin-inline: 0; }
${el('figure > img, figure > video')} { margin-block: 0; }
${el('figcaption')} { margin-block-start: 0.75em; font-size: 0.875em; color: var(--color-text-muted); text-align: center; }
${el('table')} { inline-size: 100%; margin-block: 1.5em; border-collapse: collapse; }
${el('caption')} { margin-block-end: 0.5em; color: var(--color-text-muted); font-size: 0.875em; text-align: start; }
${el('th, td')} { padding-block: 0.5em; padding-inline: 0.75em; border-block-end: var(--border-width-hairline) var(--border-style-solid) var(--color-border); text-align: start; vertical-align: top; }
${el('thead th')} { border-block-end: var(--border-width-thin) var(--border-style-solid) var(--color-border); font-weight: var(--font-weight-semibold); }
${el('tbody tr:last-child > *')} { border-block-end: 0; }
${el('dl')} { margin-block-end: 1.25em; }
${el('dt')} { margin-block-start: 1em; font-weight: var(--font-weight-semibold); }
${el('dd')} { margin-block-start: 0.25em; margin-inline-start: 1.5em; color: var(--color-text-muted); }
/* Container edges — MUST STAY LAST. Same (0,1,0) specificity as every element
   rule above, so the later rule wins. Emitted before them, a leading <pre> /
   <blockquote> / <figure> / <img> / <table> had its own margin-block re-applied
   and sat with a top gap instead of flush. Mirrors the trailing block in
   _text.scss. */
.${className} > :where(:first-child):not(:where(.u-not-prose)) { margin-block-start: 0; }
.${className} > :where(:last-child):not(:where(.u-not-prose)) { margin-block-end: 0; }`;
}

export const typographyPatterns: UtilityPattern[] = [
  // ============================================
  // Font Family: u-font-body, u-font-heading, u-font-mono
  // ============================================
  {
    name: 'font-family',
    category: 'typography',
    pattern: new RegExp(`^u-font-(${fontFamilyPattern})$`),
    generate: (className, match) => {
      const family = match[1];
      return `.${className} {
  font-family: var(--font-family-${family}) !important;
}`;
    },
  },

  // ============================================
  // Font Size: u-text-xs, u-text-sm, u-text-base, etc.
  // ============================================
  {
    name: 'text-size',
    category: 'typography',
    pattern: new RegExp(`^u-text-(${fontSizePattern})$`),
    generate: (className, match) => {
      const size = match[1] as keyof typeof FONT_SIZE_VALUES;
      // Use CSS variables for fluid support, with static fallback
      return `.${className} {
  font-size: var(${fontSizeVar(size)}, ${FONT_SIZE_VALUES[size].value}) !important;
}`;
    },
  },

  // ============================================
  // Font Weight: u-font-thin, u-font-normal, u-font-bold, etc.
  // ============================================
  {
    name: 'font-weight',
    category: 'typography',
    pattern: new RegExp(`^u-font-(${fontWeightPattern})$`),
    generate: (className, match) => {
      const weight = match[1] as keyof typeof FONT_WEIGHT_VALUES;
      return `.${className} {
  font-weight: ${FONT_WEIGHT_VALUES[weight]} !important;
}`;
    },
  },

  // ============================================
  // Line Height: u-leading-none, u-leading-tight, u-leading-normal, etc.
  // ============================================
  {
    name: 'line-height',
    category: 'typography',
    pattern: new RegExp(`^u-leading-(${lineHeightPattern})$`),
    generate: (className, match) => {
      const height = match[1] as keyof typeof LINE_HEIGHT_VALUES;
      return `.${className} {
  line-height: ${LINE_HEIGHT_VALUES[height]} !important;
}`;
    },
  },

  // ============================================
  // Letter Spacing: u-tracking-tighter, u-tracking-normal, u-tracking-wide, etc.
  // ============================================
  {
    name: 'letter-spacing',
    category: 'typography',
    pattern: new RegExp(`^u-tracking-(${letterSpacingPattern})$`),
    generate: (className, match) => {
      const spacing = match[1] as keyof typeof LETTER_SPACING_VALUES;
      return `.${className} {
  letter-spacing: ${LETTER_SPACING_VALUES[spacing]} !important;
}`;
    },
  },

  // ============================================
  // Text Alignment: u-text-left, u-text-center, u-text-right, u-text-justify
  // ============================================
  {
    name: 'text-align',
    category: 'typography',
    pattern: new RegExp(`^u-text-(${textAlignPattern})$`),
    generate: (className, match) => {
      const align = match[1];
      return `.${className} {
  text-align: ${align} !important;
}`;
    },
  },

  // ============================================
  // Text Transform: u-uppercase, u-lowercase, u-capitalize, u-normal-case
  // ============================================
  {
    name: 'text-transform-uppercase',
    category: 'typography',
    pattern: /^u-uppercase$/,
    generate: className => `.${className} {
  text-transform: uppercase !important;
}`,
  },
  {
    name: 'text-transform-lowercase',
    category: 'typography',
    pattern: /^u-lowercase$/,
    generate: className => `.${className} {
  text-transform: lowercase !important;
}`,
  },
  {
    name: 'text-transform-capitalize',
    category: 'typography',
    pattern: /^u-capitalize$/,
    generate: className => `.${className} {
  text-transform: capitalize !important;
}`,
  },
  {
    name: 'text-transform-none',
    category: 'typography',
    pattern: /^u-normal-case$/,
    generate: className => `.${className} {
  text-transform: none !important;
}`,
  },

  // ============================================
  // Text Decoration: u-underline, u-line-through, u-no-underline
  // ============================================
  {
    name: 'text-decoration-underline',
    category: 'typography',
    pattern: /^u-underline$/,
    generate: className => `.${className} {
  text-decoration: underline !important;
  text-decoration-thickness: 0.0625em;
  text-underline-offset: 0.125em;
}`,
  },
  {
    name: 'text-decoration-line-through',
    category: 'typography',
    pattern: /^u-line-through$/,
    generate: className => `.${className} {
  text-decoration: line-through !important;
}`,
  },
  {
    name: 'text-decoration-none',
    category: 'typography',
    pattern: /^u-no-underline$/,
    generate: className => `.${className} {
  text-decoration: none !important;
}`,
  },

  // ============================================
  // Text Wrap: u-text-wrap, u-text-nowrap, u-text-balance, u-text-pretty
  // ============================================
  {
    name: 'text-wrap',
    category: 'typography',
    pattern: new RegExp(`^u-text-(${textWrapPattern})$`),
    generate: (className, match) => {
      const wrap = match[1] as keyof typeof TEXT_WRAP_VALUES;
      const value = TEXT_WRAP_VALUES[wrap];
      // nowrap needs white-space fallback for older browsers
      if (wrap === 'nowrap') {
        return `.${className} {
  text-wrap: ${value} !important;
  white-space: nowrap;
}`;
      }
      return `.${className} {
  text-wrap: ${value} !important;
}`;
    },
  },

  // ============================================
  // Truncation: u-truncate
  // ============================================
  {
    name: 'truncate',
    category: 'typography',
    pattern: /^u-truncate$/,
    generate: className => `.${className} {
  overflow: hidden !important;
  text-overflow: ellipsis !important;
  white-space: nowrap !important;
}`,
  },

  // ============================================
  // Line Clamp: u-line-clamp-1, u-line-clamp-2, u-line-clamp-3, u-line-clamp-4
  // ============================================
  {
    name: 'line-clamp',
    category: 'typography',
    pattern: /^u-line-clamp-([1-4])$/,
    generate: (className, match) => {
      const lines = match[1];
      return `.${className} {
  display: -webkit-box !important;
  -webkit-line-clamp: ${lines} !important;
  -webkit-box-orient: vertical !important;
  overflow: hidden !important;
}`;
    },
  },

  // ============================================
  // Whitespace: u-whitespace-normal, u-whitespace-nowrap, u-whitespace-pre, etc.
  // ============================================
  {
    name: 'whitespace',
    category: 'typography',
    pattern: new RegExp(`^u-whitespace-(${whitespacePattern})$`),
    generate: (className, match) => {
      const value = match[1] as keyof typeof WHITESPACE_VALUES;
      return `.${className} {
  white-space: ${WHITESPACE_VALUES[value]} !important;
}`;
    },
  },

  // ============================================
  // Word Break: u-break-normal, u-break-words, u-break-all
  // ============================================
  {
    name: 'break-normal',
    category: 'typography',
    pattern: /^u-break-normal$/,
    generate: className => `.${className} {
  overflow-wrap: normal !important;
  word-break: normal !important;
}`,
  },
  {
    name: 'break-words',
    category: 'typography',
    pattern: /^u-break-words$/,
    generate: className => `.${className} {
  overflow-wrap: break-word !important;
}`,
  },
  {
    name: 'break-all',
    category: 'typography',
    pattern: /^u-break-all$/,
    generate: className => `.${className} {
  word-break: break-all !important;
}`,
  },

  // ============================================
  // Vertical Alignment: u-align-baseline, u-align-top, u-align-middle, etc.
  // ============================================
  {
    name: 'vertical-align',
    category: 'typography',
    pattern: new RegExp(`^u-align-(${verticalAlignPattern})$`),
    generate: (className, match) => {
      const align = match[1] as keyof typeof VERTICAL_ALIGN_VALUES;
      return `.${className} {
  vertical-align: ${VERTICAL_ALIGN_VALUES[align]} !important;
}`;
    },
  },

  // ============================================
  // Display Text: u-display-1, u-display-2, u-display-3, u-display-4
  // Note: These use internal d1, d2, d3, d4 tokens but CSS classes use 1, 2, 3, 4
  // ============================================
  {
    name: 'display-text',
    category: 'typography',
    pattern: new RegExp(`^u-display-(${displaySizePattern})$`),
    generate: (className, match) => {
      const level = match[1];
      // CSS values match the SCSS implementation
      const configs: Record<
        string,
        { size: string; lineHeight: number; weight: number; spacing: string }
      > = {
        '1': {
          size: 'clamp(2.5rem, 5vw, 4rem)',
          lineHeight: 1.1,
          weight: 700,
          spacing: '-0.025em',
        },
        '2': {
          size: 'clamp(2rem, 4vw, 3.5rem)',
          lineHeight: 1.15,
          weight: 700,
          spacing: '-0.02em',
        },
        '3': {
          size: 'clamp(1.75rem, 3vw, 3rem)',
          lineHeight: 1.2,
          weight: 600,
          spacing: '-0.015em',
        },
        '4': {
          size: 'clamp(1.5rem, 2.5vw, 2.5rem)',
          lineHeight: 1.25,
          weight: 600,
          spacing: '-0.01em',
        },
      };
      const config = configs[level];
      return `.${className} {
  font-size: ${config.size} !important;
  line-height: ${config.lineHeight} !important;
  font-weight: ${config.weight} !important;
  letter-spacing: ${config.spacing} !important;
}`;
    },
  },

  // ============================================
  // Prose: u-prose, u-prose-sm, u-prose-lg, u-prose-xl
  // ============================================
  {
    name: 'prose',
    category: 'typography',
    pattern: /^u-prose$/,
    generate: className => proseCSS(className),
  },
  {
    // `.u-not-prose` is a MARKER class, not a style: it only ever appears inside
    // prose's `:not()` exclusion list. It still has to be registered, or the JIT
    // extractor scans it out of source, finds no matching pattern, and reports it
    // as an unknown utility on every build. Emits a comment on purpose — there
    // are no declarations to make.
    name: 'not-prose',
    category: 'typography',
    pattern: /^u-not-prose$/,
    generate: className =>
      `/* .${className} — marker class consumed by .u-prose's exclusion list; intentionally no declarations */`,
  },
  {
    name: 'prose-size',
    category: 'typography',
    pattern: new RegExp(`^u-prose-(${proseSizePattern})$`),
    generate: (className, match) => {
      const size = match[1];
      const configs: Record<string, { fontSize: string; maxWidth: string }> = {
        sm: { fontSize: '0.875rem', maxWidth: '60ch' },
        lg: { fontSize: '1.125rem', maxWidth: '70ch' },
        xl: { fontSize: '1.25rem', maxWidth: '75ch' },
      };
      const config = configs[size];
      return `.${className} {
  font-size: ${config.fontSize} !important;
  max-inline-size: ${config.maxWidth} !important;
}`;
    },
  },

  // ============================================
  // Text Utility States: u-text-muted, u-text-disabled
  // ============================================
  {
    name: 'text-muted',
    category: 'typography',
    pattern: /^u-text-muted$/,
    generate: className => `.${className} {
  opacity: 0.7 !important;
}`,
  },
  {
    name: 'text-disabled',
    category: 'typography',
    pattern: /^u-text-disabled$/,
    generate: className => `.${className} {
  opacity: 0.5 !important;
  cursor: not-allowed !important;
}`,
  },

  // ============================================
  // Font Smoothing: u-antialiased, u-subpixel-antialiased
  // ============================================
  {
    name: 'antialiased',
    category: 'typography',
    pattern: /^u-antialiased$/,
    generate: className => `.${className} {
  -webkit-font-smoothing: antialiased !important;
  -moz-osx-font-smoothing: grayscale !important;
}`,
  },
  {
    name: 'subpixel-antialiased',
    category: 'typography',
    pattern: /^u-subpixel-antialiased$/,
    generate: className => `.${className} {
  -webkit-font-smoothing: auto !important;
  -moz-osx-font-smoothing: auto !important;
}`,
  },
];
