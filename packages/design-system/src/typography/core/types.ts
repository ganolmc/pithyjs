/** @codex
{
  "id": "pithy.design-system.typography.types",
  "title": "Typography Type System",
  "category": "types"
}
*/

/**
 * Typography token names for CSS variables
 */
export type TypographyToken =
  // Font sizes
  | 'base-font-size'
  | 'font-size-xs'
  | 'font-size-sm'
  | 'font-size-body'
  | 'font-size-lg'
  | 'font-size-xl'
  | 'font-size-2xl'
  | 'font-size-h1'
  | 'font-size-h2'
  | 'font-size-h3'
  | 'font-size-h4'
  | 'font-size-h5'
  | 'font-size-h6'
  // Line heights
  | 'base-line-height'
  | 'line-height-xs'
  | 'line-height-sm'
  | 'line-height-body'
  | 'line-height-lg'
  | 'line-height-xl'
  | 'line-height-h1'
  | 'line-height-h2'
  | 'line-height-h3'
  | 'line-height-h4'
  | 'line-height-h5'
  | 'line-height-h6'
  // Letter spacing
  | 'body-letter-spacing'
  | 'heading-letter-spacing'
  // Font families
  | 'font-family-heading'
  | 'font-family-body'
  | 'font-family-mono'
  // Fluid typography
  | 'fluid-ratio';

/**
 * Modular scale ratio presets
 */
export type ModularScaleRatio =
  | 'minor-second' // 1.067
  | 'major-second' // 1.125
  | 'minor-third' // 1.200 (default)
  | 'major-third' // 1.250
  | 'perfect-fourth' // 1.333
  | 'augmented-fourth' // 1.414
  | 'perfect-fifth' // 1.500
  | 'golden-ratio'; // 1.618

/**
 * Map of modular scale ratio names to their numeric values
 */
export const MODULAR_SCALE_RATIOS: Record<ModularScaleRatio, number> = {
  'minor-second': 1.067,
  'major-second': 1.125,
  'minor-third': 1.2,
  'major-third': 1.25,
  'perfect-fourth': 1.333,
  'augmented-fourth': 1.414,
  'perfect-fifth': 1.5,
  'golden-ratio': 1.618,
};

/**
 * Configuration for letter spacing
 */
export interface LetterSpacingConfig {
  /** Letter spacing for body text (e.g., '0.02em') */
  body: string;
  /** Letter spacing for headings (e.g., '-0.02em') */
  heading: string;
}

/**
 * Configuration for modular scale
 */
export interface ModularScaleConfig {
  /** Base font size in pixels */
  baseSize: number;
  /** Scale ratio (preset name or custom number) */
  ratio: ModularScaleRatio | number;
}

/**
 * Fluid typography mode
 * - 'proportional': All text scales with viewport using calc(base + ratio * vw) - recommended for site builders
 * - 'modular': Only headings scale using modular scale ratios at min/max viewports - traditional approach
 */
export type FluidMode = 'proportional' | 'modular';

/**
 * Configuration for fluid typography
 */
export interface FluidConfig {
  /** Enable fluid typography */
  enabled: boolean;

  /** Fluid mode (default: 'proportional') */
  mode?: FluidMode;

  /** Minimum viewport width in pixels (default: 320) */
  minViewport?: number;
  /** Maximum viewport width in pixels (default: 1920) */
  maxViewport?: number;

  // ─── Proportional Mode Settings ───────────────────────────────────────────
  /**
   * Fluid ratio - controls how much text responds to viewport width
   * Formula: font-size = baseSize + (ratio * vw)
   * Range: 0.15 (subtle) to 0.5 (dramatic)
   * Default: 0.35
   */
  ratio?: number;

  /**
   * Heading amplification factor - headings scale this much more than body
   * Example: amplification of 3 means h1 uses ratio * 3 for its vw component
   * Range: 1 (same as body) to 5 (very dramatic)
   * Default: 3
   */
  headingAmplification?: number;

  // ─── Modular Mode Settings (legacy) ───────────────────────────────────────
  /** Minimum scale ratio at minViewport (modular mode only) */
  minScale?: number;
  /** Maximum scale ratio at maxViewport (modular mode only) */
  maxScale?: number;
}

/**
 * Font source type
 */
export type FontSource = 'system' | 'google' | 'upload' | 'url';

/**
 * Font display strategy
 */
export type FontDisplay = 'auto' | 'block' | 'swap' | 'fallback' | 'optional';

/**
 * Variable font axes configuration
 */
export interface VariableFontAxes {
  /** Weight axis (100-900) */
  wght?: number;
  /** Width axis (75-125) */
  wdth?: number;
  /** Slant axis (-15 to 15) */
  slnt?: number;
  /** Italic axis (0 or 1) */
  ital?: number;
  /** Optical size axis (6-72) */
  opsz?: number;
  /** Custom axes (four-letter tags) */
  [key: string]: number | undefined;
}

