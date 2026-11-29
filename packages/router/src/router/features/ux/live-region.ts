/** @codex
{
  "id": "pithy.router.ux.live-region",
  "title": "ARIA Live Region Announcements",
  "category": "runtime"
}
*/

import { SCROLL_FOCUS_DEFAULTS } from '../../core/constants';

/**
 * Live region configuration
 */
export interface LiveRegionConfig {
  /** Enable accessibility announcements (default: true) */
  enabled?: boolean;
  /** Whether to announce route changes (default: true) */
  announceChanges?: boolean;
  /** Politeness level for announcements */
  politeness?: 'polite' | 'assertive';
  /** Duration to keep announcement visible (ms) */
  clearDelay?: number;
}

/**
 * Required version of live region configuration
 */
export type RequiredLiveRegionConfig = Required<LiveRegionConfig>;

/**
 * Live region manager for screen reader announcements
 */
export class LiveRegionManager {
  private announcer: HTMLElement | null = null;
  private config: RequiredLiveRegionConfig;

  constructor(config: LiveRegionConfig = {}) {
    this.config = {
      enabled: config.enabled !== undefined ? config.enabled : true,
      announceChanges:
        config.announceChanges !== undefined ? config.announceChanges : true,
      politeness: config.politeness || 'polite',
      clearDelay: config.clearDelay || 1000,
    };

    // Only setup announcer if enabled
    if (this.config.enabled) {
      this.setupAnnouncer();
    }
  }

  /**
   * Announce route change for screen readers
   */
  announceRouteChange(path?: string): void {
    if (!this.config.enabled || !this.announcer || !this.config.announceChanges)
      return;

    const currentPath = path || window.location.pathname;
    const announcement = `Navigated to ${currentPath}`;

    this.announcer.textContent = announcement;

    // Clear after announcement
    setTimeout(() => {
      if (this.announcer) {
        this.announcer.textContent = '';
      }
    }, this.config.clearDelay);
  }

  /**
   * Announce custom message
   */
  announce(message: string, options?: { clearDelay?: number }): void {
    if (!this.config.enabled || !this.announcer) return;

    this.announcer.textContent = message;

    // Clear after delay
    const delay = options?.clearDelay ?? this.config.clearDelay;
    setTimeout(() => {
      if (this.announcer) {
        this.announcer.textContent = '';
      }
    }, delay);
  }

  /**
   * Announce loading state
   */
  announceLoading(message: string = 'Loading...'): void {
    if (!this.config.enabled || !this.announcer) return;
    this.announcer.textContent = message;
  }

  /**
   * Announce navigation error
   */
  announceError(message: string): void {
    if (!this.config.enabled || !this.announcer) return;
    this.announcer.textContent = message;

    // Clear after delay
    setTimeout(() => {
      if (this.announcer) {
        this.announcer.textContent = '';
      }
    }, this.config.clearDelay);
  }

  /**
   * Announce guard denial
   */
  announceGuardDenied(message: string = 'Navigation blocked'): void {
    if (!this.config.enabled || !this.announcer) return;
    this.announcer.textContent = message;

    // Clear after delay
    setTimeout(() => {
      if (this.announcer) {
        this.announcer.textContent = '';
      }
    }, this.config.clearDelay);
  }

  /**
   * Setup screen reader announcer element
   */
  private setupAnnouncer(): void {
    if (typeof document === 'undefined') return;

    this.announcer = document.createElement('div');
    this.announcer.setAttribute('aria-live', this.config.politeness);
    this.announcer.setAttribute('aria-atomic', 'true');
    this.announcer.style.position = 'absolute';
    this.announcer.style.left = `${SCROLL_FOCUS_DEFAULTS.ANNOUNCER_OFFSET}px`;
    this.announcer.style.width = '1px';
    this.announcer.style.height = '1px';
    this.announcer.style.overflow = 'hidden';

    document.body.appendChild(this.announcer);
  }

  /**
   * Update live region configuration
   */
  updateConfig(config: Partial<LiveRegionConfig>): void {
    const wasEnabled = this.config.enabled;
    this.config = { ...this.config, ...config };

    // If enabled state changed
    if (config.enabled !== undefined && config.enabled !== wasEnabled) {
      if (config.enabled && !this.announcer) {
        // Enable: create announcer
        this.setupAnnouncer();
      } else if (!config.enabled && this.announcer) {
        // Disable: destroy announcer
        this.destroy();
      }
    }

    // Handle case where enabled is true but announcer was removed externally
    if (this.config.enabled && !this.announcer) {
      this.setupAnnouncer();
    }

    // Update politeness if changed and announcer exists
    if (config.politeness && this.announcer) {
      this.announcer.setAttribute('aria-live', config.politeness);
    }
  }

  /**
   * Destroy announcer element
   */
  destroy(): void {
    if (this.announcer && this.announcer.parentNode) {
      this.announcer.parentNode.removeChild(this.announcer);
      this.announcer = null;
    }
  }
}

/**
 * Global live region manager instance
 */
export const liveRegionManager = new LiveRegionManager();

/** @codexApi {"parent":"pithy.router.ux.live-region","name":"useLiveRegion","stability":"stable","signature":"(config?: LiveRegionConfig) => LiveRegionManager"} */
/**
 * Live region utilities
 */
export function useLiveRegion(config?: LiveRegionConfig): LiveRegionManager {
  if (config) {
    liveRegionManager.updateConfig(config);
  }
  return liveRegionManager;
}

/** @codexApi {"parent":"pithy.router.ux.live-region","name":"announce","stability":"stable","signature":"(message: string) => void"} */
/**
 * Announce navigation change
 */
export function announce(message: string): void {
  liveRegionManager.announce(message);
}
