/** @codex
{
  "id": "pithy.design-system.iconography",
  "title": "Iconography Module",
  "category": "feature"
}
*/

// Types from generated tokens
export type {
  IconSizeLevel,
  IconButtonLevel,
  IconographyPreset,
} from './_generated/tokens';

export {
  SIZE_LEVELS as ICON_SIZE_LEVELS,
  BUTTON_LEVELS as ICON_BUTTON_LEVELS,
  STROKE_LEVELS as ICON_STROKE_LEVELS,
} from './_generated/tokens';

// Types from types.ts
export type { IconographyConfig, IconographyOptions } from './types';

// Public API
export {
  initIconography,
  getIconographyManager,
  destroyIconography,
} from './iconography-manager';
