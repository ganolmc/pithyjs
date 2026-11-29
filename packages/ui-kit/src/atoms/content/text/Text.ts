/** @codex
{
  "id": "pithy.ui-kit.text",
  "title": "<Text> Content Component",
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
  TEXT_TAGS,
  SIZE_CLASS,
  type TextColor,
  type TextAlign,
  type TextTag,
} from '../../../shared/text';

// Tags whose native browser styles convey semantic meaning.
// Defined at module scope to avoid re-allocating on every Text() call.
const BOLD_TAGS: readonly string[] = ['strong'];
const ITALIC_TAGS: readonly string[] = ['em', 'cite'];
const SMALL_TAGS: readonly string[] = ['small'];

/** @codexApi {"parent":"pithy.ui-kit.text","name":"TextProps","stability":"stable","signature":"interface TextProps"} */
export interface TextProps {
  /** Font size — maps to u-text-* typography utilities (default: "base") */
  size?: FontSize;
  /** Font weight — sets data-weight attribute, styled via SCSS weight-scheme mixin (default: "normal") */
  weight?: FontWeight;
  /** Text color — maps to --color-* design tokens (default: "text") */
  color?: TextColor;
  /** Text alignment — uses logical values for RTL support (default: none) */
  align?: TextAlign;
  /** Truncation: true = single-line ellipsis, number = line-clamp (default: false) */
  truncate?: boolean | number;
  /** HTML element tag (default: "p") */
  as?: TextTag;
  /** Expansion text for <abbr> — sets the title attribute (only used when as="abbr") */
  title?: string;
  /** Machine-readable date/time for <time> — sets the datetime attribute (only used when as="time") */
  datetime?: string;
  /** Inline style string — forwarded to the rendered element */
  style?: string;
  /** Additional CSS class(es) — appended to the rendered element */
  class?: string;
  /** Visible body text — static string or signal/computed accessor. When set,
   *  the text is used as the content and slot children are ignored. Newlines
   *  (`\n`) are rendered as `<br>` elements so multi-line input preserves its
   *  line breaks regardless of `white-space` styling. Omit to fall back to
   *  slot content. */
  text?: ReactiveText;
}

