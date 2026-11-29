/** @codex
{
  "id": "pithy.ui-kit.button-constants",
  "title": "Button Shared Constants",
  "category": "types"
}
*/

/**
 * Button-specific constants. Shared types (SemanticColor, CONTROL_SIZES)
 * live in shared/types.ts; shared class maps (CONTROL_CLASS) live in
 * shared/common.ts.
 */

// -- Variants -----------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.button-constants","name":"BUTTON_VARIANTS","stability":"stable","signature":"readonly [\"solid\", \"outline\", \"ghost\", \"link\"]"} */
export const BUTTON_VARIANTS = ['solid', 'outline', 'ghost', 'link'] as const;
export type ButtonVariant = (typeof BUTTON_VARIANTS)[number];

// -- Element tags -------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.button-constants","name":"BUTTON_TAGS","stability":"stable","signature":"readonly [\"button\", \"a\"]"} */
export const BUTTON_TAGS = ['button', 'a'] as const;
export type ButtonTag = (typeof BUTTON_TAGS)[number];

// -- HTML button types --------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.button-constants","name":"BUTTON_TYPES","stability":"stable","signature":"readonly [\"button\", \"submit\", \"reset\"]"} */
export const BUTTON_TYPES = ['button', 'submit', 'reset'] as const;
export type ButtonType = (typeof BUTTON_TYPES)[number];
