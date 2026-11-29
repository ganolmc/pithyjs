/** @codex
{
  "id": "pithy.ui-kit.image-constants",
  "title": "Image Shared Constants",
  "category": "types"
}
*/

/**
 * Shared constants for Image component.
 *
 * Object-fit values, aspect ratio presets, loading strategies, decoding strategies, and fetch priority.
 */

// -- Object-fit values --------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.image-constants","name":"IMAGE_FIT_VALUES","stability":"stable","signature":"readonly [\"contain\", \"cover\", \"fill\", \"none\", \"scale-down\"]"} */
export const IMAGE_FIT_VALUES = [
  'contain',
  'cover',
  'fill',
  'none',
  'scale-down',
] as const;
/** @codexApi {"parent":"pithy.ui-kit.image-constants","name":"ImageFit","stability":"stable","signature":"type ImageFit = \"contain\" | \"cover\" | \"fill\" | \"none\" | \"scale-down\""} */
export type ImageFit = (typeof IMAGE_FIT_VALUES)[number];

// -- Loading strategies -------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.image-constants","name":"IMAGE_LOADING_VALUES","stability":"stable","signature":"readonly [\"lazy\", \"eager\"]"} */
export const IMAGE_LOADING_VALUES = ['lazy', 'eager'] as const;
/** @codexApi {"parent":"pithy.ui-kit.image-constants","name":"ImageLoading","stability":"stable","signature":"type ImageLoading = \"lazy\" | \"eager\""} */
export type ImageLoading = (typeof IMAGE_LOADING_VALUES)[number];

// -- Decoding strategies ------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.image-constants","name":"IMAGE_DECODING_VALUES","stability":"stable","signature":"readonly [\"async\", \"sync\", \"auto\"]"} */
export const IMAGE_DECODING_VALUES = ['async', 'sync', 'auto'] as const;
/** @codexApi {"parent":"pithy.ui-kit.image-constants","name":"ImageDecoding","stability":"stable","signature":"type ImageDecoding = \"async\" | \"sync\" | \"auto\""} */
export type ImageDecoding = (typeof IMAGE_DECODING_VALUES)[number];

// -- Fetch priority -----------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.image-constants","name":"IMAGE_FETCH_PRIORITY_VALUES","stability":"stable","signature":"readonly [\"high\", \"low\", \"auto\"]"} */
export const IMAGE_FETCH_PRIORITY_VALUES = ['high', 'low', 'auto'] as const;
/** @codexApi {"parent":"pithy.ui-kit.image-constants","name":"ImageFetchPriority","stability":"stable","signature":"type ImageFetchPriority = \"high\" | \"low\" | \"auto\""} */
export type ImageFetchPriority = (typeof IMAGE_FETCH_PRIORITY_VALUES)[number];

// -- Sizing -------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.image-constants","name":"IMAGE_SIZING_VALUES","stability":"stable","signature":"readonly [\"auto\", \"fill\"]"} */
export const IMAGE_SIZING_VALUES = ['auto', 'fill'] as const;
/** @codexApi {"parent":"pithy.ui-kit.image-constants","name":"ImageSizing","stability":"stable","signature":"type ImageSizing = \"auto\" | \"fill\""} */
export type ImageSizing = (typeof IMAGE_SIZING_VALUES)[number];

// -- Common aspect ratios -----------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.image-constants","name":"ASPECT_RATIO_PRESETS","stability":"stable","signature":"Record<string, string>"} */
export const ASPECT_RATIO_PRESETS: Record<string, string> = {
  '1/1': '1 / 1',
  '4/3': '4 / 3',
  '3/2': '3 / 2',
  '16/9': '16 / 9',
  '21/9': '21 / 9',
  '3/4': '3 / 4',
  '2/3': '2 / 3',
  '9/16': '9 / 16',
};
