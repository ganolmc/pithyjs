/** @codex
{
  "id": "pithy.shared.visibility-trigger",
  "title": "Visibility Trigger (IntersectionObserver Pool)",
  "category": "runtime"
}
*/

/**
 * Visibility Trigger (Shared)
 *
 * Provides a shared IntersectionObserver pool for visibility triggers.
 * Used by @pithyjs/core (@defer directives) and @pithyjs/router (prefetch).
 *
 * @module shared/visibility-trigger
 */

/** Configuration for visibility trigger */
interface VisibilityTriggerConfig {
  /** Margin around the root viewport. @default '200px' */
  rootMargin?: string;
  /** Threshold for intersection ratio (0 to 1). @default 0.1 */
  threshold?: number;
  /** Root element to use for intersection (null = viewport). @default null */
  root?: Element | null;
}

/** Callback invoked when visibility changes */
type VisibilityCallback = (isVisible: boolean) => void;

/** Internal tracking for observed elements */
interface ObservedElement {
  callback: VisibilityCallback;
  wasVisible: boolean;
}

/** Observer pool entry */
interface ObserverEntry {
  observer: IntersectionObserver;
  elements: Map<Element, ObservedElement>;
  config: Required<VisibilityTriggerConfig>;
}

/** Generate a key for an observer configuration */
function getConfigKey(config: Required<VisibilityTriggerConfig>): string {
  const rootId = config.root
    ? (config.root as HTMLElement).id || 'element'
    : 'viewport';
  return `${rootId}|${config.rootMargin}|${config.threshold}`;
}

/** Pool of observers by configuration (internal) */
const observerPool = new Map<string, ObserverEntry>();

/**
 * Default margin for visibility-based lazy loading.
 * Triggers loading when element is within 200px of viewport.
 */
/** @codexApi {"parent":"pithy.shared.visibility-trigger","name":"DEFAULT_VISIBILITY_MARGIN","stability":"stable","signature":"'200px'"} */
export const DEFAULT_VISIBILITY_MARGIN = '200px';

/** Default configuration */
const DEFAULT_CONFIG: Required<VisibilityTriggerConfig> = {
  rootMargin: DEFAULT_VISIBILITY_MARGIN,
  threshold: 0.1,
  root: null,
};

/** Get or create an observer for a given configuration */
function getObserver(config: Required<VisibilityTriggerConfig>): ObserverEntry {
  const key = getConfigKey(config);

  let entry = observerPool.get(key);
  if (entry) {
    return entry;
  }

  const elements = new Map<Element, ObservedElement>();

  const observer = new IntersectionObserver(
    entries => {
      for (const intersectionEntry of entries) {
        const observed = elements.get(intersectionEntry.target);
        if (!observed) continue;

        const isVisible = intersectionEntry.isIntersecting;
        if (isVisible !== observed.wasVisible) {
          observed.wasVisible = isVisible;
          observed.callback(isVisible);
        }
      }
    },
    {
      root: config.root,
      rootMargin: config.rootMargin,
      threshold: config.threshold,
    }
  );

  entry = { observer, elements, config };
  observerPool.set(key, entry);

  return entry;
}

/**
 * Observe an element for visibility changes.
 * @returns Cleanup function to stop observing
 */
function observeVisibility(
  element: Element,
  callback: VisibilityCallback,
  config: VisibilityTriggerConfig = {}
): () => void {
  const fullConfig: Required<VisibilityTriggerConfig> = {
    ...DEFAULT_CONFIG,
    ...config,
  };

  const entry = getObserver(fullConfig);

  entry.elements.set(element, {
    callback,
    wasVisible: false,
  });

  entry.observer.observe(element);

  return () => {
    entry.elements.delete(element);
    entry.observer.unobserve(element);

    if (entry.elements.size === 0) {
      entry.observer.disconnect();
      observerPool.delete(getConfigKey(fullConfig));
    }
  };
}

/**
 * Observe an element and trigger callback once when visible.
 * Automatically stops observing after first visibility.
 * @returns Cleanup function (useful if unmounted before visible)
 */
/** @codexApi {"parent":"pithy.shared.visibility-trigger","name":"observeVisibilityOnce","stability":"stable","signature":"(element: Element, callback: () => void, config?: VisibilityTriggerConfig) => () => void"} */
export function observeVisibilityOnce(
  element: Element,
  callback: () => void,
  config: VisibilityTriggerConfig = {}
): () => void {
  let cleanup: (() => void) | null = null;

  cleanup = observeVisibility(
    element,
    isVisible => {
      if (isVisible) {
        if (cleanup) {
          cleanup();
          cleanup = null;
        }
        callback();
      }
    },
    config
  );

  return () => {
    if (cleanup) {
      cleanup();
      cleanup = null;
    }
  };
}
