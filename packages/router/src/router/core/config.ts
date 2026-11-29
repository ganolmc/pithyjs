/** @codex
{
  "id": "pithy.router.core.config",
  "title": "Router Configuration Normalization",
  "category": "runtime"
}
*/

import type { RouterConfig } from './types';

/**
 * Normalized router configuration with all required fields except prefetch and historyAdapter
 * historyAdapter is excluded because it has a runtime default (BrowserHistoryAdapter)
 */
type NormalizedRouterConfig = Required<
  Omit<RouterConfig, 'prefetch' | 'historyAdapter'>
> &
  Pick<RouterConfig, 'prefetch' | 'historyAdapter'>;

/**
 * Default router configuration values
 */
const DEFAULT_CONFIG: Partial<NormalizedRouterConfig> = {
  basePath: '',
  trailingSlash: 'never',
  decodeParams: true,
  viewTransitions: false,
  a11y: true,
  interceptLinks: true,
  linkIgnoreAttr: 'data-router-ignore',
  loadingPolicy: 'replace',
  popstateLoading: 'none',
  setAsGlobal: true,
  // exposeToWindow will be set dynamically in Router constructor based on env
  exposeToWindow: false,
  windowKey: 'router',
  outletSelector: '[data-router-outlet]',
};

/** @codexApi {"parent":"pithy.router.core.config","name":"normalizeConfig","stability":"stable","signature":"(config?: RouterConfig) => RouterConfig"} */
/**
 * Normalize and merge user-provided router configuration with defaults
 * @param config - User-provided router configuration
 * @returns Normalized router configuration with all required fields
 */
export function normalizeConfig(config: RouterConfig = {}): RouterConfig {
  return {
    ...DEFAULT_CONFIG,
    ...config,
  } as RouterConfig;
}

/** @codexApi {"parent":"pithy.router.core.config","name":"initializeScrollRestoration","stability":"stable","signature":"() => void"} */
/**
 * Initialize manual scroll restoration to disable browser's automatic behavior
 * This is a side effect that should be called once during router initialization
 */
export function initializeScrollRestoration(): void {
  try {
    if (typeof history !== 'undefined' && 'scrollRestoration' in history) {
      history.scrollRestoration = 'manual';
    }
  } catch (e) {
    console.warn('[Router] Failed to set scroll restoration to manual:', e);
  }
}
