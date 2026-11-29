/** @codex
{
  "id": "pithy.router.view-transitions",
  "title": "View Transitions API Integration",
  "category": "runtime"
}
*/

/** @codexApi {"parent":"pithy.router.view-transitions","name":"ViewTransitionPreset","stability":"experimental","signature":"type ViewTransitionPreset"} */
/**
 * Built-in transition presets
 * These transitions work globally without requiring additional parameters.
 */
export type ViewTransitionPreset = 'slide' | 'fade' | 'none';

/** @codexApi {"parent":"pithy.router.view-transitions","name":"ViewTransitionType","stability":"experimental","signature":"type ViewTransitionType"} */
/**
 * View transition types
 * Includes built-in presets plus 'custom' for element-specific transitions.
 * The 'custom' type requires a transition name via data-transition-name attribute.
 */
export type ViewTransitionType = ViewTransitionPreset | 'custom';

/** @codexApi {"parent":"pithy.router.view-transitions","name":"ViewTransitionConfig","stability":"experimental","signature":"interface ViewTransitionConfig"} */
/**
 * View transition configuration
 * Controls global view transition behavior for the router.
 * Browser support required: Chrome 111+, Edge 111+
 */
export interface ViewTransitionConfig {
  /** Whether to enable view transitions */
  enabled?: boolean;
  /** Default transition preset (cannot be 'custom' as it requires a name parameter) */
  defaultTransition?: ViewTransitionPreset;
  /** Custom transition duration (ms) */
  duration?: number;
  /** Easing function for transitions */
  easing?: string;
}

/** @codexApi {"parent":"pithy.router.view-transitions","name":"ViewTransitionOptions","stability":"experimental","signature":"interface ViewTransitionOptions"} */
/**
 * View transition options for individual navigations
 * Allows per-navigation customization of transition behavior.
 */
export interface ViewTransitionOptions {
  /** Transition type to use */
  type?: ViewTransitionType | undefined;
  /** Whether to skip transition for this navigation */
  skipTransition?: boolean | undefined;
  /** Custom transition name */
  name?: string | undefined;
}

/** @codexApi {"parent":"pithy.router.view-transitions","name":"ViewTransitionManager","stability":"experimental","signature":"class ViewTransitionManager"} */
/**
 * View transition manager for enhanced navigation UX
 * Integrates the browser's View Transitions API for smooth route changes.
 * Provides slide, fade, and custom animations with graceful fallback for unsupported browsers.
 */
export class ViewTransitionManager {
  private config: Required<ViewTransitionConfig>;

  constructor(config: ViewTransitionConfig = {}) {
    this.config = {
      enabled: true,
      defaultTransition: 'fade',
      duration: 400,
      easing: 'ease-in-out',
      ...config,
    };
  }

  /**
   * Check if View Transitions API is supported (dynamic check for testing)
   */
  private isSupported(): boolean {
    return typeof document !== 'undefined' && 'startViewTransition' in document;
  }

  /** @codexApi {"parent":"pithy.router.view-transitions","name":"isAvailable","stability":"experimental","signature":"() => boolean"} */
  /**
   * Check if view transitions are supported and enabled
   * Returns true only if both browser support exists AND transitions are enabled in config.
   */
  isAvailable(): boolean {
    return this.isSupported() && this.config.enabled;
  }

  /** @codexApi {"parent":"pithy.router.view-transitions","name":"executeTransition","stability":"experimental","signature":"<T>(updateCallback: () => Promise<T> | T, options?: ViewTransitionOptions) => Promise<T>"} */
  /**
   * Execute a view transition for navigation
   * Wraps the DOM update callback with View Transitions API animation.
   * Gracefully falls back to immediate execution if unsupported or disabled.
   */
  async executeTransition<T>(
    updateCallback: () => Promise<T> | T,
    options?: ViewTransitionOptions
  ): Promise<T> {
    // If transitions are not available or disabled, just run the callback
    if (!this.isAvailable() || options?.skipTransition) {
      return await updateCallback();
    }

    // Apply custom transition styles BEFORE starting transition
    if (options?.type && options.type !== 'none') {
      this.applyTransitionStyles(options.type, options.name);
    }

    // Use the native View Transitions API
    if (document.startViewTransition) {
      return await new Promise<T>((resolve, reject) => {
        let result: T;
        const transition = document.startViewTransition(async () => {
          result = await updateCallback();
        });

        transition.finished.catch(error => {
          console.warn('View transition failed:', error);
        });
        // ready rejects whenever the animation is skipped, even though the
        // update ran; settling on it would make the caller commit twice.
        transition.ready.catch(() => {});
        transition.updateCallbackDone.then(() => resolve(result), reject);
      });
    }

    // Fallback for browsers without View Transitions API
    return await updateCallback();
  }

