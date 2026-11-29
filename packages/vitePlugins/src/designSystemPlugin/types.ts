/** @codex
{
  "id": "pithy.vite-plugin-design-system.types",
  "title": "Design System Plugin Types",
  "category": "types",
  "description": "TypeScript interfaces and types for the design system CSS tree-shaking plugin.",
  "since": "0.0.1",
  "stability": "experimental",
  "testing": {
    "unit": { "required": false, "covered": false },
    "integration": { "required": false, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import type {
  ThemeMode,
  DesignSystemConfig,
} from '@pithyjs/design-system/palette';

/**
 * Configuration options for the design system tree-shaking plugin
 */
export interface DesignSystemPluginOptions {
  /**
   * The app's **whole** design system config — the same object
   * `pithy.config.ts` puts in its `designSystem` block, passed through verbatim:
   *
   * ```ts
   * // design-system.config.ts — no runtime imports, so bare Node can load it
   * import type { DesignSystemConfig } from '@pithyjs/design-system/palette';
   * export const designSystem: DesignSystemConfig = { shadows: { preset: 'elevated' } };
   *
   * // vite.config.ts
   * import { designSystem } from './design-system.config';
   * designSystemPlugin({ designSystem })
   * ```
   *
   * Keep it in its own module rather than importing `./pithy.config` here:
   * `vite.config.ts` is bundled by esbuild and then run by bare Node, and Vite
   * externalizes bare specifiers, so importing the pithy config drags
   * `@pithyjs/shared`'s `defineConfig` into a Node ESM import that fails with
   * `ERR_MODULE_NOT_FOUND`. `pithy.config.ts` imports the same module, so there
   * is still one source of truth.
   *
   * Every non-color token category (typography, spacing, radius, borders,
   * shadows, motion, a11y, iconography) is serialized into the virtual module
   * from this, so SSR/SSG output paints without JavaScript.
   *
   * This is the only way to configure the emitted tokens: the config object is
   * passed through rather than re-declared, so `pithy.config.ts` stays the
   * single source of truth and there is no second place to drift from. Omit it
   * and the design system's own defaults are emitted — correct for an app that
   * also calls `initDesignSystem()` with no arguments, wrong (a hydration
   * rewrite) for an app that configures presets.
   */
  designSystem?: DesignSystemConfig;

  /**
   * Enable JIT (Just-In-Time) mode that only includes used utilities
   * @default true in production, false in development
   */
  jit?: boolean;

  /**
   * Development mode behavior
   * - 'full': Include all utilities (faster builds, larger CSS)
   * - 'jit': Only include used utilities (slower builds, smaller CSS)
   * @default 'full'
   */
  devMode?: 'full' | 'jit';

  /**
   * Classes to always include regardless of usage detection
   * Supports strings and RegExp patterns
   */
  safelist?: Array<string | RegExp>;

  /**
   * File patterns to scan for utility classes
   * @default ['src/**\/*.ts', 'src/**\/*.tsx', 'src/**\/*.pithy']
   */
  include?: string[];

  /**
   * File patterns to exclude from scanning
   * @default ['**\/*.test.ts', '**\/*.spec.ts', 'node_modules/**']
   */
  exclude?: string[];

  /**
   * Emit a colour token's `-rgb`/`-l`/`-c`/`-h` variables only where a scanned
   * stylesheet reads them. Base tokens and state variants always ship.
   *
   * **OFF by default, deliberately.** Detection is a scan of source TEXT, so it
   * has to be right about regex-vs-division, string nesting, URL grammar and
   * comment syntax across six languages it does not parse. Eight distinct
   * positions where it read a live reference as a comment were found and fixed
   * during review, two of them inside the code added to fix the previous six —
   * and a missed reference drops a declaration that only renders wrong with
   * JavaScript disabled, which is the hardest place to notice it.
   *
   * It fails open everywhere it is uncertain and warns when it degrades, so
   * turning it on is safe to try; the measured saving on `apps/basic-app` is
   * −13,468 bytes raw / −1,455 gzip. BACKLOG #83 replaces this with a
   * declaration-level pass over the FINAL stylesheet, where interpolation is
   * already resolved and none of those positions can exist — 2.66× the gzip
   * saving, measured. Not "no blind spots": that pass has its own, listed on
   * BACKLOG #104.
   *
   * Detection scans the app root, `@pithyjs/ui-kit` and
   * `@pithyjs/design-system`; see the plugin's `channelVars` module.
   *
   * @default false
   */
  gateChannelVars?: boolean;

  /**
   * Channel variables to emit regardless of detected usage — for names built at
   * runtime (`--color-${name}-rgb`), which no scan can see.
   *
   * Added to the built-in list, which already covers the brand `-rgb` tints
   * `ShadowManager` composes. Strings match a full custom property name;
   * RegExps are tested against it.
   *
   * Published on the plugin's `api`, so `pithy-ssg`'s static export forwards it
   * into its own declaration-level purge — which cannot see these references
   * either. Setting it here is enough; no need to repeat the names in
   * `PithyConfig.keepCustomProperties`.
   */
  channelVarSafelist?: Array<string | RegExp>;

  /**
   * Extra directories to scan for `var(--color-*-rgb|-l|-c|-h)`.
   *
   * For a component library outside the Vite root that the automatic
   * `@pithyjs/*` resolution does not cover. A root that cannot be read disables
   * the gate rather than narrowing it.
   */
  channelVarScanRoots?: string[];

  /**
   * Enable debug logging
   * @default false
   */
  debug?: boolean;
}

