/** @codex
{
  "id": "pithy.design-system.colors.accessibility.diagnostics",
  "title": "Theme Diagnostics & Validation",
  "category": "runtime"
}
*/

import type { ThemeDefinition } from '../types';
import {
  generateContrastMatrix,
  getFailedChecks,
  type ContrastMatrix,
  type ContrastCheckResult,
  WCAGLevel,
} from './contrast-matrix';

/**
 * Complete diagnostic report for a theme
 */
export interface ThemeDiagnostics {
  light: ContrastMatrix;
  dark: ContrastMatrix;
  overall: {
    totalChecks: number;
    passedChecks: number;
    failedChecks: number;
    passRate: number;
    score: number; // 0-100 score
    grade: 'A+' | 'A' | 'B' | 'C' | 'D' | 'F';
    level: WCAGLevel;
    recommendations: string[];
  };
}

/**
 * Calculate accessibility score (0-100)
 * Takes into account pass rate and quality of passes
 */
function calculateScore(light: ContrastMatrix, dark: ContrastMatrix): number {
  const totalChecks = light.checks.length + dark.checks.length;
  const passedChecks = light.summary.passed + dark.summary.passed;

  // Base score from pass rate
  const baseScore = (passedChecks / totalChecks) * 100;

  // Bonus for AAA levels (up to +10%)
  const aaaCount = [...light.checks, ...dark.checks].filter(
    c => c.level === WCAGLevel.AAA
  ).length;
  const aaaBonus = Math.min(10, (aaaCount / totalChecks) * 20);

  return Math.min(100, baseScore + aaaBonus);
}

/**
 * Determine letter grade from score
 */
function getGrade(score: number): ThemeDiagnostics['overall']['grade'] {
  if (score >= 97) return 'A+';
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'F';
}

/**
 * Generate recommendations based on failed checks
 */
function generateRecommendations(
  lightFailed: ContrastCheckResult[],
  darkFailed: ContrastCheckResult[]
): string[] {
  const recommendations: string[] = [];
  const totalFailed = lightFailed.length + darkFailed.length;

  // If no failures, return success message
  if (totalFailed === 0) {
    recommendations.push(
      'Theme has excellent accessibility! All contrast checks passed.'
    );
    return recommendations;
  }

  // Group failures by type
  const lightOnColorFails = lightFailed.filter(c =>
    c.pair.foreground.startsWith('on-')
  );
  const darkOnColorFails = darkFailed.filter(c =>
    c.pair.foreground.startsWith('on-')
  );
  const lightTextFails = lightFailed.filter(c =>
    c.pair.foreground.includes('text')
  );
  const darkTextFails = darkFailed.filter(c =>
    c.pair.foreground.includes('text')
  );
  const borderFails = [...lightFailed, ...darkFailed].filter(
    c => c.pair.foreground === 'border'
  );

  // Add specific recommendations
  if (lightOnColorFails.length > 0 || darkOnColorFails.length > 0) {
    recommendations.push(
      `On-colors need adjustment: ${lightOnColorFails.length + darkOnColorFails.length} issues found. ` +
        `These are foreground colors used on brand colors. Increase contrast by adjusting the brand color's lightness.`
    );
  }

  if (lightTextFails.length > 0) {
    recommendations.push(
      `Light mode text contrast is low (${lightTextFails.length} issues). ` +
        `Use darker text tones or lighter backgrounds to meet WCAG AA standards.`
    );
  }

  if (darkTextFails.length > 0) {
    recommendations.push(
      `Dark mode text contrast is low (${darkTextFails.length} issues). ` +
        `Use lighter text tones or darker backgrounds to meet WCAG AA standards.`
    );
  }

  if (borderFails.length > 0) {
    recommendations.push(
      `Border contrast issues detected (${borderFails.length} issues). ` +
        `Borders need at least 3:1 contrast ratio with adjacent colors.`
    );
  }

  // Add generic recommendation if there are unclassified failures
  const classifiedCount =
    lightOnColorFails.length +
    darkOnColorFails.length +
    lightTextFails.length +
    darkTextFails.length +
    borderFails.length;
  if (classifiedCount < totalFailed) {
    recommendations.push(
      `Additional contrast issues found. Review all token pairs to ensure ` +
        `4.5:1 ratio for normal text and 3:1 for large text and UI components.`
    );
  }

  return recommendations;
}

/**
 * Generate comprehensive diagnostics for a theme
 *
 * @param theme - Theme definition to validate
 * @returns Complete diagnostic report with scores and recommendations
 *
 * @example
 * const diagnostics = generateThemeDiagnostics(theme);
 * console.log(`Score: ${diagnostics.overall.score}/100 (${diagnostics.overall.grade})`);
 * console.log(`Level: ${diagnostics.overall.level}`);
 * diagnostics.overall.recommendations.forEach(rec => console.log(`- ${rec}`));
 */
/** @codexApi {"parent":"pithy.design-system.colors.accessibility.diagnostics","name":"generateThemeDiagnostics","stability":"stable","signature":"(theme: ThemeDefinition) => ThemeDiagnostics"} */
export function generateThemeDiagnostics(
  theme: ThemeDefinition
): ThemeDiagnostics {
  // Generate contrast matrices for both modes
  const light = generateContrastMatrix(theme.light, 'light');
  const dark = generateContrastMatrix(theme.dark, 'dark');

  // Calculate overall statistics
  const totalChecks = light.summary.total + dark.summary.total;
  const passedChecks = light.summary.passed + dark.summary.passed;
  const failedChecks = light.summary.failed + dark.summary.failed;
  const passRate = (passedChecks / totalChecks) * 100;

  // Calculate score and grade
  const score = calculateScore(light, dark);
  const grade = getGrade(score);

  // Determine overall level
  let level: WCAGLevel;
  if (
    light.summary.level === WCAGLevel.AAA &&
    dark.summary.level === WCAGLevel.AAA
  ) {
    level = WCAGLevel.AAA;
  } else if (
    light.summary.level !== WCAGLevel.FAIL &&
    dark.summary.level !== WCAGLevel.FAIL
  ) {
    level = WCAGLevel.AA;
  } else if (passRate >= 90) {
    level = WCAGLevel.AA_LARGE;
  } else {
    level = WCAGLevel.FAIL;
  }

  // Generate recommendations
  const lightFailed = getFailedChecks(light);
  const darkFailed = getFailedChecks(dark);
  const recommendations = generateRecommendations(lightFailed, darkFailed);

  return {
    light,
    dark,
    overall: {
      totalChecks,
      passedChecks,
      failedChecks,
      passRate,
      score,
      grade,
      level,
      recommendations,
    },
  };
}

/**
 * Quick validation - just pass/fail
 */
/** @codexApi {"parent":"pithy.design-system.colors.accessibility.diagnostics","name":"validateTheme","stability":"stable","signature":"(theme: ThemeDefinition) => { passes: boolean; score: number; issues: number }"} */
export function validateTheme(theme: ThemeDefinition): {
  passes: boolean;
  score: number;
  issues: number;
} {
  const diagnostics = generateThemeDiagnostics(theme);

  return {
    passes: diagnostics.overall.failedChecks === 0,
    score: diagnostics.overall.score,
    issues: diagnostics.overall.failedChecks,
  };
}
