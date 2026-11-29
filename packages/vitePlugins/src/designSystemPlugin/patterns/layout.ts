/** @codex
{
  "id": "pithy.vite-plugin-design-system.patterns.layout",
  "title": "Layout Utility Patterns",
  "category": "plugin",
  "description": "Layout utility pattern generator for display, flex, and grid properties.",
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
import { CONTAINER_BREAKPOINTS } from '@pithyjs/design-system/layout';

// ── Value Maps (matching SCSS config maps) ────────────────────────────

export const DISPLAY_VALUES: Record<string, string> = {
  block: 'block',
  inline: 'inline',
  'inline-block': 'inline-block',
  flex: 'flex',
  'inline-flex': 'inline-flex',
  grid: 'grid',
  'inline-grid': 'inline-grid',
  hidden: 'none',
  contents: 'contents',
};

export const FLEX_DIRECTION_VALUES: Record<string, string> = {
  row: 'row',
  'row-reverse': 'row-reverse',
  col: 'column',
  'col-reverse': 'column-reverse',
};

export const FLEX_WRAP_VALUES: Record<string, string> = {
  wrap: 'wrap',
  nowrap: 'nowrap',
  'wrap-reverse': 'wrap-reverse',
};

export const JUSTIFY_VALUES: Record<string, string> = {
  start: 'flex-start',
  end: 'flex-end',
  center: 'center',
  between: 'space-between',
  around: 'space-around',
  evenly: 'space-evenly',
};

export const ALIGN_ITEMS_VALUES: Record<string, string> = {
  start: 'flex-start',
  end: 'flex-end',
  center: 'center',
  baseline: 'baseline',
  stretch: 'stretch',
};

export const ALIGN_CONTENT_VALUES: Record<string, string> = {
  start: 'flex-start',
  end: 'flex-end',
  center: 'center',
  between: 'space-between',
  around: 'space-around',
  evenly: 'space-evenly',
  stretch: 'stretch',
};

export const ALIGN_SELF_VALUES: Record<string, string> = {
  auto: 'auto',
  start: 'flex-start',
  end: 'flex-end',
  center: 'center',
  baseline: 'baseline',
  stretch: 'stretch',
};

export const FLEX_SHORTHAND_VALUES: Record<string, string> = {
  '1': '1 1 0%',
  auto: '1 1 auto',
  initial: '0 1 auto',
  none: 'none',
};

export const GRID_FLOW_VALUES: Record<string, string> = {
  row: 'row',
  col: 'column',
  dense: 'dense',
  'row-dense': 'row dense',
  'col-dense': 'column dense',
};

export const PLACE_CONTENT_VALUES: Record<string, string> = {
  start: 'start',
  end: 'end',
  center: 'center',
  between: 'space-between',
  around: 'space-around',
  evenly: 'space-evenly',
  stretch: 'stretch',
};

export const PLACE_ITEMS_VALUES: Record<string, string> = {
  start: 'start',
  end: 'end',
  center: 'center',
  baseline: 'baseline',
  stretch: 'stretch',
};

export const PLACE_SELF_VALUES: Record<string, string> = {
  auto: 'auto',
  start: 'start',
  end: 'end',
  center: 'center',
  stretch: 'stretch',
};

export const Z_LAYERS: Record<string, number> = {
  base: 0,
  raised: 10,
  sticky: 20,
  dropdown: 100,
  popover: 150,
  tooltip: 200,
  toast: 300,
  overlay: 400,
  modal: 500,
  critical: 600,
};

export const Z_OFFSETS: Record<string, number> = {
  below: -1,
  above: 1,
};

export const BLUR_LEVELS: Record<string, string> = {
  none: '0px',
  xs: '2px',
  sm: '4px',
  md: '8px',
  lg: '16px',
  xl: '24px',
};

export const CURSOR_VALUES: Record<string, string> = {
  auto: 'auto',
  default: 'default',
  pointer: 'pointer',
  wait: 'wait',
  text: 'text',
  move: 'move',
  help: 'help',
  'not-allowed': 'not-allowed',
  none: 'none',
  grab: 'grab',
  grabbing: 'grabbing',
};

// ── Pattern helpers ───────────────────────────────────────────────────

function keysPattern(map: Record<string, unknown>): string {
  return Object.keys(map).join('|');
}

// ── Patterns ──────────────────────────────────────────────────────────

export const layoutPatterns: UtilityPattern[] = [
  // ── Display ─────────────────────────────────────────────
  {
    name: 'display',
    category: 'layout',
    pattern: new RegExp(`^u-(${keysPattern(DISPLAY_VALUES)})$`),
    generate: (className, match) => {
      const name = match[1];
      return `.${className} {
  display: ${DISPLAY_VALUES[name]} !important;
}`;
    },
  },

  // ── Flex Direction ──────────────────────────────────────
  {
    name: 'flex-direction',
    category: 'layout',
    pattern: new RegExp(`^u-flex-(${keysPattern(FLEX_DIRECTION_VALUES)})$`),
    generate: (className, match) => {
      const dir = match[1];
      return `.${className} {
  flex-direction: ${FLEX_DIRECTION_VALUES[dir]} !important;
}`;
    },
  },

  // ── Flex Wrap ───────────────────────────────────────────
  {
    name: 'flex-wrap',
    category: 'layout',
    pattern: new RegExp(`^u-flex-(${keysPattern(FLEX_WRAP_VALUES)})$`),
    generate: (className, match) => {
      const wrap = match[1];
      return `.${className} {
  flex-wrap: ${FLEX_WRAP_VALUES[wrap]} !important;
}`;
    },
  },

  // ── Justify Content ─────────────────────────────────────
  {
    name: 'justify-content',
    category: 'layout',
    pattern: new RegExp(`^u-justify-(${keysPattern(JUSTIFY_VALUES)})$`),
    generate: (className, match) => {
      const value = match[1];
      return `.${className} {
  justify-content: ${JUSTIFY_VALUES[value]} !important;
}`;
    },
  },

  // ── Align Items ─────────────────────────────────────────
  {
    name: 'align-items',
    category: 'layout',
    pattern: new RegExp(`^u-items-(${keysPattern(ALIGN_ITEMS_VALUES)})$`),
    generate: (className, match) => {
      const value = match[1];
      return `.${className} {
  align-items: ${ALIGN_ITEMS_VALUES[value]} !important;
}`;
    },
  },

  // ── Align Content ───────────────────────────────────────
  {
    name: 'align-content',
    category: 'layout',
    pattern: new RegExp(`^u-content-(${keysPattern(ALIGN_CONTENT_VALUES)})$`),
    generate: (className, match) => {
      const value = match[1];
      return `.${className} {
  align-content: ${ALIGN_CONTENT_VALUES[value]} !important;
}`;
    },
  },

  // ── Align Self ──────────────────────────────────────────
  {
    name: 'align-self',
    category: 'layout',
    pattern: new RegExp(`^u-self-(${keysPattern(ALIGN_SELF_VALUES)})$`),
    generate: (className, match) => {
      const value = match[1];
      return `.${className} {
  align-self: ${ALIGN_SELF_VALUES[value]} !important;
}`;
    },
  },

  // ── Flex Grow / Shrink ──────────────────────────────────
  {
    name: 'flex-grow',
    category: 'layout',
    pattern: /^u-grow$/,
    generate: className => `.${className} {
  flex-grow: 1 !important;
}`,
  },
  {
    name: 'flex-grow-0',
    category: 'layout',
    pattern: /^u-grow-0$/,
    generate: className => `.${className} {
  flex-grow: 0 !important;
}`,
  },
  {
    name: 'flex-shrink',
    category: 'layout',
    pattern: /^u-shrink$/,
    generate: className => `.${className} {
  flex-shrink: 1 !important;
}`,
  },
  {
    name: 'flex-shrink-0',
    category: 'layout',
    pattern: /^u-shrink-0$/,
    generate: className => `.${className} {
  flex-shrink: 0 !important;
}`,
  },

  // ── Flex Basis ──────────────────────────────────────────
  {
    name: 'flex-basis',
    category: 'layout',
    pattern: /^u-basis-(auto|0|full)$/,
    generate: (className, match) => {
      const value = match[1] === 'full' ? '100%' : match[1];
      return `.${className} {
  flex-basis: ${value} !important;
}`;
    },
  },

  // ── Flex Shorthand ──────────────────────────────────────
  {
    name: 'flex-shorthand',
    category: 'layout',
    pattern: new RegExp(`^u-flex-(${keysPattern(FLEX_SHORTHAND_VALUES)})$`),
    generate: (className, match) => {
      const name = match[1];
      return `.${className} {
  flex: ${FLEX_SHORTHAND_VALUES[name]} !important;
}`;
    },
  },

  // ── Grid Template Columns (1-12, none) ──────────────────
  {
    name: 'grid-cols',
    category: 'layout',
    pattern: /^u-grid-cols-(\d+)$/,
    generate: (className, match) => {
      const n = parseInt(match[1], 10);
      if (n < 1 || n > 12) return null;
      return `.${className} {
  grid-template-columns: repeat(${n}, minmax(0, 1fr)) !important;
}`;
    },
  },
  {
    name: 'grid-cols-none',
    category: 'layout',
    pattern: /^u-grid-cols-none$/,
    generate: className => `.${className} {
  grid-template-columns: none !important;
}`,
  },

  // ── Container Type ───────────────────────────────────────
  {
    name: 'container-inline',
    category: 'layout',
    pattern: /^u-container-inline$/,
    generate: className => `.${className} {
  container-type: inline-size !important;
}`,
  },

  // ── Auto-fit / Auto-fill ─────────────────────────────────
  {
    name: 'grid-auto-fit',
    category: 'layout',
    pattern: /^u-grid-auto-fit$/,
    generate: className => `.${className} {
  grid-template-columns: repeat(auto-fit, minmax(var(--grid-auto-min, 200px), 1fr)) !important;
}`,
  },
  {
    name: 'grid-auto-fill',
    category: 'layout',
    pattern: /^u-grid-auto-fill$/,
    generate: className => `.${className} {
  grid-template-columns: repeat(auto-fill, minmax(var(--grid-auto-min, 200px), 1fr)) !important;
}`,
  },

  // ── Responsive Container-Query Column Patterns ───────────
  ...Object.entries(CONTAINER_BREAKPOINTS).map(
    ([bp, width]): UtilityPattern => ({
      name: `grid-cols-${bp}`,
      category: 'layout',
      pattern: new RegExp(`^u-grid-cols-${bp}-(\\d+)$`),
      generate: (className, match) => {
        const n = parseInt(match[1], 10);
        if (n < 1 || n > 12) return null;
        return `@container (min-width: ${width}) {
  .${className} {
    grid-template-columns: repeat(${n}, minmax(0, 1fr)) !important;
  }
}`;
      },
    })
  ),

  // ── Column Span (1-12, full, auto) ──────────────────────
  {
    name: 'col-span',
    category: 'layout',
    pattern: /^u-col-span-(\d+)$/,
    generate: (className, match) => {
      const n = parseInt(match[1], 10);
      if (n < 1 || n > 12) return null;
      return `.${className} {
  grid-column: span ${n} / span ${n} !important;
}`;
    },
  },
  {
    name: 'col-span-full',
    category: 'layout',
    pattern: /^u-col-span-full$/,
    generate: className => `.${className} {
  grid-column: 1 / -1 !important;
}`,
  },
  {
    name: 'col-auto',
    category: 'layout',
    pattern: /^u-col-auto$/,
    generate: className => `.${className} {
  grid-column: auto !important;
}`,
  },

  // ── Column Start / End (1-13, auto) ─────────────────────
  {
    name: 'col-start',
    category: 'layout',
    pattern: /^u-col-start-(\d+)$/,
    generate: (className, match) => {
      const n = parseInt(match[1], 10);
      if (n < 1 || n > 13) return null;
      return `.${className} {
  grid-column-start: ${n} !important;
}`;
    },
  },
  {
    name: 'col-end',
    category: 'layout',
    pattern: /^u-col-end-(\d+)$/,
    generate: (className, match) => {
      const n = parseInt(match[1], 10);
      if (n < 1 || n > 13) return null;
      return `.${className} {
  grid-column-end: ${n} !important;
}`;
    },
  },
  {
    name: 'col-start-auto',
    category: 'layout',
    pattern: /^u-col-start-auto$/,
    generate: className => `.${className} {
  grid-column-start: auto !important;
}`,
  },
  {
    name: 'col-end-auto',
    category: 'layout',
    pattern: /^u-col-end-auto$/,
    generate: className => `.${className} {
  grid-column-end: auto !important;
}`,
  },

  // ── Grid Template Rows (1-6, none) ──────────────────────
  {
    name: 'grid-rows',
    category: 'layout',
    pattern: /^u-grid-rows-(\d+)$/,
    generate: (className, match) => {
      const n = parseInt(match[1], 10);
      if (n < 1 || n > 6) return null;
      return `.${className} {
  grid-template-rows: repeat(${n}, minmax(0, 1fr)) !important;
}`;
    },
  },
  {
    name: 'grid-rows-none',
    category: 'layout',
    pattern: /^u-grid-rows-none$/,
    generate: className => `.${className} {
  grid-template-rows: none !important;
}`,
  },

  // ── Row Span (1-6, full, auto) ──────────────────────────
  {
    name: 'row-span',
    category: 'layout',
    pattern: /^u-row-span-(\d+)$/,
    generate: (className, match) => {
      const n = parseInt(match[1], 10);
      if (n < 1 || n > 6) return null;
      return `.${className} {
  grid-row: span ${n} / span ${n} !important;
}`;
    },
  },
  {
    name: 'row-span-full',
    category: 'layout',
    pattern: /^u-row-span-full$/,
    generate: className => `.${className} {
  grid-row: 1 / -1 !important;
}`,
  },
  {
    name: 'row-auto',
    category: 'layout',
    pattern: /^u-row-auto$/,
    generate: className => `.${className} {
  grid-row: auto !important;
}`,
  },

  // ── Row Start / End (1-7, auto) ─────────────────────────
  {
    name: 'row-start',
    category: 'layout',
    pattern: /^u-row-start-(\d+)$/,
    generate: (className, match) => {
      const n = parseInt(match[1], 10);
      if (n < 1 || n > 7) return null;
      return `.${className} {
  grid-row-start: ${n} !important;
}`;
    },
  },
  {
    name: 'row-end',
    category: 'layout',
    pattern: /^u-row-end-(\d+)$/,
    generate: (className, match) => {
      const n = parseInt(match[1], 10);
      if (n < 1 || n > 7) return null;
      return `.${className} {
  grid-row-end: ${n} !important;
}`;
    },
  },
  {
    name: 'row-start-auto',
    category: 'layout',
    pattern: /^u-row-start-auto$/,
    generate: className => `.${className} {
  grid-row-start: auto !important;
}`,
  },
  {
    name: 'row-end-auto',
    category: 'layout',
    pattern: /^u-row-end-auto$/,
    generate: className => `.${className} {
  grid-row-end: auto !important;
}`,
  },

  // ── Grid Auto Flow ──────────────────────────────────────
  {
    name: 'grid-flow',
    category: 'layout',
    pattern: new RegExp(`^u-grid-flow-(${keysPattern(GRID_FLOW_VALUES)})$`),
    generate: (className, match) => {
      const value = match[1];
      return `.${className} {
  grid-auto-flow: ${GRID_FLOW_VALUES[value]} !important;
}`;
    },
  },

  // ── Place Content ───────────────────────────────────────
  {
    name: 'place-content',
    category: 'layout',
    pattern: new RegExp(
      `^u-place-content-(${keysPattern(PLACE_CONTENT_VALUES)})$`
    ),
    generate: (className, match) => {
      const value = match[1];
      return `.${className} {
  place-content: ${PLACE_CONTENT_VALUES[value]} !important;
}`;
    },
  },

  // ── Place Items ─────────────────────────────────────────
  {
    name: 'place-items',
    category: 'layout',
    pattern: new RegExp(`^u-place-items-(${keysPattern(PLACE_ITEMS_VALUES)})$`),
    generate: (className, match) => {
      const value = match[1];
      return `.${className} {
  place-items: ${PLACE_ITEMS_VALUES[value]} !important;
}`;
    },
  },

  // ── Place Self ──────────────────────────────────────────
  {
    name: 'place-self',
    category: 'layout',
    pattern: new RegExp(`^u-place-self-(${keysPattern(PLACE_SELF_VALUES)})$`),
    generate: (className, match) => {
      const value = match[1];
      return `.${className} {
  place-self: ${PLACE_SELF_VALUES[value]} !important;
}`;
    },
  },

  // ── Order ───────────────────────────────────────────────
  {
    name: 'order-first',
    category: 'layout',
    pattern: /^u-order-first$/,
    generate: className => `.${className} {
  order: -9999 !important;
}`,
  },
  {
    name: 'order-last',
    category: 'layout',
    pattern: /^u-order-last$/,
    generate: className => `.${className} {
  order: 9999 !important;
}`,
  },
  {
    name: 'order-none',
    category: 'layout',
    pattern: /^u-order-none$/,
    generate: className => `.${className} {
  order: 0 !important;
}`,
  },
  {
    name: 'order-n',
    category: 'layout',
    pattern: /^u-order-(\d+)$/,
    generate: (className, match) => {
      const n = parseInt(match[1], 10);
      if (n < 1 || n > 12) return null;
      return `.${className} {
  order: ${n} !important;
}`;
    },
  },

  // ── Width ───────────────────────────────────────────────
  {
    name: 'w-full',
    category: 'layout',
    pattern: /^u-w-full$/,
    generate: className => `.${className} {
  width: 100% !important;
}`,
  },
  {
    name: 'w-auto',
    category: 'layout',
    pattern: /^u-w-auto$/,
    generate: className => `.${className} {
  width: auto !important;
}`,
  },
  {
    name: 'w-screen',
    category: 'layout',
    pattern: /^u-w-screen$/,
    generate: className => `.${className} {
  width: 100vw !important;
}`,
  },
  {
    name: 'w-min',
    category: 'layout',
    pattern: /^u-w-min$/,
    generate: className => `.${className} {
  width: min-content !important;
}`,
  },
  {
    name: 'w-max',
    category: 'layout',
    pattern: /^u-w-max$/,
    generate: className => `.${className} {
  width: max-content !important;
}`,
  },
  {
    name: 'w-fit',
    category: 'layout',
    pattern: /^u-w-fit$/,
    generate: className => `.${className} {
  width: fit-content !important;
}`,
  },

  // ── Height ──────────────────────────────────────────────
  {
    name: 'h-full',
    category: 'layout',
    pattern: /^u-h-full$/,
    generate: className => `.${className} {
  height: 100% !important;
}`,
  },
  {
    name: 'h-auto',
    category: 'layout',
    pattern: /^u-h-auto$/,
    generate: className => `.${className} {
  height: auto !important;
}`,
  },
  {
    name: 'h-screen',
    category: 'layout',
    pattern: /^u-h-screen$/,
    generate: className => `.${className} {
  height: 100vh !important;
}`,
  },
  {
    name: 'h-min',
    category: 'layout',
    pattern: /^u-h-min$/,
    generate: className => `.${className} {
  height: min-content !important;
}`,
  },
  {
    name: 'h-max',
    category: 'layout',
    pattern: /^u-h-max$/,
    generate: className => `.${className} {
  height: max-content !important;
}`,
  },
  {
    name: 'h-fit',
    category: 'layout',
    pattern: /^u-h-fit$/,
    generate: className => `.${className} {
  height: fit-content !important;
}`,
  },

  // ── Visibility ──────────────────────────────────────────
  {
    name: 'visible',
    category: 'layout',
    pattern: /^u-visible$/,
    generate: className => `.${className} {
  visibility: visible !important;
}`,
  },
  {
    name: 'invisible',
    category: 'layout',
    pattern: /^u-invisible$/,
    generate: className => `.${className} {
  visibility: hidden !important;
}`,
  },

  // ── Screen Reader ───────────────────────────────────────
  {
    name: 'sr-only',
    category: 'layout',
    pattern: /^u-sr-only$/,
    generate: className => `.${className} {
  position: absolute !important;
  width: 1px !important;
  height: 1px !important;
  padding: 0 !important;
  margin: -1px !important;
  overflow: hidden !important;
  clip: rect(0, 0, 0, 0) !important;
  white-space: nowrap !important;
  border: 0 !important;
}`,
  },
  {
    name: 'not-sr-only',
    category: 'layout',
    pattern: /^u-not-sr-only$/,
    generate: className => `.${className} {
  position: static !important;
  width: auto !important;
  height: auto !important;
  padding: 0 !important;
  margin: 0 !important;
  overflow: visible !important;
  clip: auto !important;
  white-space: normal !important;
}`,
  },

  // ── Layout Patterns ─────────────────────────────────────
  {
    name: 'center',
    category: 'layout',
    pattern: /^u-center$/,
    generate: className => `.${className} {
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
}`,
  },
  {
    name: 'vstack',
    category: 'layout',
    pattern: /^u-vstack$/,
    generate: className => `.${className} {
  display: flex !important;
  flex-direction: column !important;
}`,
  },
  {
    name: 'hstack',
    category: 'layout',
    pattern: /^u-hstack$/,
    generate: className => `.${className} {
  display: flex !important;
  flex-direction: row !important;
}`,
  },
  {
    name: 'list-reset',
    category: 'layout',
    pattern: /^u-list-reset$/,
    generate: className => `.${className} {
  list-style: none !important;
  margin-block: 0 !important;
  margin-inline: 0 !important;
  padding-block: 0 !important;
  padding-inline: 0 !important;
}`,
  },

  // ── Cursor ──────────────────────────────────────────────
  {
    name: 'cursor',
    category: 'layout',
    pattern: new RegExp(`^u-cursor-(${keysPattern(CURSOR_VALUES)})$`),
    generate: (className, match) => {
      const value = match[1];
      return `.${className} {
  cursor: ${CURSOR_VALUES[value]} !important;
}`;
    },
  },

  // ── Pointer Events ──────────────────────────────────────
  {
    name: 'pointer-events',
    category: 'layout',
    pattern: /^u-pointer-events-(none|auto)$/,
    generate: (className, match) => {
      const value = match[1];
      return `.${className} {
  pointer-events: ${value} !important;
}`;
    },
  },

  // ── User Select ─────────────────────────────────────────
  {
    name: 'user-select',
    category: 'layout',
    pattern: /^u-select-(none|text|all|auto)$/,
    generate: (className, match) => {
      const value = match[1];
      return `.${className} {
  user-select: ${value} !important;
}`;
    },
  },

  // ── Z-Index Layers ───────────────────────────────────────
  {
    name: 'z-layer',
    category: 'layout',
    pattern: new RegExp(`^u-z-(${keysPattern(Z_LAYERS)})$`),
    generate: (className, match) => {
      const layer = match[1];
      return `.${className} {
  z-index: var(--z-${layer}) !important;
}`;
    },
  },
  {
    name: 'z-offset',
    category: 'layout',
    pattern: new RegExp(`^u-z-(${keysPattern(Z_OFFSETS)})$`),
    generate: (className, match) => {
      const offset = match[1];
      return `.${className} {
  z-index: var(--z-${offset}) !important;
}`;
    },
  },
  {
    name: 'isolate',
    category: 'layout',
    pattern: /^u-isolate$/,
    generate: className => `.${className} {
  isolation: isolate !important;
}`,
  },

  // ── Blur ─────────────────────────────────────────────────
  {
    name: 'blur',
    category: 'layout',
    pattern: new RegExp(`^u-blur-(${keysPattern(BLUR_LEVELS)})$`),
    generate: (className, match) => {
      const level = match[1];
      return `.${className} {
  backdrop-filter: blur(var(--blur-${level})) !important;
  -webkit-backdrop-filter: blur(var(--blur-${level})) !important;
}`;
    },
  },
  {
    name: 'blur-backdrop',
    category: 'layout',
    pattern: /^u-blur-backdrop$/,
    generate: className => `.${className} {
  backdrop-filter: blur(var(--blur-backdrop)) !important;
  -webkit-backdrop-filter: blur(var(--blur-backdrop)) !important;
}`,
  },
  {
    name: 'blur-glass',
    category: 'layout',
    pattern: /^u-blur-glass$/,
    generate: className => `.${className} {
  backdrop-filter: blur(var(--blur-glass)) !important;
  -webkit-backdrop-filter: blur(var(--blur-glass)) !important;
}`,
  },
  {
    name: 'content-blur',
    category: 'layout',
    pattern: /^u-content-blur$/,
    generate: className => `.${className} {
  filter: blur(var(--blur-content)) !important;
}`,
  },

  // ── Overflow ──────────────────────────────────────────────
  {
    name: 'overflow',
    category: 'layout',
    pattern: /^u-overflow-(hidden|visible|auto|scroll|clip)$/,
    generate: (className, match) => {
      const value = match[1];
      return `.${className} {
  overflow: ${value} !important;
}`;
    },
  },
];
