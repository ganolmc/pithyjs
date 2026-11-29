/** @codex
{
  "id": "pithy.vite-plugin-design-system.patterns.iconography",
  "title": "Iconography Utility Patterns",
  "category": "plugin",
  "description": "Iconography utility pattern generator for icon sizing and alignment.",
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
  ICON_SIZE_LEVELS,
  ICON_BUTTON_LEVELS,
  ICON_STROKE_LEVELS,
} from '@pithyjs/design-system/iconography';

// ── Patterns ────────────────────────────────────────────────────────

export const iconographyPatterns: UtilityPattern[] = [
  // ── Icon size ────────────────────────────────────────
  {
    name: 'icon-size',
    category: 'iconography',
    pattern: new RegExp(`^u-icon-(${ICON_SIZE_LEVELS.join('|')})$`),
    generate: (className, match) => {
      const level = match[1];
      return `.${className} {
  width: var(--icon-size-${level}) !important;
  height: var(--icon-size-${level}) !important;
}`;
    },
  },

  // ── Icon button container ────────────────────────────
  {
    name: 'icon-button',
    category: 'iconography',
    pattern: new RegExp(`^u-icon-button-(${ICON_BUTTON_LEVELS.join('|')})$`),
    generate: (className, match) => {
      const level = match[1];
      return `.${className} {
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  width: var(--icon-button-${level}) !important;
  height: var(--icon-button-${level}) !important;
}`;
    },
  },

  // ── Icon stroke width ─────────────────────────────
  {
    name: 'icon-stroke',
    category: 'iconography',
    pattern: new RegExp(`^u-icon-stroke-(${ICON_STROKE_LEVELS.join('|')})$`),
    generate: (className, match) => {
      const level = match[1];
      return `.${className} {
  stroke-width: var(--icon-stroke-${level}) !important;
}`;
    },
  },
];
