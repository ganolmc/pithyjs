/** @codex
{
  "id": "pithy.ui-kit.stack",
  "title": "<Stack> Layout Component",
  "category": "feature"
}
*/

import { renderChildren } from '@pithyjs/core';
import {
  GAP_CLASS,
  ALIGN_CLASS,
  CSS_LENGTH_PATTERN,
  type AlignItems,
} from '../shared/common';
import { captureSlot } from '../shared/slots';
import { ORIENTATIONS, type Orientation } from '../shared/types';
import type { SpacingSize } from '@pithyjs/design-system';

let fluidStackUid = 0;

/** @codexApi {"parent":"pithy.ui-kit.stack","name":"StackProps","stability":"stable","signature":"interface StackProps"} */
export interface StackProps {
  /** Stack direction (default: "vertical") */
  direction?: Orientation;
  /** Gap between children — maps to u-gap-* utilities (default: "md") */
  gap?: SpacingSize;
  /** Cross-axis alignment — maps to u-items-* utilities (default: "stretch") */
  align?: AlignItems;
  /** Whether children wrap to next line (default: false) */
  wrap?: boolean;
  /** Reverse the stacking order (default: false) */
  reverse?: boolean;
  /**
   * Minimum child width before wrapping (CSS length, e.g. "200px", "15rem").
   * When set on a horizontal stack, enables fluid responsive behavior:
   * children will wrap to a new row when they can't maintain this minimum
   * width. Automatically enables `wrap`. (default: undefined — no fluid behavior)
   */
  minChildWidth?: string;
  /** HTML tag to render (default: "div") */
  as?: keyof HTMLElementTagNameMap;
}

/**
 * Layout atom that arranges children in a vertical or horizontal stack.
 *
 * Maps props to design-system utility classes (u-vstack, u-hstack,
 * u-gap-*, u-items-*, u-flex-wrap, u-flex-col-reverse, u-flex-row-reverse).
 * No custom CSS required.
 *
 * For fluid responsive horizontal layouts, set `minChildWidth` — children
 * will wrap to a new row when they can't maintain the minimum width.
 * This uses pure CSS flex-wrap, no breakpoints or container queries.
 *
 * @example
 * ```html
 * <!-- Simple stack -->
 * <Stack direction="'horizontal'" gap="'lg'" align="'center'">
 *   <div>Item 1</div>
 *   <div>Item 2</div>
 * </Stack>
 *
 * <!-- Fluid responsive: wraps to vertical when children < 200px -->
 * <Stack direction="'horizontal'" gap="'md'" minChildWidth="'200px'">
 *   <div>Item 1</div>
 *   <div>Item 2</div>
 *   <div>Item 3</div>
 * </Stack>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.stack","name":"Stack","stability":"stable","signature":"(props?: StackProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function Stack({
  direction: rawDirection = 'vertical',
  gap: rawGap = 'md',
  align: rawAlign = 'stretch',
  wrap = false,
  reverse = false,
  minChildWidth = undefined,
  as = 'div',
}: StackProps = {}): {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
} {
  const hasOwn = Object.prototype.hasOwnProperty;
  const validGap = hasOwn.call(GAP_CLASS, rawGap);
  const validAlign = hasOwn.call(ALIGN_CLASS, rawAlign);
  const validDirection = (ORIENTATIONS as readonly string[]).includes(
    rawDirection
  );

  if (import.meta.env?.DEV) {
    if (!validGap) {
      const valid = Object.keys(GAP_CLASS).join(', ');
      console.warn(
        `[<Stack>] Invalid gap value: "${rawGap}". Expected one of: ${valid}. Falling back to "md".`
      );
    }
    if (!validAlign) {
      const valid = Object.keys(ALIGN_CLASS).join(', ');
      console.warn(
        `[<Stack>] Invalid align value: "${rawAlign}". Expected one of: ${valid}. Falling back to "stretch".`
      );
    }
    if (!validDirection) {
      const valid = ORIENTATIONS.join(', ');
      console.warn(
        `[<Stack>] Invalid direction value: "${rawDirection}". Expected one of: ${valid}. Falling back to "vertical".`
      );
    }
    if (minChildWidth != null && !CSS_LENGTH_PATTERN.test(minChildWidth)) {
      console.warn(
        `[<Stack>] Suspicious minChildWidth value: "${minChildWidth}". Expected a CSS length (e.g. "200px", "15rem").`
      );
    }
    if (minChildWidth != null && rawDirection !== 'horizontal') {
      console.warn(
        `[<Stack>] minChildWidth is only supported on horizontal stacks and will be ignored.`
      );
    }
  }

  const direction: Orientation = validDirection ? rawDirection : 'vertical';
  const gap = validGap ? rawGap : 'md';
  const align = validAlign ? rawAlign : 'stretch';

  // minChildWidth implies wrap for horizontal stacks
  const shouldWrap =
    wrap || (minChildWidth != null && direction === 'horizontal');

  const classes = [
    'u-flex',
    reverse
      ? direction === 'horizontal'
        ? 'u-flex-row-reverse'
        : 'u-flex-col-reverse'
      : direction === 'horizontal'
        ? 'u-hstack'
        : 'u-vstack',
    GAP_CLASS[gap],
    ALIGN_CLASS[align],
    shouldWrap ? 'u-flex-wrap' : '',
  ].filter(Boolean);

  // Create wrapper element with utility classes
  const wrapper = document.createElement(as);
  for (const cls of classes) wrapper.classList.add(cls);

  // Fluid mode: use a scoped <style> with `> *` rule so ALL direct children
  // (including those added later by structural directives) get the flex sizing.
  // flex: 1 0 <min> ensures children won't shrink below minChildWidth and will
  // wrap to a new row instead (matching the prop's documented contract).
  if (minChildWidth != null && direction === 'horizontal') {
    // Validate against CSS injection — reject values that don't match a safe CSS length pattern
    const trimmed = minChildWidth.trim();
    const safeValue = CSS_LENGTH_PATTERN.test(trimmed) ? trimmed : '0px';
    const scopeAttr = `data-stack-fluid-${fluidStackUid++}`;
    wrapper.setAttribute(scopeAttr, '');
    const styleEl = document.createElement('style');
    styleEl.textContent = `[${scopeAttr}] > :not(style) { flex: 1 0 ${safeValue}; min-inline-size: ${safeValue}; }`;
    wrapper.appendChild(styleEl);
  }

  captureSlot(wrapper, 'default');

  // Compile children through full pipeline (enables nested <Stack>)
  const { el: childFragment, destroy } = renderChildren();
  wrapper.appendChild(childFragment);

  return {
    el: wrapper,
    destroy: () => {
      destroy();
      wrapper.replaceChildren();
    },
  };
}
