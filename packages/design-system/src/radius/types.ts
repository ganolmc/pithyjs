/** @codex
{
  "id": "pithy.design-system.radius.types",
  "title": "Border Radius System Types",
  "category": "types"
}
*/

// Import types from generated tokens for internal use
import type { RadiusPreset, RadiusScale } from './_generated/tokens';

/**
 * Radius initialization options
 */
export interface RadiusOptions {
  /** Preset to apply */
  preset?: RadiusPreset;
  /** Custom scale overrides */
  scale?: Partial<RadiusScale>;
  /** Target element for CSS variables (default: document.documentElement) */
  target?: HTMLElement;
}

/**
 * Configuration export format for serialization
 */
export interface RadiusConfig {
  /** Current preset name, or 'custom' if manually configured */
  preset: RadiusPreset | 'custom';
  /** Current scale configuration */
  scale: RadiusScale;
}
