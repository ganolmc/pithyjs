/** @codex
{
  "id": "pithy.a11y.keyboard-utils",
  "title": "Keyboard Event Utilities - Common Keyboard Patterns",
  "category": "feature"
}
*/

/**
 * Keyboard Event Handler Options
 */
export interface KeyboardHandlerOptions {
  /** Prevent default browser behavior (default: true) */
  preventDefault?: boolean;
  /** Stop event propagation (default: false) */
  stopPropagation?: boolean;
  /** Only trigger if no modifier keys are pressed (default: false) */
  noModifiers?: boolean;
}

/**
 * Keyboard Event Handler
 */
export type KeyboardHandler = (event: KeyboardEvent) => void;

/**
 * Arrow Key Handler Map
 */
export interface ArrowKeyHandlers {
  up?: KeyboardHandler;
  down?: KeyboardHandler;
  left?: KeyboardHandler;
  right?: KeyboardHandler;
}

/** @codexApi {"parent":"pithy.a11y.keyboard-utils","name":"isKey","stability":"stable","signature":"(event: KeyboardEvent, key: string) => boolean"} */
/**
 * Check if a keyboard event matches a specific key
 *
 * @example
 * ```typescript
 * element.addEventListener('keydown', (e) => {
 *   if (isKey(e, 'Escape')) {
 *     closeModal();
 *   }
 * });
 * ```
 */
export function isKey(event: KeyboardEvent, key: string): boolean {
  return event.key === key || event.code === key;
}

/** @codexApi {"parent":"pithy.a11y.keyboard-utils","name":"isActivationKey","stability":"stable","signature":"(event: KeyboardEvent) => boolean"} */
/**
 * Check if keyboard event is an activation key (Enter or Space)
 * Used for custom interactive elements (buttons, links, etc.)
 *
 * @example
 * ```typescript
 * element.addEventListener('keydown', (e) => {
 *   if (isActivationKey(e)) {
 *     handleClick();
 *   }
 * });
 * ```
 */
export function isActivationKey(event: KeyboardEvent): boolean {
  return isKey(event, 'Enter') || isKey(event, ' ') || isKey(event, 'Space');
}

/** @codexApi {"parent":"pithy.a11y.keyboard-utils","name":"onEscape","stability":"stable","signature":"(handler: KeyboardHandler, options?: KeyboardHandlerOptions) => () => void"} */
/**
 * Handle Escape key press
 * Commonly used to close modals, dropdowns, tooltips, etc.
 *
 * @example
 * ```typescript
 * const cleanup = onEscape(() => {
 *   closeModal();
 * });
 * ```
 */
export function onEscape(
  handler: KeyboardHandler,
  options: KeyboardHandlerOptions = {}
): () => void {
  const {
    preventDefault = true,
    stopPropagation = false,
    noModifiers = true,
  } = options;

  const listener = (event: KeyboardEvent) => {
    if (!isKey(event, 'Escape')) return;

    // Skip if modifiers are pressed and noModifiers is true
    if (noModifiers && hasModifierKeys(event)) return;

    if (preventDefault) event.preventDefault();
    if (stopPropagation) event.stopPropagation();

    handler(event);
  };

  document.addEventListener('keydown', listener);

  // Return cleanup function
  return () => {
    document.removeEventListener('keydown', listener);
  };
}

/** @codexApi {"parent":"pithy.a11y.keyboard-utils","name":"onEnter","stability":"stable","signature":"(element: HTMLElement, handler: KeyboardHandler, options?: KeyboardHandlerOptions) => () => void"} */
/**
 * Handle Enter key press
 *
 * @example
 * ```typescript
 * const cleanup = onEnter(inputElement, (e) => {
 *   submitForm();
 * });
 * ```
 */
export function onEnter(
  element: HTMLElement,
  handler: KeyboardHandler,
  options: KeyboardHandlerOptions = {}
): () => void {
  const {
    preventDefault = true,
    stopPropagation = false,
    noModifiers = false,
  } = options;

  const listener = (event: KeyboardEvent) => {
    if (!isKey(event, 'Enter')) return;

    // Skip if modifiers are pressed and noModifiers is true
    if (noModifiers && hasModifierKeys(event)) return;

    if (preventDefault) event.preventDefault();
    if (stopPropagation) event.stopPropagation();

    handler(event);
  };

  element.addEventListener('keydown', listener);

  // Return cleanup function
  return () => {
    element.removeEventListener('keydown', listener);
  };
}

