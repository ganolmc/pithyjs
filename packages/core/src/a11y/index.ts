/** @codex
{
  "id": "pithy.a11y",
  "title": "Accessibility Utilities - WCAG 2.1 AA+ Support",
  "category": "feature"
}
*/

// Focus Trap
export {
  FocusTrap,
  createFocusTrap,
  lockScroll,
  unlockScroll,
  type FocusTrapOptions,
} from './focus-trap';

// Skip Link
export {
  SkipLink,
  SkipLinks,
  type SkipLinkOptions,
  type SkipLinkResult,
} from './skip-link';

// Roving Tabindex
export {
  RovingTabindex,
  createRovingTabindex,
  type RovingTabindexOptions,
} from './roving-tabindex';

// Keyboard Utilities
export {
  isKey,
  isActivationKey,
  onEscape,
  onEnter,
  onSpace,
  onActivation,
  onArrowKeys,
  hasModifierKeys,
  onKeyboardShortcut,
  makeKeyboardAccessible,
  type ArrowKeyHandlers,
  type KeyboardHandler,
  type KeyboardHandlerOptions,
} from './keyboard-utils';
