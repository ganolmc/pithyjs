/** @codex
{
  "id": "pithy.design-system.typography.accessibility.constants",
  "title": "Typography Accessibility Constants",
  "category": "accessibility"
}
*/

/**
 * Default accessibility thresholds based on WCAG 2.1 guidelines
 */
export const DEFAULT_THRESHOLDS = {
  minBaseFontSize: 16, // WCAG recommends 16px minimum for readability
  minLineHeight: 1.5, // WCAG 1.4.12 Text Spacing requirement
  maxLineLength: 75, // Optimal readability range: 45-75 characters
  minLetterSpacing: -0.05, // Negative spacing can harm readability
  minHeadingLineHeight: 1.2, // Tighter for headings is acceptable
} as const;

/**
 * Error message patterns for validation
 * Used for both generating and parsing validation messages
 */
export const ERROR_MESSAGE_PATTERNS = {
  BASE_FONT_SIZE: 'Base font size',
  LINE_HEIGHT: 'Line height',
  LETTER_SPACING: 'Letter spacing',
  HEADING_HIERARCHY: 'Heading hierarchy',
  SCALE_RATIO: 'Scale ratio',
} as const;

/**
 * Error message keywords for matching recommendations
 */
export const ERROR_KEYWORDS = {
  FONT_SIZE: 'base size', // Changed from 'font size' to match actual recommendation text
  LINE_HEIGHT: 'line height',
  LETTER_SPACING: 'letter spacing',
  HIERARCHY: 'hierarchy',
  SCALE: 'scale',
} as const;

/**
 * Configuration field names
 * Maps to TypographyConfig property names
 */
export const CONFIG_FIELDS = {
  BASE_SIZE: 'baseSize',
  LINE_HEIGHT: 'lineHeight',
  LETTER_SPACING: 'letterSpacing',
  SCALE: 'scale',
  UNKNOWN: 'unknown',
} as const;
