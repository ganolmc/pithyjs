/** @codex
{
  "id": "pithy.ui-kit.badge-constants",
  "title": "Badge Shared Constants",
  "category": "types"
}
*/

/**
 * Badge-specific constants. Shared types (SemanticColor, CONTROL_SIZES)
 * live in shared/types.ts.
 */

// -- Variants -----------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.badge-constants","name":"BADGE_VARIANTS","stability":"stable","signature":"readonly [\"filled\", \"outline\", \"subtle\"]"} */
export const BADGE_VARIANTS = ['filled', 'outline', 'subtle'] as const;
export type BadgeVariant = (typeof BADGE_VARIANTS)[number];
