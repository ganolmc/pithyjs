/** @codex
{
  "id": "pithy.design-system.motion.keyframes",
  "title": "Motion Keyframe Definitions",
  "category": "runtime"
}
*/

import { ANIMATION_PATTERNS, type AnimationPattern } from './_generated/tokens';

/**
 * Maps animation pattern names to their CSS @keyframes identifier
 */
export const KEYFRAME_NAMES: Record<AnimationPattern, string> = {
  'fade-in': 'pithy-fade-in',
  'fade-out': 'pithy-fade-out',
  'fade-scale-in': 'pithy-fade-scale-in',
  'slide-up': 'pithy-slide-up',
  'slide-down': 'pithy-slide-down',
  'slide-left': 'pithy-slide-left',
  'slide-right': 'pithy-slide-right',
  spin: 'pithy-spin',
};

/**
 * CSS @keyframes definitions as strings.
 * Keyframes reference motion distance/scale CSS variables so they
 * respond to theme changes without re-injection.
 */
/** @codexApi {"parent":"pithy.design-system.motion.keyframes","name":"KEYFRAMES","stability":"stable","signature":"Record<AnimationPattern, string>"} */
export const KEYFRAMES: Record<AnimationPattern, string> = {
  'fade-in': `@keyframes pithy-fade-in {
  from { opacity: 0; }
  to   { opacity: 1; }
}`,

  'fade-out': `@keyframes pithy-fade-out {
  from { opacity: 1; }
  to   { opacity: 0; }
}`,

  'fade-scale-in': `@keyframes pithy-fade-scale-in {
  from {
    opacity: 0;
    transform: translateY(var(--motion-distance-subtle)) scale(var(--motion-scale-subtle));
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}`,

  'slide-up': `@keyframes pithy-slide-up {
  from {
    opacity: 0;
    transform: translateY(var(--motion-distance-medium));
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}`,

  'slide-down': `@keyframes pithy-slide-down {
  from {
    opacity: 0;
    transform: translateY(calc(-1 * var(--motion-distance-medium)));
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}`,

  'slide-left': `@keyframes pithy-slide-left {
  from {
    opacity: 0;
    transform: translateX(var(--motion-distance-medium));
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}`,

  'slide-right': `@keyframes pithy-slide-right {
  from {
    opacity: 0;
    transform: translateX(calc(-1 * var(--motion-distance-medium)));
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}`,

  spin: `@keyframes pithy-spin {
  to { transform: rotate(360deg); }
}`,
};

/**
 * Inject all motion keyframes into a <style> element.
 * Idempotent — calling multiple times will not duplicate styles.
 *
 * @param target - Document to inject into (default: current document)
 * @returns The <style> element, or null in non-browser environments
 *
 * @example
 * import { injectKeyframes } from '@pithyjs/design-system/motion';
 * injectKeyframes(); // adds <style id="pithy-motion-keyframes"> to <head>
 */
/** @codexApi {"parent":"pithy.design-system.motion.keyframes","name":"injectKeyframes","stability":"stable","signature":"(target?: Document) => HTMLStyleElement | null"} */
export function injectKeyframes(target?: Document): HTMLStyleElement | null {
  if (typeof document === 'undefined' && !target) return null;

  const doc = target ?? document;
  const STYLE_ID = 'pithy-motion-keyframes';

  // Idempotent: don't inject twice
  const existing = doc.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (existing) return existing;

  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = ANIMATION_PATTERNS.map(p => KEYFRAMES[p]).join('\n\n');
  doc.head.appendChild(style);

  return style;
}

/**
 * Remove previously injected motion keyframes.
 *
 * @param target - Document to remove from (default: current document)
 */
/** @codexApi {"parent":"pithy.design-system.motion.keyframes","name":"removeKeyframes","stability":"stable","signature":"(target?: Document) => void"} */
export function removeKeyframes(target?: Document): void {
  if (typeof document === 'undefined' && !target) return;

  const doc = target ?? document;
  const el = doc.getElementById('pithy-motion-keyframes');
  if (el) el.remove();
}
