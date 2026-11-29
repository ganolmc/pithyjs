/** @codex
{
  "id": "pithy.ui-kit.show",
  "title": "<Show> Structural Component",
  "category": "feature"
}
*/

import { isSignal, type Signal } from '@pithyjs/signals';
import { html } from '@pithyjs/core';

/** @codexApi {"parent":"pithy.ui-kit.show","name":"ShowProps","stability":"stable","signature":"interface ShowProps"} */
export interface ShowProps {
  /** Reactive signal or static boolean controlling visibility */
  when: Signal<unknown> | unknown;
}

/**
 * Conditionally renders children when `when` is truthy.
 * Renders `slot="fallback"` children when falsy.
 *
 * Delegates entirely to @if/@else and content projection —
 * the existing framework handles reactivity, teardown, rebuild,
 * and cleanup.
 *
 * @example
 * ```html
 * <Show when="isVisible">
 *   <p>Visible content</p>
 *   <p slot="fallback">Hidden — fallback content</p>
 * </Show>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.show","name":"Show","stability":"stable","signature":"(props: ShowProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function Show({ when }: ShowProps): {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
} {
  const condition = isSignal(when) ? when : () => !!when;

  return html`
    <div @if="condition()"><slot></slot></div>
    <div @else><slot name="fallback"></slot></div>
  `;
}
