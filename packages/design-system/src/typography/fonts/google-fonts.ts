/**
 * Google Fonts API integration
 * @codex {
 *   "id": "pithy.design-system.typography.google-fonts",
 *   "title": "Google Fonts Loader",
 *   "category": "feature"
 * }
 */

import type { GoogleFontConfig, FontLoadingResult } from './types';

/**
 * Google Fonts API base URL
 */
const GOOGLE_FONTS_API = 'https://fonts.googleapis.com/css2';

/**
 * Default font weight (regular/normal)
 */
const DEFAULT_FONT_WEIGHT = '400';

/**
 * Loads a Google Font by injecting a <link> element
 *
 * @codexApi {"parent":"pithy.design-system.typography.google-fonts","name":"loadGoogleFont","stability":"stable","signature":"(config: GoogleFontConfig) => Promise<FontLoadingResult>"}
 */
export async function loadGoogleFont(
  config: GoogleFontConfig
): Promise<FontLoadingResult> {
  const startTime = performance.now();

  try {
    // Build Google Fonts URL
    const url = buildGoogleFontsUrl(config);

    // Check if already loaded
    const existingLink = document.querySelector(`link[href="${url}"]`);
    if (existingLink) {
      return {
        family: config.family,
        status: 'loaded',
        loadTime: 0,
      };
    }

    // Create and inject link element
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = url;

    // Add to document head
    document.head.appendChild(link);

    // Wait for font to load using Font Loading API
    await waitForFontLoad(
      config.family,
      config.variants?.[0] || DEFAULT_FONT_WEIGHT
    );

    const loadTime = performance.now() - startTime;

    return {
      family: config.family,
      status: 'loaded',
      loadTime,
    };
  } catch (error) {
    const loadTime = performance.now() - startTime;
    return {
      family: config.family,
      status: 'error',
      error:
        error instanceof Error ? error.message : 'Unknown error loading font',
      loadTime,
    };
  }
}

/**
 * Builds a Google Fonts CSS URL from configuration
 *
 * @codexApi {"parent":"pithy.design-system.typography.google-fonts","name":"buildGoogleFontsUrl","stability":"stable","signature":"(config: GoogleFontConfig) => string"}
 */
export function buildGoogleFontsUrl(config: GoogleFontConfig): string {
  // Build family parameter with variants (Google Fonts API v2 format)
  // Note: We can't use URLSearchParams because it encodes :, @, and ; which Google Fonts needs unencoded
  let familyParam = config.family.replace(/\s+/g, '+');

  if (config.variants && config.variants.length > 0) {
    // Separate italic and regular variants
    const italicVariants: string[] = [];
    const regularVariants: string[] = [];

    config.variants.forEach(variant => {
      if (variant.includes('italic')) {
        italicVariants.push(
          variant.replace('italic', '') || DEFAULT_FONT_WEIGHT
        );
      } else {
        regularVariants.push(variant);
      }
    });

    // Google Fonts API v2 format requires axis tags
    if (italicVariants.length > 0) {
      // Format: family:ital,wght@0,400;0,700;1,400;1,700
      const weights = [...new Set([...regularVariants, ...italicVariants])]; // Unique weights
      const axisTuples: string[] = [];

      weights.forEach(weight => {
        if (regularVariants.includes(weight)) {
          axisTuples.push(`0,${weight}`); // ital=0 (normal)
        }
        if (italicVariants.includes(weight)) {
          axisTuples.push(`1,${weight}`); // ital=1 (italic)
        }
      });

      familyParam += `:ital,wght@${axisTuples.join(';')}`;
    } else {
      // Format: family:wght@400;500;600;700
      familyParam += `:wght@${regularVariants.join(';')}`;
    }
  }

  // Manually build query string to avoid encoding :, @, and ;
  const queryParams: string[] = [`family=${familyParam}`];

  // Add display strategy
  if (config.display) {
    queryParams.push(`display=${config.display}`);
  }

  // Add subsets
  if (config.subsets && config.subsets.length > 0) {
    queryParams.push(`subset=${config.subsets.join(',')}`);
  }

  // Add text optimization
  if (config.text) {
    queryParams.push(`text=${encodeURIComponent(config.text)}`);
  }

  return `${GOOGLE_FONTS_API}?${queryParams.join('&')}`;
}

/**
 * Waits for a font to load using the Font Loading API (private helper)
 *
 * @param family - Font family name
 * @param variant - Font variant (e.g., '400', '700', '400italic')
 * @param timeout - Timeout in milliseconds (default: 3000)
 */
async function waitForFontLoad(
  family: string,
  variant: string = DEFAULT_FONT_WEIGHT,
  timeout: number = 3000
): Promise<void> {
  // Parse variant to get weight and style
  const isItalic = variant.includes('italic');
  const weight = variant.replace('italic', '') || DEFAULT_FONT_WEIGHT;
  const style = isItalic ? 'italic' : 'normal';

  // Build font descriptor
  const fontDescriptor = `${style} ${weight} 1em "${family}"`;

  // Check if Font Loading API is available
  if (!('fonts' in document)) {
    // Fallback: wait a fixed time
    await new Promise(resolve => setTimeout(resolve, 100));
    return;
  }

  try {
    // Use Font Loading API with timeout
    await Promise.race([
      document.fonts.load(fontDescriptor),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Font loading timeout')), timeout)
      ),
    ]);
  } catch (error) {
    // Font loading failed or timed out - continue anyway
    console.warn(`Font loading warning for ${family}:`, error);
  }
}

/**
 * The config a named heading/body font loads with, on the stage and in an export.
 *
 * @codexApi {"parent":"pithy.design-system.typography.google-fonts","name":"namedFontConfig","stability":"stable","signature":"(family: string) => GoogleFontConfig"}
 */
export function namedFontConfig(family: string): GoogleFontConfig {
  return { family, variants: ['400', '500', '600', '700'], display: 'swap' };
}

/**
 * Popular Google Fonts (hardcoded list)
 */
export const POPULAR_GOOGLE_FONTS = [
  'Inter',
  'Roboto',
  'Open Sans',
  'Lato',
  'Montserrat',
  'Poppins',
  'Source Sans Pro',
  'Raleway',
  'PT Sans',
  'Merriweather',
  'Playfair Display',
  'Nunito',
  'Ubuntu',
  'Work Sans',
  'Fira Sans',
  'IBM Plex Sans',
  'DM Sans',
  'Space Grotesk',
  'Plus Jakarta Sans',
  'Manrope',
] as const;
