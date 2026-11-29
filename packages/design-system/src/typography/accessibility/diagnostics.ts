/** @codex
{
  "id": "pithy.design-system.typography.accessibility.diagnostics",
  "title": "Typography Accessibility Diagnostics",
  "category": "accessibility"
}
*/

import type {
  TypographyConfig,
  TypographyValidationResult,
} from '../core/types';
import { validateTypography, getAccessibilityGrade } from './validation';
import {
  DEFAULT_THRESHOLDS,
  ERROR_MESSAGE_PATTERNS,
  ERROR_KEYWORDS,
  CONFIG_FIELDS,
} from './constants';

/**
 * Detailed accessibility diagnostic report
 */
export interface AccessibilityDiagnostics {
  /** Overall validation result */
  validation: TypographyValidationResult;
  /** Letter grade based on score */
  grade: string;
  /** Grouped issues by severity */
  issuesBySeverity: {
    errors: string[];
    warnings: string[];
    info: string[];
  };
  /** Specific WCAG criteria checked */
  wcagCriteria: WCAGCriteriaCheck[];
  /** Actionable recommendations prioritized by impact */
  prioritizedRecommendations: PrioritizedRecommendation[];
  /** Summary statistics */
  summary: DiagnosticSummary;
  /** Timestamp of diagnostic run */
  timestamp: Date;
}

/**
 * WCAG criteria check result
 */
export interface WCAGCriteriaCheck {
  /** WCAG criterion number (e.g., '1.4.4') */
  criterion: string;
  /** Criterion name */
  name: string;
  /** Level (A, AA, AAA) */
  level: 'A' | 'AA' | 'AAA';
  /** Pass/fail status */
  passed: boolean;
  /** Description of requirement */
  description: string;
  /** Link to WCAG documentation */
  link: string;
}

/**
 * Prioritized recommendation with impact assessment
 */
export interface PrioritizedRecommendation {
  /** Priority level (1 = highest) */
  priority: number;
  /** Impact on accessibility (high, medium, low) */
  impact: 'high' | 'medium' | 'low';
  /** Recommendation text */
  recommendation: string;
  /** Affected configuration field */
  field: string;
  /** Estimated effort to fix (easy, moderate, complex) */
  effort: 'easy' | 'moderate' | 'complex';
}

/**
 * Diagnostic summary statistics
 */
export interface DiagnosticSummary {
  /** Total number of issues found */
  totalIssues: number;
  /** Number of critical errors */
  criticalErrors: number;
  /** Number of warnings */
  warnings: number;
  /** Number of informational notices */
  info: number;
  /** Number of WCAG criteria passed */
  wcagPassed: number;
  /** Total WCAG criteria checked */
  wcagTotal: number;
  /** Overall compliance percentage */
  compliancePercentage: number;
}

/**
 * WCAG criteria definitions for typography
 */
const WCAG_CRITERIA: Omit<WCAGCriteriaCheck, 'passed'>[] = [
  {
    criterion: '1.4.4',
    name: 'Resize Text',
    level: 'AA',
    description:
      'Text can be resized up to 200% without loss of content or functionality',
    link: 'https://www.w3.org/WAI/WCAG21/Understanding/resize-text.html',
  },
  {
    criterion: '1.4.8',
    name: 'Visual Presentation',
    level: 'AAA',
    description:
      'Line height at least 1.5 times the font size and paragraph spacing at least 1.5 times the line height',
    link: 'https://www.w3.org/WAI/WCAG21/Understanding/visual-presentation.html',
  },
  {
    criterion: '1.4.12',
    name: 'Text Spacing',
    level: 'AA',
    description:
      'Line height at least 1.5, paragraph spacing at least 2x font size, letter spacing at least 0.12x font size, word spacing at least 0.16x font size',
    link: 'https://www.w3.org/WAI/WCAG21/Understanding/text-spacing.html',
  },
  {
    criterion: '2.4.6',
    name: 'Headings and Labels',
    level: 'AA',
    description:
      'Headings and labels describe topic or purpose and maintain proper hierarchy',
    link: 'https://www.w3.org/WAI/WCAG21/Understanding/headings-and-labels.html',
  },
];

/** @codexApi {"parent":"pithy.design-system.typography.accessibility.diagnostics","name":"checkWCAGCompliance","stability":"stable","signature":"(config: TypographyConfig, validation: TypographyValidationResult) => WCAGCriteriaCheck[]"} */
/**
 * Checks typography configuration against specific WCAG criteria
 *
 * @param config - Typography configuration
 * @param validation - Validation result
 * @returns Array of WCAG criteria check results
 */
