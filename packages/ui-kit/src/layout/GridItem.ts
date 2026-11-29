/** @codex
{
  "id": "pithy.ui-kit.grid-item",
  "title": "<GridItem> Layout Component",
  "category": "feature"
}
*/

import { renderChildren } from '@pithyjs/core';
import { captureSlot } from '../shared/slots';
import {
  COL_SPAN_CLASS,
  COL_START_CLASS,
  COL_END_CLASS,
  ROW_SPAN_CLASS,
  ROW_START_CLASS,
  ROW_END_CLASS,
  PLACE_SELF_CLASS,
  PLACE_SELF_ITEMS,
  type PlaceSelf,
} from '../shared/grid';

function clampFinite(n: number, min: number, max: number): number | undefined {
  if (!Number.isFinite(n)) return undefined;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/** @codexApi {"parent":"pithy.ui-kit.grid-item","name":"GridItemProps","stability":"stable","signature":"interface GridItemProps"} */
export interface GridItemProps {
  /** Column span (1-12 or "full") — maps to u-col-span-* */
  span?: number | 'full';
  /** Column start line (1-13) — maps to u-col-start-* */
  start?: number;
  /** Column end line (1-13) — maps to u-col-end-* */
  end?: number;
  /** Row span (1-6) — maps to u-row-span-* */
  rowSpan?: number;
  /** Row start line (1-7) — maps to u-row-start-* */
  rowStart?: number;
  /** Row end line (1-7) — maps to u-row-end-* */
  rowEnd?: number;
  /** Place self alignment — maps to u-place-self-* */
  placeSelf?: PlaceSelf;
  /** HTML tag to render (default: "div") */
  as?: keyof HTMLElementTagNameMap;
}

/**
 * Grid child component for structured placement within a Grid.
 *
 * Designed for use inside Grid — maps props to existing utility classes
 * for column/row spanning and positioning. Critical for site builder
 * serialization and property panels.
 *
 * @example
 * ```html
 * <Grid columns="3">
 *   <GridItem span="2">
 *     <div>Spans 2 columns</div>
 *   </GridItem>
 *   <GridItem start="3">
 *     <div>Starts at column 3</div>
 *   </GridItem>
 * </Grid>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.grid-item","name":"GridItem","stability":"stable","signature":"(props?: GridItemProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function GridItem({
  span = undefined,
  start = undefined,
  end = undefined,
  rowSpan = undefined,
  rowStart = undefined,
  rowEnd = undefined,
  placeSelf = undefined,
  as = 'div',
}: GridItemProps = {}): {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
} {
  const classes: string[] = [];

  // Column span
  if (span === 'full') {
    classes.push('u-col-span-full');
  } else if (span != null) {
    const n = clampFinite(span, 1, 12);
    if (n != null) classes.push(COL_SPAN_CLASS[n]);
  }

  // Column start/end
  if (start != null) {
    const n = clampFinite(start, 1, 13);
    if (n != null) classes.push(COL_START_CLASS[n]);
  }
  if (end != null) {
    const n = clampFinite(end, 1, 13);
    if (n != null) classes.push(COL_END_CLASS[n]);
  }

  // Row span
  if (rowSpan != null) {
    const n = clampFinite(rowSpan, 1, 6);
    if (n != null) classes.push(ROW_SPAN_CLASS[n]);
  }

  // Row start/end
  if (rowStart != null) {
    const n = clampFinite(rowStart, 1, 7);
    if (n != null) classes.push(ROW_START_CLASS[n]);
  }
  if (rowEnd != null) {
    const n = clampFinite(rowEnd, 1, 7);
    if (n != null) classes.push(ROW_END_CLASS[n]);
  }

  // Place self — guard against invalid values to prevent "undefined" class name
  if (
    placeSelf != null &&
    (PLACE_SELF_ITEMS as readonly string[]).includes(placeSelf)
  ) {
    classes.push(PLACE_SELF_CLASS[placeSelf]);
  } else if (placeSelf != null && import.meta.env?.DEV) {
    const valid = PLACE_SELF_ITEMS.join(', ');
    console.warn(
      `[<GridItem>] Invalid placeSelf value: "${placeSelf}". Expected one of: ${valid}. Ignoring.`
    );
  }

  // Compile children through full pipeline
  const { el: childFragment, destroy } = renderChildren();

  const wrapper = document.createElement(as);
  for (const cls of classes) wrapper.classList.add(cls);
  captureSlot(wrapper, 'default');
  wrapper.appendChild(childFragment);

  return {
    el: wrapper,
    destroy: () => {
      destroy();
      wrapper.replaceChildren();
    },
  };
}
