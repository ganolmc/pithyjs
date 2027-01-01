/** @codex
{
  "id": "pithy.router.scroll-focus",
  "title": "Enhanced Scroll Restoration and Focus Management",
  "category": "runtime"
}
*/

/**
 * This file re-exports the separated scroll, focus, and live-region modules
 * as a unified API for convenience.
 *
 * You can also import from the individual modules:
 * - import { ScrollManager, scrollManager } from './scroll';
 * - import { FocusManager, focusManager } from './focus';
 * - import { LiveRegionManager, liveRegionManager } from './live-region';
 */

import { ScrollManager, type ScrollConfig } from './scroll';
import { FocusManager, type FocusConfig } from './focus';
import { LiveRegionManager, type LiveRegionConfig } from './live-region';

/** @codexApi {"parent":"pithy.router.scroll-focus","name":"ScrollFocusConfig","stability":"stable","signature":"interface ScrollFocusConfig"} */
/**
 * Combined scroll and focus configuration
 * Allows customization of scroll restoration, focus management, and a11y announcements
 */
export interface ScrollFocusConfig {
  scroll?: ScrollConfig;
  focus?: FocusConfig;
  liveRegion?: LiveRegionConfig;
}

/** @codexApi {"parent":"pithy.router.scroll-focus","name":"ScrollFocusManager","stability":"stable","signature":"class ScrollFocusManager"} */
/**
 * Combined scroll and focus manager for enhanced navigation UX
 * Handles scroll restoration, focus management, and accessibility announcements during navigation.
 * Integrates scroll position saving, intelligent focus targeting, and screen reader notifications.
 */
export class ScrollFocusManager {
  private scrollMgr: ScrollManager;
  private focusMgr: FocusManager;
  private liveRegionMgr: LiveRegionManager;

  constructor(config: ScrollFocusConfig = {}) {
    this.scrollMgr = new ScrollManager(config.scroll);
    this.focusMgr = new FocusManager(config.focus);
    this.liveRegionMgr = new LiveRegionManager(config.liveRegion);
  }

  /** @codexApi {"parent":"pithy.router.scroll-focus","name":"scrollToTop","stability":"stable","signature":"(options?: { behavior?: ScrollBehavior }) => void"} */
  /**
   * Scroll to top of page
   * Smoothly scrolls to the top of the document.
   */
  scrollToTop(options?: { behavior?: ScrollBehavior }): void {
    this.scrollMgr.scrollToTop(options);
  }

  /** @codexApi {"parent":"pithy.router.scroll-focus","name":"scrollToAnchor","stability":"stable","signature":"(hash: string, options?: { delay?: number; retries?: number; behavior?: ScrollBehavior; onTarget?: (target: Element) => void; isCurrent?: () => boolean; onScroll?: (target: Element) => void }) => Promise<void>"} */
  /**
   * Scroll to anchor with retry logic for CSS loading delays
   * Intelligently scrolls to hash anchors with retries for elements that may not be rendered yet.
   * Never animates under `prefers-reduced-motion: reduce`. `onTarget` runs once, before the scroll.
   * Stops without scrolling once `isCurrent` returns `false`.
   * `onScroll` runs after each attempt, with the element it scrolled to.
   */
  async scrollToAnchor(
    hash: string,
    options?: {
      delay?: number;
      retries?: number;
      behavior?: ScrollBehavior;
      onTarget?: (target: Element) => void;
      isCurrent?: () => boolean;
      onScroll?: (target: Element) => void;
    }
  ): Promise<void> {
    return this.scrollMgr.scrollToAnchor(hash, options);
  }

  /** @codexApi {"parent":"pithy.router.scroll-focus","name":"manageFocus","stability":"stable","signature":"(options?: { preventScroll?: boolean }) => void"} */
  /**
   * Manage focus after navigation
   * Intelligently manages keyboard focus and triggers screen reader announcements.
   */
  manageFocus(options?: { preventScroll?: boolean }): void {
    this.focusMgr.manageFocus(options);
    this.liveRegionMgr.announceRouteChange();
  }

  /**
   * Focus a fragment target
   * @internal Used internally by the router during fragment navigation
   */
  focusAnchor(target: Element, origin: Element | null): boolean {
    return this.focusMgr.focusAnchor(target, origin);
  }

  /**
   * @internal Used internally by the router during fragment navigation
   */
  isAutoFocusEnabled(): boolean {
    return this.focusMgr.isAutoFocusEnabled();
  }

  /**
   * @internal Used internally by the router during fragment navigation
   */
  focusedElement(): Element | null {
    return this.focusMgr.focusedElement();
  }

  /**
   * Announce the route change without moving focus
   * @internal Used internally by the router during fragment navigation
   */
  announceRouteChange(): void {
    this.liveRegionMgr.announceRouteChange();
  }

  /**
   * Restore scroll position from history.state
   * Used for popstate navigation to restore scroll from browser history state.
   * @internal Used internally by the router during back/forward navigation
   */
  restoreFromHistory(options?: {
    behavior?: ScrollBehavior;
    navId?: number;
  }): void {
    this.scrollMgr.restoreFromHistory(options);
  }

  /** @internal Drop a restore that has not happened yet */
  cancelRestore(): void {
    this.scrollMgr.cancelRestore();
  }

  /**
   * Update configuration
   */
  updateConfig(config: Partial<ScrollFocusConfig>): void {
    if (config.scroll) {
      this.scrollMgr.updateConfig(config.scroll);
    }
    if (config.focus) {
      this.focusMgr.updateConfig(config.focus);
    }
    if (config.liveRegion) {
      this.liveRegionMgr.updateConfig(config.liveRegion);
    }
  }

  /** @codexApi {"parent":"pithy.router.scroll-focus","name":"announceLoading","stability":"stable","signature":"(message?: string) => void"} */
  /**
   * Announce loading state for screen readers
   */
  announceLoading(message?: string): void {
    this.liveRegionMgr.announceLoading(message);
  }

  /** @codexApi {"parent":"pithy.router.scroll-focus","name":"announceError","stability":"stable","signature":"(message: string) => void"} */
  /**
   * Announce navigation error for screen readers
   */
  announceError(message: string): void {
    this.liveRegionMgr.announceError(message);
  }

  /** @codexApi {"parent":"pithy.router.scroll-focus","name":"announceGuardDenied","stability":"stable","signature":"(message?: string) => void"} */
  /**
   * Announce guard denial for screen readers
   */
  announceGuardDenied(message?: string): void {
    this.liveRegionMgr.announceGuardDenied(message);
  }
}

/**
 * Global scroll and focus manager instance
 * Singleton instance used by the router for scroll and focus management.
 * @internal Used internally by the router; users typically don't access this directly
 */
export const scrollFocusManager = new ScrollFocusManager();

// Re-export individual modules for direct use
export {
  ScrollManager,
  scrollManager,
  useScroll,
  type ScrollConfig,
} from './scroll';

export {
  FocusManager,
  focusManager,
  useFocus,
  type FocusConfig,
} from './focus';

export {
  LiveRegionManager,
  liveRegionManager,
  useLiveRegion,
  announce,
  type LiveRegionConfig,
} from './live-region';
