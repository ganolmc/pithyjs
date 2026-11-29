/** @codex
{
  "id": "pithy.vite-plugin-design-system.patterns.borders",
  "title": "Border Utility Patterns",
  "category": "plugin",
  "description": "Border utility pattern generator for border widths and styles.",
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
  SEMANTIC_BORDERS,
  BORDER_WIDTH_LEVELS,
  BORDER_STYLE_TYPES,
  RING_WIDTH_LEVELS,
  RING_OFFSET_LEVELS,
  RING_COLOR_LEVELS,
  RING_OFFSET_VALUES,
} from '@pithyjs/design-system/borders';

const semanticPattern = SEMANTIC_BORDERS.join('|');
const widthPattern = BORDER_WIDTH_LEVELS.join('|');
const stylePattern = BORDER_STYLE_TYPES.filter(s => s !== 'none').join('|');
const sidesPattern = 't|r|b|l';
const axisPattern = 'x|y';
const logicalAxisPattern = 'inline|block';
const logicalEdgesPattern = 'inline-start|inline-end|block-start|block-end';
const ringWidthPattern = RING_WIDTH_LEVELS.filter(
  w => w !== 'none' && w !== 'default'
).join('|');
const ringOffsetPattern = RING_OFFSET_LEVELS.filter(o => o !== 'default').join(
  '|'
);
const ringColorPattern = RING_COLOR_LEVELS.join('|');

/**
 * Allowlist of component-border suffixes from _component-utilities.scss.
 * Kept explicit so typos like `u-cb-buton` are reported as unknown.
 */
const CB_COMPONENTS = [
  'button',
  'button-ghost',
  'input',
  'card',
  'card-interactive',
  'card-flat',
  'modal',
  'dropdown',
  'tab',
  'tab-panel',
  'badge',
  'badge-primary',
  'badge-success',
  'badge-warning',
  'badge-danger',
  'badge-info',
  'alert',
  'alert-danger',
  'alert-success',
  'alert-warning',
  'alert-info',
  'table',
  'table-striped',
  'chip',
  'chip-removable',
  'tooltip',
  'popover',
  'avatar',
];

/**
 * Allowlist of gradient-border suffixes from _utilities.scss.
 * Includes $gradient-presets keys, width modifiers, and the animated variant.
 */
const GRADIENT_BORDER_NAMES = [
  // $gradient-presets
  'purple-pink',
  'blue-cyan',
  'orange-red',
  'green-teal',
  'rainbow',
  'primary-secondary',
  'primary-tertiary',
  // width modifiers
  'hairline',
  'thin',
  'medium',
  'thick',
  // animated variant
  'animated',
];

