/** @codex
{
  "id": "pithy.design-system.colors.math.cvd",
  "title": "Colour-Vision-Deficiency Simulation and Perceptual Distance",
  "category": "runtime",
  "risk": "medium"
}
*/

/**
 * Colour-vision-deficiency simulation and perceptual distance.
 *
 * WHY THIS IS IN `src/`, NOT IN THE TEST TREE
 * -------------------------------------------
 * This started life as `tests/helpers/cvd.ts`, where it existed to *gate* a
 * hand-tuned constant palette: the twelve values were chosen offline and CI
 * merely proved they had not rotted. Once the categorical palette became a
 * derivation (`math/categorical-derive.ts`), separation stopped being something
 * to check after the fact and became the objective the search maximises — so the
 * simulation has to run in the product, at theme-generation time, for whatever
 * brand hue a consumer supplies.
 *
 * `tests/helpers/cvd.ts` is now a thin re-export of this module. There is
 * exactly one set of matrices and one distance function in the package; forking
 * them would let the search optimise against one model while CI gated another,
 * which is the failure mode most likely to produce a green build and an
 * unreadable chart.
 *
 * MODEL
 * -----
 * Machado, Oliveira & Fernandes (2009), "A Physiologically-based Model for
 * Simulation of Color Vision Deficiency", at severity 1.0, applied in **linear**
 * RGB. Applying the matrices to gamma-encoded sRGB is the classic silent bug —
 * it produces plausible-looking numbers that are wrong by several ΔE — so the
 * transfer function is applied explicitly on both sides of the matrix.
 *
 * The thresholds asserted by `tests/categorical-palette.test.ts` are calibrated
 * to this model; substituting Viénot or Brettel would move every number and
 * quietly invalidate the gate, so the matrices are pinned here as literals.
 *
 * DISTANCE
 * --------
 * Euclidean distance in OKLab, scaled ×100 so the numbers read on roughly the
 * same scale as the familiar CIE ΔE.
 *
 * REUSE
 * -----
 * Every colour-space conversion comes from this package's own `math/` modules
 * (`oklchToRgbClipped`, `rgbToOklch`, `oklchToOklab`). Only the sRGB transfer
 * function and the matrix multiply are local, because they are the simulation's
 * own arithmetic and exist nowhere else in the package.
 */

import type { OKLCHColor, RGBColor } from '../types';
import { oklchToRgbClipped } from './gamut';
import { oklchToOklab, rgbToOklch } from './conversion';

/**
 * The colour-vision deficiencies this module can simulate.
 *
 * `'normal'` is the unsimulated control — included in the union so a caller can
 * loop over all four vision models with one code path.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.cvd","name":"VisionModel","stability":"stable","signature":"'normal' | 'protan' | 'deutan' | 'tritan'"} */
export type VisionModel = 'normal' | 'protan' | 'deutan' | 'tritan';

/** The deficiency models, without the `'normal'` control. */
/** @codexApi {"parent":"pithy.design-system.colors.math.cvd","name":"CVD_MODELS","stability":"stable","signature":"readonly ['protan','deutan','tritan']"} */
export const CVD_MODELS = ['protan', 'deutan', 'tritan'] as const;

/**
 * A colour in OKLab — the space perceptual distance is measured in.
 *
 * Local rather than imported because `math/conversion.ts` returns this shape as
 * an anonymous object literal; naming it here gives
 * {@link simulatedOklab} a return type a caller can hold in an array.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.cvd","name":"OklabColor","stability":"stable","signature":"{ l: number; a: number; b: number }"} */
export interface OklabColor {
  l: number;
  a: number;
  b: number;
}

/**
 * Machado–Oliveira–Fernandes (2009) severity-1.0 transforms, in linear RGB.
 *
 * Row-major: `out[i] = Σ_j M[i][j] · lin[j]`.
 */
const CVD_MATRICES: Record<(typeof CVD_MODELS)[number], number[][]> = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

/** sRGB electro-optical transfer function (gamma-encoded → linear). */
function srgbToLinear(channel: number): number {
  return channel <= 0.04045
    ? channel / 12.92
    : Math.pow((channel + 0.055) / 1.055, 2.4);
}

/** Inverse sRGB transfer function (linear → gamma-encoded). */
function linearToSrgb(channel: number): number {
  return channel <= 0.0031308
    ? 12.92 * channel
    : 1.055 * Math.pow(channel, 1 / 2.4) - 0.055;
}

