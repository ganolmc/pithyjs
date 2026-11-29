/** @codex
{
  "id": "pithy.design-system.typography.accessibility.validation",
  "title": "Typography Accessibility Validation",
  "category": "accessibility"
}
*/

import type {
  TypographyConfig,
  TypographyValidationResult,
} from '../core/types';
import { getDefaultConfig } from '../core/default-config';
import {
  DEFAULT_THRESHOLDS,
  ERROR_MESSAGE_PATTERNS,
  CONFIG_FIELDS,
} from './constants';

/**
 * Validation severity levels
 */
export type ValidationSeverity = 'error' | 'warning' | 'info';

/**
 * Individual validation issue
 */
export interface ValidationIssue {
  severity: ValidationSeverity;
  message: string;
  field: string;
  recommendation: string;
}

/** @codexApi {"parent":"pithy.design-system.typography.accessibility.validation","name":"validateBaseFontSize","stability":"stable","signature":"(baseSize: number, minSize?: number) => ValidationIssue | null"} */
/**
 * Validates base font size against WCAG recommendations
 *
 * @param baseSize - Base font size in pixels
 * @param minSize - Minimum acceptable size (default: 16px)
 * @returns Validation issue if invalid, null otherwise
 */
export function validateBaseFontSize(
  baseSize: number,
  minSize: number = DEFAULT_THRESHOLDS.minBaseFontSize
): ValidationIssue | null {
  if (baseSize < minSize) {
    const severity = baseSize < 14 ? 'error' : 'warning';
    return {
      severity,
      message: `${ERROR_MESSAGE_PATTERNS.BASE_FONT_SIZE} (${baseSize}px) is below the recommended minimum of ${minSize}px`,
      field: CONFIG_FIELDS.BASE_SIZE,
      recommendation: `Increase base size to at least ${minSize}px for better readability. WCAG 2.1 recommends a minimum of 16px for body text.`,
    };
  }
  return null;
}

/** @codexApi {"parent":"pithy.design-system.typography.accessibility.validation","name":"validateLineHeight","stability":"stable","signature":"(lineHeight: number, minHeight?: number) => ValidationIssue | null"} */
/**
 * Validates line height against WCAG 1.4.12 Text Spacing requirement
 *
 * @param lineHeight - Line height value (unitless)
 * @param minHeight - Minimum acceptable line height (default: 1.5)
 * @returns Validation issue if invalid, null otherwise
 */
export function validateLineHeight(
  lineHeight: number,
  minHeight: number = DEFAULT_THRESHOLDS.minLineHeight
): ValidationIssue | null {
  if (lineHeight < minHeight) {
    return {
      severity: 'error',
      message: `${ERROR_MESSAGE_PATTERNS.LINE_HEIGHT} (${lineHeight}) is below WCAG minimum of ${minHeight}`,
      field: CONFIG_FIELDS.LINE_HEIGHT,
      recommendation: `Increase line height to at least ${minHeight} to meet WCAG 1.4.12 Text Spacing requirements and improve readability.`,
    };
  }
  return null;
}

/** @codexApi {"parent":"pithy.design-system.typography.accessibility.validation","name":"validateLetterSpacing","stability":"stable","signature":"(letterSpacing: string, minSpacing?: number) => ValidationIssue | null"} */
/**
 * Validates letter spacing for readability
 *
 * @param letterSpacing - Letter spacing value (e.g., '0.02em', '-0.02em')
 * @param minSpacing - Minimum acceptable spacing in em (default: -0.05)
 * @returns Validation issue if invalid, null otherwise
 */
export function validateLetterSpacing(
  letterSpacing: string,
  minSpacing: number = DEFAULT_THRESHOLDS.minLetterSpacing
): ValidationIssue | null {
  // Parse em value from string
  const match = letterSpacing.match(/^(-?[\d.]+)em$/);
  if (!match) {
    return {
      severity: 'warning',
      message: `${ERROR_MESSAGE_PATTERNS.LETTER_SPACING} "${letterSpacing}" should use em units`,
      field: CONFIG_FIELDS.LETTER_SPACING,
      recommendation:
        'Use em units for letter spacing (e.g., "0.02em") to scale proportionally with font size.',
    };
  }

  const value = parseFloat(match[1]);
  if (value < minSpacing) {
    return {
      severity: 'warning',
      message: `${ERROR_MESSAGE_PATTERNS.LETTER_SPACING} (${letterSpacing}) is very tight and may harm readability`,
      field: CONFIG_FIELDS.LETTER_SPACING,
      recommendation: `Consider increasing letter spacing to at least ${minSpacing}em. Tight letter spacing can make text harder to read, especially for users with visual impairments.`,
    };
  }

  return null;
}

