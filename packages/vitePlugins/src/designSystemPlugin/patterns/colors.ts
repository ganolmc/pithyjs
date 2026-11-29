/** @codex
{
  "id": "pithy.vite-plugin-design-system.patterns.colors",
  "title": "Color Utility Patterns",
  "category": "plugin",
  "description": "Color utility pattern generator for text, background, and border colors.",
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
  ALL_TOKENS,
  TEXT_COLOR_TOKENS,
  STATE_VARIANT_TOKENS,
  COLOR_STATES,
} from '@pithyjs/design-system/colors';
import { SEMANTIC_BORDERS } from '@pithyjs/design-system/borders';

const colorTokensPattern = ALL_TOKENS.join('|');

/**
 * The subset the `u-text-*` rule matches — `textSafe` categories only.
 *
 * `u-bg-*` keeps ALL_TOKENS: any token can legitimately be a background. Text is
 * different, and the split comes from `textSafe` in `colors/tokens.json`, the
 * same flag `$text-color-tokens` reads in the SCSS emitter.
 *
 * Without this the plugin matched `u-text-categorical-3` and emitted a rule for
 * it, so the six classes removed from the SCSS side were still shipped by the
 * path every app uses — two emitters disagreeing about whether a utility exists.
 */
const textColorTokensPattern = TEXT_COLOR_TOKENS.join('|');
const stateTokensPattern = STATE_VARIANT_TOKENS.join('|');
const statesPattern = COLOR_STATES.join('|');

// Color tokens that overlap with semantic border names (divider, focus-ring, etc.)
// These should be matched by the border patterns instead of the color border-color pattern.
const semanticBorderSet = new Set<string>(SEMANTIC_BORDERS);
const borderColorTokens = ALL_TOKENS.filter(t => !semanticBorderSet.has(t));
const borderColorTokensPattern = borderColorTokens.join('|');

function escapeSelector(className: string): string {
  return className.replace(/([:\\/@])/g, '\\$1');
}

export const colorPatterns: UtilityPattern[] = [
  // State variant backgrounds: u-hover:bg-primary, u-active:bg-secondary, etc.
  {
    name: 'state-background-color',
    category: 'colors',
    pattern: new RegExp(`^u-(${statesPattern}):bg-(${stateTokensPattern})$`),
    generate: (className, match) => {
      const state = match[1];
      const token = match[2];
      const escaped = escapeSelector(className);

      if (state === 'disabled') {
        return `.${escaped} {
  background-color: var(--color-${token}-${state}) !important;
}`;
      }
      return `.${escaped}:${state}:not(:disabled) {
  background-color: var(--color-${token}-${state}) !important;
}`;
    },
  },

  // State variant text: u-hover:text-primary, etc.
  {
    name: 'state-text-color',
    category: 'colors',
    pattern: new RegExp(`^u-(${statesPattern}):text-(${stateTokensPattern})$`),
    generate: (className, match) => {
      const state = match[1];
      const token = match[2];
      const escaped = escapeSelector(className);

      if (state === 'disabled') {
        return `.${escaped} {
  color: var(--color-${token}-${state}) !important;
}`;
      }
      return `.${escaped}:${state}:not(:disabled) {
  color: var(--color-${token}-${state}) !important;
}`;
    },
  },

  // State variant border: u-hover:border-primary, etc.
  {
    name: 'state-border-color',
    category: 'colors',
    pattern: new RegExp(
      `^u-(${statesPattern}):border-(${stateTokensPattern})$`
    ),
    generate: (className, match) => {
      const state = match[1];
      const token = match[2];
      const escaped = escapeSelector(className);

      if (state === 'disabled') {
        return `.${escaped} {
  border-color: var(--color-${token}-${state}) !important;
}`;
      }
      return `.${escaped}:${state}:not(:disabled) {
  border-color: var(--color-${token}-${state}) !important;
}`;
    },
  },

  // Transparent background: u-bg-transparent
  {
    name: 'background-transparent',
    category: 'colors',
    pattern: /^u-bg-transparent$/,
    generate: className => `.${className} {
  background-color: transparent !important;
}`,
  },

  // Background colors: u-bg-primary, u-bg-surface, etc.
  {
    name: 'background-color',
    category: 'colors',
    pattern: new RegExp(`^u-bg-(${colorTokensPattern})$`),
    generate: (className, match) => {
      const token = match[1];
      return `.${className} {
  background-color: var(--color-${token}) !important;
}`;
    },
  },

  // Text colors: u-text-primary, u-text-muted, etc.
  {
    name: 'text-color',
    category: 'colors',
    pattern: new RegExp(`^u-text-(${textColorTokensPattern})$`),
    generate: (className, match) => {
      const token = match[1];
      return `.${className} {
  color: var(--color-${token}) !important;
}`;
    },
  },

  // Border colors: u-border-primary, u-border-secondary, etc.
  // Excludes semantic border names (divider, card, etc.) which are handled by border patterns
  {
    name: 'border-color-token',
    category: 'colors',
    pattern: new RegExp(`^u-border-(${borderColorTokensPattern})$`),
    generate: (className, match) => {
      const token = match[1];
      return `.${className} {
  border-color: var(--color-${token}) !important;
}`;
    },
  },
];