export const borderPatterns: UtilityPattern[] = [
  // Component border utilities: u-cb-button, u-cb-card, etc.
  // CSS is provided by _component-utilities.scss — marked external to avoid duplication.
  // Allowlist is kept narrow so typos (e.g. u-cb-buton) are reported as unknown.
  {
    name: 'component-border',
    category: 'borders',
    pattern: new RegExp(`^u-cb-(${CB_COMPONENTS.join('|')})$`),
    external: true,
    generate: () => null,
  },

  // Gradient border utilities: u-gradient-border-purple-pink, u-gradient-border-animated, etc.
  // CSS is provided by _utilities.scss — marked external to avoid duplication.
  // Allowlist is kept narrow so typos are reported as unknown.
  {
    name: 'gradient-border',
    category: 'borders',
    pattern: new RegExp(
      `^u-gradient-border-(${GRADIENT_BORDER_NAMES.join('|')})$`
    ),
    external: true,
    generate: () => null,
  },

  // Semantic borders: u-border-divider, u-border-card, u-border-control, etc.
  {
    name: 'border-semantic',
    category: 'borders',
    pattern: new RegExp(`^u-border-(${semanticPattern})$`),
    generate: (className, match) => {
      const semantic = match[1];
      return `.${className} {
  border: var(--border-${semantic}) !important;
}`;
    },
  },

  // Border width all sides: u-border-none, u-border-hairline, u-border-thin, etc.
  {
    name: 'border-width-all',
    category: 'borders',
    pattern: new RegExp(`^u-border-(${widthPattern})$`),
    generate: (className, match) => {
      const width = match[1];
      if (width === 'none') {
        return `.${className} {
  border-width: 0 !important;
}`;
      }
      return `.${className} {
  border-width: var(--border-width-${width}) !important;
  border-style: solid;
  border-color: var(--color-border);
}`;
    },
  },

  // Border style: u-border-style-solid, u-border-style-dashed, etc.
  {
    name: 'border-style',
    category: 'borders',
    pattern: new RegExp(`^u-border-style-(${stylePattern})$`),
    generate: (className, match) => {
      const style = match[1];
      return `.${className} {
  border-style: var(--border-style-${style}) !important;
}`;
    },
  },

  // Side-specific width: u-border-t-thin, u-border-b-hairline, etc.
  {
    name: 'border-side-width',
    category: 'borders',
    pattern: new RegExp(`^u-border-(${sidesPattern})-(${widthPattern})$`),
    generate: (className, match) => {
      const side = match[1];
      const width = match[2];
      const prop =
        side === 't'
          ? 'border-top'
          : side === 'r'
            ? 'border-right'
            : side === 'b'
              ? 'border-bottom'
              : 'border-left';

      if (width === 'none') {
        return `.${className} {
  ${prop}-width: 0 !important;
}`;
      }
      return `.${className} {
  ${prop}-width: var(--border-width-${width}) !important;
  ${prop}-style: solid !important;
  ${prop}-color: var(--color-border) !important;
}`;
    },
  },

  // Side-specific semantic: u-border-t-divider, u-border-b-card, etc.
  {
    name: 'border-side-semantic',
    category: 'borders',
    pattern: new RegExp(`^u-border-(${sidesPattern})-(${semanticPattern})$`),
    generate: (className, match) => {
      const side = match[1];
      const semantic = match[2];
      const prop =
        side === 't'
          ? 'border-top'
          : side === 'r'
            ? 'border-right'
            : side === 'b'
              ? 'border-bottom'
              : 'border-left';
      return `.${className} {
  ${prop}: var(--border-${semantic}) !important;
}`;
    },
  },

  // Axis width: u-border-x-thin, u-border-y-hairline
  {
    name: 'border-axis-width',
    category: 'borders',
    pattern: new RegExp(`^u-border-(${axisPattern})-(${widthPattern})$`),
    generate: (className, match) => {
      const axis = match[1];
      const width = match[2];

      if (width === 'none') {
        if (axis === 'x') {
          return `.${className} {
  border-left-width: 0 !important;
  border-right-width: 0 !important;
}`;
        }
        return `.${className} {
  border-top-width: 0 !important;
  border-bottom-width: 0 !important;
}`;
      }

      if (axis === 'x') {
        return `.${className} {
  border-left-width: var(--border-width-${width}) !important;
  border-right-width: var(--border-width-${width}) !important;
  border-left-style: solid !important;
  border-right-style: solid !important;
  border-left-color: var(--color-border) !important;
  border-right-color: var(--color-border) !important;
}`;
      }
      return `.${className} {
  border-top-width: var(--border-width-${width}) !important;
  border-bottom-width: var(--border-width-${width}) !important;
  border-top-style: solid !important;
  border-bottom-style: solid !important;
  border-top-color: var(--color-border) !important;
  border-bottom-color: var(--color-border) !important;
}`;
    },
  },

  // Logical axis: u-border-inline-thin, u-border-block-hairline
  {
    name: 'border-logical-axis',
    category: 'borders',
    pattern: new RegExp(`^u-border-(${logicalAxisPattern})-(${widthPattern})$`),
    generate: (className, match) => {
      const axis = match[1];
      const width = match[2];

      if (width === 'none') {
        return `.${className} {
  border-${axis}-width: 0 !important;
}`;
      }
      return `.${className} {
  border-${axis}-width: var(--border-width-${width}) !important;
  border-${axis}-style: solid !important;
  border-${axis}-color: var(--color-border) !important;
}`;
    },
  },

  // Logical edges: u-border-inline-start-thin, u-border-block-end-medium
  {
    name: 'border-logical-edge',
    category: 'borders',
    pattern: new RegExp(
      `^u-border-(${logicalEdgesPattern})-(${widthPattern})$`
    ),
    generate: (className, match) => {
      const edge = match[1];
      const width = match[2];

      if (width === 'none') {
        return `.${className} {
  border-${edge}-width: 0 !important;
}`;
      }
      return `.${className} {
  border-${edge}-width: var(--border-width-${width}) !important;
  border-${edge}-style: solid !important;
  border-${edge}-color: var(--color-border) !important;
}`;
    },
  },

  // Divide utilities: u-divide-y, u-divide-x
  {
    name: 'divide-y',
    category: 'borders',
    pattern: /^u-divide-y$/,
    generate: className => `.${className} > * + * {
  border-top: var(--border-divider);
}`,
  },

  {
    name: 'divide-x',
    category: 'borders',
    pattern: /^u-divide-x$/,
    generate: className => `.${className} > * + * {
  border-left: var(--border-divider);
}`,
  },

  // Divide with width: u-divide-y-thin, u-divide-x-hairline
  {
    name: 'divide-y-width',
    category: 'borders',
    pattern: new RegExp(`^u-divide-y-(${widthPattern})$`),
    generate: (className, match) => {
      const width = match[1];
      if (width === 'none') {
        return `.${className} > * + * {
  border-top: 0 !important;
}`;
      }
      return `.${className} > * + * {
  border-top-width: var(--border-width-${width});
  border-top-style: solid;
  border-top-color: var(--color-divider);
}`;
    },
  },

  {
    name: 'divide-x-width',
    category: 'borders',
    pattern: new RegExp(`^u-divide-x-(${widthPattern})$`),
    generate: (className, match) => {
      const width = match[1];
      if (width === 'none') {
        return `.${className} > * + * {
  border-left: 0 !important;
}`;
      }
      return `.${className} > * + * {
  border-left-width: var(--border-width-${width});
  border-left-style: solid;
  border-left-color: var(--color-divider);
}`;
    },
  },

  // Ring utilities: u-ring
  {
    name: 'ring',
    category: 'borders',
    pattern: /^u-ring$/,
    generate: className => `.${className} {
  --ring-offset: 0px;
}
.${className}:focus,
.${className}:focus-visible {
  outline: none;
  box-shadow: var(--ring) !important;
}`,
  },

  // Ring visible: u-ring-visible
  {
    name: 'ring-visible',
    category: 'borders',
    pattern: /^u-ring-visible$/,
    generate: className => `.${className} {
  --ring-offset: 0px;
  box-shadow: var(--ring) !important;
}`,
  },

  // Ring width: u-ring-sm, u-ring-md, u-ring-lg
  {
    name: 'ring-width',
    category: 'borders',
    pattern: new RegExp(`^u-ring-(${ringWidthPattern})$`),
    generate: (className, match) => {
      const width = match[1];
      return `.${className} {
  --ring-width: var(--ring-width-${width});
}`;
    },
  },

  // Ring offset: u-ring-offset, u-ring-offset-sm, u-ring-offset-md, u-ring-offset-none
  {
    name: 'ring-offset',
    category: 'borders',
    pattern: /^u-ring-offset$/,
    // The design system emits the `default` ring offset as the BARE `--ring-offset`
    // token (there is no `--ring-offset-default`), and this utility is what *sets*
    // `--ring-offset` — so `var(--ring-offset, …)` here would be a self-reference
    // cycle, making the property guaranteed-invalid and applying no offset at all.
    // Interpolate the generated token value instead, so it tracks tokens.json.
    generate: className => `.${className} {
  --ring-offset: ${RING_OFFSET_VALUES.default};
}`,
  },

  {
    name: 'ring-offset-size',
    category: 'borders',
    pattern: new RegExp(`^u-ring-offset-(${ringOffsetPattern})$`),
    generate: (className, match) => {
      const size = match[1];
      if (size === 'none') {
        return `.${className} {
  --ring-offset: 0px;
}`;
      }
      return `.${className} {
  --ring-offset: var(--ring-offset-${size});
}`;
    },
  },

  // Ring color: u-ring-primary, u-ring-danger, etc.
  // Extends RING_COLOR_LEVELS with danger/secondary/tertiary as common aliases
  {
    name: 'ring-color',
    category: 'borders',
    pattern: new RegExp(
      `^u-ring-(${ringColorPattern}|danger|secondary|tertiary)$`
    ),
    generate: (className, match) => {
      const color = match[1];
      const colorVar =
        color === 'primary'
          ? 'var(--color-primary)'
          : color === 'subtle'
            ? 'var(--color-primary-disabled)'
            : color === 'invert'
              ? 'var(--color-surface)'
              : color === 'error'
                ? 'var(--color-danger)'
                : `var(--color-${color})`;
      return `.${className} {
  --ring-color: ${colorVar};
}`;
    },
  },

  // Inset ring: u-ring-inset
  {
    name: 'ring-inset',
    category: 'borders',
    pattern: /^u-ring-inset$/,
    generate: className => `.${className}:focus,
.${className}:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 var(--ring-width, 2px) var(--ring-color, var(--color-focus-ring)) !important;
}`,
  },

  {
    name: 'ring-inset-visible',
    category: 'borders',
    pattern: /^u-ring-inset-visible$/,
    generate: className => `.${className} {
  box-shadow: inset 0 0 0 var(--ring-width, 2px) var(--ring-color, var(--color-focus-ring)) !important;
}`,
  },

  // Border color utilities: u-border-color-default, u-border-color-primary, etc.
  {
    name: 'border-color-semantic',
    category: 'borders',
    pattern:
      /^u-border-color-(default|divider|primary|secondary|tertiary|danger|success|warning|info|focus)$/,
    generate: (className, match) => {
      const color = match[1];
      const colorVar =
        color === 'default'
          ? 'var(--color-border)'
          : color === 'focus'
            ? 'var(--color-focus-ring)'
            : `var(--color-${color})`;
      return `.${className} {
  border-color: ${colorVar} !important;
}`;
    },
  },

  // Border reset: u-border-0, u-border-t-0, etc.
  {
    name: 'border-reset',
    category: 'borders',
    pattern: /^u-border-0$/,
    generate: className => `.${className} {
  border: 0 !important;
}`,
  },

  {
    name: 'border-side-reset',
    category: 'borders',
    pattern: new RegExp(`^u-border-(${sidesPattern})-0$`),
    generate: (className, match) => {
      const side = match[1];
      const prop =
        side === 't'
          ? 'border-top'
          : side === 'r'
            ? 'border-right'
            : side === 'b'
              ? 'border-bottom'
              : 'border-left';
      return `.${className} {
  ${prop}: 0 !important;
}`;
    },
  },
];
