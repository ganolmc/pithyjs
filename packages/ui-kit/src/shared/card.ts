/** @codex
{
  "id": "pithy.ui-kit.card-constants",
  "title": "Card Shared Constants",
  "category": "types"
}
*/

/**
 * Card-specific constants. Shared types (Orientation, ControlSize) live in
 * shared/types.ts; padding/radius scales mirror CONTROL_SIZES with "none"
 * prepended so the card's size vocabulary tracks the rest of the atoms.
 */

import { CONTROL_SIZES } from './types';
import type { ControlSize } from '@pithyjs/design-system';

// -- Variants -----------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.card-constants","name":"CARD_VARIANTS","stability":"stable","signature":"readonly [\"default\", \"outlined\", \"elevated\", \"subtle\", \"ghost\"]"} */
export const CARD_VARIANTS = [
  'default',
  'outlined',
  'elevated',
  'subtle',
  'ghost',
] as const;
export type CardVariant = (typeof CARD_VARIANTS)[number];

// -- Padding (mirrors CONTROL_SIZES + "none") ---------------------------------

/** @codexApi {"parent":"pithy.ui-kit.card-constants","name":"CARD_PADDINGS","stability":"stable","signature":"readonly [\"none\", ...typeof CONTROL_SIZES]"} */
export const CARD_PADDINGS = ['none', ...CONTROL_SIZES] as const;
export type CardPadding = 'none' | ControlSize;

// -- Radius (mirrors CONTROL_SIZES + "none") ----------------------------------

/** @codexApi {"parent":"pithy.ui-kit.card-constants","name":"CARD_RADII","stability":"stable","signature":"readonly [\"none\", ...typeof CONTROL_SIZES]"} */
export const CARD_RADII = ['none', ...CONTROL_SIZES] as const;
export type CardRadius = 'none' | ControlSize;

// -- Media aspect ratios ------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.card-constants","name":"CARD_MEDIA_ASPECTS","stability":"stable","signature":"readonly [\"1/1\", \"4/3\", \"16/9\", \"3/2\", \"21/9\"]"} */
export const CARD_MEDIA_ASPECTS = [
  '1/1',
  '4/3',
  '16/9',
  '3/2',
  '21/9',
] as const;
export type CardMediaAspect = (typeof CARD_MEDIA_ASPECTS)[number];
