/** @codex
{
  "id": "pithy.design-system.typography",
  "title": "Typography System",
  "category": "feature"
}
*/

// ─────────────────────────────────────────────────────────────────────────────
// Core - Main API
// ─────────────────────────────────────────────────────────────────────────────

// Manager class and functions
export {
  TypographyManager,
  initTypography,
  destroyTypography,
  getTypographyManager,
  getTypography,
  setTypography,
} from './core/typography-manager.js';

// Configuration helpers
export {
  getDefaultConfig,
  mergeTypographyConfig,
} from './core/default-config.js';

// ─────────────────────────────────────────────────────────────────────────────
// Types - Public interfaces (essential only)
// ─────────────────────────────────────────────────────────────────────────────

export type {
  TypographyConfig,
  TypographyToken,
  TypographyManagerOptions,
  ComputedTypography,
  TypographyValidationResult,
  OpenTypeFeatures,
  FluidConfig,
  VariableFontAxes,
} from './core/types.js';

// Core constants for OpenType features
export {
  FONT_VARIANT_CAPS,
  FONT_FEATURE_SETTINGS,
  OPENTYPE_FEATURES,
} from './core/constants.js';

// ─────────────────────────────────────────────────────────────────────────────
// Fonts - Font loading utilities
// ─────────────────────────────────────────────────────────────────────────────

export {
  buildGoogleFontsUrl,
  loadGoogleFont,
  namedFontConfig,
  POPULAR_GOOGLE_FONTS,
} from './fonts/google-fonts.js';

export { loadFontFromFile } from './fonts/font-loader.js';

export type { FontLoadingResult } from './fonts/types.js';

// ─────────────────────────────────────────────────────────────────────────────
// Accessibility - Validation and diagnostics
// ─────────────────────────────────────────────────────────────────────────────

export {
  // Main validation function
  validateTypography,
  calculateAccessibilityScore,
  getAccessibilityGrade,
  // Types
  type ValidationIssue,
  type ValidationSeverity,
} from './accessibility/validation.js';

export {
  // Diagnostics
  generateDiagnostics,
  formatDiagnosticsReport,
  generateHTMLReport,
  // Types
  type AccessibilityDiagnostics,
  type WCAGCriteriaCheck,
  type DiagnosticSummary,
} from './accessibility/diagnostics.js';

// ─────────────────────────────────────────────────────────────────────────────
// Fluid Typography - Advanced API for manual control
// ─────────────────────────────────────────────────────────────────────────────

export {
  calculateProportionalFluidSizes,
  getProportionalFluidCSSVars,
  type ProportionalFluidConfig,
} from './scales/fluid-scale.js';

// ─────────────────────────────────────────────────────────────────────────────
// Token Constants - Auto-generated from tokens.json
// ─────────────────────────────────────────────────────────────────────────────

export {
  // Arrays (used by vitePlugin patterns)
  FONT_FAMILIES,
  FONT_SIZES,
  FONT_WEIGHTS,
  LINE_HEIGHTS,
  LETTER_SPACINGS,
  TEXT_ALIGNS,
  TEXT_WRAPS,
  WHITESPACES,
  VERTICAL_ALIGNS,
  DISPLAY_SIZES,
  PROSE_SIZES,
  // Types
  type FontSize,
  type FontWeight,
  // Value records (used by vitePlugin patterns)
  type FontSizeValue,
  FONT_SIZE_VALUES,
  FONT_WEIGHT_VALUES,
  LINE_HEIGHT_VALUES,
  LETTER_SPACING_VALUES,
  TEXT_WRAP_VALUES,
  WHITESPACE_VALUES,
  VERTICAL_ALIGN_VALUES,
  // Backward-compatible aliases (used by design-tokens.ts)
  SPACING_TOKENS,
  FONT_WEIGHT_TOKENS,
} from './_generated/tokens.js';
