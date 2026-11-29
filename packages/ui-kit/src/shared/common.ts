/** @codex { "id": "pithy.ui-kit.shared-common", "title": "Shared Utility Class Maps", "category": "types" } */

/**
 * Shared utility class maps for layout and control components.
 *
 * Full class strings are written out explicitly so the design-system JIT
 * scanner detects them on startup — dynamic template literals like
 * `u-gap-${gap}` produce incomplete fragments the scanner can't match.
 *
 * Derived from the design-system spacing tokens and layout SCSS values.
 */

import type { ControlSize, SpacingSize } from '@pithyjs/design-system';

// -- Gap classes (mirrors SPACING_SIZES from @pithyjs/design-system) -----------

export const GAP_CLASS: Record<SpacingSize, string> = {
  '0': 'u-gap-0',
  xs: 'u-gap-xs',
  sm: 'u-gap-sm',
  md: 'u-gap-md',
  lg: 'u-gap-lg',
  xl: 'u-gap-xl',
};

// -- Row-gap classes --------------------------------------------------------

export const ROW_GAP_CLASS: Record<SpacingSize, string> = {
  '0': 'u-row-gap-0',
  xs: 'u-row-gap-xs',
  sm: 'u-row-gap-sm',
  md: 'u-row-gap-md',
  lg: 'u-row-gap-lg',
  xl: 'u-row-gap-xl',
};

// -- Col-gap classes --------------------------------------------------------

export const COL_GAP_CLASS: Record<SpacingSize, string> = {
  '0': 'u-col-gap-0',
  xs: 'u-col-gap-xs',
  sm: 'u-col-gap-sm',
  md: 'u-col-gap-md',
  lg: 'u-col-gap-lg',
  xl: 'u-col-gap-xl',
};

// -- Align-items classes (mirrors $_align-items-values in layout SCSS) --------

const ALIGN_ITEMS = ['start', 'center', 'end', 'stretch', 'baseline'] as const;
export type AlignItems = (typeof ALIGN_ITEMS)[number];

export const ALIGN_CLASS: Record<AlignItems, string> = {
  start: 'u-items-start',
  center: 'u-items-center',
  end: 'u-items-end',
  stretch: 'u-items-stretch',
  baseline: 'u-items-baseline',
};

// -- Justify-content classes ------------------------------------------------

const JUSTIFY_ITEMS = [
  'start',
  'end',
  'center',
  'between',
  'around',
  'evenly',
] as const;
export type JustifyContent = (typeof JUSTIFY_ITEMS)[number];

export const JUSTIFY_CLASS: Record<JustifyContent, string> = {
  start: 'u-justify-start',
  end: 'u-justify-end',
  center: 'u-justify-center',
  between: 'u-justify-between',
  around: 'u-justify-around',
  evenly: 'u-justify-evenly',
};

// -- Vertical padding classes (PageSection) --------------------------------------

export const PY_CLASS: Record<SpacingSize, string> = {
  '0': 'u-py-0',
  xs: 'u-py-xs',
  sm: 'u-py-sm',
  md: 'u-py-md',
  lg: 'u-py-lg',
  xl: 'u-py-xl',
};

// -- PageSection semantic tags ---------------------------------------------------

export const SECTION_TAGS = [
  'section',
  'article',
  'aside',
  'header',
  'footer',
  'main',
] as const;
export type SectionTag = (typeof SECTION_TAGS)[number];

// -- Control-size classes (Button, Input, Select, etc.) -----------------------

/** @codexApi {"parent":"pithy.ui-kit.shared-common","name":"CONTROL_CLASS","stability":"stable","signature":"Record<ControlSize, string>"} */
export const CONTROL_CLASS: Record<ControlSize, string> = {
  sm: 'u-control-sm',
  md: 'u-control-md',
  lg: 'u-control-lg',
};

// -- SVG ----------------------------------------------------------------------

/**
 * The SVG namespace URI.
 *
 * Every SVG element must be created with `document.createElementNS(SVG_NS, …)`;
 * `createElement('circle')` produces an unknown HTML element that renders
 * nothing and reports no error. Lives here, once, so `<Icon>` and the chart
 * primitives cannot drift on a string neither of them can typo-check.
 */
/** @codexApi {"parent":"pithy.ui-kit.shared-common","name":"SVG_NS","stability":"stable","signature":"\"http://www.w3.org/2000/svg\""} */
export const SVG_NS = 'http://www.w3.org/2000/svg';

// -- CSS length validation ----------------------------------------------------

/** Matches a numeric CSS length value (e.g. "250px", "15rem", "50%"). */
export const CSS_LENGTH_PATTERN =
  /^\d+(\.\d+)?(px|rem|em|%|ch|vw|vh|vmin|vmax|svw|svh|dvw|dvh|cqi|cqb)$/;

// Per-prefix counters so components don't collide and each namespace can be
// reset independently between SSR requests.
const uidCounters = new Map<string, number>();

/** @codexApi {"parent":"pithy.ui-kit.shared-common","name":"nextUid","stability":"internal","signature":"(prefix: string) => string"} */
export function nextUid(prefix: string): string {
  const n = (uidCounters.get(prefix) ?? 0) + 1;
  uidCounters.set(prefix, n);
  return `${prefix}-${n}`;
}
