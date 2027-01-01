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

const EDITING_HOST = '[contenteditable]:not([contenteditable=false])';

const EDITABLE = `input:not([type=button], [type=submit], [type=reset], [type=image]), textarea, select, ${EDITING_HOST}`;

/**
 * Focus manager for enhanced accessibility
 */
export class FocusManager {
  private config: RequiredFocusConfig;
  private genericTargets = new WeakSet<Element>();

  private readonly releaseOnBlur = (event: Event): void => {
    const el = event.currentTarget as Element;
    // The window lost focus, not the element.
    if (this.focusedElement() !== el) this.release(el);
  };

  constructor(config: FocusConfig = {}) {
    this.config = {
      focusSelectors: [
        '[data-focus-target]',
        '[autofocus]',
        '[tabindex]:not([data-router-tmp-tabindex])',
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

    const el = target ?? document.querySelector(this.config.focusFallback);
    const focusOptions = { preventScroll: true, ...(target && options) };
    if (el && this.focusElement(el, focusOptions)) this.genericTargets.add(el);
  }

  /**
   * Focus the target of a fragment navigation. Unlike `manageFocus`, this takes
   * focus from the control that navigated (`origin`), but not from a field or a
   * control the user moved to since.
   * Returns whether the target has focus.
   */
  focusAnchor(target: Element, origin: Element | null): boolean {
    if (!this.config.autoFocus) return false;

    const focused = this.focusedElement();
    if (
      focused &&
      (focused.matches(EDITABLE) ||
        (focused !== origin && !this.genericTargets.has(focused)))
    ) {
      return false;
    }

    return this.focusElement(target, { preventScroll: true });
  }

  isAutoFocusEnabled(): boolean {
    return this.config.autoFocus;
  }

  /**
   * The focused element, inside open shadow roots too; `null` when it is `body`
   */
  focusedElement(): Element | null {
    let el = document.activeElement;
    if (!el?.isConnected || el === document.body) return null;
    while (el.shadowRoot?.activeElement) {
      el = el.shadowRoot.activeElement;
    }
    return el;
  }

  /**
   * Focus an element, making it focusable until it loses focus
   */
  private focusElement(el: Element, options: FocusOptions): boolean {
    const node = el as HTMLElement;
    // A form control named `focus` shadows its form's method.
    if (typeof node.focus !== 'function') return false;

    if (!(node.tabIndex >= 0) && !node.hasAttribute('tabindex')) {
      node.setAttribute('tabindex', '-1');
      node.setAttribute('data-router-tmp-tabindex', '');
    }
    node.addEventListener('blur', this.releaseOnBlur);
    node.focus(options);
    if (document.activeElement === node) return true;
    this.release(node);
    return false;
  }

  private release(el: Element): void {
    el.removeEventListener('blur', this.releaseOnBlur);
    this.genericTargets.delete(el);
    if (!el.hasAttribute('data-router-tmp-tabindex')) return;
    // The application may have set its own value since.
    if (el.getAttribute('tabindex') === '-1') el.removeAttribute('tabindex');
    el.removeAttribute('data-router-tmp-tabindex');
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
    let el = document.activeElement;
    if (el === document.body) return false;
    for (; el; el = el.shadowRoot?.activeElement ?? null) {
      if (this.isInteractive(el)) return true;
    }
    return false;
  }

  private isInteractive(el: Element): boolean {
    return (
      el.matches(`input, textarea, select, button, a, ${EDITING_HOST}`) ||
      (el as HTMLElement).tabIndex >= 0
    );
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