/** @codexApi {"parent":"pithy.design-system.typography.accessibility.validation","name":"validateLineLength","stability":"stable","signature":"(lineLength: number, maxLength?: number) => ValidationIssue | null"} */
/**
 * Validates line length for optimal readability
 *
 * @param lineLength - Line length in characters
 * @param maxLength - Maximum recommended line length (default: 75)
 * @returns Validation issue if invalid, null otherwise
 */
export function validateLineLength(
  lineLength: number,
  maxLength: number = DEFAULT_THRESHOLDS.maxLineLength
): ValidationIssue | null {
  if (lineLength > maxLength) {
    return {
      severity: 'info',
      message: `Line length (${lineLength} characters) exceeds optimal reading width of ${maxLength} characters`,
      field: 'lineLength',
      recommendation: `Consider constraining line length to ${maxLength} characters or less using max-width. Shorter lines improve reading speed and comprehension.`,
    };
  }
  return null;
}

/** @codexApi {"parent":"pithy.design-system.typography.accessibility.validation","name":"validateHeadingHierarchy","stability":"stable","signature":"(fontSizes: Record<string, number>) => ValidationIssue[]"} */
/**
 * Validates that heading sizes maintain proper hierarchy (h1 > h2 > h3 > h4 > h5 > h6)
 *
 * @param fontSizes - Object mapping heading tokens to sizes in pixels
 * @returns Array of validation issues
 */
export function validateHeadingHierarchy(
  fontSizes: Record<string, number>
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const headings = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

  for (let i = 0; i < headings.length - 1; i++) {
    const current = `font-size-${headings[i]}`;
    const next = `font-size-${headings[i + 1]}`;

    if (fontSizes[current] && fontSizes[next]) {
      if (fontSizes[current] <= fontSizes[next]) {
        issues.push({
          severity: 'error',
          message: `${ERROR_MESSAGE_PATTERNS.HEADING_HIERARCHY} broken: ${headings[i]} (${fontSizes[current]}px) should be larger than ${headings[i + 1]} (${fontSizes[next]}px)`,
          field: CONFIG_FIELDS.SCALE,
          recommendation: `Ensure heading sizes decrease consistently from h1 to h6. Use a modular scale to maintain proper hierarchy.`,
        });
      }
    }
  }

  return issues;
}

/** @codexApi {"parent":"pithy.design-system.typography.accessibility.validation","name":"validateModularScale","stability":"stable","signature":"(ratio: number) => ValidationIssue | null"} */
/**
 * Validates modular scale ratio is within reasonable bounds
 *
 * @param ratio - Scale ratio value
 * @returns Validation issue if invalid, null otherwise
 */
export function validateModularScale(ratio: number): ValidationIssue | null {
  if (ratio < 1.0 || ratio > 2.0) {
    return {
      severity: 'warning',
      message: `${ERROR_MESSAGE_PATTERNS.SCALE_RATIO} (${ratio}) is outside typical range of 1.0-2.0`,
      field: CONFIG_FIELDS.SCALE,
      recommendation:
        'Consider using a ratio between 1.0 and 2.0. Extreme ratios can create jarring size differences that harm visual hierarchy.',
    };
  }
  return null;
}

/** @codexApi {"parent":"pithy.design-system.typography.accessibility.validation","name":"calculateAccessibilityScore","stability":"stable","signature":"(issues: ValidationIssue[]) => number"} */
/**
 * Calculates overall accessibility score (0-100) based on validation issues
 *
 * @param issues - Array of validation issues
 * @returns Score from 0 (many critical issues) to 100 (no issues)
 */
