/** @codex
{
  "id": "pithy.a11y.focus-trap",
  "title": "Focus Trap Utility - Accessible Modal/Dialog Support",
  "category": "feature"
}
*/

/**
 * Focus Trap Configuration
 */
export interface FocusTrapOptions {
  /** Element to receive focus when trap is activated (defaults to first focusable element) */
  initialFocus?: HTMLElement | string;
  /** Element to receive focus when trap is deactivated (defaults to previously focused element) */
  returnFocus?: HTMLElement | string;
  /** Allow clicking outside to deactivate (default: false) */
  clickOutsideDeactivates?: boolean;
  /** Allow escape key to deactivate (default: true) */
  escapeDeactivates?: boolean;
  /** Callback when trap is activated */
  onActivate?: () => void;
  /** Callback when trap is deactivated */
  onDeactivate?: () => void;
  /** Whether to prevent scroll on body when trap is active (default: true) */
  preventScroll?: boolean;
}

// One lock shared by everything that covers the page: traps overlap when a
// dialog exits while the next one opens, a drawer when it opens a dialog. Only
// the last release may restore the body.
let scrollLocks = 0;
let savedBody: { overflow: string; paddingRight: string } | null = null;

/** @codexApi {"parent":"pithy.a11y.focus-trap","name":"lockScroll","stability":"experimental","signature":"() => void"} */
/**
 * Stop the page from scrolling behind an overlay. Counted, and shared with
 * every `FocusTrap`: pair each call with one `unlockScroll()`.
 */
export function lockScroll(): void {
  if (scrollLocks++ > 0) return;
  const body = document.body;
  const root = document.documentElement;
  savedBody = {
    overflow: body.style.overflow,
    paddingRight: body.style.paddingRight,
  };
  const width = () => root.getBoundingClientRect().width;
  const before = width();
  const padding = getComputedStyle(body).paddingRight || '0px';
  body.style.overflow = 'hidden';
  // Pad by the width the hidden scrollbar gave back, so the page stays put. A
  // `scrollbar-gutter: stable` gutter stays reserved and gives back nothing;
  // the root's box shows that, where Chromium's clientWidth does not.
  const released = width() - before;
  if (before > 0 && released > 0) {
    body.style.paddingRight = `calc(${padding} + ${released}px)`;
  }
}

/** @codexApi {"parent":"pithy.a11y.focus-trap","name":"unlockScroll","stability":"experimental","signature":"() => void"} */
/** Release one `lockScroll()`. The last release restores the body's styles. */
export function unlockScroll(): void {
  if (scrollLocks === 0 || --scrollLocks > 0 || !savedBody) return;
  document.body.style.overflow = savedBody.overflow;
  document.body.style.paddingRight = savedBody.paddingRight;
  savedBody = null;
}

/** @codexApi {"parent":"pithy.a11y.focus-trap","name":"FocusTrap","stability":"stable","signature":"class FocusTrap"} */
/**
 * Focus Trap Instance
 * Manages focus containment within an element for accessible modals/dialogs
 */
export class FocusTrap {
  private element: HTMLElement;
  private options: Required<FocusTrapOptions>;
  private isActive: boolean = false;
  private previouslyFocusedElement: HTMLElement | null = null;
  private focusableElements: HTMLElement[] = [];

  // Event handlers stored for cleanup
  private keydownHandler: ((e: KeyboardEvent) => void) | null = null;
  private clickHandler: ((e: MouseEvent) => void) | null = null;
  private holdsScrollLock = false;

  /**
   * Selector for focusable elements
   * Based on what browsers consider naturally focusable
   */
  private static readonly FOCUSABLE_SELECTOR = [
    'a[href]',
    'area[href]',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    'button:not([disabled])',
    'iframe',
    'object',
    'embed',
    '[tabindex]:not([tabindex="-1"])',
    '[contenteditable="true"]',
  ].join(',');

  constructor(element: HTMLElement, options: FocusTrapOptions = {}) {
    this.element = element;
    this.options = {
      initialFocus: options.initialFocus ?? undefined,
      returnFocus: options.returnFocus ?? undefined,
      clickOutsideDeactivates: options.clickOutsideDeactivates ?? false,
      escapeDeactivates: options.escapeDeactivates ?? true,
      onActivate: options.onActivate ?? (() => {}),
      onDeactivate: options.onDeactivate ?? (() => {}),
      preventScroll: options.preventScroll ?? true,
    } as Required<FocusTrapOptions>;
  }