/**
 * Font configuration
 */
export interface FontConfig {
  /** Font family name */
  family: string;
  /** Font source type */
  source: FontSource;
  /** Font weights to load (for Google Fonts) */
  weights?: number[];
  /** Variable font axes configuration */
  axes?: VariableFontAxes;
  /** Font display strategy */
  display?: FontDisplay;
  /** Fallback font stack */
  fallbacks?: string[];
  /** Font file URL (for 'url' source) */
  url?: string;
}

/**
 * OpenType feature settings
 */
export interface OpenTypeFeatures {
  /** Common ligatures */
  liga?: boolean;
  /** Discretionary ligatures */
  dlig?: boolean;
  /** Contextual alternates */
  calt?: boolean;
  /** Stylistic alternates */
  salt?: boolean;
  /** Small caps */
  smcp?: boolean;
  /** Tabular numerals */
  tnum?: boolean;
  /** Proportional numerals */
  pnum?: boolean;
  /** Old-style numerals */
  onum?: boolean;
  /** Lining numerals */
  lnum?: boolean;
}

/**
 * Accessibility validation configuration
 */
export interface AccessibilityConfig {
  /** Minimum base font size in pixels (default: 16) */
  minBaseFontSize?: number;
  /** Minimum line height for body text (default: 1.5) */
  minLineHeight?: number;
  /** Maximum line length in characters (default: 75) */
  maxLineLength?: number;
  /** Enable accessibility warnings */
  warnings?: boolean;
}

/**
 * Complete typography configuration
 */
export interface TypographyConfig {
  /** Base font size in pixels (default: 16) */
  baseSize?: number;
  /** Base line height (default: 1.5) */
  lineHeight?: number;
  /** Modular scale configuration */
  scale?: ModularScaleRatio | number | ModularScaleConfig;
  /** Letter spacing configuration */
  letterSpacing?: LetterSpacingConfig | Partial<LetterSpacingConfig>;
  /** Heading font configuration */
  headingFont?: string | FontConfig;
  /** Body font configuration */
  bodyFont?: string | FontConfig;
  /** Monospace font configuration */
  monoFont?: string | FontConfig;
  /** Fluid typography configuration */
  fluid?: boolean | FluidConfig;
  /**
   * Exact `--font-size-<level>` values (`xs`, `sm`, `body`, `lg`, `h1`…),
   * replacing the computed or fluid ones for the levels named. For a brand
   * scale the formulas cannot reproduce.
   */
  sizes?: Partial<Record<string, string>>;
  /** OpenType features */
  openType?: OpenTypeFeatures;
  /** Accessibility configuration */
  accessibility?: AccessibilityConfig;
  /** Enable text-wrap: balance for headings */
  textWrapBalance?: boolean;
  /** Enable text-wrap: pretty for paragraphs */
  textWrapPretty?: boolean;
}

/**
 * Computed typography values
 */
export interface ComputedTypography {
  /** Font size values in rem */
  fontSizes: Record<string, string>;
  /** Line height values (unitless) */
  lineHeights: Record<string, number>;
  /** Letter spacing values */
  letterSpacing: LetterSpacingConfig;
  /** Font family stacks */
  fontFamilies: {
    heading: string;
    body: string;
    mono: string;
  };
  /** Modular scale steps */
  scaleSteps: number[];
  /** Fluid clamp values (if enabled) */
  fluidValues?: Record<string, string>;
}

/**
 * Typography validation result
 */
export interface TypographyValidationResult {
  /** Whether validation passed */
  valid: boolean;
  /** Validation warnings */
  warnings: string[];
  /** Validation errors */
  errors: string[];
  /** Accessibility score (0-100) */
  score: number;
  /** Recommendations for improvement */
  recommendations: string[];
}

/**
 * Font loading status
 */
export type FontLoadingStatus = 'idle' | 'loading' | 'loaded' | 'error';

/**
 * Font loading event
 */
export interface FontLoadingEvent {
  /** Font family name */
  family: string;
  /** Loading status */
  status: FontLoadingStatus;
  /** Error message (if status is 'error') */
  error?: string;
}

/**
 * Typography manager options
 */
export interface TypographyManagerOptions {
  /** Target element (default: document.documentElement) */
  target?: HTMLElement;
  /** Apply styles immediately on init */
  immediate?: boolean;
  /** Enable development mode warnings */
  dev?: boolean;
}

/**
 * Callback for typography changes
 */
export type TypographyChangeCallback = (config: TypographyConfig) => void;

/**
 * Callback for font loading events
 */
export type FontLoadingCallback = (event: FontLoadingEvent) => void;
