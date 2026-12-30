/** @codex
{
  "id": "pithy.router.constants",
  "title": "Router Configuration Constants",
  "category": "config"
}
*/

/**
 * Router package constants
 *
 * Centralized location for all magic numbers and configuration defaults
 * used throughout the router package.
 */

/**
 * Prefetch configuration defaults
 */
export const PREFETCH_DEFAULTS = {
  /** Default hover delay before prefetching (ms) */
  HOVER_DELAY: 150,

  /** Default cache TTL for prefetched resources (ms) - 5 minutes */
  CACHE_TTL: 300000,

  /** Intent velocity threshold for mouse movement (pixels/second) */
  INTENT_VELOCITY_THRESHOLD: 100,

  /** Number of samples for direction detection */
  INTENT_DIRECTION_SAMPLES: 3,

  /** Maximum cache size for prefetched resources */
  MAX_CACHE_SIZE: 100,
} as const;

/**
 * Scroll and focus management defaults
 */
export const SCROLL_FOCUS_DEFAULTS = {
  /** Delay before attempting to scroll to anchor (ms) */
  ANCHOR_DELAY: 100,

  /** Number of retries for anchor scrolling */
  ANCHOR_RETRIES: 3,

  /** Maximum age for scroll positions (ms) - 5 minutes */
  SCROLL_POSITION_MAX_AGE: 5 * 60 * 1000,

  /** Clean old positions interval (ms) - 1 second */
  CLEAN_POSITIONS_INTERVAL: 1000,

  /** Default max age for cleanup (ms) - 30 minutes */
  DEFAULT_CLEANUP_MAX_AGE: 30 * 60 * 1000,

  /** Announcer element offset (for accessibility) */
  ANNOUNCER_OFFSET: -10000,

  /** Quiet time after the last scroll before the shown entry records it (ms) */
  SCROLL_SAVE_DELAY: 150,

  /** Most scroll positions recorded per SCROLL_SAVE_WINDOW. Safari allows 100 history writes per 30 s, navigations included */
  SCROLL_SAVE_LIMIT: 40,

  /** Window SCROLL_SAVE_LIMIT counts over (ms) */
  SCROLL_SAVE_WINDOW: 30000,
} as const;

/**
 * Loader configuration defaults
 */
export const LOADER_DEFAULTS = {
  /** Default cache TTL for loader data (ms) - 5 minutes */
  CACHE_TTL: 300000,

  /** Default maximum cache size */
  MAX_CACHE_SIZE: 100,
} as const;

/**
 * Route matcher scoring weights
 */
export const MATCHER_SCORES = {
  /** Weight for static segments */
  STATIC_SEGMENT_WEIGHT: 3,

  /** Multiplier for segment score calculation */
  SCORE_MULTIPLIER: 100,
} as const;

/**
 * Loading UI styling constants
 */
export const LOADING_UI = {
  /** Spinner size (px) */
  SPINNER_SIZE: 36,

  /** Spinner border width (px) */
  SPINNER_BORDER: 4,

  /** Loading overlay z-index */
  OVERLAY_Z_INDEX: 1000,

  /** Spinner animation duration (degrees) */
  SPINNER_ROTATION: 360,
} as const;

/**
 * General router configuration
 */
export const ROUTER_CONFIG = {
  /** Default navigation transaction ID for initial mount */
  INITIAL_NAV_ID: 0,

  /** Times the first page is opened again after a navigation that replaced it showed none */
  MAX_INITIAL_REOPENS: 3,
} as const;

/**
 * Router link-directive attribute names — the single source of truth for the
 * attributes the client router reads/sets on `<a>` elements.
 */
export const ROUTER_LINK_ATTRS = {
  link: 'data-router-link',
  bound: 'data-router-bound',
  prefetch: 'data-prefetch',
  activeClass: 'active-class',
  exactMatch: 'exact-match',
  replace: 'replace',
} as const;

/**
 * Link-directive markers that carry no meaning without the client router, so
 * they are safe to strip from static / zero-JS output (e.g. SSG export).
 */
export const ROUTER_LINK_MARKER_ATTRS: readonly string[] = [
  ROUTER_LINK_ATTRS.link,
  ROUTER_LINK_ATTRS.bound,
  ROUTER_LINK_ATTRS.prefetch,
  ROUTER_LINK_ATTRS.activeClass,
  ROUTER_LINK_ATTRS.exactMatch,
  ROUTER_LINK_ATTRS.replace,
];

/**
 * Route module types for cache keys and invalidation
 */
export const ROUTE_MODULE_TYPES = [
  'page',
  'layout',
  'loading',
  'error',
  'loader',
  'config',
] as const;
export type RouteModuleType = (typeof ROUTE_MODULE_TYPES)[number];