/** Clamp to the unit interval. */
function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/**
 * Render an OKLCH colour as the sRGB a viewer with `model` vision perceives.
 *
 * Pipeline: OKLCH → gamut-mapped sRGB (`oklchToRgbClipped`) → linear RGB →
 * Machado matrix → linear RGB → sRGB. `'normal'` short-circuits to the
 * gamut-mapped sRGB unchanged.
 *
 * Module-private: every caller wants a *distance* or a comparable coordinate,
 * not a simulated swatch, and exporting a third representation would only widen
 * the surface a future edit has to keep consistent.
 *
 * @param color - The token colour, in the package's OKLCH form (`l` is 0–100).
 * @param model - Which vision model to render through.
 * @returns 0–255 integer sRGB, matching `oklchToRgbClipped`'s shape.
 */
function simulateVision(color: OKLCHColor, model: VisionModel): RGBColor {
  const rgb = oklchToRgbClipped(color);
  if (model === 'normal') return rgb;

  const linear = [
    srgbToLinear(rgb.r / 255),
    srgbToLinear(rgb.g / 255),
    srgbToLinear(rgb.b / 255),
  ];

  const matrix = CVD_MATRICES[model];
  const simulated = matrix.map(row =>
    clamp01(row[0] * linear[0] + row[1] * linear[1] + row[2] * linear[2])
  );

  return {
    r: Math.round(linearToSrgb(simulated[0]) * 255),
    g: Math.round(linearToSrgb(simulated[1]) * 255),
    b: Math.round(linearToSrgb(simulated[2]) * 255),
  };
}

/**
 * The OKLab coordinate a colour occupies as seen through `model`.
 *
 * Exported because the palette search evaluates the same candidate against
 * several neighbours across several sweeps. Simulating on every comparison would
 * redo a gamut clip, two transfer functions and two space conversions per pair;
 * projecting each candidate once and then doing arithmetic on the results is the
 * difference between a derivation that fits in the module-load budget and one
 * that does not. {@link perceptualDistance} is built on this, so there is still
 * only one pipeline.
 *
 * @param color - The colour, OKLCH (`l` is 0–100).
 * @param model - Vision model to project through.
 * @returns OKLab coordinates, `l` on 0–1 as `oklchToOklab` returns it.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.cvd","name":"simulatedOklab","stability":"stable","signature":"(color: OKLCHColor, model: VisionModel) => OklabColor"} */
export function simulatedOklab(
  color: OKLCHColor,
  model: VisionModel
): OklabColor {
  return oklchToOklab(rgbToOklch(simulateVision(color, model)));
}

/**
 * Distance between two already-projected OKLab coordinates, ×100.
 *
 * The scaling matches {@link perceptualDistance} so a caller that precomputes
 * coordinates gets numbers on the same scale as one that does not.
 *
 * @param a - First OKLab coordinate.
 * @param b - Second OKLab coordinate.
 * @returns OKLab distance ×100. Always ≥ 0.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.cvd","name":"oklabDistance","stability":"stable","signature":"(a: OklabColor, b: OklabColor) => number"} */
export function oklabDistance(a: OklabColor, b: OklabColor): number {
  return Math.hypot(a.l - b.l, a.a - b.a, a.b - b.b) * 100;
}

/**
 * Perceptual distance between two colours as seen through `model`.
 *
 * Euclidean distance in OKLab, scaled ×100 so the numbers read on the same scale
 * as the familiar CIE ΔE (roughly: 1 is a just-noticeable difference under ideal
 * viewing, and a chart needs far more than that at a glance).
 *
 * @param a - First colour, OKLCH.
 * @param b - Second colour, OKLCH.
 * @param model - Vision model to compare under. Defaults to `'normal'`.
 * @returns OKLab distance ×100. Always ≥ 0.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.cvd","name":"perceptualDistance","stability":"stable","signature":"(a: OKLCHColor, b: OKLCHColor, model?: VisionModel) => number"} */
export function perceptualDistance(
  a: OKLCHColor,
  b: OKLCHColor,
  model: VisionModel = 'normal'
): number {
  return oklabDistance(simulatedOklab(a, model), simulatedOklab(b, model));
}

/**
 * The smallest distance across every CVD model the palette is gated on.
 *
 * Deliberately excludes `'normal'`: normal vision has its own, higher floor, and
 * folding it into one minimum would let a strong normal-vision separation mask a
 * CVD collapse.
 *
 * @param a - First colour, OKLCH.
 * @param b - Second colour, OKLCH.
 * @returns `min(protan ΔE, deutan ΔE, tritan ΔE)`.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.cvd","name":"worstCvdDistance","stability":"stable","signature":"(a: OKLCHColor, b: OKLCHColor) => number"} */
export function worstCvdDistance(a: OKLCHColor, b: OKLCHColor): number {
  return Math.min(...CVD_MODELS.map(model => perceptualDistance(a, b, model)));
}
