/** @codex
{
  "id": "pithy.ssr.types",
  "title": "SSR Type Definitions",
  "category": "types"
}
*/

/**
 * @pithyjs/ssr - Type Definitions
 *
 * SSR-specific types for Server-Side Rendering and Static Site Generation.
 * Router types (RouteNode, LoaderContext, etc.) are imported from @pithyjs/router where needed.
 */

// =============================================================================
// Common Utility Types
// =============================================================================

/**
 * Cross-origin attribute values for resources
 */
export type CrossOrigin = 'anonymous' | 'use-credentials';

/**
 * Fetch priority hint for resources
 */
export type FetchPriority = 'high' | 'low' | 'auto';

/**
 * Referrer policy for resources
 */
export type ReferrerPolicy =
  | 'no-referrer'
  | 'no-referrer-when-downgrade'
  | 'origin'
  | 'origin-when-cross-origin'
  | 'same-origin'
  | 'strict-origin'
  | 'strict-origin-when-cross-origin'
  | 'unsafe-url';

/**
 * Link target attribute values
 */
export type LinkTarget = '_self' | '_blank' | '_parent' | '_top';

// =============================================================================
// Head/SEO Types
// =============================================================================

/**
 * Head configuration for SEO
 */
export interface HeadConfig {
  /** Page title */
  title?: string;
  /** Meta tags */
  meta?: MetaTag[];
  /** Link tags (stylesheets, preloads, etc.) */
  link?: LinkTag[];
  /** Script tags */
  script?: ScriptTag[];
  /** Base tag */
  base?: BaseTag;
  /** HTML attributes for <html> element */
  htmlAttrs?: Record<string, string>;
  /** Attributes for <body> element */
  bodyAttrs?: Record<string, string>;
}

/**
 * Meta tag definition
 */
export interface MetaTag {
  /** Name attribute (e.g., "description", "viewport") */
  name?: string;
  /** Property attribute (e.g., "og:title", "og:image") */
  property?: string;
  /** HTTP-equiv attribute */
  httpEquiv?: string;
  /** Content value */
  content: string;
  /** Charset (for charset meta tag) */
  charset?: string;
}

/**
 * Link tag definition
 */
export interface LinkTag {
  /** Relationship (e.g., "stylesheet", "preload", "icon") */
  rel: string;
  /** URL */
  href: string;
  /** MIME type */
  type?: string;
  /** Cross-origin setting */
  crossorigin?: CrossOrigin;
  /** As attribute for preload */
  as?: string;
  /** Media query */
  media?: string;
  /** Sizes for icons */
  sizes?: string;
  /** Fetch priority */
  fetchpriority?: FetchPriority;
  /** Referrer policy */
  referrerpolicy?: ReferrerPolicy;
}

/**
 * Script tag definition
 */
export interface ScriptTag {
  /** Script source URL */
  src?: string;
  /** Inline script content */
  content?: string;
  /** Script type (defaults to module for src, text/javascript for inline) */
  type?: string;
  /** Async loading */
  async?: boolean;
  /** Defer loading */
  defer?: boolean;
  /** Cross-origin setting */
  crossorigin?: CrossOrigin;
  /** Fetch priority */
  fetchpriority?: FetchPriority;
  /** Referrer policy */
  referrerpolicy?: ReferrerPolicy;
  /** Integrity hash for SRI */
  integrity?: string;
  /** Nonce for CSP */
  nonce?: string;
}

/**
 * Base tag definition
 */
export interface BaseTag {
  href?: string;
  target?: LinkTarget;
}

/**
 * Collected head state during SSR
 */
export interface HeadState {
  title: string;
  meta: MetaTag[];
  link: LinkTag[];
  script: ScriptTag[];
  base?: BaseTag;
  htmlAttrs: Record<string, string>;
  bodyAttrs: Record<string, string>;
}

// =============================================================================
// SSR Context Types
// =============================================================================

/**
 * SSR context available during server-side rendering
 */
export interface SSRContext {
  /** Current URL being rendered */
  url: string;
  /** Route parameters */
  params: Record<string, string>;
  /** Query parameters */
  query: Record<string, string>;
  /** Collected head state */
  head: HeadState;
  /** Loader data by route segment ID */
  loaderData: Record<string, unknown>;
  /** Flag indicating SSR mode */
  isSSR: true;
  /** Redirect URL if a redirect was triggered */
  redirectTo?: string;
  /** HTTP status code */
  status: number;
}

// =============================================================================
// Render Types
// =============================================================================

/**
 * Result from renderToString
 */
export interface RenderResult {
  /** Rendered HTML content */
  html: string;
  /** Collected head state */
  head: HeadState;
  /** Serialized state for hydration */
  state: SerializedState;
  /** HTTP status code */
  status: number;
  /** Redirect URL if redirect occurred */
  redirectTo?: string;
  /** Timing information */
  timing?: RenderTiming;
  /**
   * What the layout taint dropped, and what looks like it escaped.
   *
   * Returned rather than logged: `renderToString()` is the per-request SSR path
   * as well as the static-export one, so writing directly to the console here
   * would emit on every production request for a page that is behaving exactly
   * as designed. The static-export CLI reports these; a server can ignore them.
   */
  layoutDiagnostics?: LayoutDiagnostics;
}