export function checkWCAGCompliance(
  config: TypographyConfig,
  validation: TypographyValidationResult
): WCAGCriteriaCheck[] {
  const lineHeight = config.lineHeight ?? DEFAULT_THRESHOLDS.minLineHeight;
  const baseSize = config.baseSize ?? DEFAULT_THRESHOLDS.minBaseFontSize;

  return WCAG_CRITERIA.map(criteria => {
    let passed = false;

    switch (criteria.criterion) {
      case '1.4.4': // Resize Text
        // Passes if base size is reasonable (typography system uses rem units by default)
        // WCAG 1.4.4 requires text to be resizable up to 200%, which is satisfied by:
        // 1. Using relative units (rem/em) - which this system does
        // 2. Not restricting viewport scaling - which is a meta tag concern, not typography
        passed = baseSize >= DEFAULT_THRESHOLDS.minBaseFontSize;
        break;

      case '1.4.8': // Visual Presentation (AAA)
        // Line height at least 1.5
        passed = lineHeight >= DEFAULT_THRESHOLDS.minLineHeight;
        break;

      case '1.4.12': // Text Spacing (AA)
        // Line height at least 1.5, proper letter spacing
        passed =
          lineHeight >= DEFAULT_THRESHOLDS.minLineHeight &&
          validation.errors.length === 0;
        break;

      case '2.4.6': // Headings and Labels
        // No hierarchy errors in validation
        passed = !validation.errors.some(e =>
          e.includes(ERROR_KEYWORDS.HIERARCHY)
        );
        break;
    }

    return { ...criteria, passed };
  });
}

/** @codexApi {"parent":"pithy.design-system.typography.accessibility.diagnostics","name":"prioritizeRecommendations","stability":"stable","signature":"(validation: TypographyValidationResult) => PrioritizedRecommendation[]"} */
/**
 * Prioritizes recommendations by impact and effort
 *
 * @param validation - Validation result
 * @returns Sorted array of prioritized recommendations
 */
export function prioritizeRecommendations(
  validation: TypographyValidationResult
): PrioritizedRecommendation[] {
  const recommendations: PrioritizedRecommendation[] = [];

  // Map validation errors/warnings to recommendations
  validation.errors.forEach(error => {
    const recommendation = validation.recommendations.find(r =>
      r.toLowerCase().includes(getKeywordFromError(error))
    );

    if (recommendation) {
      recommendations.push({
        priority: 1,
        impact: 'high',
        recommendation,
        field: extractFieldFromError(error),
        effort: 'easy',
      });
    }
  });

  validation.warnings.forEach(warning => {
    const recommendation = validation.recommendations.find(r =>
      r.toLowerCase().includes(getKeywordFromError(warning))
    );

    if (recommendation) {
      recommendations.push({
        priority: 2,
        impact: 'medium',
        recommendation,
        field: extractFieldFromError(warning),
        effort: 'easy',
      });
    }
  });

  // Sort by priority (higher impact first)
  return recommendations.sort((a, b) => a.priority - b.priority);
}

/**
 * Maps error message patterns to their keywords and config fields
 * Single source of truth for error pattern mappings
 * @internal
 */
const ERROR_PATTERN_MAP = {
  [ERROR_MESSAGE_PATTERNS.BASE_FONT_SIZE]: {
    keyword: ERROR_KEYWORDS.FONT_SIZE,
    field: CONFIG_FIELDS.BASE_SIZE,
  },
  [ERROR_MESSAGE_PATTERNS.LINE_HEIGHT]: {
    keyword: ERROR_KEYWORDS.LINE_HEIGHT,
    field: CONFIG_FIELDS.LINE_HEIGHT,
  },
  [ERROR_MESSAGE_PATTERNS.LETTER_SPACING]: {
    keyword: ERROR_KEYWORDS.LETTER_SPACING,
    field: CONFIG_FIELDS.LETTER_SPACING,
  },
  [ERROR_MESSAGE_PATTERNS.HEADING_HIERARCHY]: {
    keyword: ERROR_KEYWORDS.HIERARCHY,
    field: CONFIG_FIELDS.SCALE,
  },
  [ERROR_MESSAGE_PATTERNS.SCALE_RATIO]: {
    keyword: ERROR_KEYWORDS.SCALE,
    field: CONFIG_FIELDS.SCALE,
  },
} as const;

/**
 * Extract keyword from error/warning message for matching recommendations
 * Maps from error message patterns to recommendation keywords
 * @internal
 */
function getKeywordFromError(message: string): string {
  for (const [pattern, mapping] of Object.entries(ERROR_PATTERN_MAP)) {
    if (message.includes(pattern)) return mapping.keyword;
  }
  return '';
}

/**
 * Extract configuration field name from error message
 * @internal
 */
