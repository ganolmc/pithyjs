/** @codex
{
  "id": "pithy.design-system.colors.accessibility",
  "title": "Accessibility Module",
  "category": "runtime"
}
*/

// Contrast Matrix
export {
  getCriticalColorPairs,
  type ColorPair,
  type ContrastCheckResult,
  type ContrastMatrix,
} from './contrast-matrix';

// Diagnostics
export {
  generateThemeDiagnostics,
  validateTheme,
  type ThemeDiagnostics,
} from './diagnostics';
