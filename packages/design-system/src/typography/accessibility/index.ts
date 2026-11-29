/** @codex
{
  "id": "pithy.design-system.typography.accessibility",
  "title": "Typography Accessibility Module",
  "category": "accessibility"
}
*/

/**
 * Accessibility validation and diagnostics for typography
 *
 * Provides WCAG 2.1 compliance checking, accessibility scoring,
 * and comprehensive diagnostics reporting for typography configurations.
 */

// Validation exports
export {
  validateBaseFontSize,
  validateLineHeight,
  validateLetterSpacing,
  validateLineLength,
  validateHeadingHierarchy,
  validateModularScale,
  validateTypography,
  calculateAccessibilityScore,
  getAccessibilityGrade,
  type ValidationIssue,
  type ValidationSeverity,
} from './validation';

// Diagnostics exports
export {
  generateDiagnostics,
  checkWCAGCompliance,
  prioritizeRecommendations,
  formatDiagnosticsReport,
  generateHTMLReport,
  type AccessibilityDiagnostics,
  type WCAGCriteriaCheck,
  type PrioritizedRecommendation,
  type DiagnosticSummary,
} from './diagnostics';