function extractFieldFromError(message: string): string {
  for (const [pattern, mapping] of Object.entries(ERROR_PATTERN_MAP)) {
    if (message.includes(pattern)) return mapping.field;
  }
  // Special case for hierarchy keyword (when error uses keyword instead of pattern)
  if (message.includes(ERROR_KEYWORDS.HIERARCHY)) return CONFIG_FIELDS.SCALE;
  return CONFIG_FIELDS.UNKNOWN;
}

/** @codexApi {"parent":"pithy.design-system.typography.accessibility.diagnostics","name":"generateDiagnostics","stability":"stable","signature":"(config: TypographyConfig) => AccessibilityDiagnostics"} */
/**
 * Generates comprehensive accessibility diagnostics report
 *
 * @param config - Typography configuration to analyze
 * @returns Complete diagnostics report with WCAG checks and recommendations
 */
export function generateDiagnostics(
  config: TypographyConfig
): AccessibilityDiagnostics {
  // Run validation
  const validation = validateTypography(config);

  // Calculate grade
  const grade = getAccessibilityGrade(validation.score);

  // Check WCAG compliance
  const wcagCriteria = checkWCAGCompliance(config, validation);

  // Prioritize recommendations
  const prioritizedRecommendations = prioritizeRecommendations(validation);

  // Group issues by severity
  const issuesBySeverity = {
    errors: validation.errors,
    warnings: validation.warnings.filter(w => !validation.errors.includes(w)),
    info: validation.warnings.filter(w =>
      w.toLowerCase().includes('exceeds optimal')
    ),
  };

  // Calculate summary statistics
  const wcagPassed = wcagCriteria.filter(c => c.passed).length;
  const summary: DiagnosticSummary = {
    totalIssues: validation.errors.length + validation.warnings.length,
    criticalErrors: validation.errors.length,
    warnings: issuesBySeverity.warnings.length,
    info: issuesBySeverity.info.length,
    wcagPassed,
    wcagTotal: wcagCriteria.length,
    compliancePercentage: (wcagPassed / wcagCriteria.length) * 100,
  };

  return {
    validation,
    grade,
    issuesBySeverity,
    wcagCriteria,
    prioritizedRecommendations,
    summary,
    timestamp: new Date(),
  };
}

/** @codexApi {"parent":"pithy.design-system.typography.accessibility.diagnostics","name":"formatDiagnosticsReport","stability":"stable","signature":"(diagnostics: AccessibilityDiagnostics) => string"} */
/**
 * Formats diagnostics report as human-readable text
 *
 * @param diagnostics - Diagnostics report
 * @returns Formatted text report
 */
export function formatDiagnosticsReport(
  diagnostics: AccessibilityDiagnostics
): string {
  const lines: string[] = [];

  // Header
  lines.push('═'.repeat(60));
  lines.push('Typography Accessibility Diagnostics Report');
  lines.push('═'.repeat(60));
  lines.push('');

  // Score and grade
  lines.push(
    `Score: ${diagnostics.validation.score}/100 (Grade: ${diagnostics.grade})`
  );
  lines.push(
    `WCAG Compliance: ${diagnostics.summary.wcagPassed}/${diagnostics.summary.wcagTotal} criteria passed (${diagnostics.summary.compliancePercentage.toFixed(0)}%)`
  );
  lines.push('');

  // Summary
  lines.push('Summary:');
  lines.push(`  • Critical Errors: ${diagnostics.summary.criticalErrors}`);
  lines.push(`  • Warnings: ${diagnostics.summary.warnings}`);
  lines.push(`  • Info: ${diagnostics.summary.info}`);
  lines.push('');

  // WCAG Criteria
  if (diagnostics.wcagCriteria.length > 0) {
    lines.push('WCAG Criteria:');
    diagnostics.wcagCriteria.forEach(criteria => {
      const status = criteria.passed ? '✓' : '✗';
      lines.push(
        `  ${status} ${criteria.criterion} ${criteria.name} (${criteria.level})`
      );
      if (!criteria.passed) {
        lines.push(`    ${criteria.description}`);
      }
    });
    lines.push('');
  }

  // Errors
  if (diagnostics.issuesBySeverity.errors.length > 0) {
    lines.push('Critical Errors:');
    diagnostics.issuesBySeverity.errors.forEach(error => {
      lines.push(`  ✗ ${error}`);
    });
    lines.push('');
  }

  // Warnings
  if (diagnostics.issuesBySeverity.warnings.length > 0) {
    lines.push('Warnings:');
    diagnostics.issuesBySeverity.warnings.forEach(warning => {
      lines.push(`  ⚠ ${warning}`);
    });
    lines.push('');
  }

  // Recommendations
  if (diagnostics.prioritizedRecommendations.length > 0) {
    lines.push('Recommendations (by priority):');
    diagnostics.prioritizedRecommendations.forEach((rec, index) => {
      lines.push(
        `  ${index + 1}. [${rec.impact.toUpperCase()}] ${rec.recommendation}`
      );
    });
    lines.push('');
  }

  // Footer
  lines.push('═'.repeat(60));
  lines.push(`Generated: ${diagnostics.timestamp.toISOString()}`);

  return lines.join('\n');
}

