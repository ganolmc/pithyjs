/** @codex
{
  "id": "pithy.a11y.roving-tabindex",
  "title": "Roving Tabindex - Keyboard Navigation for Custom Widgets",
  "category": "feature"
}
*/

/**
 * Roving Tabindex Options
 */
export interface RovingTabindexOptions {
  /** Orientation of the widget (default: "horizontal") */
  orientation?: 'horizontal' | 'vertical' | 'both';
  /** Whether navigation should wrap around (default: true) */
  wrap?: boolean;
  /** Whether to activate item on focus (default: false, only on Enter/Space) */
  activateOnFocus?: boolean;
  /** Callback when active item changes */
  onChange?: (item: HTMLElement, index: number) => void;
  /** Callback when an item is activated (Enter/Space pressed) */
  onActivate?: (item: HTMLElement, index: number) => void;
  /** Whether to use Home/End keys (default: true) */
  useHomeEnd?: boolean;
}

/** @codexApi {"parent":"pithy.a11y.roving-tabindex","name":"RovingTabindex","stability":"stable","signature":"class RovingTabindex"} */
/**
 * Roving Tabindex Manager
 * Implements the roving tabindex pattern for keyboard navigation in custom widgets
 * Used for tabs, menus, toolbars, listboxes, etc.
 *
 * @see https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/#kbd_roving_tabindex
 *
 * @example
 * ```typescript
 * const tabs = document.querySelectorAll('[role="tab"]');
 * const roving = new RovingTabindex(tabs, {
 *   orientation: 'horizontal',
 *   activateOnFocus: true,
 * });
 * ```
 */
export class RovingTabindex {
  private items: HTMLElement[];
  private options: Required<RovingTabindexOptions>;
  private currentIndex: number = 0;
  private keydownHandler: ((e: KeyboardEvent) => void) | null = null;
  private focusHandler: ((e: FocusEvent) => void) | null = null;

  constructor(
    items: HTMLElement[] | NodeListOf<HTMLElement>,
    options: RovingTabindexOptions = {}
  ) {
    this.items = Array.from(items);
    this.options = {
      orientation: options.orientation ?? 'horizontal',
      wrap: options.wrap ?? true,
      activateOnFocus: options.activateOnFocus ?? false,
      onChange: options.onChange ?? (() => {}),
      onActivate: options.onActivate ?? (() => {}),
      useHomeEnd: options.useHomeEnd ?? true,
    };

    this.initialize();
  }

  /**
   * Initialize roving tabindex
   */
  private initialize(): void {
    if (this.items.length === 0) return;

    // Set initial tabindex values
    this.items.forEach((item, index) => {
      item.setAttribute('tabindex', index === 0 ? '0' : '-1');
    });

    // Add event listeners
    this.keydownHandler = (e: KeyboardEvent) => this.handleKeydown(e);
    this.focusHandler = (e: FocusEvent) => this.handleFocus(e);

    this.items.forEach(item => {
      item.addEventListener('keydown', this.keydownHandler!);
      item.addEventListener('focus', this.focusHandler!);
    });
  }

