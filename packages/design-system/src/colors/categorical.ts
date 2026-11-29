/** @codex
{
  "id": "pithy.design-system.colors.categorical",
  "title": "Categorical Data-Visualisation Palette",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * The categorical (identity-encoding) colour scale.
 *
 * ## Why this is not the semantic palette
 *
 * The design system ships seven colours that could be pointed at a chart —
 * `primary`, `secondary`, `tertiary`, `success`, `info`, `warning`, `danger` —
 * and every one of them **means** something. Painting "series 3" with
 * `--color-danger` tells the reader that series 3 is bad. It is not bad; it is
 * third. Categorical colour encodes *identity only*, so it needs its own scale
 * whose slots carry no meaning beyond "not the other ones".
 *
 * ## Derived per theme, not a fixed constant
 *
 * The six hue families rotate with the theme's brand hue, and each slot's
 * lightness and chroma are solved against that theme's **actual** surfaces —
 * see `math/categorical-derive.ts`. Every guarantee the palette makes (contrast
 * against every opaque page surface — `CHART_SURFACE_NAMES`, which is
 * `COLOR_TOKENS.surfaces` minus the `overlay` scrim — perceptual separation
 * under protanopia, deuteranopia and tritanopia between ADJACENT slots, stable
 * slot ordering) is therefore re-established for each generated theme rather
 * than inherited from one hand-tuned set.
 *
 * The previous design pinned twelve constants and merged them into every theme
 * verbatim. Contrast, though, is a property of a *pair*: a mark and the surface
 * it sits on. A seeded theme derives its own surfaces, so the fixed marks were
 * being measured against backgrounds they were never tuned for, and the tightest
 * cell across the seeds in CI sat at ~3.08:1 against a 3.0 floor. Deriving is
 * what turns that from luck into a solved constraint.
 *
 * ## Fixed order, sequential assignment
 *
 * Series *n* gets slot *n*, always: same chart on a second render, same chart on
 * another page, same chart in the other theme. A legend a reader learned once
 * stays true. The order is
 * **blue → amber → teal → red → magenta → green**.
 *
 * Blue is pinned to slot 1 — the conventional single-series default. The
 * remaining five are not aesthetic choices: the ordering is inherited from the
 * review of PR #313, which compared the families on their *minimum adjacent*
 * separation under every simulated vision model at once. It is not re-derived
 * here and there is no enumeration script in the repo; what is recorded is the
 * counter-example that settled it.
 *
 * An earlier draft pinned red to slot 6 on the reasoning that the most
 * semantically loaded hue should surface last. That ordering put blue next to
 * green as the *first* adjacency — the pair a two-series chart uses — and it
 * measured ΔE 5.1 under tritan simulation, below the floor. Separation is the
 * property the palette exists to provide, so it won: red sits at slot 4, and a
 * two-series chart gets blue and amber.
 *
 * ## Beyond six categories
 *
 * {@link categoricalSlotForIndex} returns `null` past the last slot — it does
 * **not** cycle. Fold the tail of a long-tailed dataset into an explicit "Other"
 * bucket instead. A modulo would hand series 7 the same colour as series 1,
 * which is not a graceful fallback: it is a wrong answer rendered as a legend
 * entry, and it fails silently.
 *
 * ## Verified separation, honestly scoped
 *
 * Protanopia, deuteranopia **and** tritanopia are verified by simulation at
 * severity 1.0 (Machado–Oliveira–Fernandes 2009) over every **adjacent** slot
 * pair, in both modes, in CI. Across the seeds gated there the worst adjacent
 * cell is ΔE 12.0 against a floor of 8 — a hard constraint, but one the search
 * *checks after* rather than filters before, since separation is a property of a
 * pair and there is nothing to admit or reject about a single candidate.
 *
 * The gated seeds are comfortable and are not the infimum. Sweeping 1440 grid
 * points finds arrangements at ΔE **7.736**, below the floor: a derivation that
 * cannot clear it still returns a palette rather than throwing, and reports what
 * it achieved (`deriveCategoricalSlotsChecked`). `tests/categorical-sweep.test.ts`
 * is the checked-in, gated measurement.
 *
 * *Non*-adjacent pairs are **not** gated, and that is the caveat that matters.
 * On the default theme the worst is ΔE **0.98** in light and **2.75** in dark;
 * across 720 seeded theme-modes it reaches **0.14**, with 89 below ΔE 1.0 —
 * indistinguishable. It is not a CVD-only gap either: non-adjacent
 * normal-vision separation reaches 4.26 against an adjacent normal floor of 15.
 *
 * Adjacency is what a stacked bar or a donut juxtaposes, which is why it is what
 * the floor protects — but in a scatter or a small-multiples grid any two marks
 * can touch. Encode identity on a second channel from **three** series up (three
 * series draw slots 1, 2 and 3, and 1↔3 is already non-adjacent), and key the
 * decision off `worstNonAdjacentCvd` for your theme rather than off a series
 * count. See `colors/README.md` for the measured tables and the caveat in full.
 *
 * @example
 * ```typescript
 * import { categoricalCssVarForIndex } from '@pithyjs/design-system/colors';
 *
 * series.forEach((s, i) => {
 *   const cssVar = categoricalCssVarForIndex(i);
 *   // null past slot 6 — fold the tail into an "Other" bucket.
 *   s.fill = cssVar ? `var(${cssVar})` : 'var(--color-text-muted)';
 * });
 * ```
 */

