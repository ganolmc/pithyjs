/** @codex
{
  "id": "pithy.vite-plugin-design-system.patterns.radius",
  "title": "Border Radius Utility Patterns",
  "category": "plugin",
  "description": "Border radius utility pattern generator.",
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
import { RADIUS_SIZES } from '@pithyjs/design-system/radius';

// ── Value Maps ──────────────────────────────────────────────────────

const RADIUS_SIZE_VALUES: Record<string, string> = {};
for (const size of RADIUS_SIZES) {
  RADIUS_SIZE_VALUES[size] = size === 'none' ? '0' : `var(--radius-${size})`;
}

const RADIUS_SIDES: Record<string, string[]> = {
  t: ['border-top-left-radius', 'border-top-right-radius'],
  b: ['border-bottom-left-radius', 'border-bottom-right-radius'],
  l: ['border-top-left-radius', 'border-bottom-left-radius'],
  r: ['border-top-right-radius', 'border-bottom-right-radius'],
};

const RADIUS_CORNERS: Record<string, string> = {
  tl: 'border-top-left-radius',
  tr: 'border-top-right-radius',
  bl: 'border-bottom-left-radius',
  br: 'border-bottom-right-radius',
};

// ── Helpers ─────────────────────────────────────────────────────────

function sizePattern(): string {
  return RADIUS_SIZES.join('|');
}

function sidePattern(): string {
  return Object.keys(RADIUS_SIDES).join('|');
}

function cornerPattern(): string {
  return Object.keys(RADIUS_CORNERS).join('|');
}

// ── Patterns ────────────────────────────────────────────────────────

export const radiusPatterns: UtilityPattern[] = [
  // ── Basic radius (all corners) ───────────────────────
  {
    name: 'radius',
    category: 'radius',
    pattern: new RegExp(`^u-radius-(${sizePattern()})$`),
    generate: (className, match) => {
      const size = match[1];
      return `.${className} {
  border-radius: ${RADIUS_SIZE_VALUES[size]} !important;
}`;
    },
  },

  // ── Circle ───────────────────────────────────────────
  {
    name: 'radius-circle',
    category: 'radius',
    pattern: /^u-radius-circle$/,
    generate: className => `.${className} {
  border-radius: 50% !important;
}`,
  },

  // ── Full (pill shape) ─────────────────────────────────
  {
    name: 'radius-full',
    category: 'radius',
    pattern: /^u-radius-full$/,
    generate: className => `.${className} {
  border-radius: var(--radius-pill, 9999px) !important;
}`,
  },

  // ── Side-specific radius ─────────────────────────────
  {
    name: 'radius-side',
    category: 'radius',
    pattern: new RegExp(`^u-radius-(${sidePattern()})-(${sizePattern()})$`),
    generate: (className, match) => {
      const side = match[1];
      const size = match[2];
      const properties = RADIUS_SIDES[side];
      const value = RADIUS_SIZE_VALUES[size];
      return `.${className} {
${properties.map(p => `  ${p}: ${value} !important;`).join('\n')}
}`;
    },
  },

  // ── Corner-specific radius ───────────────────────────
  {
    name: 'radius-corner',
    category: 'radius',
    pattern: new RegExp(`^u-radius-(${cornerPattern()})-(${sizePattern()})$`),
    generate: (className, match) => {
      const corner = match[1];
      const size = match[2];
      const property = RADIUS_CORNERS[corner];
      const value = RADIUS_SIZE_VALUES[size];
      return `.${className} {
  ${property}: ${value} !important;
}`;
    },
  },
];
