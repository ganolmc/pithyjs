/** @codex
{
  "id": "pithy.design-system.typography.typography-vars",
  "title": "Typography CSS Variable Formatter",
  "category": "runtime",
  "risk": "high"
}
*/

import type {
  TypographyConfig,
  ComputedTypography,
  FluidConfig,
  LetterSpacingConfig,
  OpenTypeFeatures,
} from './types.js';
import {
  DEFAULT_TYPOGRAPHY_CONFIG,
  SYSTEM_FONT_STACKS,
} from './default-config.js';
import { calculateHeadingSizes, pxToRem } from '../scales/modular-scale.js';
import {
  calculateFluidHeadingSizes,
  calculateFluidLineHeight,
  calculateProportionalFluidSizes,
} from '../scales/fluid-scale.js';
import { DEFAULT_VIEWPORT_BOUNDS } from '../scales/constants.js';
import {
  spacingTokenCssVars,
  fontWeightTokenCssVars,
} from './design-tokens.js';
import {
  FONT_VARIANT_CAPS,
  FONT_VARIANT_NUMERIC,
  FONT_FEATURE_SETTINGS,
  OPENTYPE_FEATURES,
} from './constants.js';
import {
  INLINE_CODE_VALUES,
  LINE_HEIGHT_VALUES,
} from '../_generated/tokens.js';

/**
 * Pure, DOM-free typography → CSS custom property formatting.
 *
 * ## Why this module exists
 *
 * `TypographyManager.apply()` used to compute *and* write its ~40 custom
 * properties inline, which made the set of properties it produces impossible to
 * obtain without a DOM. Static (SSG) output therefore had every `--font-*` /
 * `--line-height-*` token undefined until JavaScript ran.
 *
 * This module is the **single source of truth** for that mapping, mirroring
 * `colors/token-css.ts`: the runtime manager and the build-time serializer both
 * go through {@link typographyCssVars}, so the static stylesheet and the
 * hydrated inline styles are identical by construction rather than by test
 * discipline.
 *
 * Dependency direction is one-way — `typography-manager.ts` imports this module,
 * never the reverse. Nothing here may touch `document` / `window`: the module is
 * reachable from the Node-only `@pithyjs/design-system/palette` bundle.
 */

/**
 * Line height thresholds based on font size
 * Larger text needs tighter line height for visual balance
 * @internal
 */
const LINE_HEIGHT_THRESHOLDS = [
  { minSize: 40, lineHeight: 1.1 },
  { minSize: 30, lineHeight: 1.15 },
  { minSize: 24, lineHeight: 1.2 },
  { minSize: 20, lineHeight: 1.3 },
  { minSize: 0, lineHeight: 1.6 }, // Smaller text needs looser line height
] as const;

/**
 * Scale multipliers for additional size tokens
 * Applied to baseSize to generate xs, sm, lg, xl, 2xl sizes
 * @internal
 */
const SIZE_SCALE_MULTIPLIERS = {
  xs: 0.75, // 12px @ 16px base
  sm: 0.875, // 14px @ 16px base
  lg: 1.125, // 18px @ 16px base
  xl: 1.25, // 20px @ 16px base
  '2xl': 1.5, // 24px @ 16px base
  '3xl': 1.875, // 30px @ 16px base
  '4xl': 2.25, // 36px @ 16px base
} as const;

/**
 * Line heights for additional size tokens
 * @internal
 */
const SIZE_LINE_HEIGHTS = {
  xs: 1.4,
  sm: 1.45,
  lg: 1.55,
  xl: 1.6,
  '2xl': 1.35,
  '3xl': 1.3,
  '4xl': 1.25,
} as const;

/**
 * Creates a font stack with custom font + system fallbacks
 * Avoids duplication if custom font is already a system stack
 * @internal
 */
function createFontStack(
  customFont: string,
  stackType: 'sansSerif' | 'serif' | 'mono'
): string {
  const systemStack = SYSTEM_FONT_STACKS[stackType];

  // If custom font is already the system stack, return as-is
  if (customFont === systemStack) {
    return systemStack;
  }

  // Prepend custom font with proper quoting if needed
  const quotedCustom =
    customFont.includes(' ') &&
    !customFont.startsWith('"') &&
    !customFont.startsWith("'")
      ? `'${customFont}'`
      : customFont;

  return `${quotedCustom}, ${systemStack}`;
}

/**
 * Generates font-feature-settings CSS value from OpenType features config
 * @internal
 */