import type { OKLCHColor, ThemeMode } from './types';
import { DEFAULT_BRAND, defaultChartSurfaceList } from './default-basis';
import {
  deriveCategoricalColors,
  deriveCategoricalPalette,
  type CategoricalDerivation,
  type CategoricalDerivationInput,
} from './math/categorical-derive';

/**
 * How many categorical slots exist.
 *
 * Six is 5 + 1: the largest *arbitrary* category count measured across the known
 * consuming dashboard is five (knowledge sources), plus one slot of headroom.
 * Not eight or twelve, because perceptual distinctness degrades as slot count
 * rises — each added slot introduces another adjacency that has to clear the CVD
 * floor, and the achievable minimum falls with it.
 *
 * Extending later is non-breaking: assignment is sequential and the order is
 * fixed, so appending a slot 7 perturbs only the new (6,7) adjacency and leaves
 * slots 1–6 at their validated values.
 */
/** @codexApi {"parent":"pithy.design-system.colors.categorical","name":"CATEGORICAL_SLOT_COUNT","stability":"stable","signature":"6"} */
export const CATEGORICAL_SLOT_COUNT = 6;

/**
 * The slot names, in assignment order. Series *n* uses index *n − 1*.
 *
 * These double as design-system token names: slot `categorical-1` is the token
 * `--color-categorical-1`.
 */
/** @codexApi {"parent":"pithy.design-system.colors.categorical","name":"CATEGORICAL_SLOT_NAMES","stability":"stable","signature":"readonly ['categorical-1','categorical-2','categorical-3','categorical-4','categorical-5','categorical-6']"} */
export const CATEGORICAL_SLOT_NAMES = [
  'categorical-1',
  'categorical-2',
  'categorical-3',
  'categorical-4',
  'categorical-5',
  'categorical-6',
] as const;

/**
 * One categorical slot name — `'categorical-1'` … `'categorical-6'`.
 *
 * A subtype of `ColorToken`, narrow enough to type a chart's series-colour prop
 * without admitting `'danger'`.
 */
/** @codexApi {"parent":"pithy.design-system.colors.categorical","name":"CategoricalSlotName","stability":"stable","signature":"(typeof CATEGORICAL_SLOT_NAMES)[number]"} */
export type CategoricalSlotName = (typeof CATEGORICAL_SLOT_NAMES)[number];

/**
 * One categorical CSS custom-property name.
 *
 * Narrower than `string`, so a caller that interpolates it into
 * `` `var(${…})` `` cannot be handed `'--color-danger'` — or a typo — by a
 * function that merely promised "a string".
 */
/** @codexApi {"parent":"pithy.design-system.colors.categorical","name":"CategoricalCssVar","stability":"stable","signature":"`--color-${CategoricalSlotName}`"} */
export type CategoricalCssVar = `--color-${CategoricalSlotName}`;

/**
 * The CSS custom-property name for each slot, in slot order.
 *
 * Exported so consumers never string-build `--color-categorical-${n}` and so a
 * rename would break compilation rather than rendering.
 *
 * Written out as six literals rather than mapped from
 * {@link CATEGORICAL_SLOT_NAMES}: a `.map()` produces `string[]`, and recovering
 * the literal tuple type from it needs an `as` assertion — which is an unchecked
 * claim, exactly the kind this constant exists to eliminate. The two lists are
 * held in step by a test that compares them index for index.
 */
