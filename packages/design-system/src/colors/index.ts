/** @codex
{
  "id": "pithy.design-system.colors",
  "title": "Design System Colors Module",
  "category": "feature"
}
*/

// =============================================================================
// PUBLIC API - What most users need
// =============================================================================

// Core Types from types.ts
export type {
  ThemeMode,
  ThemeTokens,
  ThemeSeed,
  ThemeDefinition,
  OKLCHColor,
  RGBColor,
  ColorInput,
  ValidationReport,
  BrandColorRef,
} from './types';

// Token arrays and types from generated tokens (single source of truth)
export {
  ALL_TOKENS,
  // The `textSafe` subset the `.u-text-*` utilities are generated for. Exported
  // so the Vite plugin reads the same flag the SCSS emitter does.
  TEXT_COLOR_TOKENS,
  COLOR_TOKENS,
  COLOR_STATES,
  REQUIRED_TOKENS,
  STATE_VARIANT_TOKENS,
  type ColorToken,
  type ColorState,
  type RequiredColorToken,
  type StateVariantToken,
} from './_generated/tokens';

// Theme Manager - Primary API
export {
  initTheme,
  destroyTheme,
  getColor,
  setColor,
  setTheme,
} from './theme-manager';

// Theme Creation
export { createThemeFromSeed, createQuickTheme } from './math';

// Color derivation strategies (single source for the secondary/tertiary hue
// strategy list — consumed by the studio Design tab so it isn't re-hardcoded).
export { DerivationStrategy } from './math';

// Default Theme
export { DEFAULT_THEME } from './default-theme';

// Categorical data-visualisation palette (identity encoding — no semantics)
export {
  CATEGORICAL_SLOT_COUNT,
  CATEGORICAL_SLOT_NAMES,
  CATEGORICAL_CSS_VARS,
  DEFAULT_CATEGORICAL_PALETTE,
  CATEGORICAL_HUE_OFFSETS,
  CATEGORICAL_ANCHOR_HUE,
  ACHROMATIC_CHROMA_THRESHOLD,
  categoricalSlotForIndex,
  categoricalCssVarForIndex,
  deriveCategoricalSlots,
  deriveCategoricalSlotsChecked,
  type CategoricalSlotDerivation,
  type CategoricalSlotName,
  type CategoricalCssVar,
  type CategoricalDerivationInput,
  // The union `CategoricalSlotDerivation['separationVerdict']` is typed with. Its
  // docblock tells callers to branch on it, so they must be able to name it.
  type SeparationVerdict,
} from './categorical';

// Static palette serialization (build-time / SSG — emits CSS text, no DOM)
export { themeToCss, type ThemeToCssOptions } from './theme-to-css';
export {
  colorTokenCssVars,
  colorTokenCssVarNames,
  themeModeCssVars,
  CHANNEL_SUFFIXES,
  type ChannelSuffix,
  type ChannelVarFilter,
  type CssVarPair,
} from './token-css';

// Theme Import/Export
export {
  exportThemeJSON,
  importThemeJSON,
  validateThemeJSON,
} from './theme-validation';

// Accessibility Checks
export {
  meetsWCAG_AA,
  meetsWCAG_AAA,
  oklchToRgb,
  getContrastRatioRgb,
} from './math';

// =============================================================================
// ADVANCED API - Power users
// =============================================================================

// Theme Manager Class (for direct control)
export { ThemeManager, getThemeManager } from './theme-manager';

// Preview System
export {
  previewColor,
  previewColors,
  validateAndApply,
  discardPreviews,
  getValidationStatus,
  getPreviewedTokens,
} from './theme-manager';

// Color Utilities
export { oklchToHex, hexToOklch, parseColor } from './utils';

// Theme Scoping
export { applyScopedTheme, removeScopedTheme } from './theme-scope';

// Advanced Theme Creation
export { createThemeWithStrategy, createHarmonicTheme } from './math';

// Theme Validation & Diagnostics
export {
  validateTheme,
  generateThemeDiagnostics,
  getCriticalColorPairs,
  type ColorPair,
  type ThemeDiagnostics,
  type ContrastCheckResult,
  type ContrastMatrix,
} from './accessibility';
export { validateThemeStructure } from './theme-validation';
