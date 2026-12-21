/** @codex
{
  "id": "pithy.ui-kit.button",
  "title": "<Button> Action Component",
  "category": "feature"
}
*/

import { captureChildren } from '@pithyjs/core';
import { isSafeHref } from '@pithyjs/shared';
import { effect } from '@pithyjs/signals';
import type { ReactiveText } from '../../../shared/clickable';
import {
  RADIUS_SIZES,
  type ControlSize,
  type RadiusSize,
} from '@pithyjs/design-system';
import { Icon } from '../../content/icon/Icon';
import {
  BUTTON_VARIANTS,
  BUTTON_TYPES,
  BUTTON_TAGS,
  type ButtonVariant,
  type ButtonType,
  type ButtonTag,
} from '../../../shared/button';
import { CONTROL_CLASS } from '../../../shared/common';
import {
  SEMANTIC_COLORS,
  CONTROL_SIZES,
  type SemanticColor,
} from '../../../shared/types';

/** @codexApi {"parent":"pithy.ui-kit.button","name":"ButtonProps","stability":"stable","signature":"interface ButtonProps"} */
export interface ButtonProps {
  /** Visual variant (default: "solid") */
  variant?: ButtonVariant;
  /** Color scheme — maps to design-system semantic tokens (default: "primary") */
  color?: SemanticColor;
  /** Size — maps to u-control-* utilities (default: "md") */
  size?: ControlSize;
  /** Border-radius shape — `"xl"` reads as pill, `"none"` as square (default: `"md"`) */
  shape?: RadiusSize;
  /** Disabled state — static boolean or signal/computed accessor (default: false) */
  disabled?: boolean | (() => boolean);
  /** Loading state — static boolean or signal/computed accessor (default: false) */
  loading?: boolean | (() => boolean);
  /** HTML button type (default: "button") */
  type?: ButtonType;
  /** Screen-reader text shown during loading (default: "Loading…") */
  loadingText?: string;
  /** Tab index override (default: native <button> behaviour, i.e. 0) */
  tabIndex?: number;
  /** Stretch to full container width (default: false) */
  fullWidth?: boolean;
  /** Render as a different element — "a" without href becomes <a role="button">; "a" with href keeps native link semantics (default: "a" when `href` is set on a plain, enabled, not loading button, else "button") */
  as?: ButtonTag;
  /** Link URL. With `as` unset it renders an `<a>`, except on a submit, reset, disabled or loading button; an explicit `as="button"` ignores it. Preserves native link semantics (no role="button") */
  href?: string;
  /** Click handler, guarded against disabled/loading. Prefer @click on the component tag; onClick is an alternative. */
  onClick?: (e: MouseEvent) => void;
  /** Accessible label — forwarded as aria-label on the root element.
   *  Static string or signal/computed accessor.
   *  Use when the button has no visible text (e.g. icon-only buttons). */
  ariaLabel?: ReactiveText;
  /** Visible button label — static string or signal/computed accessor. When set,
   *  the label is used as the button's content and slot children are ignored.
   *  Omit to fall back to slot content (`<Button>Click me</Button>`). */
  text?: ReactiveText;
  /** Icon name (from the registered sprite) rendered before the label — static or signal. */
  iconStart?: ReactiveText;
  /** Icon name (from the registered sprite) rendered after the label — static or signal. */
  iconEnd?: ReactiveText;
}