function generateFontFeatureSettings(features: OpenTypeFeatures): string {
  const settings: string[] = [];

  if (features.liga !== undefined)
    settings.push(`"${OPENTYPE_FEATURES.LIGA}" ${features.liga ? 1 : 0}`);
  if (features.dlig !== undefined)
    settings.push(`"${OPENTYPE_FEATURES.DLIG}" ${features.dlig ? 1 : 0}`);
  if (features.calt !== undefined)
    settings.push(`"${OPENTYPE_FEATURES.CALT}" ${features.calt ? 1 : 0}`);
  if (features.salt !== undefined)
    settings.push(`"${OPENTYPE_FEATURES.SALT}" ${features.salt ? 1 : 0}`);
  if (features.smcp !== undefined)
    settings.push(`"${OPENTYPE_FEATURES.SMCP}" ${features.smcp ? 1 : 0}`);
  if (features.tnum !== undefined)
    settings.push(`"${OPENTYPE_FEATURES.TNUM}" ${features.tnum ? 1 : 0}`);
  if (features.pnum !== undefined)
    settings.push(`"${OPENTYPE_FEATURES.PNUM}" ${features.pnum ? 1 : 0}`);
  if (features.onum !== undefined)
    settings.push(`"${OPENTYPE_FEATURES.ONUM}" ${features.onum ? 1 : 0}`);
  if (features.lnum !== undefined)
    settings.push(`"${OPENTYPE_FEATURES.LNUM}" ${features.lnum ? 1 : 0}`);

  return settings.length > 0
    ? settings.join(', ')
    : FONT_FEATURE_SETTINGS.NORMAL;
}

/**
 * Computes every derived typography value from a (merged) configuration.
 *
 * Extracted verbatim from `TypographyManager`'s former private `compute()`, so
 * the manager and the static serializer derive sizes, line heights, families and
 * fluid clamps from exactly the same code path.
 *
 * @param config - A merged typography config (see `mergeTypographyConfig`).
 * @returns The computed size/line-height/family/fluid values.
 *
 * @example
 * ```typescript
 * const computed = computeTypography(mergeTypographyConfig({ baseSize: 18 }));
 * computed.fontSizes.h1; // '2.6975rem'
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.typography.typography-vars","name":"computeTypography","stability":"stable","signature":"(config: TypographyConfig) => ComputedTypography"} */
export function computeTypography(
  config: TypographyConfig
): ComputedTypography {
  const {
    baseSize = DEFAULT_TYPOGRAPHY_CONFIG.baseSize,
    lineHeight = DEFAULT_TYPOGRAPHY_CONFIG.lineHeight,
    scale = DEFAULT_TYPOGRAPHY_CONFIG.scale,
    letterSpacing = DEFAULT_TYPOGRAPHY_CONFIG.letterSpacing,
    headingFont = DEFAULT_TYPOGRAPHY_CONFIG.headingFont,
    bodyFont = DEFAULT_TYPOGRAPHY_CONFIG.bodyFont,
    monoFont = DEFAULT_TYPOGRAPHY_CONFIG.monoFont,
    fluid,
  } = config;

  // Resolve scale ratio
  const scaleRatio = typeof scale === 'object' ? scale.ratio : scale;

  // Calculate base sizes
  const headingSizes = calculateHeadingSizes(baseSize, scaleRatio);

  // Calculate line heights (larger text needs tighter line height)
  const lineHeights: Record<string, number> = {};
  for (const [level, size] of Object.entries(headingSizes)) {
    // Use base line height for sizes >= 16px, otherwise apply threshold-based values
    if (size >= 16) {
      // Apply thresholds for larger sizes
      const threshold = LINE_HEIGHT_THRESHOLDS.find(t => size >= t.minSize);
      lineHeights[level] = threshold?.lineHeight ?? lineHeight;
    } else {
      // Smaller text needs looser line height
      lineHeights[level] = 1.6;
    }
  }

  // Convert to rem
  const fontSizes: Record<string, string> = {};
  for (const [key, value] of Object.entries(headingSizes)) {
    fontSizes[key] = pxToRem(value, baseSize);
  }

  // Add additional size tokens
  for (const [key, multiplier] of Object.entries(SIZE_SCALE_MULTIPLIERS)) {
    fontSizes[key] = pxToRem(baseSize * multiplier, baseSize);
    // Apply line height if defined in SIZE_LINE_HEIGHTS
    const lh = SIZE_LINE_HEIGHTS[key as keyof typeof SIZE_LINE_HEIGHTS];
    if (lh) lineHeights[key] = lh;
  }

  // Resolve font families
  const fontFamilies = {
    heading: typeof headingFont === 'string' ? headingFont : headingFont.family,
    body: typeof bodyFont === 'string' ? bodyFont : bodyFont.family,
    mono: typeof monoFont === 'string' ? monoFont : monoFont.family,
  };

  // Extract scale steps
  const scaleSteps = Object.values(headingSizes);

  // Resolve letter spacing
  const defaultLS = DEFAULT_TYPOGRAPHY_CONFIG.letterSpacing;
  const resolvedLetterSpacing =
    typeof letterSpacing === 'object'
      ? {
          body: letterSpacing.body || defaultLS.body,
          heading: letterSpacing.heading || defaultLS.heading,
        }
      : defaultLS;

  const computed: ComputedTypography = {
    fontSizes,
    lineHeights,
    letterSpacing: resolvedLetterSpacing as LetterSpacingConfig,
    fontFamilies,
    scaleSteps,
  };

  // Calculate fluid values if enabled
  if (fluid) {
    const fluidConfig: FluidConfig =
      typeof fluid === 'boolean'
        ? {
            enabled: true,
            mode: 'proportional', // Default to proportional mode
            minViewport: DEFAULT_VIEWPORT_BOUNDS.MIN,
            maxViewport: DEFAULT_VIEWPORT_BOUNDS.MAX,
          }
        : fluid;

    if (fluidConfig.enabled) {
      // Determine which fluid mode to use
      const mode = fluidConfig.mode ?? 'proportional';

      if (mode === 'proportional') {
        // ─── Proportional Mode (Recommended) ────────────────────────────
        // All text scales with viewport using: calc(base + ratio * vw)
        computed.fluidValues = calculateProportionalFluidSizes({
          baseSize: (baseSize / 16) * 0.9, // Convert px to rem and apply default multiplier
          ratio: fluidConfig.ratio,
          headingAmplification: fluidConfig.headingAmplification,
        });

        // Store fluid config for CSS variable output
        (computed as ComputedTypography & { fluidRatio?: number }).fluidRatio =
          fluidConfig.ratio ?? 0.35;
      } else {
        // ─── Modular Mode ──────────────────────────────────────
        // Only headings scale using modular scale ratios
        const minScale = fluidConfig.minScale ?? (scaleRatio as number);
        const maxScale = fluidConfig.maxScale ?? (scaleRatio as number);

        computed.fluidValues = calculateFluidHeadingSizes(
          baseSize,
          minScale,
          maxScale,
          fluidConfig.minViewport,
          fluidConfig.maxViewport
        );

        // Fluid line height for body text (modular mode only)
        if (fluidConfig.minScale && fluidConfig.maxScale) {
          const minLH = lineHeight;
          const maxLH = lineHeight * 1.1; // 10% looser at max viewport
          computed.fluidValues['body-line-height'] = calculateFluidLineHeight(
            minLH,
            maxLH,
            fluidConfig.minViewport,
            fluidConfig.maxViewport
          );
        }
      }
    }
  }

  return computed;
}

