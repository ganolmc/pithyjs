/** @codex
{
  "id": "pithy.design-system.colors.math",
  "title": "Color Math Utilities",
  "category": "runtime"
}
*/

// Color space conversion
export {
  oklchToRgb,
  rgbToOklch,
  normalizeHue,
  interpolateHue,
} from './conversion';

// Gamut mapping
export {
  isInGamut,
  clipToGamut,
  oklchToRgbClipped,
  gamutDistance,
  getMaxChroma,
} from './gamut';

// Contrast and accessibility
export {
  getLuminanceFromRgb,
  getLuminanceFromOklch,
  getContrastRatio,
  getContrastRatioOklch,
  getContrastRatioRgb,
  meetsWCAG_AA,
  meetsWCAG_AAA,
  getWCAGReport,
  ensureWCAG_AA,
  setContrastConfig,
  getContrastConfig,
  resetContrastConfig,
  WCAGLevel,
  TextSize,
  type WCAGCompliance,
} from './contrast';

// Tonal palette generation
export {
  TONE_STEPS,
  generateBrandPalette,
  generateNeutralPalette,
  getTone,
  getClosestTone,
  interpolateTones,
  previewChromaCurve,
  deriveNeutralSeed,
  PaletteType,
  type ToneStep,
  type TonalPalette,
  type ChromaCurveConfig,
} from './tones';

// Color derivation strategies
export {
  selectDerivationStrategy,
  deriveColors,
  deriveSecondary,
  deriveTertiary,
  deriveColorsWithChromaAdjustment,
  DerivationStrategy,
  type DerivedColors,
} from './derivation';

// Role mapping (tones to semantic tokens)
export {
  mapPalettesToTokens,
  mapPalettesToTheme,
  createCustomMapping,
  LIGHT_MODE_MAPPING,
  DARK_MODE_MAPPING,
  type ToneMapping,
  type ThemePalettes,
} from './role-mapping';

// On-color generation (accessible text colors)
export {
  generateOnColor,
  generateOnColors,
  validateOnColor,
  generateBestOnColor,
  generateTintedOnColor,
  getOnColorDiagnostics,
  type OnColorConfig,
  type OnColorDiagnostics,
} from './on-colors';

// Theme generation (one-seed generation)
export {
  createThemeFromSeed,
  createQuickTheme,
  createThemeWithStrategy,
  createHarmonicTheme,
  DEFAULT_STATUS_HUES,
} from './theme-generator';

// State variants (hover, active, selected, disabled)
export {
  generateStateVariants,
  shouldHaveStateVariants,
  DEFAULT_STATE_CONFIG,
  type StateVariantConfig,
} from './state-variants';

// Tinting utilities
export { applyHueTint, getDefaultTintIntensity } from './tinting';
