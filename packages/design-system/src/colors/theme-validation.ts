/** @codex
{
  "id": "pithy.design-system.colors.theme-validation",
  "title": "Theme JSON Validation",
  "category": "runtime"
}
*/

import type { ThemeDefinition, ThemeMode, OKLCHColor } from './types';
import {
  REQUIRED_TOKENS,
  ALL_TOKENS,
  type ColorToken,
} from './_generated/tokens';

/**
 * Result of theme validation
 */
export interface ThemeValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Validate OKLCH color values
 */
function isValidOKLCHColor(color: unknown): color is OKLCHColor {
  if (typeof color !== 'object' || color === null) return false;

  const { l, c, h } = color as Record<string, unknown>;

  // Check types
  if (typeof l !== 'number' || typeof c !== 'number' || typeof h !== 'number') {
    return false;
  }

  // Check ranges
  if (l < 0 || l > 100) return false;
  if (c < 0 || c > 0.4) return false; // Max chroma in OKLCH
  if (h < 0 || h > 360) return false;

  return true;
}

/**
 * Validate a theme mode (light or dark)
 */
function validateThemeMode(
  mode: ThemeMode,
  tokens: unknown,
  errors: string[],
  warnings: string[]
): boolean {
  if (!tokens || typeof tokens !== 'object') {
    errors.push(`${mode} mode is missing or not an object`);
    return false;
  }

  const tokenMap = tokens as Record<string, unknown>;

  let hasErrors = false;

  // Check required tokens
  for (const token of REQUIRED_TOKENS) {
    if (!(token in tokenMap)) {
      errors.push(`Missing required token in ${mode} mode: ${token}`);
      hasErrors = true;
    } else if (!isValidOKLCHColor(tokenMap[token])) {
      errors.push(`Invalid OKLCH color for ${token} in ${mode} mode`);
      hasErrors = true;
    }
  }

  // Check all tokens are valid
  for (const [token, color] of Object.entries(tokenMap)) {
    if (!ALL_TOKENS.includes(token as ColorToken)) {
      warnings.push(`Unknown token in ${mode} mode: ${token}`);
    } else if (!isValidOKLCHColor(color)) {
      errors.push(`Invalid OKLCH color for ${token} in ${mode} mode`);
      hasErrors = true;
    }
  }

  return !hasErrors;
}

/**
 * Validate a theme definition structure
 *
 * @param theme - The theme to validate
 * @returns Validation result with errors and warnings
 *
 * @example
 * const result = validateThemeStructure(theme);
 * if (!result.valid) {
 *   console.error('Theme validation failed:', result.errors);
 * }
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-validation","name":"validateThemeStructure","stability":"stable","signature":"(theme: unknown) => ThemeValidationResult"} */
export function validateThemeStructure(theme: unknown): ThemeValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Check if theme exists
  if (!theme) {
    return {
      valid: false,
      errors: ['Theme is null or undefined'],
      warnings: [],
    };
  }

  // Check if theme is an object
  if (typeof theme !== 'object') {
    return {
      valid: false,
      errors: ['Theme must be an object'],
      warnings: [],
    };
  }

  const themeMap = theme as Record<string, unknown>;

  // Check for light and dark modes
  if (!('light' in themeMap)) {
    errors.push("Theme is missing 'light' mode");
  }
  if (!('dark' in themeMap)) {
    errors.push("Theme is missing 'dark' mode");
  }

  if (errors.length > 0) {
    return { valid: false, errors, warnings };
  }

  // Validate each mode
  const lightValid = validateThemeMode(
    'light',
    themeMap.light,
    errors,
    warnings
  );
  const darkValid = validateThemeMode('dark', themeMap.dark, errors, warnings);

  return {
    valid: lightValid && darkValid && errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Validate JSON string as theme
 *
 * @param json - JSON string to validate
 * @returns Validation result and parsed theme if valid
 *
 * @example
 * const { valid, theme, errors } = validateThemeJSON(jsonString);
 * if (valid && theme) {
 *   initTheme(theme);
 * }
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-validation","name":"validateThemeJSON","stability":"stable","signature":"(json: string) => { valid: boolean; theme: ThemeDefinition | null; errors: string[]; warnings: string[] }"} */
export function validateThemeJSON(json: string): {
  valid: boolean;
  theme: ThemeDefinition | null;
  errors: string[];
  warnings: string[];
} {
  try {
    const parsed = JSON.parse(json);
    const result = validateThemeStructure(parsed);

    return {
      valid: result.valid,
      theme: result.valid ? (parsed as ThemeDefinition) : null,
      errors: result.errors,
      warnings: result.warnings,
    };
  } catch (error) {
    return {
      valid: false,
      theme: null,
      errors: [
        `Invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
      ],
      warnings: [],
    };
  }
}

/**
 * Export theme to validated JSON string
 *
 * @param theme - Theme to export
 * @returns JSON string or null if validation fails
 *
 * @example
 * const json = exportThemeJSON(theme);
 * if (json) {
 *   localStorage.setItem('theme', json);
 * }
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-validation","name":"exportThemeJSON","stability":"stable","signature":"(theme: ThemeDefinition) => string | null"} */
export function exportThemeJSON(theme: ThemeDefinition): string | null {
  const result = validateThemeStructure(theme);

  if (!result.valid) {
    console.error('[exportThemeJSON] Theme validation failed:', result.errors);
    return null;
  }

  try {
    return JSON.stringify(theme, null, 2);
  } catch (error) {
    console.error(
      '[exportThemeJSON] Failed to stringify theme:',
      error instanceof Error ? error.message : String(error)
    );
    return null;
  }
}

/**
 * Import theme from JSON string with validation
 *
 * @param json - JSON string to import
 * @returns Theme or null if validation fails
 *
 * @example
 * const theme = importThemeJSON(localStorage.getItem('theme'));
 * if (theme) {
 *   initTheme(theme);
 * }
 */
/** @codexApi {"parent":"pithy.design-system.colors.theme-validation","name":"importThemeJSON","stability":"stable","signature":"(json: string) => ThemeDefinition | null"} */
export function importThemeJSON(json: string): ThemeDefinition | null {
  const { valid, theme, errors, warnings } = validateThemeJSON(json);

  if (!valid) {
    console.error('[importThemeJSON] Theme validation failed:', errors);
    return null;
  }

  if (warnings.length > 0) {
    console.warn('[importThemeJSON] Theme warnings:', warnings);
  }

  return theme;
}
