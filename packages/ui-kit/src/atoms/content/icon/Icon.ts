/** @codex
{
  "id": "pithy.ui-kit.icon",
  "title": "<Icon> Content Component",
  "category": "feature"
}
*/

import { renderChildren } from '@pithyjs/core';
import { captureSlot } from '../../../shared/slots';
import { effect } from '@pithyjs/signals';
import type { ReactiveText } from '../../../shared/clickable';
import {
  ICON_SIZE_LEVELS,
  type IconSizeLevel,
} from '@pithyjs/design-system/iconography';
import { TEXT_COLORS, type TextColor } from '../../../shared/text';
import { ICON_SIZE_CLASS } from '../../../shared/icon';
import { resolveIconSvg } from './resolveIconSvg';

interface IconPropsBase {
  /**
   * Icon identifier — sets `data-icon` attribute for styling/registry lookup.
   * Pass a function (e.g. `() => signal()`) to make the icon swap reactively.
   */
  name?: ReactiveText;
  /** Icon size — maps to --icon-size-* design tokens (default: "md") */
  size?: IconSizeLevel;
  /**
   * Icon color — maps to --color-* design tokens.
   *
   * Defaults to `undefined` (inherits via `currentColor` from the parent element).
   * This differs from Text/Heading which default to `"text"` because icons are
   * most commonly used inline alongside text and should match the surrounding
   * text color automatically without an explicit token.
   */
  color?: TextColor;
}

/**
 * Props for the Icon component.
 *
 * TypeScript enforces `label` when `decorative` is false (default).
 */
/** @codexApi {"parent":"pithy.ui-kit.icon","name":"IconProps","stability":"stable","signature":"type IconProps = (SemanticIconProps | DecorativeIconProps)"} */
export type IconProps =
  | (IconPropsBase & {
      /** Whether the icon is purely decorative (default: false) */
      decorative?: false;
      /** Accessible label — required for semantic icons */
      label: string;
    })
  | (IconPropsBase & {
      /** Whether the icon is purely decorative */
      decorative: true;
      /** Accessible label — optional for decorative icons */
      label?: string;
    });

/**
 * Inline icon wrapper with accessible sizing and labelling.
 *
 * Renders children (inline SVG or icon markup) inside a `<span>` with
 * design-system icon size tokens and proper ARIA attributes.
 *
 * @example
 * ```html
 * <Icon label="'Search'" size="'lg'">
 *   <svg>...</svg>
 * </Icon>
 * <Icon decorative="true" size="'sm'">
 *   <svg>...</svg>
 * </Icon>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.icon","name":"Icon","stability":"stable","signature":"(props: IconProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function Icon({
  name,
  size: rawSize = 'md',
  color: rawColor,
  decorative = false,
  label,
}: IconProps): {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
} {
  const validSize = (ICON_SIZE_LEVELS as readonly string[]).includes(rawSize);
  const validColor =
    rawColor === undefined ||
    (TEXT_COLORS as readonly string[]).includes(rawColor);

  if (import.meta.env?.DEV) {
    if (!validSize) {
      const valid = ICON_SIZE_LEVELS.join(', ');
      console.warn(
        `[<Icon>] Invalid size: "${rawSize}". Expected one of: ${valid}. Falling back to "md".`
      );
    }
    if (!validColor) {
      const valid = TEXT_COLORS.join(', ');
      console.warn(
        `[<Icon>] Invalid color: "${rawColor}". Expected one of: ${valid}. Ignoring.`
      );
    }
    if (!decorative && !label?.trim()) {
      console.warn(
        `[<Icon>] Semantic icon (decorative=false) requires a label for accessibility. Pass label="..." or set decorative="true".`
      );
    }
    if (decorative && label) {
      console.warn(
        `[<Icon>] Decorative icon has a label="${label}". The label will be ignored because aria-hidden="true" takes precedence.`
      );
    }
  }

  const size = validSize ? rawSize : 'md';
  const color = validColor ? rawColor : undefined;

  // Create element
  const el = document.createElement('span');
  el.classList.add('ui-icon', ICON_SIZE_CLASS[size]);

  // Color via data attribute (styled in icon.scss)
  if (color) {
    el.setAttribute('data-color', color);
  }

  // Accessibility
  if (decorative) {
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('role', 'none');
  } else {
    const trimmedLabel = label?.trim();
    if (trimmedLabel) {
      // Valid semantic icon: role="img" with aria-label
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', trimmedLabel);
    }
    // If label is empty/whitespace, we intentionally skip role="img"
    // to avoid a broken ARIA state (role="img" without aria-label).
    // The DEV warning above already alerts developers to provide a label.
  }

  // Content projection (inline SVG or icon markup)
  // Children always take precedence over registry resolution.
  const { el: childFragment, destroy } = renderChildren();
  const hasChildren =
    childFragment.children.length > 0 || !!childFragment.textContent?.trim();

  // Resolve `name` once for static strings, or reactively for getter functions.
  // Reactive name only drives sprite resolution — children, when present, win.
  const readName = (): string | undefined =>
    (typeof name === 'function' ? name() : name)?.trim() || undefined;

  const mountSprite = (
    next: string | undefined,
    previousSvg: SVGSVGElement | null
  ): SVGSVGElement | null => {
    if (next) el.setAttribute('data-icon', next);
    else el.removeAttribute('data-icon');

    const resolved = resolveIconSvg(next);
    if (previousSvg) previousSvg.remove();
    el.removeAttribute('data-icon-missing');

    if (!resolved) return null;
    el.appendChild(resolved.svg);
    if (resolved.missing && next) el.setAttribute('data-icon-missing', next);
    return resolved.svg;
  };

  let disposeNameEffect: (() => void) | undefined;

  captureSlot(el, 'default');
  if (hasChildren) {
    // Children win — sprite resolution skipped; data-icon set from raw value.
    el.appendChild(childFragment);
    const initial = readName();
    if (initial) el.setAttribute('data-icon', initial);
  } else if (typeof name === 'function') {
    // Reactive: track the getter, diff against previous name to avoid
    // tearing down and rebuilding the SVG on no-op effect runs.
    let currentSvg: SVGSVGElement | null = null;
    let lastName: string | undefined;
    let initialized = false;
    disposeNameEffect = effect(() => {
      const next = readName();
      if (initialized && next === lastName) return;
      initialized = true;
      lastName = next;
      currentSvg = mountSprite(next, currentSvg);
    });
  } else {
    // Static string — single sync mount, no effect overhead.
    mountSprite(readName(), null);
  }

  return {
    el,
    destroy: () => {
      disposeNameEffect?.();
      destroy();
      el.replaceChildren();
    },
  };
}