/** @codexApi {"parent":"pithy.a11y.keyboard-utils","name":"onSpace","stability":"stable","signature":"(element: HTMLElement, handler: KeyboardHandler, options?: KeyboardHandlerOptions) => () => void"} */
/**
 * Handle Space key press
 * Note: Space typically triggers on keydown for consistency with Enter
 *
 * @example
 * ```typescript
 * const cleanup = onSpace(buttonElement, (e) => {
 *   toggleState();
 * });
 * ```
 */
export function onSpace(
  element: HTMLElement,
  handler: KeyboardHandler,
  options: KeyboardHandlerOptions = {}
): () => void {
  const {
    preventDefault = true,
    stopPropagation = false,
    noModifiers = true,
  } = options;

  const listener = (event: KeyboardEvent) => {
    if (!isKey(event, ' ') && !isKey(event, 'Space')) return;

    // Skip if modifiers are pressed and noModifiers is true
    if (noModifiers && hasModifierKeys(event)) return;

    if (preventDefault) event.preventDefault();
    if (stopPropagation) event.stopPropagation();

    handler(event);
  };

  element.addEventListener('keydown', listener);

  // Return cleanup function
  return () => {
    element.removeEventListener('keydown', listener);
  };
}

/** @codexApi {"parent":"pithy.a11y.keyboard-utils","name":"onActivation","stability":"stable","signature":"(element: HTMLElement, handler: KeyboardHandler, options?: KeyboardHandlerOptions) => () => void"} */
/**
 * Handle activation keys (Enter or Space)
 * Used for custom buttons, links, and other interactive elements
 *
 * @example
 * ```typescript
 * const cleanup = onActivation(customButton, (e) => {
 *   performAction();
 * });
 * ```
 */
export function onActivation(
  element: HTMLElement,
  handler: KeyboardHandler,
  options: KeyboardHandlerOptions = {}
): () => void {
  const {
    preventDefault = true,
    stopPropagation = false,
    noModifiers = true,
  } = options;

  const listener = (event: KeyboardEvent) => {
    if (!isActivationKey(event)) return;

    // Skip if modifiers are pressed and noModifiers is true
    if (noModifiers && hasModifierKeys(event)) return;

    if (preventDefault) event.preventDefault();
    if (stopPropagation) event.stopPropagation();

    handler(event);
  };

  element.addEventListener('keydown', listener);

  // Return cleanup function
  return () => {
    element.removeEventListener('keydown', listener);
  };
}

/** @codexApi {"parent":"pithy.a11y.keyboard-utils","name":"onArrowKeys","stability":"stable","signature":"(element: HTMLElement, handlers: ArrowKeyHandlers, options?: KeyboardHandlerOptions) => () => void"} */
/**
 * Handle arrow key navigation
 *
 * @example
 * ```typescript
 * const cleanup = onArrowKeys(container, {
 *   up: () => selectPreviousItem(),
 *   down: () => selectNextItem(),
 *   left: () => navigateLeft(),
 *   right: () => navigateRight(),
 * });
 * ```
 */
export function onArrowKeys(
  element: HTMLElement,
  handlers: ArrowKeyHandlers,
  options: KeyboardHandlerOptions = {}
): () => void {
  const {
    preventDefault = true,
    stopPropagation = false,
    noModifiers = true,
  } = options;

  const listener = (event: KeyboardEvent) => {
    // Skip if modifiers are pressed and noModifiers is true
    if (noModifiers && hasModifierKeys(event)) return;

    let handler: KeyboardHandler | undefined;

    switch (event.key) {
      case 'ArrowUp':
        handler = handlers.up;
        break;
      case 'ArrowDown':
        handler = handlers.down;
        break;
      case 'ArrowLeft':
        handler = handlers.left;
        break;
      case 'ArrowRight':
        handler = handlers.right;
        break;
    }

    if (handler) {
      if (preventDefault) event.preventDefault();
      if (stopPropagation) event.stopPropagation();
      handler(event);
    }
  };

  element.addEventListener('keydown', listener);

  // Return cleanup function
  return () => {
    element.removeEventListener('keydown', listener);
  };
}

