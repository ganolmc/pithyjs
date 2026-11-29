/** @codex
{
  "id": "pithy.ui-kit.icon-constants",
  "title": "Icon Shared Constants",
  "category": "types"
}
*/

/**
 * Shared constants for Icon component.
 *
 * Size levels derive from @pithyjs/design-system/iconography (single source of truth).
 * Colors reuse text color tokens for consistency.
 */

import {
  ICON_SIZE_LEVELS,
  type IconSizeLevel,
} from '@pithyjs/design-system/iconography';

// -- Size → class mapping (icon sizing utilities) -----------------------------

/** @codexApi {"parent":"pithy.ui-kit.icon-constants","name":"ICON_SIZE_CLASS","stability":"stable","signature":"Record<IconSizeLevel, string>"} */
export const ICON_SIZE_CLASS: Record<IconSizeLevel, string> =
  Object.fromEntries(ICON_SIZE_LEVELS.map(s => [s, `u-icon-${s}`])) as Record<
    IconSizeLevel,
    string
  >;