/** @codexApi {"parent":"pithy.design-system.colors.categorical","name":"CATEGORICAL_CSS_VARS","stability":"stable","signature":"readonly ['--color-categorical-1','--color-categorical-2','--color-categorical-3','--color-categorical-4','--color-categorical-5','--color-categorical-6']"} */
export const CATEGORICAL_CSS_VARS = [
  '--color-categorical-1',
  '--color-categorical-2',
  '--color-categorical-3',
  '--color-categorical-4',
  '--color-categorical-5',
  '--color-categorical-6',
] as const;

/**
 * Freeze a mode's six slots, and each colour inside them.
 *
 * `Readonly<Record<…, OKLCHColor>>` is a compile-time claim about the *record*;
 * it says nothing about `l`, `c` and `h`, and it evaporates entirely at runtime.
 * {@link DEFAULT_CATEGORICAL_PALETTE} is the canonical answer for the default theme's
 * surfaces, so an unfrozen palette means one caller writing
 * `DEFAULT_CATEGORICAL_PALETTE.light['categorical-1'].l = 70` silently re-tints every
 * chart that reads the constant — including ones rendered before the write.
 * `Object.freeze` makes that a `TypeError` instead, because ES modules are
 * strict-mode code. Themes never alias it: `deriveCategoricalSlots` allocates.
 */
function freezeSlots<T extends Record<CategoricalSlotName, OKLCHColor>>(
  slots: T
): Readonly<Record<CategoricalSlotName, Readonly<OKLCHColor>>> {
  for (const slot of CATEGORICAL_SLOT_NAMES) Object.freeze(slots[slot]);
  return Object.freeze(slots);
}

/** Zip six positional colours onto the six slot names, in order. */
function bySlot(
  colors: readonly OKLCHColor[]
): Record<CategoricalSlotName, OKLCHColor> {
  const out = {} as Record<CategoricalSlotName, OKLCHColor>;
  CATEGORICAL_SLOT_NAMES.forEach((slot, i) => {
    out[slot] = colors[i];
  });
  return out;
}

/**
 * Solve the six slots for one theme mode, keyed by slot name.
 *
 * A thin adapter over {@link deriveCategoricalColors}, which returns a plain
 * array. The array form is what `math/categorical-derive.ts` exports because the
 * search knows about slot *positions* and nothing about slot *names*, and giving
 * it the names would put an import back from `math/` into this module — a cycle
 * whose initialisation order would decide whether {@link DEFAULT_CATEGORICAL_PALETTE}
 * below is populated at module load. Zipping here keeps the names owned by the
 * module that declares them.
 *
 * This is the ergonomic form and it reports nothing: a palette that could not
 * meet the WCAG 1.4.11 floor against the caller's surfaces comes back looking
 * exactly like one that could. For surfaces this design system did not generate
 * — a mid-grey page above all — use {@link deriveCategoricalSlotsChecked}, which
 * returns the same slots plus the measurements that say whether they are in
 * spec. Both warn on the console when a derivation lands out of spec.
 *
 * @param input - The theme's brand hue and chroma, and every surface a mark can
 *   land on in this mode.
 * @returns Six **fresh, mutable** `{ l, c, h }` objects, keyed by slot name.
 *
 * @example
 * ```typescript
 * const slots = deriveCategoricalSlots({
 *   brandHue: 250,
 *   brandChroma: 0.16,
 *   surfaces: [tokens.bg, tokens.surface, tokens['surface-variant']],
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.colors.categorical","name":"deriveCategoricalSlots","stability":"stable","signature":"(input: CategoricalDerivationInput) => Record<CategoricalSlotName, OKLCHColor>"} */
export function deriveCategoricalSlots(
  input: CategoricalDerivationInput
): Record<CategoricalSlotName, OKLCHColor> {
  return bySlot(deriveCategoricalColors(input));
}

/**
 * What {@link deriveCategoricalSlotsChecked} returns: the slots, and whether
 * they are in spec.
 */
