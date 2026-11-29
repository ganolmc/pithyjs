/** @codex
{
  "id": "pithy.vite-plugin-design-system.generator",
  "title": "CSS Generator",
  "category": "plugin",
  "description": "Generates CSS rules from collected utility classes, grouping output by category in deterministic order.",
  "since": "0.0.1",
  "stability": "experimental",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "generator.test.ts" },
    "integration": { "required": true, "covered": true, "file": "integration.test.ts" },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import type {
  UtilityPattern,
  UtilityCategory,
  GenerationResult,
  GenerationStats,
  ResolvedPluginOptions,
} from './types';
import {
  parseUtility,
  escapeSelector,
  isStateVariant,
  isModeVariant,
} from './extractor';
import { allPatterns } from './patterns';
import { cssTokens } from './cssTokens';

/**
 * Category output order for deterministic CSS generation
 */
const CATEGORY_ORDER: UtilityCategory[] = [
  'colors',
  'spacing',
  'borders',
  'typography',
  'layout',
  'a11y',
  'radius',
  'shadows',
  'motion',
  'iconography',
];

/**
 * Map state variant names to CSS pseudo-class selectors
 */
const STATE_PSEUDO_MAP: Record<string, string> = {
  hover: ':hover',
  focus: ':focus',
  'focus-visible': ':focus-visible',
  active: ':active',
  disabled: ':disabled',
  selected: "[aria-selected='true']",
};

/**
 * Try to match a utility class name against all registered patterns
 *
 * @returns The first matching pattern and its regex match, or null
 */
function matchUtility(
  utility: string,
  patterns: UtilityPattern[]
): { pattern: UtilityPattern; match: RegExpMatchArray } | null {
  for (const pattern of patterns) {
    const match = utility.match(pattern.pattern);
    if (match) {
      return { pattern, match };
    }
  }
  return null;
}

/**
 * Regex that matches a base class selector token (`.u-foo`)
 * plus any trailing pseudo-classes/attribute selectors.
 *
 * Captures:
 *   [0] full match (e.g. `.u-ring:focus-visible`)
 *   [1] pseudo/attr suffix (e.g. `:focus-visible`) or empty string
 */
function selectorTokenRegex(baseUtility: string): RegExp {
  // Escape regex-special chars in the class name (hyphens are safe)
  const escaped = baseUtility.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // After the class name, optionally match pseudo-classes (`:foo`, `:foo-bar`)
  // and attribute selectors (`[...]`). Stop at whitespace, comma, or `{`.
  return new RegExp(
    `\\.${escaped}((?::[\\w-]+(?:\\([^)]*\\))?|\\[[^\\]]*\\])*)`,
    'g'
  );
}

/**
 * Rewrite selectors in generated CSS, replacing the base utility class token
 * with the variant class and the variant's pseudo suffix.
 *
 * Any pseudo-classes already present on the base selector are stripped and
 * replaced by the variant's pseudo, preventing doubled pseudo-classes like
 * `.foo:focus-visible:not(:disabled):focus-visible`.
 */
function rewriteSelectors(
  baseCSS: string,
  baseUtility: string,
  escapedFull: string,
  selectorSuffix: string
): string {
  const re = selectorTokenRegex(baseUtility);
  return baseCSS.replace(re, `.${escapedFull}${selectorSuffix}`);
}

/**
 * Wrap generated base CSS with a state variant pseudo-class
 *
 * Rewrites every selector that references the base utility, replacing the
 * class name with the escaped variant class and appending the variant's
 * pseudo-class. Any pseudo-classes already present on the base selector
 * (e.g. `:focus`, `:focus-visible` from ring patterns) are stripped first
 * to avoid doubled pseudo-classes.
 *
 * For `disabled`, no `:not(:disabled)` guard is needed.
 * For `selected`, uses `[aria-selected='true']` attribute selector.
 * For all others, appends `:pseudo:not(:disabled)`.
 *
 * Handles complex selectors like `.u-stack-md > * + *` by replacing
 * only the base class portion of the selector.
 */
function wrapWithStateVariant(
  fullClassName: string,
  baseUtility: string,
  variant: string,
  baseCSS: string
): string {
  const escapedFull = escapeSelector(fullClassName);
  const pseudo = STATE_PSEUDO_MAP[variant];
  if (!pseudo) return baseCSS;

  // Build the replacement selector suffix
  let selectorSuffix: string;
  if (variant === 'disabled') {
    selectorSuffix = `${pseudo}`;
  } else if (variant === 'selected') {
    selectorSuffix = `${pseudo}`;
  } else {
    selectorSuffix = `${pseudo}:not(:disabled)`;
  }

  return rewriteSelectors(baseCSS, baseUtility, escapedFull, selectorSuffix);
}

/**
 * Wrap generated base CSS with a mode variant (dark/light theme)
 *
 * Rewrites every selector that references the base utility, replacing the
 * class name with the escaped variant class and prepending the theme scope.
 * Any pseudo-classes already present on the base selector are preserved.
 */
function wrapWithModeVariant(
  fullClassName: string,
  baseUtility: string,
  variant: string,
  baseCSS: string
): string {
  const escapedFull = escapeSelector(fullClassName);
  const re = selectorTokenRegex(baseUtility);

  return baseCSS.replace(re, (_match, pseudoSuffix: string) => {
    return `[data-theme="${variant}"] .${escapedFull}${pseudoSuffix}`;
  });
}

