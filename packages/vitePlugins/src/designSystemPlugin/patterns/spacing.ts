/** @codex
{
  "id": "pithy.vite-plugin-design-system.patterns.spacing",
  "title": "Spacing Utility Patterns",
  "category": "plugin",
  "description": "Spacing utility pattern generator for margin and padding values.",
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
  SPACING_SIZES,
  SEMANTIC_PADDING,
  SEMANTIC_GAP,
} from '@pithyjs/design-system/spacing';

const sizesPattern = SPACING_SIZES.join('|');
const paddingSemantics = SEMANTIC_PADDING.join('|');
const gapSemantics = SEMANTIC_GAP.join('|');
const sidesPattern = 't|r|b|l';
const axisPattern = 'x|y';
const negSizesPattern = 'xs|sm|md|lg'; // Negative margins exclude xl and 0

export const spacingPatterns: UtilityPattern[] = [
  // Padding all sides: u-p-0, u-p-xs, u-p-sm, u-p-md, u-p-lg, u-p-xl
  {
    name: 'padding-all',
    category: 'spacing',
    pattern: new RegExp(`^u-p-(${sizesPattern})$`),
    generate: (className, match) => {
      const size = match[1];
      const value = size === '0' ? '0' : `var(--space-${size})`;
      return `.${className} {
  padding: ${value} !important;
}`;
    },
  },

  // Semantic padding: u-p-inset, u-p-squish, u-p-stretch
  {
    name: 'padding-semantic',
    category: 'spacing',
    pattern: new RegExp(`^u-p-(${paddingSemantics})$`),
    generate: (className, match) => {
      const semantic = match[1];
      return `.${className} {
  padding: var(--space-${semantic}) !important;
}`;
    },
  },

  // Directional padding: u-pt-md, u-pr-lg, etc.
  {
    name: 'padding-directional',
    category: 'spacing',
    pattern: new RegExp(`^u-p(${sidesPattern})-(${sizesPattern})$`),
    generate: (className, match) => {
      const side = match[1];
      const size = match[2];
      const prop =
        side === 't'
          ? 'padding-top'
          : side === 'r'
            ? 'padding-right'
            : side === 'b'
              ? 'padding-bottom'
              : 'padding-left';
      const value = size === '0' ? '0' : `var(--space-${size})`;
      return `.${className} {
  ${prop}: ${value} !important;
}`;
    },
  },

  // Axis padding: u-px-md, u-py-lg
  {
    name: 'padding-axis',
    category: 'spacing',
    pattern: new RegExp(`^u-p(${axisPattern})-(${sizesPattern})$`),
    generate: (className, match) => {
      const axis = match[1];
      const size = match[2];
      const value = size === '0' ? '0' : `var(--space-${size})`;
      if (axis === 'x') {
        return `.${className} {
  padding-left: ${value} !important;
  padding-right: ${value} !important;
}`;
      }
      return `.${className} {
  padding-top: ${value} !important;
  padding-bottom: ${value} !important;
}`;
    },
  },

  // Margin all sides: u-m-0, u-m-xs, u-m-md, etc.
  {
    name: 'margin-all',
    category: 'spacing',
    pattern: new RegExp(`^u-m-(${sizesPattern})$`),
    generate: (className, match) => {
      const size = match[1];
      const value = size === '0' ? '0' : `var(--space-${size})`;
      return `.${className} {
  margin: ${value} !important;
}`;
    },
  },

  // Margin auto: u-m-auto
  {
    name: 'margin-auto',
    category: 'spacing',
    pattern: /^u-m-auto$/,
    generate: className => `.${className} {
  margin: auto !important;
}`,
  },

  // Directional margin: u-mt-md, u-mr-lg, etc.
  {
    name: 'margin-directional',
    category: 'spacing',
    pattern: new RegExp(`^u-m(${sidesPattern})-(${sizesPattern})$`),
    generate: (className, match) => {
      const side = match[1];
      const size = match[2];
      const prop =
        side === 't'
          ? 'margin-top'
          : side === 'r'
            ? 'margin-right'
            : side === 'b'
              ? 'margin-bottom'
              : 'margin-left';
      const value = size === '0' ? '0' : `var(--space-${size})`;
      return `.${className} {
  ${prop}: ${value} !important;
}`;
    },
  },

  // Directional margin auto: u-mt-auto, u-ml-auto, etc.
  {
    name: 'margin-directional-auto',
    category: 'spacing',
    pattern: new RegExp(`^u-m(${sidesPattern})-auto$`),
    generate: (className, match) => {
      const side = match[1];
      const prop =
        side === 't'
          ? 'margin-top'
          : side === 'r'
            ? 'margin-right'
            : side === 'b'
              ? 'margin-bottom'
              : 'margin-left';
      return `.${className} {
  ${prop}: auto !important;
}`;
    },
  },

  // Axis margin: u-mx-md, u-my-lg
  {
    name: 'margin-axis',
    category: 'spacing',
    pattern: new RegExp(`^u-m(${axisPattern})-(${sizesPattern})$`),
    generate: (className, match) => {
      const axis = match[1];
      const size = match[2];
      const value = size === '0' ? '0' : `var(--space-${size})`;
      if (axis === 'x') {
        return `.${className} {
  margin-left: ${value} !important;
  margin-right: ${value} !important;
}`;
      }
      return `.${className} {
  margin-top: ${value} !important;
  margin-bottom: ${value} !important;
}`;
    },
  },

  // Axis margin auto: u-mx-auto, u-my-auto
  {
    name: 'margin-axis-auto',
    category: 'spacing',
    pattern: new RegExp(`^u-m(${axisPattern})-auto$`),
    generate: (className, match) => {
      const axis = match[1];
      if (axis === 'x') {
        return `.${className} {
  margin-left: auto !important;
  margin-right: auto !important;
}`;
      }
      return `.${className} {
  margin-top: auto !important;
  margin-bottom: auto !important;
}`;
    },
  },

  // Negative margin: u-mt-xs-neg, u-ml-md-neg, etc.
  {
    name: 'margin-negative',
    category: 'spacing',
    pattern: new RegExp(`^u-m(${sidesPattern})-(${negSizesPattern})-neg$`),
    generate: (className, match) => {
      const side = match[1];
      const size = match[2];
      const prop =
        side === 't'
          ? 'margin-top'
          : side === 'r'
            ? 'margin-right'
            : side === 'b'
              ? 'margin-bottom'
              : 'margin-left';
      return `.${className} {
  ${prop}: calc(var(--space-${size}) * -1) !important;
}`;
    },
  },

  // Gap all: u-gap-0, u-gap-xs, u-gap-md, etc.
  {
    name: 'gap-all',
    category: 'spacing',
    pattern: new RegExp(`^u-gap-(${sizesPattern})$`),
    generate: (className, match) => {
      const size = match[1];
      const value = size === '0' ? '0' : `var(--space-${size})`;
      return `.${className} {
  gap: ${value} !important;
}`;
    },
  },

  // Semantic gap: u-gap-inline, u-gap-stack, u-gap-gutter
  {
    name: 'gap-semantic',
    category: 'spacing',
    pattern: new RegExp(`^u-gap-(${gapSemantics})$`),
    generate: (className, match) => {
      const semantic = match[1];
      return `.${className} {
  gap: var(--space-${semantic}) !important;
}`;
    },
  },

  // Row gap: u-row-gap-md
  {
    name: 'row-gap',
    category: 'spacing',
    pattern: new RegExp(`^u-row-gap-(${sizesPattern})$`),
    generate: (className, match) => {
      const size = match[1];
      const value = size === '0' ? '0' : `var(--space-${size})`;
      return `.${className} {
  row-gap: ${value} !important;
}`;
    },
  },

  // Column gap: u-col-gap-md
  {
    name: 'col-gap',
    category: 'spacing',
    pattern: new RegExp(`^u-col-gap-(${sizesPattern})$`),
    generate: (className, match) => {
      const size = match[1];
      const value = size === '0' ? '0' : `var(--space-${size})`;
      return `.${className} {
  column-gap: ${value} !important;
}`;
    },
  },

  // Stack utilities (vertical rhythm): u-stack-xs, u-stack-md, u-stack
  {
    name: 'stack',
    category: 'spacing',
    pattern: new RegExp(`^u-stack-(xs|sm|md|lg|xl)$`),
    generate: (className, match) => {
      const size = match[1];
      return `.${className} > * + * {
  margin-top: var(--space-${size});
}`;
    },
  },

  // Semantic stack: u-stack
  {
    name: 'stack-semantic',
    category: 'spacing',
    pattern: /^u-stack$/,
    generate: className => `.${className} > * + * {
  margin-top: var(--space-stack);
}`,
  },

  // Inline utilities (horizontal flow): u-inline-xs, u-inline-md, u-inline
  {
    name: 'inline',
    category: 'spacing',
    pattern: new RegExp(`^u-inline-(xs|sm|md|lg)$`),
    generate: (className, match) => {
      const size = match[1];
      return `.${className} > * + * {
  margin-left: var(--space-${size});
}`;
    },
  },

  // Semantic inline: u-inline
  {
    name: 'inline-semantic',
    category: 'spacing',
    pattern: /^u-inline$/,
    generate: className => `.${className} > * + * {
  margin-left: var(--space-inline);
}`,
  },

  // Section utilities: u-section, u-section-top, u-section-bottom
  {
    name: 'section',
    category: 'spacing',
    pattern: /^u-section$/,
    generate: className => `.${className} {
  padding-top: var(--space-section);
  padding-bottom: var(--space-section);
}`,
  },

  {
    name: 'section-top',
    category: 'spacing',
    pattern: /^u-section-top$/,
    generate: className => `.${className} {
  padding-top: var(--space-section);
}`,
  },

  {
    name: 'section-bottom',
    category: 'spacing',
    pattern: /^u-section-bottom$/,
    generate: className => `.${className} {
  padding-bottom: var(--space-section);
}`,
  },
];
