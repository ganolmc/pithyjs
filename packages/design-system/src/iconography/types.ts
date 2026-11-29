/** @codex
{
  "id": "pithy.design-system.iconography.types",
  "title": "Iconography Types",
  "category": "types"
}
*/

import type {
  IconSizes,
  IconWeights,
  IconButtonSizes,
  IconStrokes,
  IconographyPreset,
} from './_generated/tokens';

/**
 * Complete iconography configuration (for export)
 */
export interface IconographyConfig {
  preset: IconographyPreset | 'custom';
  scaleFactor: number;
  sizes: IconSizes;
  weights: IconWeights;
  buttonSizes: IconButtonSizes;
  strokes: IconStrokes;
}

/**
 * Partial iconography configuration (for import)
 * Allows partial nested objects that merge with existing values
 */
export interface IconographyImportConfig {
  preset?: IconographyPreset | 'custom';
  scaleFactor?: number;
  sizes?: Partial<IconSizes>;
  weights?: Partial<IconWeights>;
  buttonSizes?: Partial<IconButtonSizes>;
  strokes?: Partial<IconStrokes>;
}

/**
 * Initialization options
 */
export interface IconographyOptions {
  preset?: IconographyPreset;
  scaleFactor?: number;
  sizes?: Partial<IconSizes>;
  weights?: Partial<IconWeights>;
  buttonSizes?: Partial<IconButtonSizes>;
  strokes?: Partial<IconStrokes>;
  target?: HTMLElement;
}
