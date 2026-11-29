/** @codex
{
  "id": "pithy.ui-kit.animate-in",
  "title": "Entrance Animation Helper",
  "category": "runtime"
}
*/

import {
  ANIMATION_PATTERNS,
  type AnimationPattern,
} from '@pithyjs/design-system';

/**
 * Static map from animation pattern to its utility class name.
 * Written as literals so the design-system JIT scanner can detect every
 * class during source scanning — do NOT replace with template literals.
 */
const ANIMATE_CLASS: Record<AnimationPattern, string> = {
  'fade-in': 'u-animate-fade-in',
  'fade-out': 'u-animate-fade-out',
  'fade-scale-in': 'u-animate-fade-scale-in',
  'slide-up': 'u-animate-slide-up',
  'slide-down': 'u-animate-slide-down',
  'slide-left': 'u-animate-slide-left',
  'slide-right': 'u-animate-slide-right',
  spin: 'u-animate-spin',
};

/**
 * Apply a design-system animation to an element.
 *
 * Despite the name, this helper supports **all** animation patterns defined in
 * `ANIMATION_PATTERNS` — entrance (`fade-in`, `slide-up`, …), exit (`fade-out`),
 * and continuous (`spin`). The name `animateIn` reflects the most common usage
 * (entrance animations); a future `applyAnimation` alias may be added.
 *
 * Adds the appropriate `.u-animate-*` utility class from the design system.
 * Animations are automatically disabled when `prefers-reduced-motion: reduce`
 * is active (handled by the design system's motion tokens, which zero out
 * durations — no JS-level media query check is needed).
 *
 * @param el - The element to animate
 * @param rawPattern - Animation pattern from design system tokens (default: `"fade-in"`)
 * @returns A cleanup function that removes the animation class
 *
 * @example
 * ```ts
 * const cleanup = animateIn(el);
 * // later, in destroy():
 * cleanup();
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.animate-in","name":"animateIn","stability":"stable","signature":"(el: Element | null | undefined, pattern?: AnimationPattern) => () => void"} */
export function animateIn(
  el: Element | null | undefined,
  rawPattern: AnimationPattern = 'fade-in'
): () => void {
  // Guard: no element — return no-op cleanup
  if (!el || !(el instanceof Element)) {
    if (import.meta.env?.DEV) {
      console.warn(
        `[animateIn] Expected an Element but received ${el === null ? 'null' : typeof el}. Animation skipped.`
      );
    }
    return () => {};
  }

  const validPattern = (ANIMATION_PATTERNS as readonly string[]).includes(
    rawPattern
  );

  if (import.meta.env?.DEV) {
    if (!validPattern) {
      const valid = ANIMATION_PATTERNS.join(', ');
      console.warn(
        `[animateIn] Invalid pattern: "${rawPattern}". Expected one of: ${valid}. Falling back to "fade-in".`
      );
    }
  }

  const pattern = validPattern ? rawPattern : 'fade-in';
  const cls = ANIMATE_CLASS[pattern];
  el.classList.add(cls);

  return () => {
    el.classList.remove(cls);
  };
}
