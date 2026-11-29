/** @codex
{
  "id": "pithy.ui-kit.callout",
  "title": "<Callout> Docs Component",
  "category": "feature",
  "risk": "low"
}
*/

import { captureChildren, declareSlots, readChildPayload } from '@pithyjs/core';
import { Button } from '../../actions/button/Button';
import { Icon } from '../icon/Icon';
import { Text } from '../text/Text';
import {
  TONES,
  TONE_ICON,
  TONE_LABEL,
  resolveTone,
  type Tone,
} from '../../../shared/feedback-tone';
import { FOCUSABLE_SELECTOR } from '../../../shared/focusable';

/**
 * Callout's supported tones — the shared feedback-tone vocabulary minus
 * `success` (a Toast/status outcome; docs asides use `tip` for suggestions).
 */
/** @codexApi {"parent":"pithy.ui-kit.callout","name":"CalloutTone","stability":"experimental","signature":"type CalloutTone = 'info' | 'tip' | 'warning' | 'danger'"} */
export type CalloutTone = Exclude<Tone, 'success'>;

/**
 * Tone spellings kept for backwards compatibility. `warn` was Callout's
 * original name for `warning`; persisted site-builder documents and app code
 * still carry it, so it stays assignable (and is normalised at runtime) instead
 * of silently degrading to `info`.
 *
 * @deprecated use `"warning"`.
 */
/** @codexApi {"parent":"pithy.ui-kit.callout","name":"DeprecatedCalloutTone","stability":"deprecated","signature":"type DeprecatedCalloutTone = 'warn'"} */
export type DeprecatedCalloutTone = 'warn';

/** @codexApi {"parent":"pithy.ui-kit.callout","name":"CalloutSize","stability":"experimental","signature":"type CalloutSize = 'md' | 'sm'"} */
export type CalloutSize = 'md' | 'sm';

/**
 * Body content for a callout. Strings are inserted as text (never HTML — avoids
 * injection and stray `{{ }}` interpolation); a `Node` is appended as-is; a
 * `{ el, destroy }` pair mounts a ui-kit component and its cleanup is tracked.
 */
/** @codexApi {"parent":"pithy.ui-kit.callout","name":"CalloutContent","stability":"experimental","signature":"type CalloutContent = string | Node | { el: HTMLElement | DocumentFragment; destroy?: () => void }"} */
export type CalloutContent =
  | string
  | Node
  | { el: HTMLElement | DocumentFragment; destroy?: () => void };

/** @codexApi {"parent":"pithy.ui-kit.callout","name":"CalloutProps","stability":"experimental","signature":"interface CalloutProps"} */
export interface CalloutProps {
  /** The callout body (required). */
  content: CalloutContent;
  /**
   * Semantic tone driving the accent color, default icon, and label.
   * Default `"info"`. `"warn"` is a deprecated alias for `"warning"` — still
   * honoured (persisted documents carry it) but DEV-warns.
   */
  tone?: CalloutTone | DeprecatedCalloutTone;
  /** Optional bold heading line above the body. */
  title?: string;
  /** Override the default tone icon with a named icon (resolved via the built-in fallback). */
  icon?: string;
  /** Density: `"md"` (default) or `"sm"` — a compact size for inline hints beside form fields. */
  size?: CalloutSize;
  /** Show a trailing dismiss (×) button that removes the callout when clicked. Default `false`. */
  dismissible?: boolean;
  /** Called when the dismiss button is clicked, just before the callout is torn down and removed. */
  onDismiss?: () => void;
  /** Accessible name for the callout container. */
  ariaLabel?: string;
}

// Derived from the shared TONES rather than restated, so a tone added to the
// foundation can never be type-legal here while the runtime check rejects it.
const CALLOUT_TONES: readonly CalloutTone[] = TONES.filter(
  (t): t is CalloutTone => t !== 'success'
);

const SIZES: readonly CalloutSize[] = ['md', 'sm'];

/** Buffer (ms) added to the computed exit duration so the safety-net timer
 *  always fires *after* the real `transitionend`, never before it. */
