/** @codex
{
  "id": "pithy.ui-kit.badge",
  "title": "<Badge> Content Component",
  "category": "feature",
  "risk": "medium"
}
*/

import { captureChildren } from '@pithyjs/core';
import { effect } from '@pithyjs/signals';
import type { ReactiveText } from '../../../shared/clickable';
import type { ControlSize } from '@pithyjs/design-system';
import { Icon } from '../icon/Icon';
import {
  SEMANTIC_COLORS,
  type SemanticColor,
  CONTROL_SIZES,
} from '../../../shared/types';
import { BADGE_VARIANTS, type BadgeVariant } from '../../../shared/badge';

// -- Props --------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.badge","name":"BadgeProps","stability":"stable","signature":"interface BadgeProps"} */
export interface BadgeProps {
  /** Semantic color — static or signal/computed accessor (default: "primary") */
  color?: SemanticColor | (() => SemanticColor);
  /** Size variant (default: "md") */
  size?: ControlSize;
  /** Display variant (default: "filled") */
  variant?: BadgeVariant;
  /** Dot-only mode — renders a small colored dot with no text content */
  dot?: boolean;
  /** Pulsing animation — "live" indicator for dot mode (motion-safe) */
  pulse?: boolean;
  /**
   * Accessible label.
   * Required when `dot` is true (no visible text).
   * Optional otherwise (visible text content serves as the accessible name).
   */
  label?: string;
  /** Visible badge text — static string or signal/computed accessor. When set,
   *  the text is used as the badge content and slot children are ignored.
   *  Ignored in dot mode. Omit to fall back to slot content. */
  text?: ReactiveText;
  /** Icon name (from the registered sprite) rendered before the badge text —
   *  static or signal. Ignored in dot mode. */
  iconStart?: ReactiveText;
}

