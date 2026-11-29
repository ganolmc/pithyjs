/** @codex
{
  "id": "pithy.ui-kit.text-constants",
  "title": "Content Shared Constants",
  "category": "types"
}
*/

/**
 * Shared constants for content components (Text, Heading, etc.).
 *
 * Sizes, weights, and colors derive from @pithyjs/design-system (single source of truth).
 * Alignment and tags are ui-kit concerns defined here.
 */

import { FONT_SIZES, type FontSize } from '@pithyjs/design-system/typography';
import { COLOR_TOKENS } from '@pithyjs/design-system/colors';

// -- Size → class mapping (u-text-* typography utilities) ---------------------
// Literal entries (not Object.fromEntries) so the design-system Vite plugin's
// static scanner can detect each `u-text-*` class. The DEV-time guard below
// warns at module load if @pithyjs/design-system adds or removes a font size.

/** @codexApi {"parent":"pithy.ui-kit.text-constants","name":"SIZE_CLASS","stability":"stable","signature":"Record<FontSize, string>"} */
export const SIZE_CLASS: Record<FontSize, string> = {
  xs: 'u-text-xs',
  sm: 'u-text-sm',
  base: 'u-text-base',
  lg: 'u-text-lg',
  xl: 'u-text-xl',
  '2xl': 'u-text-2xl',
  '3xl': 'u-text-3xl',
  '4xl': 'u-text-4xl',
};

if (import.meta.env?.DEV) {
  const declared = Object.keys(SIZE_CLASS).sort().join(',');
  const expected = [...FONT_SIZES].sort().join(',');
  if (declared !== expected) {
    console.warn(
      `[ui-kit/text] SIZE_CLASS is out of sync with @pithyjs/design-system FONT_SIZES.\n` +
        `  SIZE_CLASS: ${declared}\n  FONT_SIZES: ${expected}`
    );
  }
}

// -- Colors (semantic color tokens for text) ----------------------------------
// Derived from design system COLOR_TOKENS — single source of truth.

/** @codexApi {"parent":"pithy.ui-kit.text-constants","name":"TEXT_COLORS","stability":"stable","signature":"readonly [\"text\", \"text-muted\", \"text-inverse\", \"primary\", \"secondary\", \"tertiary\", \"success\", \"info\", \"warning\", \"danger\"]"} */
export const TEXT_COLORS = [
  ...COLOR_TOKENS.text,
  ...COLOR_TOKENS.brand,
  ...COLOR_TOKENS.status,
] as const;
/** @codexApi {"parent":"pithy.ui-kit.text-constants","name":"TextColor","stability":"stable","signature":"type TextColor = \"text\" | \"text-muted\" | \"text-inverse\" | \"primary\" | \"secondary\" | \"tertiary\" | \"success\" | \"info\" | \"warning\" | \"danger\""} */
export type TextColor = (typeof TEXT_COLORS)[number];

// -- Alignment (logical values for RTL support) -------------------------------

/** @codexApi {"parent":"pithy.ui-kit.text-constants","name":"TEXT_ALIGNS","stability":"stable","signature":"readonly [\"start\", \"center\", \"end\", \"justify\"]"} */
export const TEXT_ALIGNS = ['start', 'center', 'end', 'justify'] as const;
/** @codexApi {"parent":"pithy.ui-kit.text-constants","name":"TextAlign","stability":"stable","signature":"type TextAlign = \"start\" | \"center\" | \"end\" | \"justify\""} */
export type TextAlign = (typeof TEXT_ALIGNS)[number];

// -- HTML tags ----------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.text-constants","name":"TEXT_TAGS","stability":"stable","signature":"readonly [\"p\", \"span\", \"div\", \"small\", \"strong\", \"em\", \"s\", \"abbr\", \"time\", \"blockquote\", \"figcaption\", \"cite\", \"q\", \"mark\", \"code\", \"pre\", \"kbd\", \"samp\"]"} */
export const TEXT_TAGS = [
  'p',
  'span',
  'div',
  'small',
  'strong',
  'em',
  's',
  'abbr',
  'time',
  'blockquote',
  'figcaption',
  'cite',
  'q',
  'mark',
  'code',
  'pre',
  'kbd',
  'samp',
] as const;
/** @codexApi {"parent":"pithy.ui-kit.text-constants","name":"TextTag","stability":"stable","signature":"type TextTag = \"p\" | \"span\" | \"div\" | \"small\" | \"strong\" | \"em\" | \"s\" | \"abbr\" | \"time\" | \"blockquote\" | \"figcaption\" | \"cite\" | \"q\" | \"mark\" | \"code\" | \"pre\" | \"kbd\" | \"samp\""} */
export type TextTag = (typeof TEXT_TAGS)[number];
