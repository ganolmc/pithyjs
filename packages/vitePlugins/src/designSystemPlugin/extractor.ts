/** @codex
{
  "id": "pithy.vite-plugin-design-system.extractor",
  "title": "Utility Class Extractor",
  "category": "plugin",
  "description": "Extracts and parses PithyJS utility class names from source file content using regex pattern matching.",
  "since": "0.0.1",
  "stability": "stable",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "extractor.test.ts" },
    "integration": { "required": true, "covered": true, "file": "integration.test.ts" },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import type { ParsedUtility } from './types';

/**
 * Regex to match utility classes with optional variant prefix
 *
 * Matches patterns like:
 * - u-bg-primary              (base utility)
 * - u-text-muted              (base utility)
 * - hover:u-bg-secondary      (prefix variant)
 * - dark:u-text-inverse        (prefix variant)
 * - focus:u-ring               (prefix variant)
 * - u-hover:bg-secondary       (embedded variant)
 * - u-hover:text-surface       (embedded variant)
 *
 * The pattern captures:
 * - Optional variant prefix (word characters and hyphens, followed by colon)
 * - u- prefix followed by word characters and hyphens
 * - Optional colon-separated continuations for embedded variant convention
 */
const UTILITY_PATTERN = /\b(?:[\w-]+:)?u-[\w-]+(?::[\w-]+)*/g;

/**
 * Regex to parse a utility class into variant and base utility
 * Group 1: variant (optional)
 * Group 2: base utility
 */
const PARSE_PATTERN = /^(?:([\w-]+):)?(.+)$/;

/**
 * State variants that map to pseudo-classes
 * Based on existing SCSS utilities in the design system
 */
const STATE_VARIANTS = [
  'hover',
  'focus',
  'focus-visible',
  'active',
  'disabled',
  'selected',
] as const;

/**
 * Mode variants for theme switching
 * Maps to [data-theme="dark"] and [data-theme="light"]
 */
const MODE_VARIANTS = ['dark', 'light'] as const;

/**
 * All known variants combined
 */
const ALL_VARIANTS = [...STATE_VARIANTS, ...MODE_VARIANTS] as const;

export type StateVariant = (typeof STATE_VARIANTS)[number];
export type ModeVariant = (typeof MODE_VARIANTS)[number];
export type KnownVariant = (typeof ALL_VARIANTS)[number];

/**
 * Extract all utility classes from file content
 *
 * @param content - File content to scan
 * @returns Set of unique utility class names found
 *
 * @example
 * const content = `
 *   class="u-flex u-gap-md hover:u-bg-primary"
 *   className={clsx('u-p-lg', isActive && 'u-bg-surface')}
 * `;
 * const utilities = extractUtilities(content);
 * // Set { 'u-flex', 'u-gap-md', 'hover:u-bg-primary', 'u-p-lg', 'u-bg-surface' }
 */
/** @codexApi {"parent":"pithy.vite-plugin-design-system.extractor","name":"extractUtilities","stability":"stable","signature":"(content: string) => Set<string>"} */
export function extractUtilities(content: string): Set<string> {
  const matches = content.match(UTILITY_PATTERN) || [];
  // Discard incomplete fragments from dynamic template literals
  // No valid utility ends with "-"
  return new Set(matches.filter(m => !m.endsWith('-')));
}

/**
 * Parse a utility class into its variant and base utility components
 *
 * @param className - Full class name (e.g., 'hover:u-bg-primary')
 * @returns Parsed utility object
 *
 * @example
 * parseUtility('hover:u-bg-primary')
 * // { full: 'hover:u-bg-primary', variant: 'hover', utility: 'u-bg-primary' }
 *
 * parseUtility('u-flex')
 * // { full: 'u-flex', variant: null, utility: 'u-flex' }
 */
/** @codexApi {"parent":"pithy.vite-plugin-design-system.extractor","name":"parseUtility","stability":"stable","signature":"(className: string) => ParsedUtility"} */
export function parseUtility(className: string): ParsedUtility {
  const match = className.match(PARSE_PATTERN);
  return {
    full: className,
    variant: match?.[1] || null,
    utility: match?.[2] || className,
  };
}

/**
 * Check if a variant is a state variant (pseudo-class)
 */
export function isStateVariant(variant: string): variant is StateVariant {
  return (STATE_VARIANTS as readonly string[]).includes(variant);
}

/**
 * Check if a variant is a mode variant (theme)
 */
export function isModeVariant(variant: string): variant is ModeVariant {
  return (MODE_VARIANTS as readonly string[]).includes(variant);
}

/**
 * Check if a variant is known to the system
 */
export function isKnownVariant(variant: string): variant is KnownVariant {
  return (ALL_VARIANTS as readonly string[]).includes(variant);
}

/**
 * Escape a class name for use in CSS selector
 * Handles special characters like colons in variant prefixes
 *
 * @param className - Raw class name
 * @returns Escaped class name safe for CSS
 *
 * @example
 * escapeSelector('hover:u-bg-primary')
 * // 'hover\\:u-bg-primary'
 */
/** @codexApi {"parent":"pithy.vite-plugin-design-system.extractor","name":"escapeSelector","stability":"stable","signature":"(className: string) => string"} */
export function escapeSelector(className: string): string {
  // Escape special CSS selector characters
  return className.replace(/([:\\/@])/g, '\\$1');
}

/**
 * Get all unique utilities from a map of file utilities
 */
export function getAllUniqueUtilities(
  fileUtilities: Map<string, Set<string>>
): Set<string> {
  const all = new Set<string>();

  for (const utilities of fileUtilities.values()) {
    for (const utility of utilities) {
      all.add(utility);
    }
  }

  return all;
}