/**
 * Every CSS custom property the typography module writes for a configuration.
 *
 * The returned record is **exactly** what `TypographyManager.apply()` sets on
 * its target — same keys, same values, same insertion order — because the
 * manager consumes this function rather than duplicating it.
 *
 * Conditional properties stay conditional: `--fluid-ratio`, `--line-height-body`
 * (fluid modular mode), `--text-wrap-heading` / `--text-wrap-body` and the six
 * OpenType variables are **omitted** from the record when unconfigured rather
 * than emitted empty, matching the manager's historical behaviour.
 *
 * @param config - A merged typography config (see `mergeTypographyConfig`).
 * @param computed - Pre-computed values, to avoid recomputing when the caller
 *   already holds them. Defaults to `computeTypography(config)`.
 * @returns CSS custom property name → value, in emission order.
 *
 * @example
 * ```typescript
 * const vars = typographyCssVars(mergeTypographyConfig({ bodyFont: 'Inter' }));
 * vars['--font-family-body']; // "'Inter', -apple-system, …"
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.typography.typography-vars","name":"typographyCssVars","stability":"stable","signature":"(config: TypographyConfig, computed?: ComputedTypography) => Record<string, string>"} */
export function typographyCssVars(
  config: TypographyConfig,
  computed: ComputedTypography = computeTypography(config)
): Record<string, string> {
  const vars: Record<string, string> = {};

  // Base font size
  vars['--base-font-size'] = `${config.baseSize ?? 16}px`;

  // Fluid ratio (proportional mode only)
  const fluidRatio = (computed as ComputedTypography & { fluidRatio?: number })
    .fluidRatio;
  if (fluidRatio !== undefined) {
    vars['--fluid-ratio'] = fluidRatio.toString();
  }

  // Font sizes: an explicit size, else the fluid value, else the static one
  for (const [key, value] of Object.entries(computed.fontSizes)) {
    const fluidValue = computed.fluidValues?.[key];
    vars[`--font-size-${key}`] = config.sizes?.[key] ?? (fluidValue || value);
  }

  // Line heights
  for (const [key, value] of Object.entries(computed.lineHeights)) {
    vars[`--line-height-${key}`] = value.toString();
  }

  // Letter spacing
  vars['--body-letter-spacing'] = computed.letterSpacing.body;
  vars['--heading-letter-spacing'] = computed.letterSpacing.heading;

  // Font families (with system fallbacks)
  vars['--font-family-heading'] = createFontStack(
    computed.fontFamilies.heading,
    'sansSerif'
  );
  vars['--font-family-body'] = createFontStack(
    computed.fontFamilies.body,
    'sansSerif'
  );
  vars['--font-family-mono'] = createFontStack(
    computed.fontFamilies.mono,
    'mono'
  );

  // Base line height
  vars['--base-line-height'] = (config.lineHeight ?? 1.5).toString();

  // Fluid line height (modular mode only)
  if (computed.fluidValues?.['body-line-height']) {
    vars['--line-height-body'] = computed.fluidValues['body-line-height'];
  }

  // Text wrapping — only when explicitly enabled
  if (config.textWrapBalance) {
    vars['--text-wrap-heading'] = 'balance';
  }
  if (config.textWrapPretty) {
    vars['--text-wrap-body'] = 'pretty';
  }

  // OpenType features — only when configured
  if (config.openType) {
    const features = config.openType;
    const featureSettings = generateFontFeatureSettings(features);

    vars['--font-feature-settings'] = featureSettings;
    vars['--heading-font-feature-settings'] = featureSettings;
    vars['--body-font-feature-settings'] = featureSettings;

    const capsValue = features.smcp
      ? FONT_VARIANT_CAPS.SMALL_CAPS
      : FONT_VARIANT_CAPS.NORMAL;
    vars['--heading-font-variant-caps'] = capsValue;
    vars['--font-variant-caps'] = capsValue;

    const numericVariants: string[] = [];
    if (features.tnum) numericVariants.push(FONT_VARIANT_NUMERIC.TABULAR_NUMS);
    if (features.pnum)
      numericVariants.push(FONT_VARIANT_NUMERIC.PROPORTIONAL_NUMS);
    if (features.onum) numericVariants.push(FONT_VARIANT_NUMERIC.OLDSTYLE_NUMS);
    if (features.lnum) numericVariants.push(FONT_VARIANT_NUMERIC.LINING_NUMS);

    vars['--font-variant-numeric'] =
      numericVariants.length > 0
        ? numericVariants.join(' ')
        : FONT_VARIANT_NUMERIC.NORMAL;
  }

  // Static design tokens (spacing scale, font weights) — applied last, exactly
  // as the manager's former `applySpacingTokens()` / `applyFontWeightTokens()`
  // calls did.
  Object.assign(vars, spacingTokenCssVars(), fontWeightTokenCssVars());

  return vars;
}

