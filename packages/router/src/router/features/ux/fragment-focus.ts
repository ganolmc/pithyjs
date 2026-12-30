/** @codex
{
  "id": "pithy.router.ux.fragment-focus",
  "title": "Fragment Focus and Scroll for One Navigation",
  "category": "runtime"
}
*/

import { findFragmentTarget, startsInViewport } from './scroll';
import { scrollFocusManager } from './scroll-focus';

const USER_INPUT = ['pointerdown', 'keydown'];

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
  private userActed = false;
  private scrolling = false;

  constructor() {
    this.origin?.addEventListener('blur', this.onBlur);
  }

  /**
   * Scroll to the fragment, and focus it unless `focus` is `false`
   */
  async start(
    hash: string,
    focus: boolean,
    isStale: () => boolean
  ): Promise<void> {
    this.hash = hash;
    this.isStale = isStale;
    await this.scroll(focus ? this.focusTarget : undefined);
  }

  /**
   * Whether the generic focus pass must leave focus alone. A target the page
   * has removed since is looked up and focused again, unless the user has
   * clicked or pressed a key; one that only lost focus is left alone.
   */
  settle(): boolean {
    if (!this.target) return false;
    if (this.userActed || this.target.isConnected) return true;

    const target = findFragmentTarget(this.hash);
    if (target && scrollFocusManager.focusAnchor(target, null)) {
      this.target = target;
      // A pending scroll finds the new target itself.
      if (!this.scrolling && !startsInViewport(target)) void this.scroll();
      return true;
    }
    return !!scrollFocusManager.focusedElement();
  }

  /**
   * Stop observing the page
   */
  end(): void {
    this.origin?.removeEventListener('blur', this.onBlur);
    for (const type of USER_INPUT) {
      window.removeEventListener(type, this.onUserInput, true);
    }
  }

  private async scroll(onTarget?: (target: Element) => void): Promise<void> {
    this.scrolling = true;
    await scrollFocusManager.scrollToAnchor(this.hash, {
      isCurrent: () => !this.userActed && !this.isStale(),
      ...(onTarget && { onTarget }),
    });
    this.scrolling = false;
  }

  private readonly focusTarget = (target: Element): void => {
    const focused = scrollFocusManager.focusAnchor(target, this.origin);
    // Its own focus handler may have removed it.
    if (!focused && target.isConnected) return;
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
