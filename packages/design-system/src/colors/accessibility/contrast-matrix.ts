/** @codex
{
  "id": "pithy.design-system.colors.accessibility.contrast-matrix",
  "title": "Contrast Matrix & WCAG Validation",
  "category": "runtime"
}
*/

import type { ThemeTokens, OKLCHColor, ThemeMode } from '../types';
import type { ColorToken } from '../_generated/tokens';
import { CATEGORICAL_SLOT_NAMES } from '../categorical';
import { CHART_SURFACE_NAMES } from '../default-basis';
import {
  getContrastRatioOklch,
  getContrastConfig,
  WCAGLevel,
} from '../math/contrast';

// Re-export WCAGLevel for easier access
export { WCAGLevel };

/**
 * Color pair that needs to be checked for contrast
 */
export interface ColorPair {
  /** Foreground/text color token */
  foreground: ColorToken;
  /** Background color token */
  background: ColorToken;
  /** Purpose/context of this pairing */
  purpose: string;
  /** Required contrast ratio (4.5 for normal text, 3.0 for large text) */
  requiredRatio: number;
}

/**
 * Result of a contrast check
 */
export interface ContrastCheckResult {
  pair: ColorPair;
  foregroundColor: OKLCHColor;
  backgroundColor: OKLCHColor;
  ratio: number;
  passes: boolean;
  level: WCAGLevel;
  suggestion?: string;
}

/**
 * Complete contrast matrix for a theme
 */
export interface ContrastMatrix {
  mode: ThemeMode;
  checks: ContrastCheckResult[];
  summary: {
    total: number;
    passed: number;
    failed: number;
    passRate: number;
    level: WCAGLevel;
  };
}

/**
 * Get critical color pairs that must pass WCAG AA
 * Uses current contrast config for required ratios
 * These are the most common text-on-background combinations
 */