/** @codexApi {"parent":"pithy.a11y.keyboard-utils","name":"hasModifierKeys","stability":"stable","signature":"(event: KeyboardEvent) => boolean"} */
/**
 * Check if modifier keys are pressed
 * Modifier keys: Ctrl, Alt, Shift, Meta (Command/Windows key)
 */
export function hasModifierKeys(event: KeyboardEvent): boolean {
  return event.ctrlKey || event.altKey || event.shiftKey || event.metaKey;
}

/** @codexApi {"parent":"pithy.a11y.keyboard-utils","name":"onKeyboardShortcut","stability":"stable","signature":"(shortcut: string, handler: KeyboardHandler, options?: KeyboardHandlerOptions) => () => void"} */
/**
 * Create a keyboard shortcut handler
 * Supports combinations like "Ctrl+S", "Cmd+K", "Escape", etc.
 *
 * @example
 * ```typescript
 * const cleanup = onKeyboardShortcut('Ctrl+S', (e) => {
 *   saveDocument();
 * });
 *
 * // Mac/Windows compatible
 * const cleanup2 = onKeyboardShortcut('Mod+K', (e) => {
 *   openCommandPalette();
 * }); // Mod = Ctrl on Windows/Linux, Cmd on Mac
 * ```
 */
export function onKeyboardShortcut(
  shortcut: string,
  handler: KeyboardHandler,
  options: KeyboardHandlerOptions = {}
): () => void {
  const { preventDefault = true, stopPropagation = false } = options;

  // Parse shortcut string (e.g., "Ctrl+S", "Mod+K")
  const parts = shortcut.split('+').map(p => p.trim());
  const key = parts[parts.length - 1];
  const modifiers = parts.slice(0, -1).map(m => m.toLowerCase());

  // Detect platform
  const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;

  const listener = (event: KeyboardEvent) => {
    // Check key matches (case-insensitive)
    const eventKey = event.key.toLowerCase();
    const targetKey = key.toLowerCase();
    const eventCode = event.code.toLowerCase();
    if (eventKey !== targetKey && eventCode !== targetKey) return;

    // Check modifiers
    const requiredCtrl =
      modifiers.includes('ctrl') || (modifiers.includes('mod') && !isMac);
    const requiredMeta =
      modifiers.includes('cmd') ||
      modifiers.includes('meta') ||
      (modifiers.includes('mod') && isMac);
    const requiredAlt = modifiers.includes('alt');
    const requiredShift = modifiers.includes('shift');

    if (requiredCtrl && !event.ctrlKey) return;
    if (requiredMeta && !event.metaKey) return;
    if (requiredAlt && !event.altKey) return;
    if (requiredShift && !event.shiftKey) return;

    // Ensure no extra modifiers
    if (!requiredCtrl && event.ctrlKey) return;
    if (!requiredMeta && event.metaKey) return;
    if (!requiredAlt && event.altKey) return;
    if (!requiredShift && event.shiftKey) return;

    if (preventDefault) event.preventDefault();
    if (stopPropagation) event.stopPropagation();

    handler(event);
  };

  document.addEventListener('keydown', listener);

  // Return cleanup function
  return () => {
    document.removeEventListener('keydown', listener);
  };
}

/** @codexApi {"parent":"pithy.a11y.keyboard-utils","name":"makeKeyboardAccessible","stability":"stable","signature":"(element: HTMLElement, handler: KeyboardHandler) => () => void"} */
/**
 * Make an element keyboard-accessible by adding Enter/Space key handlers
 * Useful for making divs/spans behave like buttons
 *
 * @example
 * ```typescript
 * const div = document.querySelector('.custom-button');
 * const cleanup = makeKeyboardAccessible(div, () => {
 *   performAction();
 * });
 * ```
 */
export function makeKeyboardAccessible(
  element: HTMLElement,
  handler: KeyboardHandler
): () => void {
  // Ensure element is focusable
  if (!element.hasAttribute('tabindex')) {
    element.setAttribute('tabindex', '0');
  }

  // Add keyboard handler
  const cleanup = onActivation(element, handler);

  // Return cleanup that also removes tabindex if we added it
  return () => {
    cleanup();
    if (element.getAttribute('tabindex') === '0') {
      element.removeAttribute('tabindex');
    }
  };
}
