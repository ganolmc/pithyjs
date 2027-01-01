/** @codex
{
  "id": "pithy.router.ux.fragment-focus",
  "title": "Fragment Focus and Scroll for One Navigation",
  "category": "runtime"
}
*/

import { findFragmentTarget } from './scroll';
import { scrollFocusManager } from './scroll-focus';

const USER_INPUT = ['pointerdown', 'keydown'];

function isOutOfView(el: Element): boolean {
  const { top, left, right } = el.getBoundingClientRect();
  // A scroll position is rounded, so the start may sit a fraction outside.
  const isOutside = (x: number, y: number, width: number, height: number) =>
    top < y - 1 ||
    top >= y + height ||
    (left < x && right <= x) ||
    left >= x + width;
  if (isOutside(0, 0, window.innerWidth, window.innerHeight)) return true;

  let panel = el.parentElement;
  for (; panel && panel !== document.body; panel = panel.parentElement) {
    const { clientWidth, clientHeight, clientLeft, clientTop } = panel;
    if (
      (panel.scrollHeight > clientHeight || panel.scrollWidth > clientWidth) &&
      /auto|scroll|hidden/.test(getComputedStyle(panel).overflowY)
    ) {
      const box = panel.getBoundingClientRect();
      // The box is in scaled pixels, the client sizes are not.
      const { offsetWidth, offsetHeight } = panel as HTMLElement;
      const scaleX = box.width / offsetWidth || 1;
      const scaleY = box.height / offsetHeight || 1;
      const x = box.left + clientLeft * scaleX;
      const y = box.top + clientTop * scaleY;
      if (isOutside(x, y, clientWidth * scaleX, clientHeight * scaleY)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Focus and scroll state of one navigation, shared with its redirects
 * @internal
 */
export class FragmentFocus {
  /** The control that navigated, until it loses focus */
  private origin = scrollFocusManager.focusedElement();
  private target: Element | null = null;
  private hash = '';
  private isStale = (): boolean => false;
  private claimed = false;
  private userActed = false;
  private focusing = true;
  private scrolling = false;
  private finished = false;
  private replaced = false;
  private scrolledTo: Element | null = null;

  constructor() {
    this.origin?.addEventListener('blur', this.onBlur);
  }

  /**
   * Scroll to the fragment, and focus it unless `focusing` is `false`
   */
  async start(
    hash: string,
    focusing: boolean,
    isStale: () => boolean
  ): Promise<void> {
    this.hash = hash;
    this.focusing = focusing && scrollFocusManager.isAutoFocusEnabled();
    this.isStale = isStale;
    try {
      await this.scroll(this.claim);
    } catch (error) {
      this.end();
      throw error;
    }
  }

  /**
   * Whether the generic focus pass must leave focus alone. A target the page
   * has removed since is looked up, focused and scrolled to again, unless the
   * user has clicked or pressed a key; one that only lost focus is left alone.
   * A later pass scrolls to that replacement again if it has moved out of view.
   */
  settle(): boolean {
    if (!this.claimed) return false;
    if (this.userActed || !this.target) return true;
    if (this.target.isConnected) {
      if (this.replaced) this.reveal(this.target);
      return true;
    }

    const target = findFragmentTarget(this.hash);
    if (
      target &&
      (!this.focusing || scrollFocusManager.focusAnchor(target, null))
    ) {
      this.target = target;
      this.replaced = true;
      this.reveal(target);
      return true;
    }
    return !!scrollFocusManager.focusedElement();
  }

  /**
   * Stop observing the page once no scroll is pending
   */
  finish(): void {
    this.finished = true;
    if (!this.scrolling) this.end();
  }

  /**
   * Stop observing the page, and let go of its elements
   */
  end(): void {
    this.origin?.removeEventListener('blur', this.onBlur);
    this.origin = this.target = this.scrolledTo = null;
    for (const type of USER_INPUT) {
      window.removeEventListener(type, this.onUserInput, true);
    }
  }

  private reveal(target: Element): void {
    // A pending scroll finds the new target itself.
    if (this.scrolling) return;
    if (this.scrolledTo === target && !isOutOfView(target)) return;
    this.scroll().catch(error =>
      console.warn('[Router] Failed to scroll to anchor:', error)
    );
  }

  private async scroll(onTarget?: (target: Element) => void): Promise<void> {
    this.scrolling = true;
    try {
      await scrollFocusManager.scrollToAnchor(this.hash, {
        isCurrent: () => !this.userActed && !this.isStale(),
        onScroll: target => {
          this.scrolledTo = target;
        },
        ...(onTarget && { onTarget }),
      });
    } finally {
      this.scrolling = false;
      if (this.finished) this.end();
    }
  }

  private readonly claim = (target: Element): void => {
    if (this.focusing) {
      const focused = scrollFocusManager.focusAnchor(target, this.origin);
      // Its own focus handler may have removed it.
      if (!focused && target.isConnected) return;
    }
    this.claimed = true;
    this.target = target;
    for (const type of USER_INPUT) {
      window.addEventListener(type, this.onUserInput, true);
    }
  };

  private readonly onUserInput = (event: Event): void => {
    // The key that followed the link may still be down.
    if (!(event as KeyboardEvent).repeat) this.userActed = true;
  };

  private readonly onBlur = (): void => {
    // The window lost focus, not the element.
    if (scrollFocusManager.focusedElement() === this.origin) return;
    this.origin?.removeEventListener('blur', this.onBlur);
    this.origin = null;
  };
}
