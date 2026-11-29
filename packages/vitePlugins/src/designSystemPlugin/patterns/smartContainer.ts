/** @codex
{
  "id": "pithy.vite-plugin-design-system.patterns.smart-container",
  "title": "SmartContainer Utility Patterns",
  "category": "plugin",
  "description": "Smart container utility pattern generator for responsive container queries.",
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

// ── SmartContainer Recipe Patterns ────────────────────────────────────

export const smartContainerPatterns: UtilityPattern[] = [
  // ── Stack-to-Row recipe ───────────────────────────────────
  // Flex column by default, switches to row at sm container breakpoint
  {
    name: 'sc-stack-to-row',
    category: 'layout',
    pattern: /^u-sc-stack-to-row$/,
    generate: className => `.${className} {
  display: flex !important;
  flex-direction: column !important;
}
@container (min-width: ${CONTAINER_BREAKPOINTS.sm}) {
  .${className} { flex-direction: row !important; }
}`,
  },

  // ── Sidebar recipe ────────────────────────────────────────
  // Single column by default, switches to sidebar layout at sm breakpoint
  {
    name: 'sc-sidebar',
    category: 'layout',
    pattern: /^u-sc-sidebar$/,
    generate: className => `.${className} {
  display: grid !important;
  grid-template-columns: 1fr !important;
}
@container (min-width: ${CONTAINER_BREAKPOINTS.sm}) {
  .${className} { grid-template-columns: minmax(12.5rem, 1fr) 3fr !important; }
}`,
  },

  // ── Child control: data-span ──────────────────────────────
  // [data-span="full"] → grid-column: 1 / -1  (full width in grid recipes)
  // [data-span="2|3"] → progressive: full-width at narrow, span N at wider.
  //   Prevents implicit-column creation & overflow when auto-fit produces
  //   fewer explicit columns than the requested span.
  {
    name: 'sc-child-span',
    category: 'layout',
    pattern: /^u-sc-child-span$/,
    generate: className => `.${className} {
  overflow-x: clip !important;
}
.${className} > [data-span="full"] {
  grid-column: 1 / -1 !important;
}
.${className} > [data-span="2"],
.${className} > [data-span="3"] {
  grid-column: 1 / -1 !important;
}
@container (min-width: ${CONTAINER_BREAKPOINTS.sm}) {
  .${className} > [data-span="2"] {
    grid-column: span 2 !important;
  }
}
@container (min-width: ${CONTAINER_BREAKPOINTS.md}) {
  .${className} > [data-span="3"] {
    grid-column: span 3 !important;
  }
}`,
  },

  // ── Child control: data-collapse ──────────────────────────
  // [data-collapse="full"] → full width at narrow container widths
  {
    name: 'sc-child-collapse',
    category: 'layout',
    pattern: /^u-sc-child-collapse$/,
    generate:
      className => `/* Both properties so one rule works in grid and flex contexts */
.${className} > [data-collapse="full"] {
  grid-column: 1 / -1 !important;
  flex-basis: 100% !important;
}
@container (min-width: ${CONTAINER_BREAKPOINTS.sm}) {
  .${className} > [data-collapse="full"] {
    grid-column: auto !important;
    flex-basis: auto !important;
  }
}`,
  },
];
