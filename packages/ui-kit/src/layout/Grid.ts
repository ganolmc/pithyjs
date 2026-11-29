/** @codex
{
  "id": "pithy.ui-kit.grid",
  "title": "<Grid> Layout Component",
  "category": "feature"
}
*/

import { renderChildren } from '@pithyjs/core';
import {
  GAP_CLASS,
  ROW_GAP_CLASS,
  COL_GAP_CLASS,
  ALIGN_CLASS,
  JUSTIFY_CLASS,
  CSS_LENGTH_PATTERN,
  type AlignItems,
  type JustifyContent,
} from '../shared/common';
import {
  GRID_COLS_CLASS,
  RESPONSIVE_GRID_COLS,
  GRID_ROWS_CLASS,
} from '../shared/grid';
import {
  CONTAINER_BREAKPOINT_NAMES,
  GRID_FLUID_MIN_COLUMN_WIDTH,
  SPACING_CSS_VAR,
  type SpacingSize,
  type ContainerBreakpoint,
} from '@pithyjs/design-system';

// ── Types ───────────────────────────────────────────────────────────────

/** @codexApi {"parent":"pithy.ui-kit.grid","name":"ResponsiveColumns","stability":"stable","signature":"type ResponsiveColumns = { base?: number } & Partial<Record<ContainerBreakpoint, number>>"} */
export type ResponsiveColumns = {
  /** Base columns (mobile-first default, default: 1) */
  base?: number;
} & Partial<Record<ContainerBreakpoint, number>>;

/** @codexApi {"parent":"pithy.ui-kit.grid","name":"GridProps","stability":"stable","signature":"interface GridProps"} */
export interface GridProps {
  /** Column configuration: number, responsive object, or "auto-fit"/"auto-fill" (default: 1) */
  columns?: number | ResponsiveColumns | 'auto-fit' | 'auto-fill';
  /** Number of rows (1-6, optional) */
  rows?: number;
  /** Gap between children — maps to u-gap-* utilities (default: "md") */
  gap?: SpacingSize;
  /** Override gap for rows only — maps to u-row-gap-* */
  rowGap?: SpacingSize;
  /** Override gap for columns only — maps to u-col-gap-* */
  colGap?: SpacingSize;
  /** Cross-axis alignment — maps to u-items-* utilities */
  align?: AlignItems;
  /** Main-axis justification — maps to u-justify-* utilities */
  justify?: JustifyContent;
  /** CSS value for min column width, e.g. "250px", "15rem". Used by auto-fit/fill
   *  and as the collapse threshold for fluid fixed-column grids
   *  (default: auto-fit/fill uses 200px, fluid uses 9.375rem) */
  minColumnWidth?: string;
  /** HTML tag to render (default: "div") */
  as?: keyof HTMLElementTagNameMap;
}

// ── Helpers ─────────────────────────────────────────────────────────────

function clampCols(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(12, Math.round(n)));
}

/** Regex matching GridItem placement utility classes that require explicit grid tracks. */
const PLACEMENT_RE =
  /\bu-(col-start|col-end|col-span|row-start|row-end|row-span)-/;

/**
 * Scans direct children of a fragment/element for GridItem placement classes.
 * When children use explicit placement (span, start, end), the grid must use
 * fixed column tracks — auto-fit would create implicit tracks that break
 * those placements.
 */
function hasPlacementClasses(
  fragment: DocumentFragment | HTMLElement
): boolean {
  const children = fragment.children;
  for (let i = 0; i < children.length; i++) {
    const el = children[i];
    for (let j = 0; j < el.classList.length; j++) {
      if (PLACEMENT_RE.test(el.classList[j])) return true;
    }
  }
  return false;
}

function buildGapClasses(
  gap: SpacingSize,
  rowGap?: SpacingSize,
  colGap?: SpacingSize
): string[] {
  if (rowGap != null && colGap != null) {
    return [ROW_GAP_CLASS[rowGap], COL_GAP_CLASS[colGap]];
  }
  if (rowGap != null) {
    return [ROW_GAP_CLASS[rowGap], COL_GAP_CLASS[gap]];
  }
  if (colGap != null) {
    return [ROW_GAP_CLASS[gap], COL_GAP_CLASS[colGap]];
  }
  return [GAP_CLASS[gap]];
}

/**
 * Builds a fluid CSS grid-template-columns value that targets N columns at
 * wide widths and gracefully collapses to fewer columns at narrow widths,
 * using pure CSS — no breakpoints or container queries required.
 *
 * Uses design system spacing CSS variables for the gap calculation.
 *
 * Formula: repeat(auto-fit, minmax(min(100%, max(FLOOR, calc((100% - (N-1) * GAP_VAR) / N - 0.01px))), 1fr))
 *
 * - `calc(...)` computes the exact per-column width for N columns minus a tiny epsilon.
 * - `max(FLOOR, ...)` sets the collapse threshold — when columns would be smaller than FLOOR, auto-fit reduces count.
 * - `min(100%, ...)` ensures single-column works at very narrow widths.
 */