const EXIT_BUFFER_MS = 50;

/** Fallback exit timeout (ms) when the computed transition duration is
 *  unavailable (e.g. jsdom, where the animated dismiss path is not reached). */
const EXIT_FALLBACK_MS = 300;

/** Largest time (ms) in a comma-separated CSS time list (`transition-duration`
 *  / `transition-delay`), normalising `s`/`ms` units. */
const maxTimeMs = (list: string): number =>
  list.split(',').reduce((max, raw) => {
    const n = parseFloat(raw);
    if (!Number.isFinite(n)) return max;
    return Math.max(max, /ms\s*$/.test(raw) ? n : n * 1000);
  }, 0);

/** Safety-net timeout for the dismiss animation, derived from the element's
 *  computed transition duration + delay so it stays aligned with the CSS even
 *  if the motion tokens change. Falls back to a constant when styles are
 *  unresolved. */
const exitTimeout = (node: HTMLElement): number => {
  if (typeof getComputedStyle !== 'function') return EXIT_FALLBACK_MS;
  const cs = getComputedStyle(node);
  const ms = maxTimeMs(cs.transitionDuration) + maxTimeMs(cs.transitionDelay);
  return ms > 0 ? ms + EXIT_BUFFER_MS : EXIT_FALLBACK_MS;
};

/**
 * Mount callout content into a host element. Mirrors the `<Tabs>` panel-mount
 * contract: strings become text, Nodes are appended, and `{ el, destroy }`
 * components are appended with their `destroy` tracked for teardown.
 */
function mountContent(
  content: CalloutContent,
  into: HTMLElement,
  disposers: Array<() => void>
): void {
  if (typeof content === 'string') {
    into.textContent = content;
  } else if (content instanceof Node) {
    into.appendChild(content);
  } else if (content && typeof content === 'object' && 'el' in content) {
    into.appendChild(content.el);
    if (typeof content.destroy === 'function') disposers.push(content.destroy);
  }
}

