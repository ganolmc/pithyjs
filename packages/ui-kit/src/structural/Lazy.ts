/** @codex
{
  "id": "pithy.ui-kit.lazy",
  "title": "<Lazy> Structural Component",
  "category": "feature"
}
*/

import { isSignal, type Signal } from '@pithyjs/signals';
import { html, type LazyHandle } from '@pithyjs/core';

/** @codexApi {"parent":"pithy.ui-kit.lazy","name":"LazyProps","stability":"stable","signature":"interface LazyProps"} */
export interface LazyProps {
  /** Lazy handle created by lazy() — required */
  load: LazyHandle<unknown>;
  /** Trigger mode: 'visible' (default) loads on viewport entry, 'when' loads on condition */
  trigger?: 'visible' | 'when';
  /** Condition for trigger='when' — accepts Signal<boolean> or static boolean */
  when?: Signal<boolean> | boolean;
}

/**
 * Lazy-loads a component using the existing @defer directive.
 *
 * Delegates entirely to @defer + content projection —
 * the existing framework handles IntersectionObserver, loading,
 * timeout, retry, error boundaries, and cleanup.
 *
 * @example
 * ```html
 * <Lazy load="HeavyChart" trigger="'visible'">
 *   <div slot="placeholder">Loading chart...</div>
 *   <div slot="error">Failed to load</div>
 * </Lazy>
 *
 * <Lazy load="ExpensiveTab" trigger="'when'" when="isTabVisible">
 *   <span slot="placeholder">Loading...</span>
 * </Lazy>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.lazy","name":"Lazy","stability":"stable","signature":"(props: LazyProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function Lazy({
  load,
  trigger = 'visible',
  when = undefined,
}: LazyProps): { el: HTMLElement | DocumentFragment; destroy: () => void } {
  if (trigger === 'when') {
    const whenCondition =
      when !== undefined ? (isSignal(when) ? when : () => !!when) : () => false;

    return html`
      <div @defer="when" @load="load" @when="whenCondition()">
        <slot name="placeholder"></slot>
        <slot name="error"></slot>
      </div>
    `;
  }

  return html`
    <div @defer="visible" @load="load">
      <slot name="placeholder"></slot>
      <slot name="error"></slot>
    </div>
  `;
}