function buildFluidGridCols(
  cols: number,
  gapCssVar: string,
  minColumnWidth?: string
): string {
  const gapCount = cols - 1;
  const floor = minColumnWidth ?? GRID_FLUID_MIN_COLUMN_WIDTH;
  return `repeat(auto-fit, minmax(min(100%, max(${floor}, calc((100% - ${gapCount} * ${gapCssVar}) / ${cols} - 0.01px))), 1fr))`;
}

// ── Component ───────────────────────────────────────────────────────────

/**
 * Layout atom that arranges children in a CSS grid.
 *
 * Mobile-first: defaults to 1 column. Supports simple column counts (which
 * are fluid-responsive by default), explicit responsive breakpoints via
 * container queries, and intrinsic auto-fit/fill patterns.
 *
 * When `columns` is a number ≥ 2, the grid uses a fluid CSS formula that
 * targets that exact column count at wide widths but gracefully collapses
 * to fewer columns at narrow widths — no breakpoints required.
 *
 * @example
 * ```html
 * <!-- Fluid 3-column grid (collapses gracefully on mobile) -->
 * <Grid columns="3" gap="'lg'">
 *   <div>Cell 1</div>
 *   <div>Cell 2</div>
 *   <div>Cell 3</div>
 * </Grid>
 *
 * <!-- Explicit responsive: 1 col mobile → 2 col tablet → 3 col desktop -->
 * <Grid columns="{ base: 1, sm: 2, lg: 3 }">
 *   <div>A</div>
 *   <div>B</div>
 *   <div>C</div>
 * </Grid>
 *
 * <!-- Auto-fit with minimum 250px columns -->
 * <Grid columns="'auto-fit'" minColumnWidth="'250px'">
 *   <div>Card</div>
 *   <div>Card</div>
 *   <div>Card</div>
 * </Grid>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.grid","name":"Grid","stability":"stable","signature":"(props?: GridProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function Grid({
  columns = 1,
  rows = undefined,
  gap: rawGap = 'md',
  rowGap: rawRowGap = undefined,
  colGap: rawColGap = undefined,
  align: rawAlign = undefined,
  justify: rawJustify = undefined,
  minColumnWidth = undefined,
  as = 'div',
}: GridProps = {}): {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
} {
  // Validate and fall back unconditionally (not just DEV) to prevent undefined class names in production
  const hasOwn = Object.prototype.hasOwnProperty;
  const validGap = hasOwn.call(GAP_CLASS, rawGap);
  const validRowGap =
    rawRowGap == null || hasOwn.call(ROW_GAP_CLASS, rawRowGap);
  const validColGap =
    rawColGap == null || hasOwn.call(COL_GAP_CLASS, rawColGap);
  const validAlign = rawAlign == null || hasOwn.call(ALIGN_CLASS, rawAlign);
  const validJustify =
    rawJustify == null || hasOwn.call(JUSTIFY_CLASS, rawJustify);

  if (import.meta.env?.DEV) {
    if (!validGap) {
      const valid = Object.keys(GAP_CLASS).join(', ');
      console.warn(
        `[<Grid>] Invalid gap value: "${rawGap}". Expected one of: ${valid}. Falling back to "md".`
      );
    }
    if (!validRowGap) {
      const valid = Object.keys(ROW_GAP_CLASS).join(', ');
      console.warn(
        `[<Grid>] Invalid rowGap value: "${rawRowGap}". Expected one of: ${valid}. Ignoring.`
      );
    }
    if (!validColGap) {
      const valid = Object.keys(COL_GAP_CLASS).join(', ');
      console.warn(
        `[<Grid>] Invalid colGap value: "${rawColGap}". Expected one of: ${valid}. Ignoring.`
      );
    }
    if (!validAlign) {
      const valid = Object.keys(ALIGN_CLASS).join(', ');
      console.warn(
        `[<Grid>] Invalid align value: "${rawAlign}". Expected one of: ${valid}. Ignoring.`
      );
    }
    if (!validJustify) {
      const valid = Object.keys(JUSTIFY_CLASS).join(', ');
      console.warn(
        `[<Grid>] Invalid justify value: "${rawJustify}". Expected one of: ${valid}. Ignoring.`
      );
    }
    if (minColumnWidth != null && !CSS_LENGTH_PATTERN.test(minColumnWidth)) {
      console.warn(
        `[<Grid>] Suspicious minColumnWidth value: "${minColumnWidth}". Expected a CSS length (e.g. "250px", "15rem"). Note: fr units are not valid inside minmax().`
      );
    }
  }

  const gap = validGap ? rawGap : 'md';
  const rowGap = validRowGap ? rawRowGap : undefined;
  const colGap = validColGap ? rawColGap : undefined;
  const align = validAlign ? rawAlign : undefined;
  const justify = validJustify ? rawJustify : undefined;

  const rowCount =
    rows != null && Number.isFinite(rows)
      ? Math.max(1, Math.min(6, Math.round(rows)))
      : undefined;

  const gapClasses = buildGapClasses(gap, rowGap, colGap);
  const alignClass = align ? ALIGN_CLASS[align] : '';
  const justifyClass = justify ? JUSTIFY_CLASS[justify] : '';
  const rowClass = rowCount != null ? GRID_ROWS_CLASS[rowCount] : '';

  // Compile children through full pipeline (enables nested <GridItem>, <Stack>, etc.)
  const { el: childFragment, destroy } = renderChildren();

  // ── Auto-fit / auto-fill ──────────────────────────────────
  if (columns === 'auto-fit' || columns === 'auto-fill') {
    const autoClass =
      columns === 'auto-fit' ? 'u-grid-auto-fit' : 'u-grid-auto-fill';
    const classes = [
      'u-grid',
      autoClass,
      rowClass,
      ...gapClasses,
      alignClass,
      justifyClass,
    ].filter(Boolean);

    const wrapper = document.createElement(as);
    for (const cls of classes) wrapper.classList.add(cls);
    if (minColumnWidth)
      wrapper.style.setProperty('--grid-auto-min', minColumnWidth);
    wrapper.appendChild(childFragment);

    return {
      el: wrapper,
      destroy: () => {
        destroy();
        wrapper.replaceChildren();
      },
    };
  }

  // ── Responsive object ─────────────────────────────────────
  if (columns != null && typeof columns === 'object') {
    const base = clampCols(columns.base ?? 1);
    const bpClasses = CONTAINER_BREAKPOINT_NAMES.filter(
      bp => columns[bp] != null
    ).map(bp => RESPONSIVE_GRID_COLS[bp][clampCols(columns[bp]!)]);
    const gridClasses = [
      'u-grid',
      GRID_COLS_CLASS[base],
      ...bpClasses,
      rowClass,
      ...gapClasses,
      alignClass,
      justifyClass,
    ].filter(Boolean);

    const outer = document.createElement('div');
    outer.classList.add('u-container-inline');
    const inner = document.createElement(as);
    for (const cls of gridClasses) inner.classList.add(cls);
    inner.appendChild(childFragment);
    outer.appendChild(inner);

    return {
      el: outer,
      destroy: () => {
        destroy();
        inner.replaceChildren();
        outer.replaceChildren();
      },
    };
  }

  // ── Simple number ─────────────────────────────────────────
  const cols = clampCols(columns);

  // For 2+ columns: use fluid CSS formula unless rows is set or children
  // use explicit GridItem placement (span, start, end) which requires
  // fixed column tracks — auto-fit would create implicit tracks that
  // break those placements.
  if (cols >= 2 && rowCount == null && !hasPlacementClasses(childFragment)) {
    const effectiveColGap = colGap ?? gap;
    const gapCssVar = SPACING_CSS_VAR[effectiveColGap];

    const classes = ['u-grid', ...gapClasses, alignClass, justifyClass].filter(
      Boolean
    );

    const wrapper = document.createElement(as);
    for (const cls of classes) wrapper.classList.add(cls);
    wrapper.style.gridTemplateColumns = buildFluidGridCols(
      cols,
      gapCssVar,
      minColumnWidth
    );
    wrapper.appendChild(childFragment);

    return {
      el: wrapper,
      destroy: () => {
        destroy();
        wrapper.replaceChildren();
      },
    };
  }

  // For 2+ columns with rows or explicit placement: use fixed column count
  // to preserve GridItem placement (span, start, rowSpan).
  if (cols >= 2) {
    const classes = [
      'u-grid',
      GRID_COLS_CLASS[cols],
      rowClass,
      ...gapClasses,
      alignClass,
      justifyClass,
    ].filter(Boolean);

    const wrapper = document.createElement(as);
    for (const cls of classes) wrapper.classList.add(cls);
    wrapper.appendChild(childFragment);

    return {
      el: wrapper,
      destroy: () => {
        destroy();
        wrapper.replaceChildren();
      },
    };
  }

  // Single column — no fluid behavior needed
  const classes = [
    'u-grid',
    GRID_COLS_CLASS[cols],
    rowClass,
    ...gapClasses,
    alignClass,
    justifyClass,
  ].filter(Boolean);

  const wrapper = document.createElement(as);
  for (const cls of classes) wrapper.classList.add(cls);
  wrapper.appendChild(childFragment);

  return {
    el: wrapper,
    destroy: () => {
      destroy();
      wrapper.replaceChildren();
    },
  };
}
