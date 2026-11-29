/** @codex
{
  "id": "pithy.shared.config",
  "title": "Application Configuration",
  "category": "runtime"
}
*/

/**
 * @pithyjs/shared - Application Configuration
 *
 * Defines the PithyConfig type for app-level configuration.
 * Apps create a `pithy.config.ts` at their root that the framework
 * reads for design system, router, and SSG settings.
 *
 * Lives in @pithyjs/shared (zero-dep base package) so that non-SSR apps
 * can use `defineConfig()` without pulling in @pithyjs/ssr.
 */

// =============================================================================
// Types
// =============================================================================

/**
 * Application configuration for PithyJS apps.
 *
 * Used in `pithy.config.ts` at the app root.
 * The framework reads this for client bootstrap, SSG builds, and dev mode.
 */
export interface PithyConfig {
  /** Path to the root App component (default: '/src/App') */
  app?: string;
  /** Container element ID in the HTML (default: 'app') */
  appId?: string;
  /** Outlet element ID for SSG page injection (default: 'outlet') */
  outletId?: string;
  /** Design system configuration — passed directly to initDesignSystem() */
  designSystem?: Record<string, unknown>;
  /** Router configuration — passed directly to createRouter() */
  router?: Record<string, unknown>;
  /** Entrance animation preset for section templates (default: "standard") */
  entrance?: {
    preset?: 'none' | 'subtle' | 'standard' | 'expressive';
  };
  /**
   * Custom properties a static export must keep even when its CSS never
   * references them. A trailing `*` is a prefix pattern (`--brand-*`); a
   * `RegExp` is tested against the whole name.
   *
   * For names the page's own JavaScript composes from a string and reads back
   * through `getComputedStyle` — a reference no scan of the CSS can see. The
   * common case is `getDefaultTheme(true)`, which bootstraps a theme by reading
   * `--color-*` off the sheet, so an app doing that needs `['--color-*']`.
   *
   * `['--*']` keeps every name, which is how you turn the purge off entirely.
   */
  keepCustomProperties?: Array<string | RegExp>;
  /** Static-export (`pithy-ssg`) options. */
  ssg?: {
    /**
     * URL paths to write as SPA shells instead of prerendered pages: each gets
     * `<path>/index.html` with the client CSS and script, absolute asset URLs under Vite's `base`,
     * an empty app root and no hydration state. Point the host's rewrite for
     * `<path>/**` at it. Written only with `--hydrate`, and `noindex` unless
     * the head sets robots. Routes at or below the path are not prerendered;
     * one whose `config.ts` sets `prerender = true` fails the build.
     *
     * @example `ssg: { shells: ['/app'] }`
     */
    shells?: string[];
  };
}

// =============================================================================
// Helper
// =============================================================================

/**
 * Define a PithyJS app configuration with type safety.
 *
 * Identity function that provides autocomplete and type checking
 * for `pithy.config.ts` files.
 *
 * @example
 * ```ts
 * // pithy.config.ts
 * import { defineConfig } from '@pithyjs/shared';
 *
 * export default defineConfig({
 *   designSystem: { colors: true, typography: true },
 *   router: { trailingSlash: 'never', a11y: true },
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.shared.config","name":"defineConfig","stability":"stable","signature":"(config: PithyConfig) => PithyConfig"} */
export function defineConfig(config: PithyConfig): PithyConfig {
  return config;
}