export function calculateAccessibilityScore(issues: ValidationIssue[]): number {
  if (issues.length === 0) return 100;

  // Weight issues by severity
  const weights = { error: 15, warning: 8, info: 3 };
  const totalPenalty = issues.reduce(
    (sum, issue) => sum + weights[issue.severity],
    0
  );

  // Calculate score with floor of 0
  return Math.max(0, 100 - totalPenalty);
}

/** @codexApi {"parent":"pithy.design-system.typography.accessibility.validation","name":"validateTypography","stability":"stable","signature":"(config: TypographyConfig) => TypographyValidationResult"} */
/**
 * Validates complete typography configuration against WCAG guidelines
 *
 * @param config - Typography configuration to validate
 * @returns Validation result with issues, score, and recommendations
 */
export function validateTypography(
  config: TypographyConfig
): TypographyValidationResult {
  const defaults = getDefaultConfig();
  const issues: ValidationIssue[] = [];

  // Merge config with defaults
  const baseSize = config.baseSize ?? defaults.baseSize;
  const lineHeight = config.lineHeight ?? defaults.lineHeight;
  const accessibility = config.accessibility ?? defaults.accessibility;

  // Validate base font size
  const baseSizeIssue = validateBaseFontSize(
    baseSize,
    accessibility.minBaseFontSize
  );
  if (baseSizeIssue) issues.push(baseSizeIssue);

  // Validate line height
  const lineHeightIssue = validateLineHeight(
    lineHeight,
    accessibility.minLineHeight
  );
  if (lineHeightIssue) issues.push(lineHeightIssue);

  // Validate letter spacing if provided
  if (config.letterSpacing) {
    const letterSpacing =
      typeof config.letterSpacing === 'object'
        ? config.letterSpacing
        : defaults.letterSpacing;

    if (letterSpacing.body) {
      const bodySpacingIssue = validateLetterSpacing(letterSpacing.body);
      if (bodySpacingIssue) issues.push(bodySpacingIssue);
    }

    if (letterSpacing.heading) {
      const headingSpacingIssue = validateLetterSpacing(letterSpacing.heading);
      if (headingSpacingIssue) issues.push(headingSpacingIssue);
    }
  }

  // Validate modular scale ratio
  if (config.scale) {
    const ratio =
      typeof config.scale === 'number'
        ? config.scale
        : typeof config.scale === 'object'
          ? config.scale.ratio
          : null;

    if (typeof ratio === 'number') {
      const scaleIssue = validateModularScale(ratio);
      if (scaleIssue) issues.push(scaleIssue);
    }
  }

  // Calculate score
  const score = calculateAccessibilityScore(issues);

  // Separate issues by severity
  const errors = issues.filter(i => i.severity === 'error').map(i => i.message);
  const warnings = issues
    .filter(i => i.severity === 'warning')
    .map(i => i.message);
  const recommendations = issues.map(i => i.recommendation);

  return {
    valid: errors.length === 0,
    warnings: [
      ...warnings,
      ...issues.filter(i => i.severity === 'info').map(i => i.message),
    ],
    errors,
    score,
    recommendations: Array.from(new Set(recommendations)), // Remove duplicates
  };
}

/**
 * Grade thresholds for accessibility scoring
 * Maps minimum scores to letter grades
 * @internal
 */
const GRADE_THRESHOLDS = [
  { min: 97, grade: 'A+' },
  { min: 93, grade: 'A' },
  { min: 90, grade: 'A-' },
  { min: 85, grade: 'B+' },
  { min: 83, grade: 'B' },
  { min: 80, grade: 'B-' },
  { min: 77, grade: 'C+' },
  { min: 73, grade: 'C' },
  { min: 70, grade: 'C-' },
  { min: 67, grade: 'D+' },
  { min: 63, grade: 'D' },
  { min: 60, grade: 'D-' },
] as const;

/** @codexApi {"parent":"pithy.design-system.typography.accessibility.validation","name":"getAccessibilityGrade","stability":"stable","signature":"(score: number) => string"} */
/**
 * Converts accessibility score to letter grade
 *
 * @param score - Accessibility score (0-100)
 * @returns Letter grade (A+ to F)
 */
export function getAccessibilityGrade(score: number): string {
  for (const { min, grade } of GRADE_THRESHOLDS) {
    if (score >= min) return grade;
  }
  return 'F';
}