/**
 * Generate CSS for a set of utility class names
 *
 * Processes each utility by:
 * 1. Attempting a direct pattern match on the full class name
 * 2. If the class has a variant prefix (e.g., `hover:u-bg-primary`),
 *    matching the base utility and wrapping with the variant
 *
 * Output is grouped by category in a deterministic order.
 *
 * @param utilities - Set of utility class names to generate CSS for
 * @param _options - Resolved plugin options (reserved for future use)
 * @returns GenerationResult with CSS string, matched/unknown sets, and stats
 */
/** @codexApi {"parent":"pithy.vite-plugin-design-system.generator","name":"generateCSS","stability":"experimental","signature":"(utilities: Set<string>, options: ResolvedPluginOptions) => GenerationResult"} */
export function generateCSS(
  utilities: Set<string>,
  _options: ResolvedPluginOptions
): GenerationResult {
  const matched = new Set<string>();
  const unknown = new Set<string>();
  const byCategory: Partial<Record<UtilityCategory, number>> = {};
  const cssBlocks = new Map<UtilityCategory, string[]>();

  const sortedUtilities = [...utilities].sort();

  for (const className of sortedUtilities) {
    // 1. Try direct match on the full class name
    //    This handles design-system conventions like `u-hover:bg-primary`
    //    where state is embedded in the utility name
    const directResult = matchUtility(className, allPatterns);

    if (directResult) {
      // External patterns are recognized as valid but CSS is provided elsewhere (e.g. SCSS)
      if (directResult.pattern.external) {
        matched.add(className);
        const cat = directResult.pattern.category;
        byCategory[cat] = (byCategory[cat] || 0) + 1;
        continue;
      }

      const css = directResult.pattern.generate(className, directResult.match);
      if (css) {
        matched.add(className);
        const cat = directResult.pattern.category;
        byCategory[cat] = (byCategory[cat] || 0) + 1;
        if (!cssBlocks.has(cat)) cssBlocks.set(cat, []);
        cssBlocks.get(cat)!.push(css);
        continue;
      }
    }

    // 2. If the class has a variant prefix, try matching the base utility
    //    This handles prefix variants like `hover:u-bg-primary`
    const parsed = parseUtility(className);

    if (parsed.variant) {
      const baseResult = matchUtility(parsed.utility, allPatterns);

      if (baseResult) {
        // External patterns (SCSS-provided) don't support variant prefixes —
        // the SCSS doesn't generate hover:/dark: scoped versions.
        // Treat variant-prefixed externals as unknown so missing styles
        // don't fail silently.
        if (baseResult.pattern.external) {
          unknown.add(className);
          continue;
        }

        const baseCSS = baseResult.pattern.generate(
          parsed.utility,
          baseResult.match
        );

        if (baseCSS) {
          let wrappedCSS: string | null = null;

          if (isStateVariant(parsed.variant)) {
            wrappedCSS = wrapWithStateVariant(
              className,
              parsed.utility,
              parsed.variant,
              baseCSS
            );
          } else if (isModeVariant(parsed.variant)) {
            wrappedCSS = wrapWithModeVariant(
              className,
              parsed.utility,
              parsed.variant,
              baseCSS
            );
          }

          if (wrappedCSS) {
            matched.add(className);
            const cat = baseResult.pattern.category;
            byCategory[cat] = (byCategory[cat] || 0) + 1;
            if (!cssBlocks.has(cat)) cssBlocks.set(cat, []);
            cssBlocks.get(cat)!.push(wrappedCSS);
            continue;
          }
        }
      }
    }

    // 3. No match found
    unknown.add(className);
  }

  // Build final CSS grouped by category
  const parts: string[] = [];

  parts.push(`/**
 * Pithy Design System - Generated Utilities
 *
 * Auto-generated by @pithyjs/vite-plugin designSystemPlugin.
 * Only utilities used in your source files are included.
 *
 * ${matched.size} matched, ${unknown.size} unknown out of ${utilities.size} total
 */`);

  // Emit CSS custom property tokens for categories that need them.
  // Categories like "layout" are CSS-only (no runtime manager) so their
  // tokens (--blur-*, --z-*) must come from the generated stylesheet.
  const emittedTokenCategories = new Set<UtilityCategory>();
  for (const category of CATEGORY_ORDER) {
    if (cssBlocks.has(category) && cssTokens[category]) {
      parts.push(`\n/* --- ${category} tokens --- */`);
      parts.push(cssTokens[category]);
      emittedTokenCategories.add(category);
    }
  }

  for (const category of CATEGORY_ORDER) {
    const blocks = cssBlocks.get(category);
    if (blocks && blocks.length > 0) {
      parts.push(`\n/* --- ${category} --- */`);
      parts.push(blocks.sort().join('\n\n'));
    }
  }

  const css = parts.join('\n') + '\n';

  const cssBytes = new TextEncoder().encode(css).length;

  const stats: GenerationStats = {
    total: utilities.size,
    matched: matched.size,
    unknown: unknown.size,
    byCategory,
    cssBytes,
  };

  return { css, matched, unknown, stats };
}
