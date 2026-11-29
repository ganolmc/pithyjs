/** @codex
{
  "id": "pithy.ui-kit.heading",
  "title": "<Heading> Content Component",
  "category": "feature"
}
*/

import { renderChildren } from '@pithyjs/core';
import { effect } from '@pithyjs/signals';
import type { ReactiveText } from '../../../shared/clickable';
import {
  FONT_SIZES,
  FONT_WEIGHTS,
  type FontSize,
  type FontWeight,
} from '@pithyjs/design-system/typography';
import {
  TEXT_COLORS,
  TEXT_ALIGNS,
  SIZE_CLASS,
  type TextColor,
  type TextAlign,
} from '../../../shared/text';

/** @codexApi {"parent":"pithy.ui-kit.heading","name":"HeadingProps","stability":"stable","signature":"interface HeadingProps"} */
export interface HeadingProps {
  /** Heading level — determines the HTML tag <h1>–<h6> (default: 2). All numeric values are rounded to the nearest integer and clamped to 1–6; non-numeric values fall back to 2. */
  level?: number;
  /** Font size override — maps to u-text-* utilities. When omitted, uses native heading level size. */
  size?: FontSize;
  /** Font weight override — sets data-weight attribute, styled via SCSS weight-scheme mixin. When omitted, uses native heading weight (semibold). */
  weight?: FontWeight;
  /** Text color — maps to --color-* design tokens (default: "text") */
  color?: TextColor;
  /** Text alignment — uses logical values for RTL support (default: none) */
  align?: TextAlign;
  /** Truncation: true = single-line ellipsis, number = line-clamp (default: false) */
  truncate?: boolean | number;
  /** Inline style string — forwarded to the rendered element */
  style?: string;
  /** Additional CSS class(es) — appended to the rendered element */
  class?: string;
  /** Visible heading text — static string or signal/computed accessor. When set,
   *  the text is used as the heading content and slot children are ignored.
   *  Omit to fall back to slot content. */
  text?: ReactiveText;
}

/**
 * Semantic heading component for page titles and section headers.
 *
 * Renders the correct <h1>–<h6> tag based on the `level` prop.
 * Uses fluid typography tokens from the design system by default.
 * Size and weight can be overridden independently of the heading level.
 *
 * @example
 * ```html
 * <Heading level="1">Page Title</Heading>
 * <Heading level="3" size="'xl'" color="'primary'">Section</Heading>
 * <Heading level="2" weight="'bold'" align="'center'">Centered</Heading>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.heading","name":"Heading","stability":"stable","signature":"(props?: HeadingProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function Heading({
  level: rawLevel = 2,
  size: rawSize = undefined,
  weight: rawWeight = undefined,
  color: rawColor = 'text',
  align: rawAlign = undefined,
  truncate = false,
  style = undefined,
  class: className = undefined,
  text = undefined,
}: HeadingProps = {}): {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
} {
  const validLevel =
    typeof rawLevel === 'number' &&
    Number.isInteger(rawLevel) &&
    rawLevel >= 1 &&
    rawLevel <= 6;
  const validSize =
    rawSize === undefined ||
    (FONT_SIZES as readonly string[]).includes(rawSize);
  const validWeight =
    rawWeight === undefined ||
    (FONT_WEIGHTS as readonly string[]).includes(rawWeight);
  const validColor = (TEXT_COLORS as readonly string[]).includes(rawColor);
  const validAlign =
    rawAlign === undefined ||
    (TEXT_ALIGNS as readonly string[]).includes(rawAlign);

  if (import.meta.env?.DEV) {
    if (!validLevel) {
      console.warn(
        `[<Heading>] Invalid level: "${rawLevel}". Expected an integer between 1 and 6. ${typeof rawLevel === 'number' ? 'Rounding and clamping to nearest valid level.' : 'Falling back to 2.'}`
      );
    }
    if (!validSize) {
      const valid = FONT_SIZES.join(', ');
      console.warn(
        `[<Heading>] Invalid size: "${rawSize}". Expected one of: ${valid}. Ignoring.`
      );
    }
    if (!validWeight) {
      const valid = FONT_WEIGHTS.join(', ');
      console.warn(
        `[<Heading>] Invalid weight: "${rawWeight}". Expected one of: ${valid}. Ignoring.`
      );
    }
    if (!validColor) {
      const valid = TEXT_COLORS.join(', ');
      console.warn(
        `[<Heading>] Invalid color: "${rawColor}". Expected one of: ${valid}. Falling back to "text".`
      );
    }
    if (!validAlign) {
      const valid = TEXT_ALIGNS.join(', ');
      console.warn(
        `[<Heading>] Invalid align: "${rawAlign}". Expected one of: ${valid}. Ignoring.`
      );
    }
  }

  // Clamp level to 1–6, falling back to a safe default when non-numeric
  const numericRawLevel = Number(rawLevel);
  const clampedLevel = Number.isNaN(numericRawLevel)
    ? 2
    : Math.min(Math.max(Math.round(numericRawLevel), 1), 6);
  const level = validLevel ? rawLevel : clampedLevel;
  const size = validSize ? rawSize : undefined;
  const weight = validWeight ? rawWeight : undefined;
  const color = validColor ? rawColor : 'text';
  const align = validAlign ? rawAlign : undefined;

  // Create element
  const tag = `h${level}` as keyof HTMLElementTagNameMap;
  const el = document.createElement(tag);

  // Base class
  el.classList.add('ui-heading');

  // Size override — when provided, overrides native heading level size
  if (size) {
    el.classList.add(SIZE_CLASS[size]);
  }

  // Weight override — when provided, overrides native heading weight (semibold)
  if (weight) {
    el.setAttribute('data-weight', weight);
  }

  // Color via data attribute (styled in heading.scss)
  el.setAttribute('data-color', color);

  // Alignment via data attribute (styled in heading.scss with logical properties)
  if (align) {
    el.setAttribute('data-align', align);
  }

  // Truncation
  if (truncate === true) {
    el.classList.add('u-truncate');
  } else if (typeof truncate === 'number' && truncate > 0) {
    const clampValue = Math.min(Math.max(Math.round(truncate), 1), 4);
    el.classList.add(`u-line-clamp-${clampValue}`);
  }

  // Pass-through HTML attributes
  if (style) {
    el.setAttribute('style', style);
  }
  if (className) {
    el.classList.add(...className.split(/\s+/).filter(Boolean));
  }

  // `text` prop wins over slot content — they're alternate ways to set the
  // heading, not concatenated. Skip renderChildren() when text is set.
  const isTextFn = typeof text === 'function';
  const readText = (): string | undefined =>
    isTextFn
      ? (text as () => string | undefined)()
      : (text as string | undefined);
  let textNode: Text | undefined;
  let destroyChildren: (() => void) | undefined;
  const staticText = isTextFn ? undefined : readText();
  if (isTextFn) {
    textNode = document.createTextNode('');
    el.appendChild(textNode);
  } else if (typeof staticText === 'string') {
    textNode = document.createTextNode(staticText);
    el.appendChild(textNode);
  } else {
    const { el: childFragment, destroy } = renderChildren();
    destroyChildren = destroy;
    el.appendChild(childFragment);
  }
  const cleanupTextEffect = isTextFn
    ? effect(() => {
        const v = readText();
        if (textNode) textNode.nodeValue = typeof v === 'string' ? v : '';
      })
    : undefined;

  return {
    el,
    destroy: () => {
      cleanupTextEffect?.();
      destroyChildren?.();
      el.replaceChildren();
    },
  };
}
