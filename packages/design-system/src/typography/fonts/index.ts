/**
 * Font loading and management utilities
 * @codex {
 *   "id": "pithy.design-system.typography.fonts",
 *   "title": "Font Loading & Management",
 *   "category": "feature"
 * }
 */

// Types
export type {
  FontSource,
  FontLoadingStrategy,
  FontDisplay,
  FontFormat,
  FontWeight,
  FontStyle,
  VariableFontAxes,
  VariableFontConfig,
  StaticFontConfig,
  GoogleFontConfig,
  FontFaceDescriptor,
  FontLoadingStatus,
  FontLoadingResult,
  FontManagerOptions,
  FontValidationResult,
} from './types';

// Google Fonts
export {
  buildGoogleFontsUrl,
  loadGoogleFont,
  namedFontConfig,
  POPULAR_GOOGLE_FONTS,
} from './google-fonts';

// Font Loading
export { loadFontFromFile } from './font-loader';