/**
 * Inline status badge for counts, labels, and dot indicators.
 *
 * Renders a `<span>` with semantic color, size, and variant styling.
 * In dot mode, renders a compact colored circle with `role="status"`.
 *
 * @example
 * ```html
 * <Badge color="'success'">Active</Badge>
 * <Badge variant="'outline'" color="'warning'" size="'sm'">Pending</Badge>
 * <Badge dot="true" color="'danger'" label="'3 unread'" />
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.badge","name":"Badge","stability":"stable","signature":"(props: BadgeProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function Badge({
  color: rawColor = 'primary',
  size: rawSize = 'md',
  variant: rawVariant = 'filled',
  dot = false,
  pulse = false,
  label,
  text = undefined,
  iconStart = undefined,
}: BadgeProps): {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
} {
  // -- Validation -------------------------------------------------------------
  const isColorFn = typeof rawColor === 'function';
  const validSize = (CONTROL_SIZES as readonly string[]).includes(rawSize);
  const validVariant = (BADGE_VARIANTS as readonly string[]).includes(
    rawVariant
  );

  let didWarnColor = false;
  const readColor = (): SemanticColor => {
    const c = isColorFn
      ? (rawColor as () => SemanticColor)()
      : (rawColor as SemanticColor);
    if ((SEMANTIC_COLORS as readonly string[]).includes(c)) return c;
    if (import.meta.env?.DEV && !didWarnColor) {
      didWarnColor = true;
      console.warn(
        `[<Badge>] Invalid color: "${c}". Expected one of: ${SEMANTIC_COLORS.join(', ')}. Falling back to "primary".`
      );
    }
    return 'primary';
  };

  if (import.meta.env?.DEV) {
    if (!validSize) {
      console.warn(
        `[<Badge>] Invalid size: "${rawSize}". Expected one of: ${CONTROL_SIZES.join(', ')}. Falling back to "md".`
      );
    }
    if (!validVariant) {
      console.warn(
        `[<Badge>] Invalid variant: "${rawVariant}". Expected one of: ${BADGE_VARIANTS.join(', ')}. Falling back to "filled".`
      );
    }
    if (dot && label !== '' && !label?.trim()) {
      console.warn(
        `[<Badge>] Dot mode needs a label for accessibility, or label="" to mark it decorative when an ancestor already names the control.`
      );
    }
    if (pulse && !dot) {
      console.warn(
        `[<Badge>] pulse has no effect without dot mode. Set dot="true" for a pulsing indicator.`
      );
    }
    if (dot && validSize && rawSize !== 'md') {
      console.warn(
        `[<Badge>] size has no effect in dot mode. Dots are always a fixed --space-sm circle.`
      );
    }
  }

  const size = validSize ? rawSize : 'md';
  const variant = validVariant ? rawVariant : 'filled';

  // -- DOM --------------------------------------------------------------------
  const el = document.createElement('span');
  el.classList.add('ui-badge');

  if (dot) {
    el.classList.add('ui-badge-dot');
  }

  if (dot && pulse) {
    el.classList.add('ui-badge-pulse');
  }

  let cleanupColorEffect: (() => void) | undefined;
  if (isColorFn) {
    cleanupColorEffect = effect(() =>
      el.setAttribute('data-color', readColor())
    );
  } else {
    el.setAttribute('data-color', readColor());
  }
  el.setAttribute('data-size', size);
  el.setAttribute('data-variant', variant);

  // -- Accessibility ----------------------------------------------------------
  const trimmedLabel = label?.trim();

  if (dot) {
    // Dot badges have no visible text. Only expose live-region semantics
    // when a valid label is present; otherwise treat as decorative.
    if (trimmedLabel) {
      el.setAttribute('role', 'status');
      el.setAttribute('aria-label', trimmedLabel);
    } else {
      el.setAttribute('aria-hidden', 'true');
    }
  } else if (trimmedLabel) {
    // Text badges with an explicit label — use it as aria-label
    // (overrides visible text when they differ).
    el.setAttribute('aria-label', trimmedLabel);
  }
  // Text badges without explicit label: visible text content is the
  // accessible name — no extra ARIA needed.

  // -- Content projection (skipped for dot mode) ------------------------------
  // Badge icons render one step smaller than the badge itself — badges are
  // already a compact chip, so xs/sm/md keeps the icon proportional to text.
  const BADGE_ICON_SIZE = { sm: 'xs', md: 'sm', lg: 'md' } as const;
  let destroyChildren: (() => void) | undefined;
  let iconHandle:
    | { el: HTMLElement | DocumentFragment; destroy: () => void }
    | undefined;
  let textNode: Text | undefined;
  let cleanupTextEffect: (() => void) | undefined;
  let cleanupIconEffect: (() => void) | undefined;

  if (!dot) {
    const isTextFn = typeof text === 'function';
    const isIconStartFn = typeof iconStart === 'function';
    const readText = (): string | undefined =>
      isTextFn
        ? (text as () => string | undefined)()
        : (text as string | undefined);
    const readIconStart = (): string | undefined =>
      isIconStartFn
        ? (iconStart as () => string | undefined)()
        : (iconStart as string | undefined);

    const staticText = isTextFn ? undefined : readText();
    if (isTextFn) {
      textNode = document.createTextNode('');
      el.appendChild(textNode);
    } else if (typeof staticText === 'string') {
      textNode = document.createTextNode(staticText);
      el.appendChild(textNode);
    } else {
      // Cleared, or Icon() below would render these children again.
      const { el: childFragment, destroy } = captureChildren();
      el.appendChild(childFragment);
      destroyChildren = destroy;
    }

    const remountIcon = (name: string | undefined) => {
      if (iconHandle) {
        iconHandle.destroy();
        (iconHandle.el as HTMLElement).parentNode?.removeChild(
          iconHandle.el as HTMLElement
        );
        iconHandle = undefined;
      }
      if (typeof name === 'string' && name.length > 0) {
        const handle = Icon({
          name,
          size: BADGE_ICON_SIZE[size],
          decorative: true,
        });
        iconHandle = handle;
        el.insertBefore(handle.el, el.firstChild);
      }
    };

    if (isTextFn) {
      cleanupTextEffect = effect(() => {
        const v = readText();
        if (textNode) textNode.nodeValue = typeof v === 'string' ? v : '';
      });
    }
    if (isIconStartFn) {
      cleanupIconEffect = effect(() => remountIcon(readIconStart()));
    } else {
      remountIcon(readIconStart());
    }
  }

  return {
    el,
    destroy: () => {
      cleanupColorEffect?.();
      cleanupTextEffect?.();
      cleanupIconEffect?.();
      iconHandle?.destroy();
      destroyChildren?.();
      el.replaceChildren();
    },
  };
}
