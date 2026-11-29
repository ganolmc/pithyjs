/** @codex
{
  "id": "pithy.vite-plugin-design-system.patterns.shadows",
  "title": "Shadow Utility Patterns",
  "category": "plugin",
  "description": "Shadow utility pattern generator for box-shadow values.",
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
import { SHADOW_LEVELS, SHADOW_SIZES } from '@pithyjs/design-system/shadows';

// ── Value Maps ──────────────────────────────────────────────────────

export const LIFT_SIZES: Record<string, string> = {
  xs: '-1px',
  sm: '-2px',
  md: '-3px',
  lg: '-4px',
};

// ── Patterns ────────────────────────────────────────────────────────

export const shadowPatterns: UtilityPattern[] = [
  // ── Base shadows ─────────────────────────────────────
  {
    name: 'shadow',
    category: 'shadows',
    pattern: new RegExp(`^u-shadow-(${SHADOW_SIZES.join('|')})$`),
    generate: (className, match) => {
      const size = match[1];
      if (size === 'none') {
        return `.${className} {
  box-shadow: none;
}`;
      }
      return `.${className} {
  box-shadow: var(--shadow-${size});
}`;
    },
  },

  // ── Inset shadows ────────────────────────────────────
  {
    name: 'shadow-inset',
    category: 'shadows',
    pattern: new RegExp(`^u-shadow-inset-(${SHADOW_LEVELS.join('|')})$`),
    generate: (className, match) => {
      const size = match[1];
      return `.${className} {
  box-shadow: var(--shadow-inset-${size});
}`;
    },
  },

  // ── Shadow transitions ───────────────────────────────
  {
    name: 'shadow-transition',
    category: 'shadows',
    pattern: /^u-shadow-transition$/,
    generate: className => `.${className} {
  transition: var(--motion-transition-shadow, box-shadow var(--motion-duration-normal, 200ms) var(--motion-easing-standard, ease));
}`,
  },
  {
    name: 'shadow-transition-fast',
    category: 'shadows',
    pattern: /^u-shadow-transition-fast$/,
    generate: className => `.${className} {
  transition: box-shadow var(--motion-duration-fast, 100ms) var(--motion-easing-standard, ease);
}`,
  },
  {
    name: 'shadow-transition-slow',
    category: 'shadows',
    pattern: /^u-shadow-transition-slow$/,
    generate: className => `.${className} {
  transition: box-shadow var(--motion-duration-slow, 300ms) var(--motion-easing-standard, ease);
}`,
  },

  // ── Lift transforms ──────────────────────────────────
  {
    name: 'lift',
    category: 'shadows',
    pattern: new RegExp(`^u-lift-(${Object.keys(LIFT_SIZES).join('|')})$`),
    generate: (className, match) => {
      const size = match[1];
      return `.${className}:hover {
  transform: translateY(${LIFT_SIZES[size]});
}`;
    },
  },

  // ── Lift transitions ─────────────────────────────────
  {
    name: 'lift-transition',
    category: 'shadows',
    pattern: /^u-lift-transition$/,
    generate: className => `.${className} {
  transition: var(--motion-transition-transform, transform var(--motion-duration-normal, 200ms) var(--motion-easing-standard, ease));
}`,
  },
  {
    name: 'lift-transition-fast',
    category: 'shadows',
    pattern: /^u-lift-transition-fast$/,
    generate: className => `.${className} {
  transition: transform var(--motion-duration-fast, 100ms) var(--motion-easing-standard, ease);
}`,
  },
  {
    name: 'lift-transition-slow',
    category: 'shadows',
    pattern: /^u-lift-transition-slow$/,
    generate: className => `.${className} {
  transition: transform var(--motion-duration-slow, 300ms) var(--motion-easing-standard, ease);
}`,
  },

  // ── Hover shadows: u-hover:shadow-sm, u-hover:shadow-lg, etc. ───
  {
    name: 'hover-shadow',
    category: 'shadows',
    pattern: new RegExp(`^u-hover:shadow-(${SHADOW_SIZES.join('|')})$`),
    generate: (className, match) => {
      const size = match[1];
      const escaped = className.replace(/:/g, '\\:');
      if (size === 'none') {
        return `.${escaped}:hover {
  box-shadow: none !important;
}`;
      }
      return `.${escaped}:hover {
  box-shadow: var(--shadow-${size}) !important;
}`;
    },
  },

  // ── Combined shadow + lift transitions ───────────────
  {
    name: 'shadow-lift-transition',
    category: 'shadows',
    pattern: /^u-shadow-lift-transition$/,
    generate: className => `.${className} {
  transition: var(--motion-transition-shadow, box-shadow var(--motion-duration-normal, 200ms) var(--motion-easing-standard, ease)), var(--motion-transition-transform, transform var(--motion-duration-normal, 200ms) var(--motion-easing-standard, ease));
}`,
  },
  {
    name: 'shadow-lift-transition-fast',
    category: 'shadows',
    pattern: /^u-shadow-lift-transition-fast$/,
    generate: className => `.${className} {
  transition: box-shadow var(--motion-duration-fast, 100ms) var(--motion-easing-standard, ease), transform var(--motion-duration-fast, 100ms) var(--motion-easing-standard, ease);
}`,
  },
  {
    name: 'shadow-lift-transition-slow',
    category: 'shadows',
    pattern: /^u-shadow-lift-transition-slow$/,
    generate: className => `.${className} {
  transition: box-shadow var(--motion-duration-slow, 300ms) var(--motion-easing-standard, ease), transform var(--motion-duration-slow, 300ms) var(--motion-easing-standard, ease);
}`,
  },
];
