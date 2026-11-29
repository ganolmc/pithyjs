/** @codex
{
  "id": "pithy.vite-plugin-design-system.patterns",
  "title": "Design System Pattern Registry",
  "category": "plugin",
  "description": "Registry of all CSS utility pattern generators for the design system plugin.",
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

import { colorPatterns } from './colors';
import { spacingPatterns } from './spacing';
import { borderPatterns } from './borders';
import { typographyPatterns } from './typography';
import { layoutPatterns } from './layout';
import { a11yPatterns } from './a11y';
import { radiusPatterns } from './radius';
import { shadowPatterns } from './shadows';
import { motionPatterns } from './motion';
import { iconographyPatterns } from './iconography';
import { smartContainerPatterns } from './smartContainer';

/**
 * All utility patterns combined in order of specificity
 * More specific patterns should come first to prevent false matches
 */
export const allPatterns: UtilityPattern[] = [
  ...colorPatterns,
  ...spacingPatterns,
  ...borderPatterns,
  ...typographyPatterns,
  ...layoutPatterns,
  ...smartContainerPatterns,
  ...a11yPatterns,
  ...radiusPatterns,
  ...shadowPatterns,
  ...motionPatterns,
  ...iconographyPatterns,
];