/**
 * Accessible, reactive button component.
 *
 * Renders a `<button>` by default, or `<a>` when `as="a"` or when `href` is
 * set on a plain, enabled, not loading button and `as` is not.
 * When `as="a"` with `href`, the anchor keeps native link semantics
 * (screen reader announces "link", Enter navigates, Space scrolls).
 * When `as="a"` without `href`, it becomes `<a role="button">` with
 * full button keyboard emulation (Space + Enter activate).
 * Supports reactive `disabled`/`loading` via signal accessors.
 * For navigation links, use `<NavLink>` instead. The `link` variant is
 * for buttons that look like hyperlinks (e.g. "Cancel" actions).
 *
 * @param props - Button configuration
 * @param props.variant - Visual style: `"solid"` | `"outline"` | `"ghost"` | `"link"` (default: `"solid"`)
 * @param props.color - Semantic color: `"primary"` | `"secondary"` | `"tertiary"` | `"success"` | `"info"` | `"warning"` | `"danger"` (default: `"primary"`)
 * @param props.size - Control size: `"sm"` | `"md"` | `"lg"` (default: `"md"`)
 * @param props.disabled - Disabled state, static or signal (default: `false`)
 * @param props.loading - Loading state with spinner, static or signal (default: `false`)
 * @param props.type - HTML button type: `"button"` | `"submit"` | `"reset"` (default: `"button"`)
 * @param props.loadingText - Screen reader loading announcement (default: `"Loading…"`)
 * @param props.tabIndex - Tab order override
 * @param props.fullWidth - Stretch to 100% container width (default: `false`)
 * @param props.as - Element tag: `"button"` | `"a"` (default: `"a"` with `href` on a plain, enabled, not loading button, else `"button"`)
 * @param props.href - Link URL; ignored when the element is `"button"`
 * @param props.onClick - Click handler, guarded against disabled/loading
 * @param props.ariaLabel - Accessible label for icon-only or unlabelled buttons, static or signal
 * @returns `{ el, destroy }` — mounted element and cleanup function
 *
 * @example
 * ```html
 * <Button variant="'solid'" color="'primary'">Save</Button>
 * <Button variant="'outline'" loading="isLoading">Submit</Button>
 * <Button as="'a'" href="'/docs'" variant="'ghost'">Read More</Button>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.button","name":"Button","stability":"stable","signature":"(props?: ButtonProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function Button({
  variant: rawVariant = 'solid',
  color: rawColor = 'primary',
  size: rawSize = 'md',
  shape: rawShape = 'md',
  disabled = false,
  loading = false,
  type: rawType = 'button',
  loadingText = 'Loading\u2026',
  tabIndex = undefined,
  fullWidth = false,
  as: explicitAs = undefined,
  href = undefined,
  onClick = undefined,
  ariaLabel = undefined,
  text = undefined,
  iconStart = undefined,
  iconEnd = undefined,
}: ButtonProps = {}): {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
} {
  const validVariant = (BUTTON_VARIANTS as readonly string[]).includes(
    rawVariant
  );
  const validColor = (SEMANTIC_COLORS as readonly string[]).includes(rawColor);
  const validSize = (CONTROL_SIZES as readonly string[]).includes(rawSize);
  const validShape = (RADIUS_SIZES as readonly string[]).includes(rawShape);
  const validType = (BUTTON_TYPES as readonly string[]).includes(rawType);
  const linksByDefault =
    typeof href === 'string' &&
    href.trim() !== '' &&
    rawType === 'button' &&
    disabled !== true &&
    loading !== true;
  const rawAs = explicitAs ?? (linksByDefault ? 'a' : 'button');
  const validAs = (BUTTON_TAGS as readonly string[]).includes(rawAs);

  if (import.meta.env?.DEV) {
    if (!validVariant) {
      const valid = BUTTON_VARIANTS.join(', ');
      console.warn(
        `[<Button>] Invalid variant: "${rawVariant}". Expected one of: ${valid}. Falling back to "solid".`
      );
    }
    if (!validColor) {
      const valid = SEMANTIC_COLORS.join(', ');
      console.warn(
        `[<Button>] Invalid color: "${rawColor}". Expected one of: ${valid}. Falling back to "primary".`
      );
    }
    if (!validSize) {
      const valid = CONTROL_SIZES.join(', ');
      console.warn(
        `[<Button>] Invalid size: "${rawSize}". Expected one of: ${valid}. Falling back to "md".`
      );
    }
    if (!validShape) {
      const valid = RADIUS_SIZES.join(', ');
      console.warn(
        `[<Button>] Invalid shape: "${rawShape}". Expected one of: ${valid}. Falling back to "md".`
      );
    }
    if (!validType) {
      const valid = BUTTON_TYPES.join(', ');
      console.warn(
        `[<Button>] Invalid type: "${rawType}". Expected one of: ${valid}. Falling back to "button".`
      );
    }
    if (!validAs) {
      const valid = BUTTON_TAGS.join(', ');
      console.warn(
        `[<Button>] Invalid as: "${rawAs}". Expected one of: ${valid}. Falling back to "button".`
      );
    }
  }

  const variant = validVariant ? rawVariant : 'solid';
  const color = validColor ? rawColor : 'primary';
  const size = validSize ? rawSize : 'md';
  const shape = validShape ? rawShape : 'md';
  const type = validType ? rawType : 'button';
  const tag = validAs ? rawAs : 'button';
  const linkHref = typeof href === 'string' ? href.trim() || undefined : href;
  const unsafeHref = tag === 'a' && linkHref != null && !isSafeHref(linkHref);

  if (import.meta.env?.DEV && unsafeHref) {
    console.warn(
      typeof linkHref !== 'string'
        ? `[<Button>] Invalid href: expected a string, got ${typeof linkHref}. Rendering an inert <a>.`
        : `[<Button>] Unsafe href rejected: "${linkHref}". Only http(s), mailto, tel, fragment-only (#...), query-only (?...), protocol-relative (//host/...), and relative URLs (/..., ./..., ../...) are allowed. Rendering an inert <a>.`
    );
  }

  // Create element — <button> or <a role="button">
  const el = document.createElement(tag);

  // Classes
  // Link variant is inline text, not a sized control — skip u-control-* class
  // Radius is driven by data-shape attribute (see button.scss), not a class,
  // for consistency with the data-variant/data-color/data-size pattern.
  el.classList.add('ui-button');
  if (variant !== 'link') {
    el.classList.add(CONTROL_CLASS[size]);
  }

  // fullWidth
  if (fullWidth) {
    el.setAttribute('data-full-width', '');
  }

  // Attributes
  el.setAttribute('data-variant', variant);
  el.setAttribute('data-color', color);
  el.setAttribute('data-size', size);
  el.setAttribute('data-shape', shape);
  const isAriaLabelFn = typeof ariaLabel === 'function';
  const applyAriaLabel = (value: string | undefined) => {
    const trimmed = value?.trim();
    if (trimmed) {
      el.setAttribute('aria-label', trimmed);
    } else {
      el.removeAttribute('aria-label');
      if (!isAriaLabelFn && value != null && import.meta.env?.DEV) {
        console.warn(
          `[<Button>] ariaLabel was provided but is empty or whitespace-only; aria-label was not set.`
        );
      }
    }
  };
  const cleanupAriaLabelEffect = isAriaLabelFn
    ? effect(() => applyAriaLabel((ariaLabel as () => string | undefined)()))
    : (applyAriaLabel(ariaLabel as string | undefined), undefined);

  let keydownHandler: EventListener | undefined;
  let keyupHandler: EventListener | undefined;

  if (tag === 'button') {
    (el as HTMLButtonElement).type = type;
  } else if (linkHref != null) {
    // <a> with href: keep native link semantics (no role override).
    // Screen reader announces "link" — correct since it navigates.
    // Enter activates natively; Space scrolls (standard link behaviour).
    if (!unsafeHref) el.setAttribute('href', linkHref as string);
  } else {
    // <a> without href: true button-as-anchor pattern.
    // Add role="button", ensure focusability, and emulate button keyboard.
    el.setAttribute('role', 'button');
    if (tabIndex == null) {
      el.tabIndex = 0;
    }
    // Keyboard support for <a role="button">:
    // Space: keydown preventDefault on ALL events including repeats
    //        (prevents page scroll while held), keyup activates once
    // Enter: activate on first keydown only (ignore repeats to match
    //        native <button> which fires once, not repeatedly)
    keydownHandler = ((e: KeyboardEvent) => {
      if (e.key === ' ') {
        e.preventDefault();
      }
      if (e.key === 'Enter' && !e.repeat) {
        el.click();
      }
    }) as EventListener;
    keyupHandler = ((e: KeyboardEvent) => {
      if (e.key === ' ') {
        el.click();
      }
    }) as EventListener;
    el.addEventListener('keydown', keydownHandler);
    el.addEventListener('keyup', keyupHandler);
  }

  // tabIndex override
  if (tabIndex != null && !unsafeHref) {
    el.tabIndex = tabIndex;
  }

  // Visually-hidden live region for loading announcements.
  // Hidden from the accessibility tree until loading activates it —
  // prevents empty role="status" from polluting the a11y tree on every button.
  const liveSpan = document.createElement('span');
  liveSpan.className = 'u-sr-only ui-button-live';
  liveSpan.setAttribute('role', 'status');
  liveSpan.setAttribute('aria-live', 'polite');
  liveSpan.setAttribute('aria-hidden', 'true');
  el.appendChild(liveSpan);

  // Click handler — guarded against disabled and loading states
  // Uses aria-disabled instead of el.disabled so the button stays in the
  // tab order and remains discoverable by screen reader users
  // (native disabled removes the element from the tab order entirely)
  const readDisabled = () =>
    typeof disabled === 'function' ? disabled() : disabled;
  const readLoading = () =>
    typeof loading === 'function' ? loading() : loading;

  const blockClick = ((e: MouseEvent) => {
    if (unsafeHref || readDisabled() || readLoading()) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }) as EventListener;
  const clickHandler = ((e: MouseEvent) => onClick?.(e)) as EventListener;

  el.addEventListener('click', blockClick, true);
  el.addEventListener('click', clickHandler);

  // Reactive disabled + loading state
  // Uses typeof check (not isSignal) because template compilation wraps
  // signal reads in arrow functions: () => mySignal() — which are not
  // signals themselves but still need effect() tracking.
  const isReactive =
    typeof disabled === 'function' || typeof loading === 'function';

  const applyState = () => {
    const isDisabled = readDisabled();
    const isLoading = readLoading();

    // aria-disabled: set when disabled OR loading (keeps button focusable)
    const blocked = isDisabled || isLoading;
    if (blocked) {
      el.setAttribute('aria-disabled', 'true');
    } else {
      el.removeAttribute('aria-disabled');
    }

    // Prevent implicit form submission while disabled/loading:
    // aria-disabled doesn't stop the browser from using a submit/reset button
    // for implicit form submission (e.g. Enter in a text input).
    // Temporarily switch type to "button" to neutralise this.
    if (tag === 'button') {
      (el as HTMLButtonElement).type = blocked ? 'button' : type;
    }

    // Loading — reveal the live region to AT only while loading
    el.classList.toggle('ui-button-loading', isLoading);
    if (isLoading) {
      el.setAttribute('aria-busy', 'true');
      liveSpan.removeAttribute('aria-hidden');
      liveSpan.textContent = loadingText;
    } else {
      el.removeAttribute('aria-busy');
      liveSpan.setAttribute('aria-hidden', 'true');
      liveSpan.textContent = '';
    }
  };

  // If props are signals, wrap in effect for auto-tracking; otherwise run once
  const cleanupEffect = isReactive
    ? effect(applyState)
    : (applyState(), undefined);

  // Icons inherit button size; they're decorative when paired with text (use `ariaLabel` for icon-only).
  const iconSize = size;
  const isTextFn = typeof text === 'function';
  const isIconStartFn = typeof iconStart === 'function';
  const isIconEndFn = typeof iconEnd === 'function';

  const readText = (): string | undefined =>
    isTextFn
      ? (text as () => string | undefined)()
      : (text as string | undefined);
  const readIconStart = (): string | undefined =>
    isIconStartFn
      ? (iconStart as () => string | undefined)()
      : (iconStart as string | undefined);
  const readIconEnd = (): string | undefined =>
    isIconEndFn
      ? (iconEnd as () => string | undefined)()
      : (iconEnd as string | undefined);

  // `text` prop wins over slot content. A function `text` always uses a text node
  // (so the signal can update it later); a static `undefined` `text` falls
  // through to slot children. A static `""` keeps the button intentionally empty.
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
    // Cleared, or Icon() below would render these children again.
    const { el: childFragment, destroy } = captureChildren();
    destroyChildren = destroy;
    el.appendChild(childFragment);
  }

  let iconStartHandle: { destroy: () => void; el: Node } | undefined;
  const remountIconStart = (name: string | undefined) => {
    if (iconStartHandle) {
      iconStartHandle.destroy();
      iconStartHandle.el.parentNode?.removeChild(iconStartHandle.el);
      iconStartHandle = undefined;
    }
    if (typeof name === 'string' && name.length > 0) {
      const handle = Icon({ name, size: iconSize, decorative: true });
      iconStartHandle = handle;
      el.insertBefore(handle.el, liveSpan.nextSibling);
    }
  };

  let iconEndHandle: { destroy: () => void; el: Node } | undefined;
  const remountIconEnd = (name: string | undefined) => {
    if (iconEndHandle) {
      iconEndHandle.destroy();
      iconEndHandle.el.parentNode?.removeChild(iconEndHandle.el);
      iconEndHandle = undefined;
    }
    if (typeof name === 'string' && name.length > 0) {
      const handle = Icon({ name, size: iconSize, decorative: true });
      iconEndHandle = handle;
      el.appendChild(handle.el);
    }
  };

  const cleanupTextEffect = isTextFn
    ? effect(() => {
        const v = readText();
        if (textNode) textNode.nodeValue = typeof v === 'string' ? v : '';
      })
    : undefined;
  const cleanupIconStartEffect = isIconStartFn
    ? effect(() => remountIconStart(readIconStart()))
    : (remountIconStart(readIconStart()), undefined);
  const cleanupIconEndEffect = isIconEndFn
    ? effect(() => remountIconEnd(readIconEnd()))
    : (remountIconEnd(readIconEnd()), undefined);

  // Skip when text/ariaLabel is a signal: initially-empty reactive labels would false-positive.
  if (
    import.meta.env?.DEV &&
    !isTextFn &&
    !isAriaLabelFn &&
    !el.hasAttribute('aria-label') &&
    (el.textContent ?? '').trim().length === 0
  ) {
    console.warn(
      `[<Button>] Button has no accessible name. Provide \`text\`/slot content or set \`ariaLabel\` for icon-only buttons.`
    );
  }

  return {
    el,
    destroy: () => {
      cleanupEffect?.();
      cleanupAriaLabelEffect?.();
      cleanupTextEffect?.();
      cleanupIconStartEffect?.();
      cleanupIconEndEffect?.();
      el.removeEventListener('click', blockClick, true);
      el.removeEventListener('click', clickHandler);
      if (keydownHandler) el.removeEventListener('keydown', keydownHandler);
      if (keyupHandler) el.removeEventListener('keyup', keyupHandler);
      iconStartHandle?.destroy();
      iconEndHandle?.destroy();
      destroyChildren?.();
      el.replaceChildren();
    },
  };
}