/**
 * Typography wrapper for body text content.
 *
 * Maps props to design-system typography tokens and utility classes.
 * Uses logical properties for RTL/LTR support.
 *
 * @example
 * ```html
 * <Text size="'lg'" weight="'bold'" color="'primary'">Hello</Text>
 * <Text truncate="true" as="'span'">Long text that truncates...</Text>
 * <Text truncate="3">Multi-line clamped text...</Text>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.text","name":"Text","stability":"stable","signature":"(props?: TextProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function Text({
  size: rawSize = 'base',
  weight: rawWeight = 'normal',
  color: rawColor = 'text',
  align: rawAlign = undefined,
  truncate = false,
  as: rawTag = 'p',
  title = undefined,
  datetime = undefined,
  style = undefined,
  class: extraClassName = undefined,
  text = undefined,
}: TextProps = {}): {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
} {
  const validSize = (FONT_SIZES as readonly string[]).includes(rawSize);
  const validWeight = (FONT_WEIGHTS as readonly string[]).includes(rawWeight);
  const validColor = (TEXT_COLORS as readonly string[]).includes(rawColor);
  const validAlign =
    rawAlign === undefined ||
    (TEXT_ALIGNS as readonly string[]).includes(rawAlign);
  const validTag = (TEXT_TAGS as readonly string[]).includes(rawTag);

  if (import.meta.env?.DEV) {
    if (!validSize) {
      const valid = FONT_SIZES.join(', ');
      console.warn(
        `[<Text>] Invalid size: "${rawSize}". Expected one of: ${valid}. Falling back to "base".`
      );
    }
    if (!validWeight) {
      const valid = FONT_WEIGHTS.join(', ');
      console.warn(
        `[<Text>] Invalid weight: "${rawWeight}". Expected one of: ${valid}. Falling back to "normal".`
      );
    }
    if (!validColor) {
      const valid = TEXT_COLORS.join(', ');
      console.warn(
        `[<Text>] Invalid color: "${rawColor}". Expected one of: ${valid}. Falling back to "text".`
      );
    }
    if (!validAlign) {
      const valid = TEXT_ALIGNS.join(', ');
      console.warn(
        `[<Text>] Invalid align: "${rawAlign}". Expected one of: ${valid}. Ignoring.`
      );
    }
    if (!validTag) {
      const valid = TEXT_TAGS.join(', ');
      console.warn(
        `[<Text>] Invalid as: "${rawTag}". Expected one of: ${valid}. Falling back to "p".`
      );
    }
    if (rawTag === 'abbr' && !title) {
      console.warn(
        `[<Text>] <abbr> without a title attribute is inaccessible. Pass title="..." to provide the abbreviation expansion.`
      );
    }
    if (rawTag === 'time' && !datetime) {
      console.warn(
        `[<Text>] <time> without a datetime attribute has no machine-readable value. Pass datetime="..." (e.g. "2026-03-06").`
      );
    }
  }

  const size = validSize ? rawSize : 'base';
  const weight = validWeight ? rawWeight : 'normal';
  const color = validColor ? rawColor : 'text';
  const align = validAlign ? rawAlign : undefined;
  const tag = validTag ? rawTag : 'p';

  // Tags whose native browser styles convey semantic meaning.
  // When using defaults, skip the utility class so the tag's native style is preserved.
  // e.g. <strong> stays bold, <em> stays italic, <small> stays smaller.

  // Create element
  const el = document.createElement(tag);

  // Classes — skip default utility when tag already conveys that style natively
  el.classList.add('ui-text');

  const skipSize = size === 'base' && SMALL_TAGS.includes(tag);
  if (!skipSize) {
    el.classList.add(SIZE_CLASS[size]);
  }

  const skipWeight =
    weight === 'normal' &&
    (BOLD_TAGS.includes(tag) || ITALIC_TAGS.includes(tag));
  if (!skipWeight) {
    el.setAttribute('data-weight', weight);
  }

  // Color via data attribute (styled in text.scss)
  el.setAttribute('data-color', color);

  // Alignment via data attribute (styled in text.scss with logical properties)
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

  // Semantic attributes — only applied on matching tags
  if (title && tag === 'abbr') {
    el.setAttribute('title', title);
  }
  if (datetime && tag === 'time') {
    (el as HTMLTimeElement).dateTime = datetime;
  }

  // Pass-through HTML attributes
  if (style) {
    el.setAttribute('style', style);
  }
  if (extraClassName) {
    el.classList.add(...extraClassName.split(/\s+/).filter(Boolean));
  }

  // `text` prop wins over slot content — they're alternate ways to set the
  // body text, not concatenated. Skip renderChildren() when text is set.
  const isTextFn = typeof text === 'function';
  const readText = (): string | undefined =>
    isTextFn
      ? (text as () => string | undefined)()
      : (text as string | undefined);

  const renderText = (value: string) => {
    el.replaceChildren();
    const parts = value.split(/\r?\n/);
    parts.forEach((part, i) => {
      if (i > 0) el.appendChild(document.createElement('br'));
      if (part.length > 0) el.appendChild(document.createTextNode(part));
    });
  };

  let destroyChildren: (() => void) | undefined;
  const staticText = isTextFn ? undefined : readText();
  if (!isTextFn) {
    if (typeof staticText === 'string') {
      renderText(staticText);
    } else {
      const { el: childFragment, destroy } = renderChildren();
      destroyChildren = destroy;
      el.appendChild(childFragment);
    }
  }
  const cleanupTextEffect = isTextFn
    ? effect(() => {
        const v = readText();
        renderText(typeof v === 'string' ? v : '');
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