  /** @codexApi {"parent":"pithy.a11y.focus-trap","name":"activate","stability":"stable","signature":"activate(): void"} */
  /**
   * Activate the focus trap
   * Traps keyboard focus within the element
   */
  activate(): void {
    if (this.isActive) return;

    // Store currently focused element to return to later
    this.previouslyFocusedElement = document.activeElement as HTMLElement;

    // Update focusable elements list
    this.updateFocusableElements();

    // Set up keyboard navigation
    this.keydownHandler = (e: KeyboardEvent) => this.handleKeydown(e);
    document.addEventListener('keydown', this.keydownHandler);

    // Set up click outside handler if enabled
    if (this.options.clickOutsideDeactivates) {
      this.clickHandler = (e: MouseEvent) => this.handleClickOutside(e);
      document.addEventListener('click', this.clickHandler, true);
    }

    // A lock held over from `deactivate({ holdScrollLock: true })` is reused.
    if (this.options.preventScroll && !this.holdsScrollLock) {
      lockScroll();
      this.holdsScrollLock = true;
    }

    // Focus initial element
    this.focusInitialElement();

    this.isActive = true;
    this.options.onActivate();
  }

  /** @codexApi {"parent":"pithy.a11y.focus-trap","name":"deactivate","stability":"stable","signature":"deactivate(options?: { holdScrollLock?: boolean; passFocusTo?: FocusTrap }): void"} */
  /**
   * Deactivate the focus trap
   * Returns focus to the previously focused element. With `holdScrollLock`,
   * the page stays locked until `releaseScrollLock()`, e.g. while a dialog
   * animates out after giving focus back. With `passFocusTo`, a trap opened
   * over this one keeps focus, and later returns it where this one would have.
   */
  deactivate(
    options: { holdScrollLock?: boolean; passFocusTo?: FocusTrap } = {}
  ): void {
    if (!this.isActive) return;

    // Remove event listeners
    if (this.keydownHandler) {
      document.removeEventListener('keydown', this.keydownHandler);
      this.keydownHandler = null;
    }
    if (this.clickHandler) {
      document.removeEventListener('click', this.clickHandler, true);
      this.clickHandler = null;
    }

    if (!options.holdScrollLock) this.releaseScrollLock();

    // Return focus to previously focused element
    const returnTarget = this.getReturnFocusTarget();
    const heir = options.passFocusTo;
    if (heir) {
      if (this.element.contains(heir.previouslyFocusedElement)) {
        heir.previouslyFocusedElement = returnTarget;
      }
    } else if (returnTarget && returnTarget.focus) {
      returnTarget.focus();
      this.focusOpenerOf(returnTarget);
    }

    this.isActive = false;
    this.options.onDeactivate();
  }

  /** @codexApi {"parent":"pithy.a11y.focus-trap","name":"releaseScrollLock","stability":"stable","signature":"releaseScrollLock(): void"} */
  /** Release a scroll lock kept by `deactivate({ holdScrollLock: true })`. */
  releaseScrollLock(): void {
    if (!this.holdsScrollLock) return;
    unlockScroll();
    this.holdsScrollLock = false;
  }

  /** @codexApi {"parent":"pithy.a11y.focus-trap","name":"updateFocusableElements","stability":"stable","signature":"updateFocusableElements(): void"} */
  /**
   * Update the list of focusable elements
   * Call this if the DOM within the trap changes
   */
  updateFocusableElements(): void {
    const elements = Array.from(
      this.element.querySelectorAll(FocusTrap.FOCUSABLE_SELECTOR)
    ) as HTMLElement[];

    // Filter out hidden or disabled elements
    this.focusableElements = elements.filter(el => {
      return (
        el.offsetWidth > 0 &&
        el.offsetHeight > 0 &&
        !el.hasAttribute('disabled') &&
        window.getComputedStyle(el).visibility !== 'hidden'
      );
    });
  }

  /**
   * Get the first focusable element in the trap
   */
  private getFirstFocusableElement(): HTMLElement | null {
    return this.focusableElements[0] || null;
  }

  /**
   * Get the last focusable element in the trap
   */
  private getLastFocusableElement(): HTMLElement | null {
    return this.focusableElements[this.focusableElements.length - 1] || null;
  }

