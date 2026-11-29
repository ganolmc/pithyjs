/** @codex { "id": "pithy.ui-kit.section-entrance", "title": "Section Entrance Animations", "category": "runtime" } */

import { isSSRMode } from '@pithyjs/core';

import { getEntranceConfig } from '../shared/entrance-config';

const ENTER_CLASS = {
  subtle: 'ui-section-enter-subtle',
  expressive: 'ui-section-enter-expressive',
  standard: 'ui-section-enter',
} as const;

const STAGGER_CLASS = 'ui-section-stagger';
const VISIBLE_CLASS = 'ui-section-visible';

/** @codexApi {"parent":"pithy.ui-kit.section-entrance","name":"ENTRANCE_CLASSES","stability":"stable","signature":"readonly string[]"} */
export const ENTRANCE_CLASSES: readonly string[] = [
  ENTER_CLASS.subtle,
  ENTER_CLASS.expressive,
  ENTER_CLASS.standard,
  STAGGER_CLASS,
  VISIBLE_CLASS,
];

/**
 * Applies scroll-triggered entrance animation to an element.
 * Uses IntersectionObserver to add `.ui-section-visible` when
 * the element enters the viewport. Respects prefers-reduced-motion
 * via CSS (see _section-base.scss).
 *
 * Reads the global EntranceConfig to determine animation behavior:
 * - "none"       → no-op (returns immediately)
 * - "subtle"     → fade only (adds .ui-section-enter-subtle)
 * - "standard"   → fade + slide (adds .ui-section-enter)
 * - "expressive" → fade + slide + scale (adds .ui-section-enter-expressive)
 *
 * Stagger is only applied in "standard" and "expressive" presets.
 *
 * No-ops during a static render (`isSSRMode()`), adding none of
 * `ENTRANCE_CLASSES` and constructing no observer, so a zero-script page ships
 * without the `opacity: 0` that has no script left to reveal it.
 *
 * Stated in terms of the CLASSES on purpose: that is the whole of what this
 * no-op controls. Collapsed state gated on something else — an
 * `[data-entrance]` attribute, say — is untouched by it and would stay hidden.
 * Section CSS must therefore gate its hidden state on these classes; the
 * expressive hero rules were moved onto `.ui-section-enter-expressive` for
 * exactly this reason (`hero-section.scss`). Anyone adding preset CSS should
 * read this as "no class is added", not as "the section is visible whatever
 * you write".
 *
 * @returns cleanup function to disconnect the observer
 */
/** @codexApi {"parent":"pithy.ui-kit.section-entrance","name":"ObserveEntranceOptions","stability":"stable","signature":"interface ObserveEntranceOptions"} */
export interface ObserveEntranceOptions {
  /** Enable staggered entrance for child elements */
  stagger?: boolean;
  /** IntersectionObserver threshold (default: 0.15) */
  threshold?: number;
}

/** @codexApi {"parent":"pithy.ui-kit.section-entrance","name":"observeEntrance","stability":"stable","signature":"(el: HTMLElement, options?: { stagger?: boolean; threshold?: number }) => () => void"} */
export function observeEntrance(
  el: HTMLElement,
  options?: ObserveEntranceOptions
): () => void {
  // Static-render guard (BUG-010).
  //
  // `isSSRMode()` FIRST, and read at CALL time — never hoisted into a module
  // const. `@pithyjs/ssr`'s setupEnvironment() installs a happy-dom window on
  // globalThis (IntersectionObserver and requestAnimationFrame included) and
  // flips `__PITHY_SSR__` per render while this module stays cached for the
  // whole process, so neither the `typeof` checks below nor a deferred rAF can
  // see a server render. Without this clause the enter class (opacity: 0) is
  // serialized into the emitted HTML while `.ui-section-visible` — which only
  // ever arrives from the observer callback — is not, leaving the band
  // permanently invisible on a zero-script static page.
  //
  // The `typeof` checks stay as the genuine bare-Node fallback (no SSR
  // environment installed at all).
  if (
    isSSRMode() ||
    typeof window === 'undefined' ||
    typeof IntersectionObserver === 'undefined'
  ) {
    return () => {};
  }

  const { preset } = getEntranceConfig();

  // "none" → no entrance animation at all
  if (preset === 'none') {
    return () => {};
  }

  const threshold = options?.threshold ?? 0.15;

  // Apply the appropriate enter class based on preset
  if (preset === 'subtle') {
    el.classList.add(ENTER_CLASS.subtle);
  } else if (preset === 'expressive') {
    el.classList.add(ENTER_CLASS.expressive);
  } else {
    el.classList.add(ENTER_CLASS.standard);
  }

  // Stagger only in standard and expressive presets
  if (options?.stagger && preset !== 'subtle') {
    el.classList.add(STAGGER_CLASS);
  }

  let disposed = false;

  const observer = new IntersectionObserver(
    entries => {
      if (disposed) return;
      for (const entry of entries) {
        if (entry.isIntersecting) {
          el.classList.add(VISIBLE_CLASS);
          observer.disconnect();
        }
      }
    },
    { threshold }
  );

  // Defer observe to next microtask so the element is connected to the DOM
  // when the observer first checks visibility. This ensures the above-the-fold
  // fast path works (observer fires asynchronously for already-visible elements).
  queueMicrotask(() => {
    if (disposed) return;
    observer.observe(el);
  });

  return () => {
    disposed = true;
    observer.disconnect();
  };
}
