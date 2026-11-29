/** @codex
{
  "id": "pithy.router.ux.focus",
  "title": "A11y Focus Management",
  "category": "runtime"
}
*/

/**
 * Focus management configuration
 */
export interface FocusConfig {
  /** Focus selector priority (highest to lowest) */
  focusSelectors?: string[];
  /** Whether to manage focus automatically */
  autoFocus?: boolean;
  /** Fallback element for focus when no targets found */
  focusFallback?: string;
}

/**
 * Required version of focus configuration
 */
export type RequiredFocusConfig = Required<FocusConfig>;

/**
 * Focus manager for enhanced accessibility
 */
export class FocusManager {
  private config: RequiredFocusConfig;

  constructor(config: FocusConfig = {}) {
    this.config = {
      focusSelectors: [
        '[data-focus-target]',
        '[autofocus]',
        '[tabindex]',
        'h1',
        '[role=heading]',
        'main',
      ],
      autoFocus: true,
      focusFallback: '[data-router-outlet]',
      ...config,
    };
  }

  /**
   * Manage focus after navigation
   */
  manageFocus(options?: { preventScroll?: boolean }): void {
    if (!this.config.autoFocus) return;

    // Don't steal focus if user is already on an interactive element
    if (this.isUserOnInteractiveElement()) {
      return;
    }

    // Find the best focus target
    let target: Element | null = null;

    for (const selector of this.config.focusSelectors) {
      target = document.querySelector(selector);
      if (target && this.isVisible(target)) {
        break;
      }
    }

    // Focus the target if found
    if (target) {
      const el = this.ensureFocusable(target);
      const focusOptions = { preventScroll: true, ...(options ?? {}) };
      el.focus(focusOptions);
      return;
    }

    // Fallback to outlet if no targets found
    if (!target) {
      const outlet = document.querySelector(this.config.focusFallback);
      if (outlet) {
        const el = this.ensureFocusable(outlet);
        el.focus({ preventScroll: true });
        return;
      }
    }
  }

  /**
   * Ensure element is programmatically focusable
   */
  private ensureFocusable(el: Element): HTMLElement {
    const node = el as HTMLElement;
    const isNaturallyFocusable =
      typeof node.focus === 'function' && (node as HTMLElement).tabIndex >= 0;
    if (!isNaturallyFocusable && !node.hasAttribute('tabindex')) {
      node.setAttribute('tabindex', '-1');
      node.setAttribute('data-router-tmp-tabindex', '');
    }
    return node;
  }

  /**
   * Check if element is visible
   */
  private isVisible(element: Element): boolean {
    const rect = element.getBoundingClientRect();
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      rect.top < window.innerHeight &&
      rect.bottom > 0
    );
  }

  /**
   * Check if user is currently focused on an interactive element
   * Prevents focus stealing during navigation
   */
  private isUserOnInteractiveElement(): boolean {
    const activeEl = document.activeElement;
    if (!activeEl || activeEl === document.body) {
      return false;
    }

    // Check if the active element is an interactive element
    const tagName = activeEl.tagName.toLowerCase();
    const interactiveTags = ['input', 'textarea', 'select', 'button', 'a'];

    // Check tag name
    if (interactiveTags.includes(tagName)) {
      return true;
    }

    // Check if element has tabindex (is focusable)
    if (activeEl.hasAttribute('tabindex')) {
      const tabindex = activeEl.getAttribute('tabindex');
      // tabindex >= 0 means it's in the tab order (interactive)
      if (tabindex !== null && parseInt(tabindex, 10) >= 0) {
        return true;
      }
    }

    // Check for contenteditable
    if (
      activeEl.hasAttribute('contenteditable') &&
      activeEl.getAttribute('contenteditable') !== 'false'
    ) {
      return true;
    }

    return false;
  }

  /**
   * Update focus configuration
   */
  updateConfig(config: Partial<FocusConfig>): void {
    this.config = { ...this.config, ...config };
  }
}

/**
 * Global focus manager instance
 */
export const focusManager = new FocusManager();

/** @codexApi {"parent":"pithy.router.ux.focus","name":"useFocus","stability":"stable","signature":"(config?: FocusConfig) => FocusManager"} */
/**
 * Focus utilities
 */
export function useFocus(config?: FocusConfig): FocusManager {
  if (config) {
    focusManager.updateConfig(config);
  }
  return focusManager;
}