/**
 * Typography tokens the design system owns but the **runtime manager never
 * writes**.
 *
 * These live in `typography/_generated/_css-variables.scss`, a stylesheet apps
 * do not import (the manager is the intended delivery mechanism, and it skips
 * them). The result is tokens that are referenced by UI Kit SCSS —
 * `var(--inline-code-font-size)`, `var(--leading-snug)` — yet resolve in no
 * mode, with or without JavaScript.
 *
 * They are emitted by the static serializer only. That is deliberately **not**
 * part of {@link typographyCssVars}: adding them there would make the runtime
 * manager start writing properties it never wrote, which is a behaviour change.
 * Because the manager never writes them, there is also no hydration drift risk —
 * nothing overwrites these after JavaScript runs.
 *
 * `--leading-*` mirrors the `LINE_HEIGHT_VALUES` scale that the `u-leading-*`
 * utility classes are generated from, so the custom property and the utility
 * agree by construction.
 *
 * @returns CSS custom property name → value.
 *
 * @example
 * ```typescript
 * typographyStaticTokenCssVars()['--leading-snug']; // '1.375'
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.typography.typography-vars","name":"typographyStaticTokenCssVars","stability":"experimental","signature":"() => Record<string, string>"} */
export function typographyStaticTokenCssVars(): Record<string, string> {
  const vars: Record<string, string> = {};

  for (const [key, value] of Object.entries(INLINE_CODE_VALUES)) {
    vars[`--inline-code-${key}`] = value;
  }

  for (const [key, value] of Object.entries(LINE_HEIGHT_VALUES)) {
    vars[`--leading-${key}`] = String(value);
  }

  return vars;
}