/**
 * Static, tone-driven admonition container for docs pages.
 *
 * - Renders a `role="note"` region with a decorative leading tone icon, a
 *   visually-hidden tone label (so the tone is never conveyed by color alone),
 *   an optional bold title, and the body content.
 * - The accent color, tinted surface, and default icon are chosen from `tone`
 *   (`info` | `tip` | `warning` | `danger`); `icon` overrides the default glyph.
 * - Icons resolve via the built-in fallback, so no app sprite setup is needed.
 * - Body content follows the `<Tabs>` union: string (inserted as text), `Node`,
 *   or a `{ el, destroy }` ui-kit component whose cleanup is chained.
 * - `size="sm"` renders a compact variant for inline hints beside form fields.
 * - `dismissible` adds a trailing × button that tears down and removes the
 *   callout (firing `onDismiss` first).
 * - `destroy()` drains every disposer (child-content destroyers included) and
 *   empties the DOM; a second call is a no-op. Called while a dismiss animation
 *   is in flight, it finalizes that exit (fires `onDismiss` and removes the
 *   node) rather than stranding a collapsed element in the layout.
 *
 * @param props - {@link CalloutProps}
 * @returns The callout element and its `destroy` teardown.
 *
 * @example
 * ```ts
 * const { el, destroy } = Callout({
 *   tone: 'warning',
 *   title: 'Heads up',
 *   content: 'This API is experimental and may change.',
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.callout","name":"Callout","stability":"experimental","signature":"(props: CalloutProps) => { el: HTMLElement; destroy: () => void }"} */
export function Callout({
  content,
  tone = 'info',
  title,
  icon,
  size = 'md',
  dismissible = false,
  onDismiss,
  ariaLabel,
}: CalloutProps): { el: HTMLElement; destroy: () => void } {
  const disposers: Array<() => void> = [];

  const safeTone = resolveTone<CalloutTone>(tone, {
    valid: CALLOUT_TONES,
    component: '[<Callout>]',
  });

  const safeSize: CalloutSize = SIZES.includes(size) ? size : 'md';
  if (import.meta.env?.DEV && !SIZES.includes(size)) {
    console.warn(
      `[<Callout>] Invalid size: "${size}". Expected one of: ${SIZES.join(
        ', '
      )}. Falling back to "md".`
    );
  }

  // Claim any projected children BEFORE constructing inner components. Callout
  // takes its body from `content`, not from children — but if the ambient
  // `__childAstNodes` context is left live, the first inner component that calls
  // renderChildren() (Icon, then Button) adopts them: the tone glyph is dropped
  // (Icon's children branch skips sprite resolution) and the nodes are duplicated
  // into the dismiss button. captureChildren() consumes and clears the context.
  // Only when there is an actual payload addressed to THIS call — the registry
  // injection, or a non-empty `__childAstNodes`. A bare `__pithyComponentContext`
  // is not that signal: bindComponentsTags sets it for the whole duration of
  // every `componentFn(props)`, so a parent composing a callout imperatively
  // (`const note = Callout({ content })`) would have its own context consumed and
  // cleared here — emptying its `<slot>` and dropping its html() scope. It also
  // keeps a direct `Callout({...})` call free of renderChildren()'s "Called
  // outside component render context" DEV warning. Torn down immediately rather
  // than deferred to `disposers`: Callout never renders the captured fragment,
  // so retaining it would keep the compiled bindings (and any reactive effects
  // in them) alive for no benefit.
  const { astNodes, projected, slot, named } = readChildPayload();
  if (projected || astNodes || slot) {
    captureChildren().destroy();
  } else if (named) {
    // Named-only content may be an ambient parent's: mark it read, never consume it.
    declareSlots();
  }

  const el = document.createElement('div');
  el.classList.add('ui-callout');
  // A title switches the chip from center- to top-alignment (chip meets the
  // title's cap height instead of a single text line).
  if (title) el.classList.add('ui-callout-titled');
  el.setAttribute('data-tone', safeTone);
  el.setAttribute('data-size', safeSize);
  el.setAttribute('role', 'note');
  // Trim and only set a non-empty accessible name — a whitespace-only aria-label
  // is an a11y anti-pattern (an "empty" accessible name).
  const trimmedLabel = ariaLabel?.trim();
  if (trimmedLabel) {
    el.setAttribute('aria-label', trimmedLabel);
  } else if (import.meta.env?.DEV && ariaLabel !== undefined) {
    console.warn(
      '[<Callout>] ariaLabel is empty or whitespace-only; ignoring it.'
    );
  }

  // Leading tone icon in a tinted chip — decorative (aria-hidden). The tone is
  // conveyed to assistive tech by the visually-hidden label below, not by this
  // icon or its color. The chip is the tone's "anchor" (tinted bg + tone glyph).
  // The compact size drops the glyph to `sm` so the chip stays proportional.
  const chip = document.createElement('span');
  chip.className = 'ui-callout-chip';
  const iconResult = Icon({
    // Trim before the fallback: a whitespace-only override is truthy, and Icon
    // trims it to undefined internally — resolveIconSvg(undefined) then bails
    // before its missing-icon warning, leaving an empty chip and silently losing
    // the shape cue that keeps tone non-color-only (WCAG 1.4.1).
    name: icon?.trim() || TONE_ICON[safeTone],
    size: safeSize === 'sm' ? 'sm' : 'md',
    decorative: true,
  });
  disposers.push(iconResult.destroy);
  chip.appendChild(iconResult.el);
  el.appendChild(chip);

  const main = document.createElement('div');
  main.classList.add('ui-callout-main');
  el.appendChild(main);

  // Visually-hidden tone prefix — must precede the title/body in DOM order so a
  // screen reader announces the tone before the message.
  const toneLabel = document.createElement('span');
  toneLabel.className = 'ui-callout-tone';
  toneLabel.textContent = `${TONE_LABEL[safeTone]}:`;
  main.appendChild(toneLabel);

  // Optional bold title. Composed from <Text as="strong"> — never innerHTML, so
  // any markup or `{{ }}` in the title stays literal.
  if (title) {
    const titleResult = Text({
      text: title,
      as: 'strong',
      size: 'lg',
      weight: 'semibold',
      class: 'ui-callout-title',
    });
    disposers.push(titleResult.destroy);
    main.appendChild(titleResult.el);
  }

  const body = document.createElement('div');
  body.classList.add('ui-callout-body');
  mountContent(content, body, disposers);
  main.appendChild(body);

  // Drain every disposer even if one throws — a throwing content destroy must
  // not strand the icon/title/button cleanup. Idempotent: a second call is a
  // no-op (disposers are cleared), so destroy()-after-dismiss is safe.
  const teardown = (): void => {
    for (const dispose of disposers) {
      try {
        dispose();
      } catch (err) {
        if (import.meta.env?.DEV) {
          console.error('[<Callout>] a disposer threw during teardown', err);
        }
      }
    }
    disposers.length = 0;
    el.replaceChildren();
  };

  // Fire onDismiss, tear down, and remove the callout from the DOM. Idempotent
  // via the `dismissing` guard so a double-click or a mid-animation destroy()
  // can't run it twice. A throwing onDismiss must not strand the DOM/disposers,
  // so cleanup runs in `finally`.
  // Move focus off the callout before it leaves the DOM. Destroying the focused
  // dismiss button drops focus to <body>, so the next Tab restarts from the top
  // of the page (WCAG 2.4.3). Prefer the next focusable in DOM order so the user
  // continues where they were; fall back to the previous one.
  const restoreFocus = (): void => {
    const active = document.activeElement;
    if (!active || !el.contains(active)) return;
    const outside = Array.from(
      document.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
    ).filter(node => !el.contains(node));
    const following = outside.find(
      node =>
        !!(el.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)
    );
    const target = following ?? outside[outside.length - 1];
    target?.focus?.();
  };

  const removeCallout = (): void => {
    try {
      restoreFocus();
      onDismiss?.();
    } catch (err) {
      if (import.meta.env?.DEV) {
        console.error('[<Callout>] onDismiss threw; tearing down anyway', err);
      }
    } finally {
      teardown();
      el.remove();
    }
  };

  // Animate the callout out on dismiss: pin its current height, then collapse
  // max-block-size + opacity to zero on the next frame so siblings slide up.
  // Honors reduced-motion (removes instantly) and falls back to a timer if
  // transitionend never fires.
  let dismissing = false;
  // Set while an exit animation is in flight. Deliberately NOT in `disposers`:
  // teardown() drains those, so a destroy() mid-flight would only cancel the
  // timer/listener and strand a zero-height node (holding its layout slot plus
  // the negative gap margin) forever. `destroy` below completes the exit instead.
  let finishExit: (() => void) | null = null;

  const dismiss = (): void => {
    if (dismissing) return;
    dismissing = true;

    const reduce =
      typeof matchMedia === 'function' &&
      matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Nothing to collapse when reduced-motion is on or the element has no
    // layout height (detached / display:none / jsdom) — remove instantly.
    if (reduce || el.getBoundingClientRect().height === 0) {
      removeCallout();
      return;
    }

    let done = false;
    // Holder so `finish` (defined before the timer is scheduled) can clear it.
    const safety: { timer?: ReturnType<typeof setTimeout> } = {};
    const finish = (): void => {
      if (done) return;
      done = true;
      if (safety.timer !== undefined) clearTimeout(safety.timer);
      el.removeEventListener('transitionend', onEnd);
      finishExit = null;
      removeCallout();
    };
    finishExit = finish;
    // Key off opacity — its transitionend property name is unambiguous (logical
    // block-size can report as either "block-size" or "height" across engines)
    // and it shares the same duration as the collapse.
    function onEnd(e: TransitionEvent): void {
      if (e.target === el && e.propertyName === 'opacity') finish();
    }

    // Removing a gapped flex item also removes exactly one gap along the
    // container's main axis. Collapse that gap in sync so the layout reaches its
    // final position instead of jumping when the element is removed.
    //
    // The axis matters: `gap` sets BOTH row-gap and column-gap, so a row-direction
    // container spaces its items with column-gap and must be compensated with an
    // INLINE margin — using row-gap/block margin there would offset the item
    // vertically out of its flex line while leaving the real gap uncollapsed.
    // Grid is skipped entirely: removing a grid item reflows the tracks, which a
    // single margin cannot represent.
    const rendered = (node: Element | null): boolean =>
      !!node && getComputedStyle(node).display !== 'none';
    const nearestSibling = (
      dir: 'nextElementSibling' | 'previousElementSibling'
    ): Element | null => {
      let node = el[dir];
      while (node && !rendered(node)) node = node[dir];
      return node;
    };

    let gap = 0;
    let marginSide:
      | 'marginBlockStart'
      | 'marginBlockEnd'
      | 'marginInlineStart'
      | 'marginInlineEnd'
      | null = null;
    const parent = el.parentElement;
    if (parent) {
      const pcs = getComputedStyle(parent);
      if (/\bflex\b/.test(pcs.display)) {
        const isColumn = (pcs.flexDirection || 'row').startsWith('column');
        const raw = parseFloat(isColumn ? pcs.rowGap : pcs.columnGap);
        // Only compensate when a *rendered* sibling was actually separated by
        // that gap — a sole child (or one whose siblings are display:none)
        // contributes none, and a negative margin there over-collapses the
        // layout and snaps back on removal.
        const next = nearestSibling('nextElementSibling');
        const prev = nearestSibling('previousElementSibling');
        if (Number.isFinite(raw) && raw > 0 && (next || prev)) {
          gap = raw;
          marginSide = isColumn
            ? next
              ? 'marginBlockEnd'
              : 'marginBlockStart'
            : next
              ? 'marginInlineEnd'
              : 'marginInlineStart';
        }
      }
    }

    // Pin the current border-box height, then collapse everything to a true zero
    // footprint next frame: block-size (max-block-size does not constrain a flex
    // item), padding, and border all → 0, plus the negative gap margin.
    el.style.blockSize = `${el.getBoundingClientRect().height}px`;
    el.classList.add('ui-callout-dismissing');
    requestAnimationFrame(() => {
      // The exit may have been finalized (destroy()) before this frame ran.
      if (done) return;
      el.style.blockSize = '0px';
      el.style.paddingBlock = '0px';
      el.style.borderBlockWidth = '0px';
      el.style.opacity = '0';
      if (marginSide && gap > 0) el.style[marginSide] = `-${gap}px`;
    });
    el.addEventListener('transitionend', onEnd);
    // Safety net: transitionend can be missed (e.g. tab hidden mid-animation).
    // Derived from the element's own transition duration so it stays aligned
    // with the CSS if the motion tokens change.
    safety.timer = setTimeout(finish, exitTimeout(el));
  };

  // Trailing dismiss (×) button. Composes <Button variant="ghost"> so it inherits
  // the design-system focus ring and hit target; icon-only, so it carries an
  // aria-label. Clicking animates the callout out, fires onDismiss, then removes it.
  if (dismissible) {
    const dismissBtn = Button({
      variant: 'ghost',
      size: 'sm',
      iconStart: 'close',
      ariaLabel: 'Dismiss',
      onClick: dismiss,
    });
    if (dismissBtn.el instanceof HTMLElement) {
      dismissBtn.el.classList.add('ui-callout-dismiss');
    }
    disposers.push(dismissBtn.destroy);
    el.appendChild(dismissBtn.el);
  }

  return {
    el,
    destroy: (): void => {
      // Finalize an in-flight exit rather than just cancelling it: draining the
      // disposers alone would leave the collapsed node in the DOM (and in the
      // layout) permanently, with onDismiss never fired.
      if (finishExit) {
        finishExit();
        return;
      }
      teardown();
    },
  };
}
