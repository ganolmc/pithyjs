/**
 * Font loading utilities and Font Face API integration
 * @codex {
 *   "id": "pithy.design-system.typography.font-loader",
 *   "title": "Font Loader",
 *   "category": "feature"
 * }
 */

import type {
  FontFaceDescriptor,
  FontLoadingResult,
  FontFormat,
} from './types';

/**
 * Maps font file extensions to their format identifiers
 * @internal
 */
const FONT_EXTENSIONS: Record<string, FontFormat> = {
  '.woff2': 'woff2',
  '.woff': 'woff',
  '.ttf': 'ttf',
  '.otf': 'otf',
  '.eot': 'eot',
  '.svg': 'svg',
} as const;

/**
 * Loads a font using the Font Loading API (private helper)
 */
async function loadFont(
  descriptor: FontFaceDescriptor
): Promise<FontLoadingResult> {
  const startTime = performance.now();

  try {
    // Check if Font Loading API is available
    if (!('FontFace' in window)) {
      throw new Error('Font Loading API not supported in this browser');
    }

    // Create FontFace
    const fontFace = new FontFace(descriptor.family, descriptor.src, {
      weight: descriptor.weight?.toString(),
      style: descriptor.style,
      display: descriptor.display,
      unicodeRange: descriptor.unicodeRange,
      featureSettings: descriptor.fontFeatureSettings,
    });

    // Load the font
    const loadedFace = await fontFace.load();

    // Add to document fonts
    document.fonts.add(loadedFace);

    const loadTime = performance.now() - startTime;

    return {
      family: descriptor.family,
      status: 'loaded',
      fontFace: loadedFace,
      loadTime,
    };
  } catch (error) {
    const loadTime = performance.now() - startTime;
    return {
      family: descriptor.family,
      status: 'error',
      error:
        error instanceof Error ? error.message : 'Unknown error loading font',
      loadTime,
    };
  }
}

/**
 * Loads a font from an uploaded file
 *
 * @codexApi {"parent":"pithy.design-system.typography.font-loader","name":"loadFontFromFile","stability":"stable","signature":"(file: File, family: string) => Promise<FontLoadingResult>"}
 */
export async function loadFontFromFile(
  file: File,
  family: string
): Promise<FontLoadingResult> {
  const startTime = performance.now();

  try {
    // Read file as ArrayBuffer
    const arrayBuffer = await file.arrayBuffer();

    // Create data URI
    const base64 = arrayBufferToBase64(arrayBuffer);
    const format = detectFontFormat(file.name);
    const mimeType = getFontMimeType(format);
    const dataUri = `data:${mimeType};base64,${base64}`;

    // Load font
    const result = await loadFont({
      family,
      src: `url("${dataUri}") format("${format}")`,
      display: 'swap',
    });

    return {
      ...result,
      loadTime: performance.now() - startTime,
    };
  } catch (error) {
    const loadTime = performance.now() - startTime;
    return {
      family,
      status: 'error',
      error:
        error instanceof Error
          ? error.message
          : 'Unknown error loading font file',
      loadTime,
    };
  }
}

/**
 * Detects font format from URL or filename (private helper)
 */
function detectFontFormat(urlOrFilename: string): FontFormat {
  const lower = urlOrFilename.toLowerCase();
  const ext = Object.keys(FONT_EXTENSIONS).find(ext => lower.endsWith(ext));
  return ext ? FONT_EXTENSIONS[ext] : 'woff2'; // Default to woff2 (most common modern format)
}

/**
 * Gets MIME type for font format (private helper)
 */
function getFontMimeType(format: FontFormat): string {
  const mimeTypes: Record<FontFormat, string> = {
    woff2: 'font/woff2',
    woff: 'font/woff',
    ttf: 'font/ttf',
    otf: 'font/otf',
    eot: 'application/vnd.ms-fontobject',
    svg: 'image/svg+xml',
  };

  return mimeTypes[format] || 'font/woff2';
}

/**
 * Converts ArrayBuffer to base64 string (private helper)
 */
function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}
