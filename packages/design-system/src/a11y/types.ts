/** @codex
{
  "id": "pithy.design-system.a11y.types",
  "title": "Accessibility System Types",
  "category": "types"
}
*/

import type { ControlSize, FocusMode, A11yPreset } from './_generated/tokens';

// =============================================================================
// Manager State & Options
// =============================================================================

/**
 * Current state of the A11yManager
 */
export interface A11yState {
  /** Active preset name */
  preset: A11yPreset;
  /** Current control size */
  controlSize: ControlSize;
  /** Focus visibility mode */
  focusMode: FocusMode;
  /** High contrast mode enabled */
  highContrast: boolean;
  /** OS prefers reduced motion */
  reducedMotion: boolean;
  /** OS forced colors mode (Windows High Contrast) */
  forcedColors: boolean;
  /** OS prefers increased contrast */
  increasedContrast: boolean;
}

/**
 * Initialization options for the a11y module
 */
export interface A11yOptions {
  /** Target element for CSS variable injection (default: document.documentElement) */
  target?: HTMLElement;
  /** Preset to apply (default: 'default') */
  preset?: A11yPreset;
  /** Control size override */
  controlSize?: ControlSize;
  /** Focus visibility mode override */
  focusMode?: FocusMode;
  /** Enable high contrast mode */
  highContrast?: boolean;
  /** Whether to listen for OS preference changes (default: true) */
  listenToPreferences?: boolean;
}