/**
 * Layout-taint findings for one render.
 */
export interface LayoutDiagnostics {
  /** Measurement-derived declarations removed before serialization. */
  droppedStyles: string[];
  /**
   * Zero-valued geometry left in the output — the fingerprint of a measurement
   * laundered through a comparison. A heuristic; a genuine zero is possible.
   */
  suspiciousGeometry: string[];
}

/**
 * Timing information for render
 */
export interface RenderTiming {
  /** Total render time (ms) */
  total: number;
  /** Route matching time (ms) */
  routeMatch: number;
  /** Loader execution time (ms) */
  loaders: number;
  /** Component render time (ms) */
  render: number;
  /** Serialization time (ms) */
  serialize: number;
}

// =============================================================================
// Hydration Types
// =============================================================================

/**
 * Serialized state for hydration
 */
export interface SerializedState {
  /** URL that was rendered */
  url: string;
  /** Route parameters */
  params: Record<string, string>;
  /**
   * Query parameters (always serialized; defaults to `{}` when no query params are present)
   */
  query: Record<string, string>;
  /** Loader data by route segment */
  loaderData: Record<string, unknown>;
  /** Timestamp of render */
  timestamp: number;
  /** Version for compatibility checking */
  version: string;
}

/**
 * Options for client hydration
 */
export interface HydrateOptions {
  /** Target element to hydrate */
  target: HTMLElement;
  /** Serialized state from server */
  state?: SerializedState;
  /**
   * Called once the app is mounted. With `outletSelector`, a returned promise
   * puts off `pithy:hydrated` until it resolves. Resolving to `false` means the
   * page never went live, and a rejection is logged: neither sends the event,
   * and the app may be started again. Without it, the event is sent first.
   */
  onHydrated?: () => unknown;
  /** Callback on hydration error */
  onError?: (error: Error) => void;
  /**
   * The outlet of a router that is about to mount. While it is empty, it keeps
   * its exported content, and `pithy:hydrated` waits for `onHydrated`.
   * `bootstrap()` sets this.
   */
  outletSelector?: string;
}

// =============================================================================
// HTML Shell Types
// =============================================================================

/**
 * Options for HTML shell generation
 */
export interface ShellOptions {
  /** Rendered HTML content */
  html: string;
  /** Head state */
  head: HeadState;
  /** Serialized state for hydration (omit in static/no-JS mode to skip the state script) */
  state?: SerializedState;
  /** Script URLs to include */
  scripts?: string[];
  /** Stylesheet URLs to include */
  styles?: string[];
  /** HTML lang attribute */
  lang?: string;
  /** Additional body attributes */
  bodyAttrs?: Record<string, string>;
  /** ID of app container element */
  appId?: string;
  /** Inline critical CSS */
  criticalCss?: string;
  /** Preload hints */
  preloads?: PreloadHint[];
}

/**
 * Resource preload hint
 */
export interface PreloadHint {
  href: string;
  as: 'script' | 'style' | 'font' | 'image' | 'fetch';
  type?: string;
  crossorigin?: CrossOrigin;
}

// =============================================================================
// SSG Types
// =============================================================================

/**
 * Result from SSG build
 */
export interface SSGResult {
  /**
   * Successfully rendered ROUTE paths.
   *
   * The site-wide not-found document is not one of these. It has no route path
   * of its own — it is rendered at a synthetic URL and written to a fixed
   * filename — so reporting it as `/404` both invented a route the app may not
   * have and, for an app that *does* define `/404`, listed that path twice with
   * no way to tell the two entries apart. See {@link SSGResult.notFound}.
   */
  rendered: string[];
  /** Failed paths with errors */
  failed: Array<{ path: string; error: Error }>;
  /**
   * Entry the site-wide not-found document was written to (`404.html`), or
   * `null` when none was written.
   *
   * This is `generateStaticSite()`'s result. It emits a 404 only when given a
   * `routes` tree containing a top-level catch-all, so `null` means either no
   * such route or a render that wrote no file (a redirect). The extra reasons
   * `buildSSG()` can decline — a catch-all that rendered no content, or a
   * hand-authored `public/404.html` — belong to its own `SSGBuildResult`; this
   * engine implements neither.
   */
  notFound: string | null;
  /** Total build time (ms) */
  totalTime: number;
}

// =============================================================================
// Environment Types
// =============================================================================

/**
 * SSR environment setup result
 */
export interface SSREnvironment {
  /** Cleanup function to release resources */
  cleanup: () => void;
  /** The window object (from happy-dom) */
  window: Window;
  /** The document object */
  document: Document;
}

// =============================================================================
// Constants
// =============================================================================

/**
 * Current SSR package version (for state compatibility)
 */
export const SSR_VERSION = '0.1.0';

/**
 * Default state variable name on window
 */
export const STATE_VAR_NAME = '__PITHY__';

/**
 * Hydration complete flag name
 */
export const HYDRATED_FLAG = '__PITHY_HYDRATED__';

/**
 * Set while the app is mounted but its outlet still shows exported content
 */
export const HYDRATION_PENDING_FLAG = '__PITHY_HYDRATION_PENDING__';

/**
 * Default app container ID
 */
export const DEFAULT_APP_ID = 'app';