/** @codexApi {"parent":"pithy.design-system.colors.accessibility.contrast-matrix","name":"getCriticalColorPairs","stability":"stable","signature":"() => ColorPair[]"} */
export function getCriticalColorPairs(): ColorPair[] {
  const config = getContrastConfig();

  return [
    // Text on surfaces (normal text)
    {
      foreground: 'text',
      background: 'bg',
      purpose: 'Body text on background',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'text',
      background: 'surface',
      purpose: 'Body text on surface',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'text',
      background: 'surface-variant',
      purpose: 'Body text on surface variant',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'text-muted',
      background: 'bg',
      purpose: 'Muted text on background',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'text-muted',
      background: 'surface',
      purpose: 'Muted text on surface',
      requiredRatio: config.normalText,
    },

    // Brand and status colours used as FOREGROUND.
    //
    // These pairings were missing, which is why a theme could score 100/100
    // while accent text sat at 3.70:1 on the light background. The tokens are
    // used as text (accent words, links, stat figures, error copy), not only
    // as fills, so the `<token> on bg/surface` direction has to be checked as
    // well as the `on-<token> over <token>` direction below.
    {
      foreground: 'primary',
      background: 'bg',
      purpose: 'Brand-coloured text on background',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'primary',
      background: 'surface',
      purpose: 'Brand-coloured text on surface',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'secondary',
      background: 'bg',
      purpose: 'Secondary-coloured text on background',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'secondary',
      background: 'surface',
      purpose: 'Secondary-coloured text on surface',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'tertiary',
      background: 'bg',
      purpose: 'Tertiary-coloured text on background',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'tertiary',
      background: 'surface',
      purpose: 'Tertiary-coloured text on surface',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'danger',
      background: 'bg',
      purpose: 'Error text on background',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'danger',
      background: 'surface',
      purpose: 'Error text on surface',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'success',
      background: 'bg',
      purpose: 'Success text on background',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'success',
      background: 'surface',
      purpose: 'Success text on surface',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'warning',
      background: 'bg',
      purpose: 'Warning text on background',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'warning',
      background: 'surface',
      purpose: 'Warning text on surface',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'info',
      background: 'bg',
      purpose: 'Info text on background',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'info',
      background: 'surface',
      purpose: 'Info text on surface',
      requiredRatio: config.normalText,
    },

    // On-colors (most critical - must be perfect)
    {
      foreground: 'on-primary',
      background: 'primary',
      purpose: 'Text on primary buttons',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'on-secondary',
      background: 'secondary',
      purpose: 'Text on secondary buttons',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'on-tertiary',
      background: 'tertiary',
      purpose: 'Text on tertiary buttons',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'on-success',
      background: 'success',
      purpose: 'Text on success elements',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'on-info',
      background: 'info',
      purpose: 'Text on info elements',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'on-warning',
      background: 'warning',
      purpose: 'Text on warning elements',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'on-danger',
      background: 'danger',
      purpose: 'Text on danger elements',
      requiredRatio: config.normalText,
    },
    {
      foreground: 'on-surface',
      background: 'surface',
      purpose: 'Text on surface',
      requiredRatio: config.normalText,
    },

    // Borders (graphical objects)
    {
      foreground: 'border',
      background: 'bg',
      purpose: 'Borders on background',
      requiredRatio: config.graphical,
    },
    {
      foreground: 'border',
      background: 'surface',
      purpose: 'Borders on surface',
      requiredRatio: config.graphical,
    },

    // Focus rings (critical for accessibility)
    {
      foreground: 'focus-ring',
      background: 'bg',
      purpose: 'Focus indicator on background',
      requiredRatio: config.graphical,
    },
    {
      foreground: 'focus-ring',
      background: 'surface',
      purpose: 'Focus indicator on surface',
      requiredRatio: config.graphical,
    },

    // Categorical data-visualisation slots. A chart mark is a graphical object
    // under WCAG 1.4.11, so 3:1 against whatever it is painted on.
    //
    // The palette is DERIVED per theme, not a fixed constant, and the surfaces
    // move with it: a theme is free to darken any of them, and the margin here
    // is thin (the search admits at 3.05, and seeds do reach it). Leaving these
    // out would mean a surface change that made every chart unreadable still
    // scored 100/100 — the exact failure this matrix's own history is a record
    // of.
    //
    // Every opaque surface, from `CHART_SURFACE_NAMES`, rather than a written
    // list. Three were written out here and `surface-dim` was not among them,
    // which is how light `categorical-3` shipped at 2.85:1 against it while this
    // matrix reported a clean sweep. `surface-variant` is what a card is painted
    // with, so "a chart on a card" is the likeliest placement — but `surface-dim`
    // is the darkest light-mode ground and therefore the tightest, and it was
    // the one omitted. Reading the constant is what stops the next omission.
    ...CATEGORICAL_SLOT_NAMES.flatMap((slot, i): ColorPair[] =>
      CHART_SURFACE_NAMES.map(background => ({
        foreground: slot,
        background,
        purpose: `Data series ${i + 1} on ${background}`,
        requiredRatio: config.graphical,
      }))
    ),
  ];
}

/**
 * How many failing pairs the "nearly there" verdict tolerates, in absolute
 * terms, on top of the 90% pass-rate test.
 *
 * A percentage alone made the tolerance a function of the matrix's SIZE: at 34
 * pairs 90% allowed 3 failures, at 61 it allows 6. Adding checks is supposed to
 * find more problems, not excuse more of them.
 */
const MAX_TOLERATED_FAILURES = 3;

/**
 * Calculate contrast for a single color pair
 */