/** @codexApi {"parent":"pithy.design-system.typography.accessibility.diagnostics","name":"generateHTMLReport","stability":"stable","signature":"(diagnostics: AccessibilityDiagnostics) => string"} */
/**
 * Generates HTML version of diagnostics report
 *
 * @param diagnostics - Diagnostics report
 * @returns HTML string
 */
export function generateHTMLReport(
  diagnostics: AccessibilityDiagnostics
): string {
  const gradeColor =
    diagnostics.validation.score >= 90
      ? '#22c55e'
      : diagnostics.validation.score >= 70
        ? '#eab308'
        : '#ef4444';

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Typography Accessibility Report</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 800px; margin: 40px auto; padding: 0 20px; }
    h1 { border-bottom: 3px solid #333; padding-bottom: 10px; }
    .score { font-size: 48px; font-weight: bold; color: ${gradeColor}; }
    .summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 20px; margin: 20px 0; }
    .stat { background: #f5f5f5; padding: 15px; border-radius: 8px; }
    .stat-label { font-size: 12px; text-transform: uppercase; color: #666; }
    .stat-value { font-size: 24px; font-weight: bold; }
    .criteria { margin: 20px 0; }
    .criterion { padding: 10px; border-left: 3px solid #ddd; margin: 10px 0; }
    .criterion.passed { border-left-color: #22c55e; }
    .criterion.failed { border-left-color: #ef4444; }
    .issues { margin: 20px 0; }
    .issue { padding: 10px; margin: 10px 0; border-radius: 4px; }
    .issue.error { background: #fee; border-left: 3px solid #ef4444; }
    .issue.warning { background: #fef3cd; border-left: 3px solid #eab308; }
    .recommendations { margin: 20px 0; }
    .recommendation { padding: 10px; margin: 10px 0; background: #f0f9ff; border-left: 3px solid #3b82f6; border-radius: 4px; }
  </style>
</head>
<body>
  <h1>Typography Accessibility Report</h1>

  <div class="score">${diagnostics.validation.score}/100 (${diagnostics.grade})</div>

  <div class="summary">
    <div class="stat">
      <div class="stat-label">WCAG Compliance</div>
      <div class="stat-value">${diagnostics.summary.compliancePercentage.toFixed(0)}%</div>
    </div>
    <div class="stat">
      <div class="stat-label">Critical Errors</div>
      <div class="stat-value">${diagnostics.summary.criticalErrors}</div>
    </div>
    <div class="stat">
      <div class="stat-label">Warnings</div>
      <div class="stat-value">${diagnostics.summary.warnings}</div>
    </div>
  </div>

  <h2>WCAG Criteria</h2>
  <div class="criteria">
    ${diagnostics.wcagCriteria
      .map(
        criteria => `
      <div class="criterion ${criteria.passed ? 'passed' : 'failed'}">
        <strong>${criteria.passed ? '✓' : '✗'} ${criteria.criterion} - ${criteria.name}</strong> (${criteria.level})
        <p>${criteria.description}</p>
        <a href="${criteria.link}" target="_blank">Learn more</a>
      </div>
    `
      )
      .join('')}
  </div>

  ${
    diagnostics.issuesBySeverity.errors.length > 0
      ? `
  <h2>Critical Errors</h2>
  <div class="issues">
    ${diagnostics.issuesBySeverity.errors.map(error => `<div class="issue error">${error}</div>`).join('')}
  </div>
  `
      : ''
  }

  ${
    diagnostics.issuesBySeverity.warnings.length > 0
      ? `
  <h2>Warnings</h2>
  <div class="issues">
    ${diagnostics.issuesBySeverity.warnings.map(warning => `<div class="issue warning">${warning}</div>`).join('')}
  </div>
  `
      : ''
  }

  ${
    diagnostics.prioritizedRecommendations.length > 0
      ? `
  <h2>Recommendations</h2>
  <div class="recommendations">
    ${diagnostics.prioritizedRecommendations
      .map(
        rec => `
      <div class="recommendation">
        <strong>[${rec.impact.toUpperCase()}]</strong> ${rec.recommendation}
      </div>
    `
      )
      .join('')}
  </div>
  `
      : ''
  }

  <p><small>Generated: ${diagnostics.timestamp.toISOString()}</small></p>
</body>
</html>
  `.trim();
}