  /**
   * Apply custom transition styles
   */
  private applyTransitionStyles(type: ViewTransitionType, name?: string): void {
    if (typeof document === 'undefined') return;

    // Remove existing transition styles
    this.clearTransitionStyles();

    const style = document.createElement('style');
    style.id = 'pithy-view-transition-styles';

    let css = '';

    switch (type) {
      case 'slide':
        css = `
          ::view-transition-old(root) {
            animation: slide-out ${this.config.duration}ms ${this.config.easing} both;
          }
          ::view-transition-new(root) {
            animation: slide-in ${this.config.duration}ms ${this.config.easing} both;
          }
          @keyframes slide-out {
            from { transform: translateX(0); }
            to { transform: translateX(-100%); }
          }
          @keyframes slide-in {
            from { transform: translateX(100%); }
            to { transform: translateX(0); }
          }
        `;
        break;

      case 'fade':
        css = `
          ::view-transition-old(root) {
            animation: fade-out ${this.config.duration}ms ${this.config.easing} both;
          }
          ::view-transition-new(root) {
            animation: fade-in ${this.config.duration}ms ${this.config.easing} both;
          }
          @keyframes fade-out {
            from { opacity: 1; }
            to { opacity: 0; }
          }
          @keyframes fade-in {
            from { opacity: 0; }
            to { opacity: 1; }
          }
        `;
        break;

      case 'custom':
        if (name) {
          css = `
            ::view-transition-old(${name}) {
              animation: custom-out ${this.config.duration}ms ${this.config.easing} both;
            }
            ::view-transition-new(${name}) {
              animation: custom-in ${this.config.duration}ms ${this.config.easing} both;
            }
            @keyframes custom-out {
              from { opacity: 1; transform: scale(1); }
              to { opacity: 0.8; transform: scale(0.95); }
            }
            @keyframes custom-in {
              from { opacity: 0.8; transform: scale(0.95); }
              to { opacity: 1; transform: scale(1); }
            }
          `;
        }
        break;
    }

    style.textContent = css;
    document.head.appendChild(style);
  }

  /**
   * Clear transition styles
   */
  private clearTransitionStyles(): void {
    if (typeof document === 'undefined') return;

    const existingStyle = document.getElementById(
      'pithy-view-transition-styles'
    );
    if (existingStyle) {
      existingStyle.remove();
    }
  }

  /**
   * Get transition options from element attributes
   * Reads data-transition and data-transition-name attributes to configure transitions.
   * If no element is provided, returns default transition options from config.
   * @internal Used internally by the router during navigation
   */
  getTransitionOptionsFromElement(
    element?: Element | null
  ): ViewTransitionOptions | null {
    // If no element provided, use default transition from config
    if (!element) {
      return {
        type: this.config.defaultTransition,
        name: undefined,
      };
    }

    const skipTransition =
      element.hasAttribute('data-no-transition') ||
      element.closest('[data-no-transition]') !== null;

    if (skipTransition) {
      return { skipTransition: true };
    }

    const transitionType = element.getAttribute(
      'data-transition'
    ) as ViewTransitionType;
    const transitionName = element.getAttribute('data-transition-name');

    return {
      type: transitionType || this.config.defaultTransition,
      name: transitionName || undefined,
    };
  }

  /** @codexApi {"parent":"pithy.router.view-transitions","name":"updateConfig","stability":"experimental","signature":"(config: Partial<ViewTransitionConfig>) => void"} */
  /**
   * Update configuration
   * Allows runtime configuration changes for view transitions.
   */
  updateConfig(config: Partial<ViewTransitionConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /** @codexApi {"parent":"pithy.router.view-transitions","name":"cleanup","stability":"experimental","signature":"() => void"} */
  /**
   * Cleanup transition styles and resources
   * Removes injected transition styles from the document.
   */
  cleanup(): void {
    this.clearTransitionStyles();
  }
}

/**
 * Global view transition manager instance
 * Singleton instance used by the router for view transition management.
 * @internal Used internally by the router; users should configure via RouterConfig
 */
export const viewTransitionManager = new ViewTransitionManager();

/** @codexApi {"parent":"pithy.router.view-transitions","name":"useViewTransitions","stability":"experimental","signature":"(config?: ViewTransitionConfig) => ViewTransitionManager"} */
/**
 * View transition utilities
 */
export function useViewTransitions(
  config?: ViewTransitionConfig
): ViewTransitionManager {
  if (config) {
    viewTransitionManager.updateConfig(config);
  }
  return viewTransitionManager;
}

/** @codexApi {"parent":"pithy.router.view-transitions","name":"supportsViewTransitions","stability":"stable","signature":"() => boolean"} */
/**
 * Check if view transitions are supported in the current environment
 */
export function supportsViewTransitions(): boolean {
  return typeof document !== 'undefined' && 'startViewTransition' in document;
}