/**
 * Resolved plugin options with all defaults applied
 */
export interface ResolvedPluginOptions {
  designSystem: DesignSystemConfig;
  jit: boolean;
  devMode: 'full' | 'jit';
  safelist: Array<string | RegExp>;
  include: string[];
  exclude: string[];
  gateChannelVars: boolean;
  channelVarSafelist: Array<string | RegExp>;
  channelVarScanRoots: string[];
  debug: boolean;
}

/**
 * Result of parsing a utility class with variant
 */
export interface ParsedUtility {
  /** The full class name as written (e.g., 'hover:u-bg-primary') */
  full: string;
  /** The variant prefix if any (e.g., 'hover', 'dark') */
  variant: string | null;
  /** The base utility without variant (e.g., 'u-bg-primary') */
  utility: string;
}

/**
 * Definition for a utility pattern that can generate CSS
 */
export interface UtilityPattern {
  /** Pattern name for debugging */
  name: string;
  /** Category for grouping in output */
  category: UtilityCategory;
  /** Regular expression to match utility class names */
  pattern: RegExp;
  /** Generate CSS for a matched utility class */
  generate: (className: string, match: RegExpMatchArray) => string | null;
  /**
   * Mark as externally provided (e.g. by SCSS).
   * When true, the utility is recognized as valid but no CSS is generated
   * (CSS is already provided by another source like compiled SCSS).
   */
  external?: boolean;
}

/**
 * Categories of utilities for organization (10 categories)
 */
export type UtilityCategory =
  | 'colors'
  | 'spacing'
  | 'borders'
  | 'typography'
  | 'layout'
  | 'a11y'
  | 'radius'
  | 'shadows'
  | 'motion'
  | 'iconography';

/**
 * Result of CSS generation
 */
export interface GenerationResult {
  /** Generated CSS string */
  css: string;
  /** Utilities that were successfully matched */
  matched: Set<string>;
  /** Utilities that couldn't be matched to any pattern */
  unknown: Set<string>;
  /** Stats for debugging */
  stats: GenerationStats;
}

/**
 * Statistics from CSS generation
 */
export interface GenerationStats {
  total: number;
  matched: number;
  unknown: number;
  byCategory: Partial<Record<UtilityCategory, number>>;
  /** Generated CSS size in bytes */
  cssBytes: number;
}

/**
 * Collector state tracking utility usage per file
 */
export interface CollectorState {
  /** Map of file path to Set of utilities used in that file */
  fileUtilities: Map<string, Set<string>>;
  /** All unique utilities collected across all files */
  allUtilities: Set<string>;
  /** Utilities from safelist */
  safelistedUtilities: Set<string>;
  /** Hash of current state for cache invalidation */
  hash: string;
}

/**
 * Diff result when utilities change
 */
export interface UtilityDiff {
  added: Set<string>;
  removed: Set<string>;
  hasChanges: boolean;
}

/**
 * Virtual module ID for the generated CSS
 */
export const VIRTUAL_MODULE_ID = 'virtual:pithy-design-system';

/**
 * Resolved virtual module ID (with null byte prefix per Vite convention)
 * The .css suffix tells Vite to process this through its CSS pipeline
 */
export const RESOLVED_VIRTUAL_MODULE_ID = '\0virtual:pithy-design-system.css';

/**
 * Default plugin options
 */
const DEFAULT_OPTIONS: ResolvedPluginOptions = {
  designSystem: {},
  jit: process.env.NODE_ENV === 'production',
  devMode: 'full',
  safelist: [],
  include: ['src/**/*.ts', 'src/**/*.tsx', 'src/**/*.pithy'],
  exclude: ['**/*.test.ts', '**/*.spec.ts', 'node_modules/**'],
  gateChannelVars: false,
  channelVarSafelist: [],
  channelVarScanRoots: [],
  debug: false,
};

/**
 * The mode the unqualified `:root` block paints — i.e. what static HTML with no
 * `data-theme` attribute renders as.
 *
 * `ColorsConfig` is a union — `true` / `false` / an object — and only the object
 * form carries a mode. Anything else means the design system's default, which is
 * what `themeToCss()` falls back to when `defaultMode` is undefined.
 *
 * @internal Exported for testing
 */
export function defaultModeOf(
  designSystem: DesignSystemConfig
): ThemeMode | undefined {
  const colors = designSystem.colors;
  return typeof colors === 'object' && colors !== null
    ? colors.mode
    : undefined;
}

/**
 * Resolve user options with defaults.
 *
 * Colors are not a separate option: they come from `designSystem.colors` like
 * every other category, so there is exactly one place to configure them and
 * nothing to keep in agreement.
 */
export function resolveOptions(
  options: DesignSystemPluginOptions = {}
): ResolvedPluginOptions {
  const designSystem = options.designSystem ?? DEFAULT_OPTIONS.designSystem;

  return {
    ...DEFAULT_OPTIONS,
    ...options,
    // Ensure objects/arrays are not undefined
    designSystem,
    safelist: options.safelist ?? DEFAULT_OPTIONS.safelist,
    include: options.include ?? DEFAULT_OPTIONS.include,
    exclude: options.exclude ?? DEFAULT_OPTIONS.exclude,
    gateChannelVars: options.gateChannelVars ?? DEFAULT_OPTIONS.gateChannelVars,
    channelVarSafelist:
      options.channelVarSafelist ?? DEFAULT_OPTIONS.channelVarSafelist,
    channelVarScanRoots:
      options.channelVarScanRoots ?? DEFAULT_OPTIONS.channelVarScanRoots,
  };
}
