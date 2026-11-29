/** @codex
{
  "id": "pithy.design-system.colors.math.categorical-hues",
  "title": "Categorical Slot Hue Geometry",
  "category": "runtime",
  "risk": "medium"
}
*/

/**
 * The hue geometry of the categorical palette: the fixed rotations that define
 * the six slots, the anchor a grey seed falls back to, and the threshold that
 * decides whether a seed has a hue at all.
 *
 * Split out of `categorical-derive.ts`, which remains the public entry point and
 * carries the design narrative — why the palette is derived per theme rather
 * than hand-tuned, and why there is no `mode` parameter. Read that module
 * docblock first; this file is the half of it that does NOT move with the
 * surfaces.
 *
 * That is the seam: hue is fixed by the brand seed alone, so nothing here reads
 * a surface or runs a search. Lightness and chroma are solved per theme, against
 * that theme's surfaces, in `categorical-solve.ts`.
 *
 * WHAT IS FIXED, AND WHY THE ORDER IS
 * -----------------------------------
 * The hue offsets in {@link CATEGORICAL_HUE_OFFSETS} are fixed, and so therefore
 * is the slot ordering blue -> amber -> teal -> red -> magenta -> green. This
 * argument used to live in `categorical-derive.ts`, whose code no longer decides
 * any of it; it belongs with the constant it is about.
 *
 * The ordering is **inherited** from the review of PR #313, where the six
 * families were compared on their minimum *adjacent* separation under protan,
 * deutan and tritan simulation at once. It is not re-derived here, and no
 * enumeration script is checked in. What is recorded is the counter-example that
 * decided it: an earlier draft pinned red last, which put blue next to green as
 * the first adjacency — the pair a two-series chart uses — at ΔE 5.1 under
 * tritan, below the floor. Separation is the property the palette exists to
 * provide, so it won: red sits at slot 4, and a two-series chart gets blue and
 * amber.
 *
 * Re-searching the permutation per theme would be both expensive and pointless:
 * the offsets are what make the ordering hold, and they rotate rigidly. What
 * moves per theme is the *rotation* (`brandHue + offset`) and the (L, C) solved
 * per slot against that theme's surfaces.
 */

import type { OKLCHColor } from '../types';
import { normalizeHue } from './conversion';

/**
 * The hue each slot sits at, as a rotation from the brand hue, in degrees.
 *
 * Read off the hand-tuned palette these replaced, with blue as the anchor:
 * blue 254, amber 52, teal 178, red 26, magenta 318, green 142 became
 * 0, +158, +284, +132, +64, +248. Rotating them rigidly is what preserves the
 * measured ordering — see "WHAT IS FIXED, AND WHY THE ORDER IS" in this
 * module's docblock above. (It pointed at `categorical-derive.ts`'s docblock
 * until that argument was moved here to sit with the constant it explains.)
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-hues","name":"CATEGORICAL_HUE_OFFSETS","stability":"stable","signature":"readonly [0, 158, 284, 132, 64, 248]"} */
export const CATEGORICAL_HUE_OFFSETS = [0, 158, 284, 132, 64, 248] as const;

/**
 * The hue slot 1 falls back to when the brand seed has no meaningful hue.
 *
 * 254 is the blue the hand-tuned palette anchored on, so a grey-seeded theme
 * reproduces exactly the hue families the palette shipped with for two years
 * rather than an arbitrary rotation off a hue that is numerically present but
 * perceptually absent.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-hues","name":"CATEGORICAL_ANCHOR_HUE","stability":"stable","signature":"254"} */
export const CATEGORICAL_ANCHOR_HUE = 254;

/**
 * Below this chroma a brand seed is treated as achromatic and its hue ignored.
 *
 * A grey has a hue in the type system and none in the eye: `#808080` round-trips
 * through OKLCH to some hue determined entirely by 8-bit rounding, and rotating
 * six families off it would make the whole chart palette depend on quantisation
 * noise. 0.02 is the same order as the design system's own tinted neutrals
 * (`surface-variant` ships at c 0.02), which is exactly the boundary intended:
 * anything a designer would call "grey with a hint of blue" is below it.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-hues","name":"ACHROMATIC_CHROMA_THRESHOLD","stability":"stable","signature":"0.02"} */
export const ACHROMATIC_CHROMA_THRESHOLD = 0.02;

/**
 * What the search needs to know about a theme.
 *
 * `surfaces` is every surface a mark can legitimately land on — for this design
 * system, `CHART_SURFACE_NAMES`: `bg`, `surface`, `surface-variant`,
 * `surface-dim` and `surface-bright`, i.e. `COLOR_TOKENS.surfaces` minus the
 * `overlay` scrim.
 *
 * ALL of them. The list has been narrowed by hand twice and both narrowings
 * shipped a failing cell: leaving out `surface-variant` put light teal at
 * 2.98:1, and leaving out `surface-dim` put light `categorical-3` at 2.85:1.
 * `surface-variant` is what a card is painted with so it is the likeliest
 * placement, but `surface-dim` is the darkest light-mode ground and so the
 * tightest. Pass `defaultChartSurfaceList(mode)` unless you are supplying
 * surfaces this design system did not generate.
 *
 * A surface with a non-finite channel is dropped and warned about; a list with
 * no usable surface left in it is reported as `meetsContrastFloor: false`
 * rather than as a vacuous pass. See `deriveCategoricalPalette`.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-hues","name":"CategoricalDerivationInput","stability":"stable","signature":"{ brandHue: number; brandChroma: number; surfaces: readonly OKLCHColor[] }"} */
export interface CategoricalDerivationInput {
  /** Hue of the theme's brand seed, in degrees. Ignored when achromatic. */
  readonly brandHue: number;
  /** Chroma of the theme's brand reference tone — the achromatic test. */
  readonly brandChroma: number;
  /** Every surface a chart mark can be drawn on, in this mode. */
  readonly surfaces: readonly OKLCHColor[];
}

/**
 * The hue for each slot, given a brand seed.
 *
 * The brand hue is rounded to whole degrees before rotating. Hue is emitted at
 * whole-degree precision anyway (see the module docblock on quantisation), so
 * rounding here rather than at the end keeps the offsets exact and stops a seed
 * whose hue differs in the sixth decimal from producing a different palette.
 *
 * @param input - The brand seed's hue and the chroma that decides whether it
 *   means anything.
 * @returns Six integer hues in `[0, 360)`, in slot order.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.categorical-hues","name":"categoricalHues","stability":"stable","signature":"(input: Pick<CategoricalDerivationInput, 'brandHue' | 'brandChroma'>) => number[]"} */
export function categoricalHues(
  input: Pick<CategoricalDerivationInput, 'brandHue' | 'brandChroma'>
): number[] {
  const achromatic =
    !Number.isFinite(input.brandHue) ||
    !Number.isFinite(input.brandChroma) ||
    input.brandChroma < ACHROMATIC_CHROMA_THRESHOLD;

  const anchor = achromatic
    ? CATEGORICAL_ANCHOR_HUE
    : Math.round(normalizeHue(input.brandHue));

  return CATEGORICAL_HUE_OFFSETS.map(offset => normalizeHue(anchor + offset));
}