/** @codexApi {"parent":"pithy.design-system.colors.categorical","name":"CategoricalSlotDerivation","stability":"stable","signature":"Omit<CategoricalDerivation, 'colors'> & { slots: Record<CategoricalSlotName, OKLCHColor> }"} */
export interface CategoricalSlotDerivation
  extends Omit<CategoricalDerivation, 'colors'> {
  /** Six **fresh, mutable** `{ l, c, h }` objects, keyed by slot name. */
  readonly slots: Record<CategoricalSlotName, OKLCHColor>;
}

/**
 * {@link deriveCategoricalSlots}, plus the measurements the search already made.
 *
 * The floors are re-established per theme, so "does this palette meet WCAG
 * 1.4.11" is a question about *these* surfaces and has no answer a constant
 * could carry. On a mid-lightness page there is no answer at all — nothing in
 * the L40–80 band can reach 3:1 against an L≈55 ground in either direction — and
 * the search returns its least-bad arrangement rather than throwing. That is the
 * right call for rendering and the wrong one for silence, so this is the form
 * that lets a caller branch: `meetsContrastFloor` is `false`, `worstContrast` is
 * the real number, and the console already carries a warning.
 *
 * `deriveCategoricalSlots` keeps its shape for the overwhelmingly common case —
 * a theme built from this system's own surfaces, where the answer is always yes.
 *
 * @param input - The theme's brand hue and chroma, and every surface a mark can
 *   land on in this mode.
 * @returns The slots and their measurements.
 *
 * @example
 * ```typescript
 * const { slots, meetsContrastFloor, worstContrast } =
 *   deriveCategoricalSlotsChecked({ brandHue, brandChroma, surfaces });
 *
 * if (!meetsContrastFloor) {
 *   // worstContrast is what the tightest mark/surface pair actually measures.
 * }
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.colors.categorical","name":"deriveCategoricalSlotsChecked","stability":"stable","signature":"(input: CategoricalDerivationInput) => CategoricalSlotDerivation"} */
export function deriveCategoricalSlotsChecked(
  input: CategoricalDerivationInput
): CategoricalSlotDerivation {
  const { colors, ...measured } = deriveCategoricalPalette(input);
  return { slots: bySlot(colors), ...measured };
}

/**
 * The **default theme's** palette: the OKLCH value of every slot, per mode.
 *
 * Not "the" palette — there is no such thing once the values rotate with the
 * seed. This is the answer the derivation gives for the default theme's surfaces
 * and brand seed, kept as a named export because it is what `DEFAULT_THEME`, the
 * shipped SCSS and every consumer that has not supplied a seed actually render.
 * `default-basis.ts` holds the inputs so this and `DEFAULT_THEME` cannot
 * disagree about them.
 *
 * **`DEFAULT_` is in the name for a reason.** This export was called
 * `CATEGORICAL_PALETTE`, and it is re-exported from two barrels —
 * `colors/index.ts` and the Node-safe `./palette` subpath — so the shortest
 * thing a consumer could reach for was a bare `CATEGORICAL_PALETTE` that reads
 * like *the* palette and is wrong for every seeded theme. On a seeded theme its
 * six values are not the six the page renders, and nothing about the call site
 * says so; the docblock saying so is not where the reader is looking.
 *
 * For a seeded theme read the slots off the theme (`theme[mode]['categorical-1']`)
 * or call {@link deriveCategoricalSlots} / {@link deriveCategoricalSlotsChecked}
 * with that theme's surfaces. The rename is what makes choosing wrong a visible
 * decision rather than the default one.
 *
 * `l` is 0–100, matching the rest of this package.
 *
 * Deep-frozen: the record *and* each `{ l, c, h }` inside it. See
 * {@link freezeSlots}. Freezing a derived value is not redundant — every theme
 * gets its own copies from `deriveCategoricalSlots`, and a frozen canonical
 * makes a missed copy a `TypeError` instead of cross-theme corruption.
 *
 * All twelve are inside the sRGB gamut, which the search enforces rather than
 * hopes for. That is load-bearing rather than tidy: `oklchToRgb` clamps per
 * channel while `oklchToRgbClipped` reduces chroma, and the two agree only in
 * gamut. Out of gamut they disagree by a unit or two, and because the runtime
 * writer uses one and the static SCSS literals are generated from the other, a
 * single out-of-gamut slot makes the same token render differently in the JS and
 * zero-JS paths.
 */