  /**
   * Handle keydown events for navigation
   */
  private handleKeydown(e: KeyboardEvent): void {
    const { orientation, useHomeEnd, activateOnFocus } = this.options;
    let handled = false;

    switch (e.key) {
      case 'ArrowRight':
        if (orientation === 'horizontal' || orientation === 'both') {
          this.focusNext();
          handled = true;
        }
        break;

      case 'ArrowLeft':
        if (orientation === 'horizontal' || orientation === 'both') {
          this.focusPrevious();
          handled = true;
        }
        break;

      case 'ArrowDown':
        if (orientation === 'vertical' || orientation === 'both') {
          this.focusNext();
          handled = true;
        }
        break;

      case 'ArrowUp':
        if (orientation === 'vertical' || orientation === 'both') {
          this.focusPrevious();
          handled = true;
        }
        break;

      case 'Home':
        if (useHomeEnd) {
          this.focusFirst();
          handled = true;
        }
        break;

      case 'End':
        if (useHomeEnd) {
          this.focusLast();
          handled = true;
        }
        break;

      case 'Enter':
      case ' ':
        if (!activateOnFocus) {
          this.activateItem(this.currentIndex);
          handled = true;
        }
        break;
    }

    if (handled) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  /**
   * Handle focus events
   */
  private handleFocus(e: FocusEvent): void {
    const target = e.target as HTMLElement;
    const index = this.items.indexOf(target);
    if (index !== -1) {
      this.setCurrentIndex(index);

      if (this.options.activateOnFocus) {
        this.activateItem(index);
      }
    }
  }

  /**
   * Set current index and update tabindex values
   */
  private setCurrentIndex(index: number): void {
    if (index < 0 || index >= this.items.length) return;

    this.currentIndex = index;

    // Update tabindex for all items
    this.items.forEach((item, i) => {
      item.setAttribute('tabindex', i === index ? '0' : '-1');
    });

    this.options.onChange(this.items[index], index);
  }

  /**
   * Focus the next item
   */
  private focusNext(): void {
    let nextIndex = this.currentIndex + 1;

    if (nextIndex >= this.items.length) {
      nextIndex = this.options.wrap ? 0 : this.currentIndex;
    }

    this.focusItem(nextIndex);
  }

  /**
   * Focus the previous item
   */
  private focusPrevious(): void {
    let prevIndex = this.currentIndex - 1;

    if (prevIndex < 0) {
      prevIndex = this.options.wrap ? this.items.length - 1 : 0;
    }

    this.focusItem(prevIndex);
  }

  /**
   * Focus the first item
   */
  private focusFirst(): void {
    this.focusItem(0);
  }

  /**
   * Focus the last item
   */
  private focusLast(): void {
    this.focusItem(this.items.length - 1);
  }

  /** @codexApi {"parent":"pithy.a11y.roving-tabindex","name":"focusItem","stability":"stable","signature":"focusItem(index: number): void"} */
  /**
   * Focus an item by index
   */
  focusItem(index: number): void {
    if (index < 0 || index >= this.items.length) return;

    this.setCurrentIndex(index);
    this.items[index].focus();
  }

  /**
   * Activate an item (trigger onActivate callback)
   */
  private activateItem(index: number): void {
    if (index < 0 || index >= this.items.length) return;

    this.options.onActivate(this.items[index], index);
  }

  /** @codexApi {"parent":"pithy.a11y.roving-tabindex","name":"updateItems","stability":"stable","signature":"updateItems(items: HTMLElement[] | NodeListOf<HTMLElement>): void"} */
  /**
   * Update the items in the widget
   * Call this when items are added/removed dynamically
   */
  updateItems(items: HTMLElement[] | NodeListOf<HTMLElement>): void {
    // Clean up old items
    if (this.keydownHandler && this.focusHandler) {
      this.items.forEach(item => {
        item.removeEventListener('keydown', this.keydownHandler!);
        item.removeEventListener('focus', this.focusHandler!);
      });
    }

    // Set new items
    this.items = Array.from(items);
    this.currentIndex = 0;

    // Reinitialize
    this.initialize();
  }

  /** @codexApi {"parent":"pithy.a11y.roving-tabindex","name":"getCurrentIndex","stability":"stable","signature":"getCurrentIndex(): number"} */
  /**
   * Get the currently focused item index
   */
  getCurrentIndex(): number {
    return this.currentIndex;
  }

  /** @codexApi {"parent":"pithy.a11y.roving-tabindex","name":"getCurrentItem","stability":"stable","signature":"getCurrentItem(): HTMLElement | null"} */
  /**
   * Get the currently focused item element
   */
  getCurrentItem(): HTMLElement | null {
    return this.items[this.currentIndex] || null;
  }

  /** @codexApi {"parent":"pithy.a11y.roving-tabindex","name":"destroy","stability":"stable","signature":"destroy(): void"} */
  /**
   * Destroy the roving tabindex and clean up
   */
  destroy(): void {
    if (this.keydownHandler && this.focusHandler) {
      this.items.forEach(item => {
        item.removeEventListener('keydown', this.keydownHandler!);
        item.removeEventListener('focus', this.focusHandler!);
        item.removeAttribute('tabindex');
      });
    }

    this.keydownHandler = null;
    this.focusHandler = null;
    this.items = [];
  }
}

/** @codexApi {"parent":"pithy.a11y.roving-tabindex","name":"createRovingTabindex","stability":"stable","signature":"(items: HTMLElement[] | NodeListOf<HTMLElement>, options?: RovingTabindexOptions) => RovingTabindex"} */
/**
 * Create a roving tabindex manager
 * Convenience function for creating a roving tabindex
 */
export function createRovingTabindex(
  items: HTMLElement[] | NodeListOf<HTMLElement>,
  options?: RovingTabindexOptions
): RovingTabindex {
  return new RovingTabindex(items, options);
}