  /**
   * Focus the initial element based on options
   */
  private focusInitialElement(): void {
    let target: HTMLElement | null = null;

    // Check if initialFocus is specified
    if (this.options.initialFocus) {
      if (typeof this.options.initialFocus === 'string') {
        target = this.element.querySelector(
          this.options.initialFocus
        ) as HTMLElement;
      } else {
        target = this.options.initialFocus;
      }
    }

    // Fallback to first focusable element
    if (!target) {
      target = this.getFirstFocusableElement();
    }

    // Fallback to the container itself
    if (!target) {
      target = this.element;
      target.setAttribute('tabindex', '-1');
    }

    if (target && target.focus) {
      target.focus();
    }
  }

  /**
   * Get the element to return focus to
   */
  private getReturnFocusTarget(): HTMLElement | null {
    if (this.options.returnFocus) {
      if (typeof this.options.returnFocus === 'string') {
        return document.querySelector(this.options.returnFocus) as HTMLElement;
      }
      return this.options.returnFocus;
    }
    return this.previouslyFocusedElement;
  }

  /**
   * When `target` could not take focus because it is inside a closed popover,
   * such as a drawer that gave way to this dialog, focus the button that opens
   * that popover. Focus that is already elsewhere on the page is left alone.
   */
  private focusOpenerOf(target: HTMLElement): void {
    const lost = () => {
      const active = document.activeElement;
      return (
        !active || active === document.body || this.element.contains(active)
      );
    };
    let popover = target.closest('[popover]');
    while (popover && lost()) {
      const { id } = popover;
      for (const opener of document.querySelectorAll<HTMLElement>(
        '[popovertarget]:not([popovertargetaction="hide" i])'
      )) {
        // One that is hidden too ignores `focus()`, so the next gets its turn.
        if (id && lost() && opener.getAttribute('popovertarget') === id) {
          opener.focus();
        }
      }
      popover = popover.parentElement?.closest('[popover]') ?? null;
    }
  }

  /**
   * Handle keydown events for focus trapping
   */
  private handleKeydown(e: KeyboardEvent): void {
    // Handle Escape key
    if (e.key === 'Escape' && this.options.escapeDeactivates) {
      e.preventDefault();
      e.stopPropagation();
      this.deactivate();
      return;
    }

    // Handle Tab key
    if (e.key === 'Tab') {
      this.handleTabKey(e);
    }
  }

  /**
   * Handle Tab key for focus cycling
   */
  private handleTabKey(e: KeyboardEvent): void {
    // Re-read: content swapped since activation would leave detached ends.
    this.updateFocusableElements();
    const firstElement = this.getFirstFocusableElement();
    const lastElement = this.getLastFocusableElement();

    if (!firstElement || !lastElement) {
      // No focusable elements, prevent tabbing out
      e.preventDefault();
      return;
    }

    // Shift+Tab on first element -> focus last
    if (e.shiftKey && document.activeElement === firstElement) {
      e.preventDefault();
      lastElement.focus();
      return;
    }

    // Tab on last element -> focus first
    if (!e.shiftKey && document.activeElement === lastElement) {
      e.preventDefault();
      firstElement.focus();
      return;
    }
  }

  /**
   * Handle clicks outside the trapped element
   */
  private handleClickOutside(e: MouseEvent): void {
    if (!this.element.contains(e.target as Node)) {
      this.deactivate();
    }
  }

  /** @codexApi {"parent":"pithy.a11y.focus-trap","name":"isActivated","stability":"stable","signature":"isActivated(): boolean"} */
  /**
   * Check if the trap is currently active
   */
  isActivated(): boolean {
    return this.isActive;
  }

  /** @codexApi {"parent":"pithy.a11y.focus-trap","name":"destroy","stability":"stable","signature":"destroy(): void"} */
  /**
   * Destroy the focus trap and clean up resources
   */
  destroy(): void {
    this.deactivate();
    this.releaseScrollLock();
    this.focusableElements = [];
    this.previouslyFocusedElement = null;
  }
}

/** @codexApi {"parent":"pithy.a11y.focus-trap","name":"createFocusTrap","stability":"stable","signature":"(element: HTMLElement, options?: FocusTrapOptions) => FocusTrap"} */
/**
 * Create a focus trap for an element
 * Convenience function for creating and activating a focus trap
 */
export function createFocusTrap(
  element: HTMLElement,
  options?: FocusTrapOptions
): FocusTrap {
  return new FocusTrap(element, options);
}
