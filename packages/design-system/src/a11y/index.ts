/** @codex
{
  "id": "pithy.design-system.a11y",
  "title": "Accessibility & Interaction System",
  "category": "feature"
}
*/

/**
 * @pithyjs/design-system/a11y
 *
 * Accessibility and interaction token system providing consistent control sizes,
 * focus indicators, interaction states, and OS preference detection.
 *
 * @example
 * // Basic usage
 * import { initA11y } from '@pithyjs/design-system/a11y';
 *
 * initA11y({ preset: 'strict' });
 *
 * @example
 * // CSS usage
 * .button {
 *   min-width: var(--control-min-width);
 *   min-height: var(--control-min-height);
 *   padding: var(--control-padding-y) var(--control-padding-x);
 * }
 *
 * @packageDocumentation
 */

// =============================================================================
// PUBLIC API
// =============================================================================

// Core Types
export type { A11yOptions, A11yState } from './types';
export type { A11yPreset, ControlSize, FocusMode } from './_generated/tokens';

// A11y Manager - Primary API
export { initA11y, destroyA11y, getA11yManager } from './a11y-manager';
