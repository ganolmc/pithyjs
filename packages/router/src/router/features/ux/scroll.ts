/** @codex
{
  "id": "pithy.router.ux.scroll",
  "title": "Scroll Restoration Manager",
  "category": "runtime"
}
*/

import type { ScrollPositionData } from '../../core/types';

/**
 * Scroll restoration configuration
 */
export interface ScrollConfig {
  /** Whether to restore scroll position on back/forward navigation */
  restoreOnPop?: boolean;
  /** Whether to scroll to top on forward navigation */
  topOnPush?: boolean;
  /** Whether to preserve scroll position for specific routes */
  preserveScroll?: boolean;
  /** Delay before scrolling to anchor targets (ms) */
  anchorDelay?: number;
  /** Maximum retries for anchor scrolling */
  anchorRetries?: number;
  /** Anchor scroll behavior */
  anchorBehavior?: ScrollBehavior;
}

/**
 * Required version of scroll configuration
 */
export type RequiredScrollConfig = Required<ScrollConfig>;

export function findFragmentTarget(hash: string): Element | null {
  let id = hash.replace(/^#/, '');
  const target = document.getElementById(id);
  try {
    id = decodeURIComponent(id);
  } catch {
    // Not percent-encoded.
  }
  return target ?? document.getElementById(id);
}

export function startsInViewport(el: Element): boolean {
  const { top } = el.getBoundingClientRect();
  return top >= 0 && top <= window.innerHeight;
}

function prefersReducedMotion(): boolean {
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Scroll manager for enhanced scroll restoration
 */
export class ScrollManager {
  private config: RequiredScrollConfig;
  private restoreId = 0;

  constructor(config: ScrollConfig = {}) {
    this.config = {
      restoreOnPop: true,
      topOnPush: true,
      preserveScroll: false,
      anchorDelay: 100,
      anchorRetries: 3,
      anchorBehavior: 'smooth',
      ...config,
    };
  }

  /**
   * Scroll to top of page
   */
  scrollToTop(options?: { behavior?: ScrollBehavior }): void {
    window.scrollTo({
      left: 0,
      top: 0,
      behavior: options?.behavior || 'auto',
    });
  }

  /**
   * Scroll to anchor with retry logic for CSS loading delays
   */
  async scrollToAnchor(
    hash: string,
    options?: {
      delay?: number;
      retries?: number;
      behavior?: ScrollBehavior;
      onTarget?: (target: Element) => void;
      isCurrent?: () => boolean;
    }
  ): Promise<void> {
    const delay = options?.delay ?? this.config.anchorDelay;
    const retries = options?.retries ?? this.config.anchorRetries;
    // Not 'auto', which follows a CSS `scroll-behavior: smooth`.
    const behavior = prefersReducedMotion()
      ? 'instant'
      : (options?.behavior ?? this.config.anchorBehavior ?? 'auto');
    const isStale = () => options?.isCurrent?.() === false;

    let target: Element | null = null;

    // Try to FIND the element across retries (handles late-mounting anchors)
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (isStale()) return;
      target = findFragmentTarget(hash);
      if (target) break;
      await new Promise(r => setTimeout(r, delay * (attempt + 1)));
    }

    if (isStale()) return;
    if (!target) {
      console.warn('[Router] Anchor target not found:', hash);
      return;
    }

    options?.onTarget?.(target);

    // Now that we have a target, also retry position (handles late CSS/layout)
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (isStale()) return;
      // A focus handler may have replaced it.
      if (!target.isConnected) target = findFragmentTarget(hash) ?? target;
      if (target.isConnected) {
        target.scrollIntoView({ behavior, block: 'start' });

        if (startsInViewport(target)) return;
      }

      if (attempt < retries) {
        await new Promise(r => setTimeout(r, delay * (attempt + 1)));
      }
    }

    console.warn('[Router] Failed to scroll to anchor:', hash);
  }

  /**
   * Restore scroll position from history.state (production-ready manual restoration)
   * Implements wait-until-tall-enough logic for loader-based routes
   */
  restoreFromHistory(options?: {
    behavior?: ScrollBehavior;
    navId?: number;
  }): void {
    const st = history.state;
    const pkg: ScrollPositionData | undefined = st?.__scroll;

    if (!pkg) {
      return;
    }

    const desired = { x: pkg.window?.x ?? 0, y: pkg.window?.y ?? 0 };

    // Wait-until-tall-enough logic with proper abort handling
    const restoreWindow = () => {
      const scroller = document.scrollingElement || document.documentElement;
      let i = 0;
      const maxFrames = 60; // ~1 second at 60fps

      const id = ++this.restoreId;
      const tick = () => {
        if (id !== this.restoreId) return;
        const maxY = scroller.scrollHeight - window.innerHeight;

        if (desired.y <= maxY || i++ >= maxFrames) {
          // Disable overflow anchor to prevent scroll jumping during restoration
          const prevAnchor = document.documentElement.style.overflowAnchor;
          document.documentElement.style.overflowAnchor = 'none';

          window.scrollTo({
            left: desired.x,
            top: desired.y,
            behavior: options?.behavior || 'auto',
          });

          // Re-enable overflow anchor after restoration
          requestAnimationFrame(() => {
            document.documentElement.style.overflowAnchor = prevAnchor || '';
          });
        } else {
          // Content not tall enough yet, wait for next frame
          requestAnimationFrame(tick);
        }
      };

      requestAnimationFrame(tick);
    };

    restoreWindow();

    // Restore scrollable containers if any
    if (pkg.containers && Array.isArray(pkg.containers)) {
      pkg.containers.forEach(item => {
        const el = document.querySelector<HTMLElement>(item.sel);
        if (el) {
          el.scrollLeft = item.x ?? 0;
          el.scrollTop = item.y ?? 0;
        }
      });
    }
  }

  /** Drop a restore that still waits for the page to grow tall enough. */
  cancelRestore(): void {
    this.restoreId++;
  }

  /**
   * Update scroll configuration
   */
  updateConfig(config: Partial<ScrollConfig>): void {
    this.config = { ...this.config, ...config };
  }
}

/**
 * Global scroll manager instance
 */
export const scrollManager = new ScrollManager();

/** @codexApi {"parent":"pithy.router.ux.scroll","name":"useScroll","stability":"stable","signature":"(config?: ScrollConfig) => ScrollManager"} */
/**
 * Scroll utilities
 */
export function useScroll(config?: ScrollConfig): ScrollManager {
  if (config) {
    scrollManager.updateConfig(config);
  }
  return scrollManager;
}
