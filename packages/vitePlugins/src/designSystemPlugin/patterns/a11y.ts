/** @codex
{
  "id": "pithy.vite-plugin-design-system.patterns.a11y",
  "title": "Accessibility Utility Patterns",
  "category": "plugin",
  "description": "Accessibility utility pattern generator (focus-visible, sr-only, etc.).",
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

// ── Value Maps ──────────────────────────────────────────────────────

export const CONTROL_SIZES = ['sm', 'md', 'lg'] as const;

// ── Patterns ────────────────────────────────────────────────────────

export const a11yPatterns: UtilityPattern[] = [
  // ── Screen Reader ────────────────────────────────────
  {
    name: 'sr-only-focusable',
    category: 'a11y',
    pattern: /^u-sr-only-focusable$/,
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
}
.${className}:focus,
.${className}:focus-visible {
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

  // ── Skip Link ────────────────────────────────────────
  {
    name: 'skip-link',
    category: 'a11y',
    pattern: /^u-skip-link$/,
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
}
.${className}:focus {
  position: fixed !important;
  top: 0 !important;
  left: 0 !important;
  width: auto !important;
  height: auto !important;
  padding: 1rem !important;
  margin: 0 !important;
  overflow: visible !important;
  clip: auto !important;
  white-space: normal !important;
  z-index: 9999 !important;
  background: var(--color-surface, #fff) !important;
  color: var(--color-text, #000) !important;
}`,
  },

  // ── Focus Ring ───────────────────────────────────────
  {
    name: 'focus-ring',
    category: 'a11y',
    pattern: /^u-focus-ring$/,
    generate: className => `.${className}:focus-visible {
  outline: var(--focus-ring-width, 2px) var(--focus-ring-style, solid) var(--color-focus-ring, currentColor);
  outline-offset: var(--focus-ring-offset, 2px);
}`,
  },
  {
    name: 'focus-ring-always',
    category: 'a11y',
    pattern: /^u-focus-ring-always$/,
    generate: className => `.${className}:focus {
  outline: var(--focus-ring-width, 2px) var(--focus-ring-style, solid) var(--color-focus-ring, currentColor);
  outline-offset: var(--focus-ring-offset, 2px);
}`,
  },
  {
    name: 'focus-ring-inset',
    category: 'a11y',
    pattern: /^u-focus-ring-inset$/,
    generate: className => `.${className}:focus-visible {
  outline: var(--focus-ring-width, 2px) var(--focus-ring-style, solid) var(--color-focus-ring, currentColor);
  outline-offset: calc(-1 * var(--focus-ring-offset, 2px));
}`,
  },
  {
    name: 'focus-none',
    category: 'a11y',
    pattern: /^u-focus-none$/,
    generate: className => `.${className}:focus,
.${className}:focus-visible {
  outline: none;
}`,
  },

  // ── Control Sizes ────────────────────────────────────
  {
    name: 'control-size',
    category: 'a11y',
    pattern: new RegExp(`^u-control-(${CONTROL_SIZES.join('|')})$`),
    generate: (className, match) => {
      const size = match[1];
      // Height DERIVES from the control's own (fluid) font — line-height × 1em
      // + 2×padding-y + 2×border headroom — so text controls track the fluid
      // font and a bordered Input matches a border-less Button at every width.
      // (Was a fixed --control-min-height-${size}, which drifted from the fluid
      // font and left bordered controls taller at wide viewports.)
      return `.${className} {
  box-sizing: border-box !important;
  min-inline-size: var(--control-min-width) !important;
  min-block-size: calc(var(--control-line-height) * 1em + 2 * var(--control-padding-y-${size}) + 2 * var(--control-border-width, var(--border-width-thin))) !important;
  padding: var(--control-padding-y-${size}) var(--control-padding-x-${size}) !important;
  gap: var(--control-gap-${size}) !important;
}`;
    },
  },
  {
    name: 'control-dynamic',
    category: 'a11y',
    pattern: /^u-control$/,
    // Bare u-control uses the DYNAMIC alias vars (not -md) so it stays runtime
    // size-switchable — matches the static control-size-dynamic mixin.
    generate: className => `.${className} {
  box-sizing: border-box !important;
  min-inline-size: var(--control-min-width) !important;
  min-block-size: calc(var(--control-line-height) * 1em + 2 * var(--control-padding-y) + 2 * var(--control-border-width, var(--border-width-thin))) !important;
  padding: var(--control-padding-y) var(--control-padding-x) !important;
  gap: var(--control-gap) !important;
}`,
  },

  // ── Touch Target ─────────────────────────────────────
  {
    name: 'touch-target',
    category: 'a11y',
    pattern: /^u-touch-target$/,
    generate: className => `.${className} {
  min-width: var(--control-min-touch) !important;
  min-height: var(--control-min-touch) !important;
}`,
  },

  // ── State Classes ────────────────────────────────────
  {
    name: 'is-disabled',
    category: 'a11y',
    pattern: /^u-is-disabled$/,
    generate: className => `.${className} {
  opacity: var(--state-disabled-opacity) !important;
  cursor: not-allowed !important;
  pointer-events: none !important;
}
.${className}:focus,
.${className}:focus-visible {
  outline: none !important;
  box-shadow: none !important;
}`,
  },
  {
    name: 'is-disabled-surface',
    category: 'a11y',
    pattern: /^u-is-disabled-surface$/,
    generate: className => `.${className} {
  opacity: var(--state-disabled-surface-opacity) !important;
  pointer-events: none !important;
}
.${className}:focus,
.${className}:focus-visible {
  outline: none !important;
  box-shadow: none !important;
}`,
  },

  // ── Motion A11y ──────────────────────────────────────
  {
    name: 'motion-safe',
    category: 'a11y',
    pattern: /^u-motion-safe$/,
    generate: className => `@media (prefers-reduced-motion: reduce) {
  .${className} {
    animation: none !important;
    transition: none !important;
  }
}`,
  },
  {
    name: 'motion-none',
    category: 'a11y',
    pattern: /^u-motion-none$/,
    generate: className => `.${className} {
  animation: none !important;
  transition: none !important;
}`,
  },

  // ── High Contrast ────────────────────────────────────
  {
    name: 'forced-colors-visible',
    category: 'a11y',
    pattern: /^u-forced-colors-visible$/,
    generate: className => `@media (forced-colors: active) {
  .${className} {
    forced-color-adjust: none;
  }
}`,
  },

  // ── Interactive ──────────────────────────────────────
  {
    name: 'interactive',
    category: 'a11y',
    pattern: /^u-interactive$/,
    // Derived, alias-based sizing (mirrors control-size-dynamic / bare u-control)
    // so u-interactive controls match the height of u-control ones.
    generate: className => `.${className} {
  box-sizing: border-box !important;
  min-inline-size: var(--control-min-width) !important;
  min-block-size: calc(var(--control-line-height) * 1em + 2 * var(--control-padding-y) + 2 * var(--control-border-width, var(--border-width-thin))) !important;
  padding: var(--control-padding-y) var(--control-padding-x) !important;
  gap: var(--control-gap) !important;
}
@media (prefers-reduced-motion: no-preference) {
  .${className} {
    transition: background-color var(--motion-duration-fast, 150ms) var(--motion-easing-standard, ease), opacity var(--motion-duration-fast, 150ms) var(--motion-easing-standard, ease);
  }
}
.${className}:focus-visible {
  outline: var(--focus-ring-width, 2px) var(--focus-ring-style, solid) var(--color-focus-ring, currentColor);
  outline-offset: var(--focus-ring-offset, 2px);
}`,
  },
];