function checkColorPair(
  pair: ColorPair,
  tokens: ThemeTokens
): ContrastCheckResult {
  const foregroundColor = tokens[pair.foreground];
  const backgroundColor = tokens[pair.background];
  const ratio = getContrastRatioOklch(foregroundColor, backgroundColor);

  // Determine WCAG level
  let level: WCAGLevel;
  let passes = false;

  if (ratio >= 7.0) {
    level = WCAGLevel.AAA;
    passes = true;
  } else if (ratio >= 4.5) {
    level = WCAGLevel.AA;
    passes = true;
  } else if (ratio >= 3.0 && pair.requiredRatio === 3.0) {
    level = WCAGLevel.AA_LARGE;
    passes = true;
  } else {
    level = WCAGLevel.FAIL;
    passes = false;
  }

  // Generate suggestion if failed
  let suggestion: string | undefined;
  if (!passes) {
    const deficit = pair.requiredRatio - ratio;
    if (deficit > 2) {
      suggestion = `Increase contrast significantly (need ${deficit.toFixed(1)} more ratio)`;
    } else if (deficit > 1) {
      suggestion = `Increase contrast moderately (need ${deficit.toFixed(1)} more ratio)`;
    } else {
      suggestion = `Slight contrast adjustment needed (need ${deficit.toFixed(1)} more ratio)`;
    }
  }

  return {
    pair,
    foregroundColor,
    backgroundColor,
    ratio,
    passes,
    level,
    suggestion,
  };
}

/**
 * Generate contrast matrix for a theme
 * Uses current contrast config for required ratios
 *
 * @param tokens - Theme tokens to check
 * @param mode - Theme mode (light or dark)
 * @param customPairs - Optional additional pairs to check
 * @returns Complete contrast matrix with all checks
 *
 * @example
 * const matrix = generateContrastMatrix(theme.light, 'light');
 * console.log(`Pass rate: ${matrix.summary.passRate}%`);
 * matrix.checks.filter(c => !c.passes).forEach(c => {
 *   console.log(`FAIL: ${c.pair.purpose} - ${c.ratio.toFixed(2)}:1`);
 * });
 */
/** @codexApi {"parent":"pithy.design-system.colors.accessibility.contrast-matrix","name":"generateContrastMatrix","stability":"stable","signature":"(tokens: ThemeTokens, mode: 'light' | 'dark', customPairs?: ColorPair[]) => ContrastMatrix"} */
export function generateContrastMatrix(
  tokens: ThemeTokens,
  mode: ThemeMode,
  customPairs: ColorPair[] = []
): ContrastMatrix {
  const allPairs = [...getCriticalColorPairs(), ...customPairs];
  const checks = allPairs.map(pair => checkColorPair(pair, tokens));

  const passed = checks.filter(c => c.passes).length;
  const failed = checks.filter(c => !c.passes).length;
  const total = checks.length;
  const passRate = (passed / total) * 100;

  // Determine overall level.
  //
  // The AA_LARGE bucket is "nearly there", and it used to be a pure pass-RATE
  // test — which meant the number of failures the matrix would tolerate grew
  // every time a pair was added. Measured: this matrix went from 34 pairs to 61
  // as the categorical slots joined (6 slots x 5 surfaces x the existing set),
  // and the failures tolerated before reporting FAIL went 3 -> 6 with no
  // decision made to loosen anything. Adding coverage silently bought slack.
  //
  // So the rate is now paired with an absolute cap. 3 is the number the matrix
  // tolerated when it had 34 pairs, i.e. the historical intent, made explicit
  // instead of falling out of arithmetic. A matrix that grows keeps the same
  // real tolerance; changing it is now an edit here.
  let overallLevel: WCAGLevel;
  if (failed === 0 && checks.every(c => c.level === WCAGLevel.AAA)) {
    overallLevel = WCAGLevel.AAA;
  } else if (failed === 0) {
    overallLevel = WCAGLevel.AA;
  } else if (passRate >= 90 && failed <= MAX_TOLERATED_FAILURES) {
    overallLevel = WCAGLevel.AA_LARGE;
  } else {
    overallLevel = WCAGLevel.FAIL;
  }

  return {
    mode,
    checks,
    summary: {
      total,
      passed,
      failed,
      passRate,
      level: overallLevel,
    },
  };
}

/**
 * Get all failed checks from a contrast matrix
 */
/** @codexApi {"parent":"pithy.design-system.colors.accessibility.contrast-matrix","name":"getFailedChecks","stability":"stable","signature":"(matrix: ContrastMatrix) => ContrastCheckResult[]"} */
export function getFailedChecks(matrix: ContrastMatrix): ContrastCheckResult[] {
  return matrix.checks.filter(c => !c.passes);
}