/** @codexApi {"parent":"pithy.design-system.colors.categorical","name":"DEFAULT_CATEGORICAL_PALETTE","stability":"stable","signature":"Readonly<Record<ThemeMode, Readonly<Record<CategoricalSlotName, Readonly<OKLCHColor>>>>>"} */
export const DEFAULT_CATEGORICAL_PALETTE: Readonly<
  Record<ThemeMode, Readonly<Record<CategoricalSlotName, Readonly<OKLCHColor>>>>
> = Object.freeze({
  light: freezeSlots(
    deriveCategoricalSlots({
      brandHue: DEFAULT_BRAND.light.h,
      brandChroma: DEFAULT_BRAND.light.c,
      surfaces: defaultChartSurfaceList('light'),
    })
  ),
  dark: freezeSlots(
    deriveCategoricalSlots({
      brandHue: DEFAULT_BRAND.dark.h,
      brandChroma: DEFAULT_BRAND.dark.c,
      surfaces: defaultChartSurfaceList('dark'),
    })
  ),
});

/**
 * The slot a zero-based series index maps to.
 *
 * @param index - Zero-based series index. Series 1 is `0`.
 * @returns The slot name, or `null` when `index` is not an integer in
 *   `[0, CATEGORICAL_SLOT_COUNT)`.
 *
 * @remarks
 * Returning `null` past the end is the documented policy, chosen over the two
 * alternatives on purpose. Cycling (`index % 6`) makes series 7 indistinguishable
 * from series 1 and fails silently, in the rendered output, where nobody is
 * looking. Throwing turns a seventh category — a data condition, not a
 * programming error — into a crashed chart. `null` is the only option that makes
 * the caller state what should happen, which is to fold the tail into an
 * explicit "Other" bucket.
 *
 * @example
 * ```typescript
 * categoricalSlotForIndex(0); // 'categorical-1'
 * categoricalSlotForIndex(5); // 'categorical-6'
 * categoricalSlotForIndex(6); // null — NOT 'categorical-1'
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.colors.categorical","name":"categoricalSlotForIndex","stability":"stable","signature":"(index: number) => CategoricalSlotName | null"} */
export function categoricalSlotForIndex(
  index: number
): CategoricalSlotName | null {
  if (!Number.isInteger(index)) return null;
  if (index < 0 || index >= CATEGORICAL_SLOT_COUNT) return null;
  return CATEGORICAL_SLOT_NAMES[index];
}

/**
 * The CSS custom-property name a zero-based series index maps to.
 *
 * The same policy as {@link categoricalSlotForIndex} — `null` past the last
 * slot, never a cycled repeat.
 *
 * Reads {@link CATEGORICAL_CSS_VARS} rather than building `--color-${slot}`.
 * That constant exists precisely so the `--color-` prefix is written once; a
 * template literal here would be a second, silent copy of it, and the two would
 * be free to drift.
 *
 * @param index - Zero-based series index.
 * @returns e.g. `'--color-categorical-1'`, or `null` when out of range.
 *
 * @example
 * ```typescript
 * const cssVar = categoricalCssVarForIndex(2);
 * element.style.fill = cssVar ? `var(${cssVar})` : 'var(--color-text-muted)';
 * ```
 */
/** @codexApi {"parent":"pithy.design-system.colors.categorical","name":"categoricalCssVarForIndex","stability":"stable","signature":"(index: number) => CategoricalCssVar | null"} */
export function categoricalCssVarForIndex(
  index: number
): CategoricalCssVar | null {
  if (categoricalSlotForIndex(index) === null) return null;
  return CATEGORICAL_CSS_VARS[index];
}

/**
 * The rotation, in degrees from the brand hue, that fixes each slot's family.
 *
 * Re-exported so the ordering rationale is reachable from the module that owns
 * the slot names, and so a consumer reasoning about "why is slot 4 red" does not
 * have to know that `math/` exists.
 */
export {
  CATEGORICAL_HUE_OFFSETS,
  CATEGORICAL_ANCHOR_HUE,
  ACHROMATIC_CHROMA_THRESHOLD,
  type CategoricalDerivationInput,
} from './math/categorical-derive';

/**
 * The union `CategoricalSlotDerivation.separationVerdict` is typed with.
 *
 * Re-exported because that field's docblock tells callers to branch on it, and a
 * caller cannot name the type otherwise.
 */
export type { SeparationVerdict } from './math/categorical-solve';
