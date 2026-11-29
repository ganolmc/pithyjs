/**
 * Font loading types and interfaces
 * @codex {
 *   "id": "pithy.design-system.typography.font-types",
 *   "title": "Font Loading Types",
 *   "category": "types"
 * }
 */

// Import and re-export shared types from core
import type {
  FontSource,
  FontDisplay,
  VariableFontAxes,
  FontLoadingStatus,
} from '../core/types.js';
export type { FontSource, FontDisplay, VariableFontAxes, FontLoadingStatus };

/**
 * Font loading strategies
 */
export type FontLoadingStrategy =
  | 'swap'
  | 'block'
  | 'fallback'
  | 'optional'
  | 'auto';

/**
 * Font formats
 */
export type FontFormat = 'woff2' | 'woff' | 'ttf' | 'otf' | 'eot' | 'svg';

/**
 * Font weight values
 */
export type FontWeight =
  | 100
  | 200
  | 300
  | 400
  | 500
  | 600
  | 700
  | 800
  | 900
  | 'normal'
  | 'bold';

/**
 * Font style values
 */
export type FontStyle = 'normal' | 'italic' | 'oblique';

/**
 * Variable font configuration
 */
export interface VariableFontConfig {
  /** Font family name */
  family: string;
  /** Font source */
  source: FontSource;
  /** URL for web fonts */
  url?: string;
  /** Font file for uploads */
  file?: File;
  /** Variable font axes and values */
  axes: VariableFontAxes;
  /** Font display strategy */
  display?: FontDisplay;
  /** Unicode range */
  unicodeRange?: string;
  /** Font feature settings */
  fontFeatureSettings?: string;
}

/**
 * Static font configuration
 */
export interface StaticFontConfig {
  /** Font family name */
  family: string;
  /** Font source */
  source: FontSource;
  /** URL for web fonts */
  url?: string;
  /** Font file for uploads */
  file?: File;
  /** Font weight */
  weight?: FontWeight;
  /** Font style */
  style?: FontStyle;
  /** Font display strategy */
  display?: FontDisplay;
  /** Unicode range */
  unicodeRange?: string;
  /** Font variants to load */
  variants?: Array<{
    weight: FontWeight;
    style: FontStyle;
    url?: string;
  }>;
}

/**
 * Google Fonts configuration
 */
export interface GoogleFontConfig {
  /** Font family name */
  family: string;
  /** Font variants (e.g., ['400', '700', '400italic']) */
  variants?: string[];
  /** Character subsets (e.g., ['latin', 'latin-ext']) */
  subsets?: string[];
  /** Display strategy */
  display?: FontDisplay;
  /** Text to optimize loading (only loads glyphs for this text) */
  text?: string;
}

/**
 * Font face descriptor for @font-face rule
 */
export interface FontFaceDescriptor {
  /** Font family name */
  family: string;
  /** Font source URL or data URI */
  src: string;
  /** Font weight */
  weight?: FontWeight | string;
  /** Font style */
  style?: FontStyle;
  /** Font display strategy */
  display?: FontDisplay;
  /** Unicode range */
  unicodeRange?: string;
  /** Font variant settings */
  fontVariantSettings?: string;
  /** Font feature settings */
  fontFeatureSettings?: string;
}

/**
 * Font loading result
 */
export interface FontLoadingResult {
  /** Font family name */
  family: string;
  /** Loading status */
  status: FontLoadingStatus;
  /** Error message if status is 'error' */
  error?: string;
  /** Loaded font face */
  fontFace?: FontFace;
  /** Load time in milliseconds */
  loadTime?: number;
}

/**
 * Font manager options
 */
export interface FontManagerOptions {
  /** Preload fonts on initialization */
  preload?: boolean;
  /** Default font display strategy */
  defaultDisplay?: FontDisplay;
  /** Timeout for font loading (ms) */
  timeout?: number;
  /** Fallback fonts */
  fallbacks?: {
    heading?: string;
    body?: string;
    mono?: string;
  };
}

/**
 * Font validation result
 */
export interface FontValidationResult {
  /** Whether the font is valid */
  valid: boolean;
  /** Validation errors */
  errors?: string[];
  /** Validation warnings */
  warnings?: string[];
  /** Font metadata */
  metadata?: {
    format?: FontFormat;
    size?: number;
    isVariable?: boolean;
    axes?: string[];
  };
}
