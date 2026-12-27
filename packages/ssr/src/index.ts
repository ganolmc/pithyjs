/** @codex
{
  "id": "pithy.ssr",
  "title": "Server-Side Rendering",
  "category": "feature"
}
*/

/**
 * @pithyjs/ssr - Server-Side Rendering for PithyJS
 *
 * Main entry point exporting types and shared utilities.
 *
 * For server-side code, import from '@pithyjs/ssr/server':
 * ```ts
 * import { renderToString, htmlShell } from '@pithyjs/ssr/server';
 * ```
 *
 * For client-side code, import from '@pithyjs/ssr/client':
 * ```ts
 * import { hydrate, readState } from '@pithyjs/ssr/client';
 * ```
 */

// =============================================================================
// Types - All types are available from main entry
// =============================================================================

export type {
  // Utility types
  CrossOrigin,
  FetchPriority,
  ReferrerPolicy,
  LinkTarget,

  // Head/SEO types
  HeadConfig,
  HeadState,
  MetaTag,
  LinkTag,
  ScriptTag,
  BaseTag,

  // SSR types
  SSRContext,
  SSREnvironment,
  RenderResult,
  RenderTiming,

  // Hydration types
  SerializedState,
  HydrateOptions,

  // Shell types
  ShellOptions,
  PreloadHint,

  // SSG types
  SSGResult,
} from './shared/types.js';

// =============================================================================
// Constants
// =============================================================================

export {
  SSR_VERSION,
  STATE_VAR_NAME,
  HYDRATED_FLAG,
  DEFAULT_APP_ID,
} from './shared/types.js';

// =============================================================================
// Shared Head API (works on both server and client)
// =============================================================================

export { head, renderHead, renderHtmlAttrs } from './shared/head.js';

export {
  seoHead,
  jsonLd,
  generateSitemap,
  robotsTxt,
  type SeoOptions,
  type SitemapEntry,
  type RobotsOptions,
} from './shared/seo.js';

/**
 * Create empty head state
 *
 * @returns Empty head state object
 */
export function createEmptyHeadState(): import('./shared/types.js').HeadState {
  return {
    title: '',
    meta: [],
    link: [],
    script: [],
    htmlAttrs: {},
    bodyAttrs: {},
  };
}
