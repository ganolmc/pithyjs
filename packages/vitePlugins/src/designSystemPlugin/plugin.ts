/** @codex
{
  "id": "pithy.vite-plugin-design-system",
  "title": "Vite Plugin for Design System CSS Tree-Shaking",
  "category": "plugin",
  "description": "CSS tree-shaking plugin that extracts used utility classes from source files and generates only the CSS needed.",
  "since": "0.0.1",
  "stability": "experimental",
  "testing": {
    "unit": { "required": false, "covered": false },
    "integration": { "required": true, "covered": true, "file": "integration.test.ts" },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import type { Plugin, ResolvedConfig, ViteDevServer } from 'vite';
import { readFileSync, readdirSync, realpathSync, statSync } from 'fs';
import {
  join,
  dirname,
  extname,
  relative,
  isAbsolute,
  posix,
  win32,
} from 'path';
import {
  themeToCss,
  resolveTheme,
  designSystemToCss,
} from '@pithyjs/design-system/palette';
import { createCollector, type Collector } from './collector';
import {
  collectChannelVarRefs,
  createChannelVarGate,
  isChannelScanCandidate,
  resolveChannelScanRoots,
  scanChannelVarRefs,
  type ChannelVarScan,
} from './channelVars';
import { generateCSS } from './generator';
import { enumerateAllUtilities } from './enumerate';
import {
  VIRTUAL_MODULE_ID,
  RESOLVED_VIRTUAL_MODULE_ID,
  resolveOptions,
  defaultModeOf,
  type DesignSystemPluginOptions,
} from './types';

/**
 * Format byte count to human-readable string
 */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  return `${kb.toFixed(1)} KB`;
}

/**
 * Last-resort spelling of the same thing {@link registryExclusions} names exactly:
 * for a path the resolver never produced, such as a `transform` id reaching
 * in through a published install.
 */
const UI_KIT_REGISTRY_PATH = /\/ui-kit\/(?:src|dist)\/registry\//;

/** The one directory inside ui-kit that holds generated modules. */
const REGISTRY_DIR_NAME = 'registry';

/** The package whose registry this plugin must not read. */
const UI_KIT_NAME = '@pithyjs/ui-kit';

/** Vite's default `resolve.extensions`, for a config that sets none. */
const RESOLVE_EXTENSIONS = [
  '.mjs',
  '.js',
  '.mts',
  '.ts',
  '.jsx',
  '.tsx',
  '.json',
] as const;

/** A JS extension may be the OUTPUT name of a TypeScript source. */
const TS_SOURCE_EXTENSIONS: Record<string, readonly string[]> = {
  '.js': ['.ts', '.tsx'],
  '.jsx': ['.tsx'],
  '.mjs': ['.mts', '.mtsx'],
  '.cjs': ['.cts', '.ctsx'],
};

/** `statSync`, or undefined for a path that does not exist. */
function statOf(p: string) {
  try {
    return statSync(p);
  } catch {
    return undefined;
  }
}

/** Vite's default `resolve.mainFields`, for a config that sets none. */
const MAIN_FIELDS = ['browser', 'module', 'jsnext:main', 'jsnext'] as const;

/**
 * A directory's package entry, in Vite's order: `exports`, each main field,
 * then `main`. `undefined` means no manifest or no entry, so `index` is next;
 * `null` means an entry this does not evaluate (a conditional `exports` map,
 * a `browser` entry Vite would choose by sniffing), and the caller must
 * exclude nothing rather than guess.
 */
function packageEntry(
  dir: string,
  mainFields: readonly string[]
): string | null | undefined {
  let raw: string;
  try {
    raw = readFileSync(join(dir, 'package.json'), 'utf8');
  } catch {
    return undefined;
  }
  let pkg: Record<string, unknown>;
  try {
    pkg = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (pkg.exports !== undefined) {
    const exp = pkg.exports as Record<string, unknown> | string | null;
    const root = exp && typeof exp === 'object' && '.' in exp ? exp['.'] : exp;
    return typeof root === 'string' ? root : null;
  }
  for (const field of [...mainFields, 'main']) {
    const value = pkg[field];
    if (field === 'browser') {
      const entry =
        value && typeof value === 'object'
          ? (value as Record<string, unknown>)['.']
          : value;
      if (typeof entry !== 'string') continue;
      // Vite picks between a browser entry and a different `module` entry
      // by sniffing the file for ESM syntax; that is not mirrored here.
      const sniffed =
        mainFields.includes('module') &&
        typeof pkg.module === 'string' &&
        pkg.module !== entry;
      return sniffed ? null : entry;
    }
    // Vite's `entryPoint ||= data.main`: an empty entry is no entry.
    if (typeof value === 'string' && value) return value;
  }
  return undefined;
}

/**
 * The module file an alias replacement actually resolves to.
 *
 * A replacement is a string substitution, not a module id. Vite's order: the
 * literal file, then the TS source of a JS spelling, then each of the
 * configured `extensions` in order; only then a directory, through its
 * package entry and else its `index`. A directory is never the answer: it
 * names one entry module, not every file in it.
 */
function resolveReplacement(
  replacement: string,
  extensions: readonly string[],
  mainFields: readonly string[],
  readManifest = true
): string | undefined {
  const direct = statOf(replacement);
  if (direct?.isFile()) return replacement;
  const ext = extname(replacement);
  const stem = ext ? replacement.slice(0, -ext.length) : replacement;
  const candidates = ext
    ? (TS_SOURCE_EXTENSIONS[ext] ?? []).map(e => stem + e)
    : [];
  for (const e of extensions) candidates.push(replacement + e);
  const file = candidates.find(candidate => statOf(candidate)?.isFile());
  if (file || !direct?.isDirectory()) return file;

  const entry = readManifest
    ? packageEntry(replacement, mainFields)
    : undefined;
  if (entry === null) return undefined;
  if (entry !== undefined) {
    // With the manifest skipped, as Vite resolves an entry: `main: "."`
    // would otherwise resolve this same directory forever.
    return resolveReplacement(
      join(replacement, entry),
      extensions,
      mainFields,
      false
    );
  }
  return extensions
    .map(e => join(replacement, `index${e}`))
    .find(candidate => statOf(candidate)?.isFile());
}

/**
 * Where generated registry modules live, in this config.
 *
 * `dirs` are whole trees; `files` are individual modules an alias named
 * without saying anything about their siblings. Both spellings of each (as
 * written, and through `realpath`) are present, because the alias stays a
 * symlink while Vite hands `transform` the real path.
 */
type RegistryExclusions = { dirs: readonly string[]; files: readonly string[] };

/** A resolved ui-kit directory, and whether the alias identified the PACKAGE. */
type UiKitTarget = { dir: string; isPackageRoot: boolean };

const NO_EXCLUSIONS: RegistryExclusions = { dirs: [], files: [] };

/**
 * ui-kit's generated entry points, as its package.json `exports` lists them.
 * An alias may redirect any one of them on its own, so each is resolved
 * separately rather than inferred from whichever alias named the package.
 */
const REGISTRY_SUBPATHS = [
  `/${REGISTRY_DIR_NAME}`,
  `/${REGISTRY_DIR_NAME}/components`,
  `/${REGISTRY_DIR_NAME}/docs`,
  `/${REGISTRY_DIR_NAME}/renderer`,
] as const;

/**
 * One alias applied to one importee, by Vite's own rules: exact, or a prefix
 * ending at a `/` segment boundary, or a pattern.
 */
function aliasTargetFor(
  alias: { find: string | RegExp; replacement: string },
  importee: string
): string | undefined {
  if (!alias.replacement) return undefined;

  if (typeof alias.find === 'string') {
    if (alias.find === importee) return alias.replacement;
    if (importee.startsWith(`${alias.find}/`)) {
      return alias.replacement + importee.slice(alias.find.length);
    }
    return undefined;
  }

  // A LOCAL CLONE. `test` and `[Symbol.replace]` both advance `lastIndex` on
  // a /g or /y expression, and the object belongs to Vite — leaving it
  // advanced made the user's alias stop resolving for the rest of the build.
  const find = new RegExp(alias.find.source, alias.find.flags);
  if (!find.test(importee)) return undefined;
  find.lastIndex = 0;
  return importee.replace(find, alias.replacement);
}

/** `realpathSync`, or undefined for a path that cannot be resolved. */
function safeRealpath(p: string): string | undefined {
  try {
    return realpathSync(p);
  } catch {
    return undefined;
  }
}

/**
 * ui-kit's generated registry projection — metadata and documentation prose,
 * never component code, so it holds no utility map to find.
 *
 * It is skipped because it NAMES utility classes in example assertions ("has
 * u-icon-sm class"). The scan cannot tell a quoted name in prose from one in a
 * real class map, so those became `!important` rules in every app's entry CSS,
 * where `.u-icon-sm` outweighed Toast's own icon sizing.
 *
 * The exclusions are derived from the RESOLVED aliases, not from the string
 * "ui-kit" in the path: the alias may point anywhere, and an alias onto
 * `/vendor/pithy-ui/src` leaked `u-line-clamp-3` back out when this was a
 * path pattern alone. Every form is checked at this one choke point, so the
 * directory walk and the `transform` hook cannot disagree.
 */
function isGeneratedRegistry(
  normalizedPath: string,
  exclusions: RegistryExclusions
): boolean {
  return (
    exclusions.files.includes(normalizedPath) ||
    exclusions.dirs.some(dir => normalizedPath.startsWith(dir)) ||
    UI_KIT_REGISTRY_PATH.test(normalizedPath)
  );
}

/**
 * Check if a file path matches the include/exclude patterns
 */
function shouldProcessFile(
  filePath: string,
  include: string[],
  exclude: string[],
  exclusions: RegistryExclusions = NO_EXCLUSIONS
): boolean {
  // Simple pattern matching - could use micromatch for more robust matching
  const normalizedPath = filePath.replace(/\\/g, '/');

  if (isGeneratedRegistry(normalizedPath, exclusions)) return false;

  // Check excludes first
  for (const pattern of exclude) {
    if (matchPattern(normalizedPath, pattern)) {
      return false;
    }
  }

  // Check includes
  for (const pattern of include) {
    if (matchPattern(normalizedPath, pattern)) {
      return true;
    }
  }

  return false;
}

/**
 * Simple glob pattern matching
 *
 * Converts glob patterns to regex:
 *   `**\/` → zero or more directory segments (including none)
 *   `*`   → any characters within a single path segment
 *
 * The pattern is tested both anchored and with an arbitrary prefix
 * so that `src/**\/*.ts` matches both `src/main.ts` and
 * `/project/src/pages/App.ts`.
 */
function matchPattern(path: string, pattern: string): boolean {
  // Convert glob pattern to regex
  const regexPattern = pattern
    .replace(/\./g, '\\.')
    .replace(/\*\*\//g, '{{GLOBSTAR_SLASH}}')
    .replace(/\*\*/g, '{{GLOBSTAR}}')
    .replace(/\*/g, '[^/]*')
    .replace(/{{GLOBSTAR_SLASH}}/g, '(.*/)?')
    .replace(/{{GLOBSTAR}}/g, '.*');

  const regex = new RegExp(`^${regexPattern}$|^.*/${regexPattern}$`);
  return regex.test(path);
}

/** Channel declarations an UNGATED sheet carries, for the dropped count. */
function fullChannelDeclarationCount(
  theme: Parameters<typeof themeToCss>[0],
  defaultMode: NonNullable<Parameters<typeof themeToCss>[1]>['defaultMode']
): number {
  const full = themeToCss(theme, { defaultMode });
  return (full.match(/--color-[\w-]+-(?:rgb|l|c|h)\s*:/g) ?? []).length;
}

/**
 * Vite plugin for Pithy Design System CSS tree-shaking
 *
 * Extracts used utility classes from source files and generates
 * only the CSS needed for those utilities.
 *
 * Also prepends the **static design-system token stylesheet** to the virtual
 * module — the color palette plus every other token category (typography,
 * spacing, radius, borders, shadows, motion, a11y, iconography, layout) — so
 * that SSR/SSG output, which never runs the runtime managers, still resolves
 * every `var(--color-*)`, `var(--font-*)`, `var(--control-*)` and friends.
 * Tokens are not gated on utility usage — UI Kit component SCSS references them
 * outside of any `u-*` class, so that would leave those components unstyled. The
 * one exception is each colour token's `-rgb`/`-l`/`-c`/`-h` channel variants,
 * gated on `var()` references found in scanned stylesheets; see
 * `gateChannelVars`.
 *
 * Pass the app's design system config as the `designSystem` option so the
 * emitted tokens match what `initDesignSystem()` will write; if they diverge,
 * hydration rewrites the tokens and the page flashes.
 *
 * Keep that config in its own module and import it from both `pithy.config.ts`
 * and `vite.config.ts`. Do **not** import `./pithy.config` here: `vite.config.ts`
 * is bundled by esbuild and then executed by bare Node, and Vite externalizes
 * bare specifiers, so it would drag `@pithyjs/shared`'s `defineConfig` into a
 * Node ESM import that fails with `ERR_MODULE_NOT_FOUND`. A dedicated module
 * with no runtime imports still gives one source of truth.
 *
 * @example
 * // design-system.config.ts — type import only, so bare Node can load it
 * import type { DesignSystemConfig } from '@pithyjs/design-system/palette';
 *
 * export const designSystem: DesignSystemConfig = {
 *   shadows: { preset: 'elevated' },
 * };
 *
 * @example
 * // vite.config.ts
 * import { designSystemPlugin } from '@pithyjs/vite-plugin';
 * import { designSystem } from './design-system.config';
 *
 * export default defineConfig({
 *   plugins: [
 *     designSystemPlugin({
 *       // Same object pithy.config.ts uses — no mirroring, no drift
 *       designSystem,
 *       safelist: ['u-bg-success', /^u-text-/],
 *       debug: true,
 *     })
 *   ]
 * });
 */
/** @codexApi {"parent":"pithy.vite-plugin-design-system","name":"designSystemPlugin","stability":"experimental","signature":"(options?: DesignSystemPluginOptions) => Plugin"} */
export function designSystemPlugin(
  options: DesignSystemPluginOptions = {}
): Plugin {
  const resolvedOptions = resolveOptions(options);
  const { include, exclude, debug, devMode } = resolvedOptions;

  /**
   * Base color tokens are NOT JIT-gated: `var(--color-*)` references come from
   * UI Kit component SCSS as well as from `u-*` utility classes, and the
   * collector only sees utility classes.
   *
   * Their `-rgb`/`-l`/`-c`/`-h` channel variants are gated on references found
   * by {@link scanChannelVarRefs}. `themeToCss` is therefore evaluated per
   * `load()`, not once per plugin instance: the scan it depends on runs in
   * `buildStart`, strictly after this function exists, and in dev it is re-run
   * when a scanned file changes.
   *
   * The gate fails open everywhere detection is uncertain; see
   * {@link scanChannelVarRefs} for why that direction and no other.
   *
   * Imported from the `@pithyjs/design-system/palette` subpath, NOT the package
   * root: the root `dist` entry is not loadable by bare Node (tsc emits
   * extensionless/directory specifiers), and Vite's config bundler externalizes
   * bare specifiers to a path Node then imports — so importing the root here
   * would break every vite.config load. `./palette` is an esbuild-bundled,
   * self-contained, DOM-free ESM file.
   */
  const defaultMode = defaultModeOf(resolvedOptions.designSystem);
  const theme = resolveTheme(resolvedOptions.designSystem.colors);

  function paletteCss(utilityCSS: string): string {
    const gate = createChannelVarGate({
      enabled: resolvedOptions.gateChannelVars,
      scan: channelScan,
      // Everything shipped in the same response, not just the utilities: the
      // token sheet is concatenated below, so a channel reference emitted
      // there would otherwise ship while the gate dropped its variable.
      extraRefs: collectChannelVarRefs(utilityCSS + '\n' + tokensCSS),
      safelist: resolvedOptions.channelVarSafelist,
    });
    log(
      `Channel vars: ${gate.active ? 'gated' : 'all emitted'} — ${gate.reason}`
    );
    // A degraded scan means the feature is off and the build still succeeds,
    // which is indistinguishable from success behind a default-off flag. Warn
    // unconditionally, once, the way collect-css.ts does for its analogous
    // "no plugin registered" case.
    if (gate.degraded && resolvedOptions.gateChannelVars && !warnedInactive) {
      warnedInactive = true;
      console.warn(
        `[pithy-design-system] Channel-variable gating is INACTIVE — ${gate.reason}. ` +
          `Every --color-*-rgb/-l/-c/-h variable ships. Pass debug: true for the scan roots.`
      );
    }
    const css = themeToCss(theme, {
      defaultMode,
      keepChannelVar: gate.active ? gate.keep : undefined,
    });

    // The ACTIVE path needs a signal too, and until now only the harmless
    // state (gate off, keeping everything) printed anything. Every fail-closed
    // path in this module is silent in a real build otherwise: the only way one
    // has ever been found is by someone reading the scanner. One line, once,
    // naming what was dropped and where it looked.
    if (gate.active && !announcedActive) {
      announcedActive = true;
      const kept = (css.match(/--color-[\w-]+-(?:rgb|l|c|h)\s*:/g) ?? [])
        .length;
      const dropped = fullChannelDeclarationCount(theme, defaultMode) - kept;
      console.info(
        `[pithy-design-system] Channel-variable gating ACTIVE — dropped ${dropped} ` +
          `of ${dropped + kept} channel declarations (${gate.reason}). ` +
          `Scanned: ${channelScan?.filesScanned ?? 0} file(s) under ` +
          `${scannedRoots.join(', ') || 'no roots'}. ` +
          `A variable missing with JavaScript disabled means this scan did not see it — ` +
          `add it to channelVarSafelist or a root to channelVarScanRoots.`
      );
    }
    return css;
  }

  /**
   * Static stylesheet for every **non-color** token category — typography,
   * spacing, radius, borders, shadows, motion, a11y, iconography, layout.
   *
   * Same problem as the palette above, same shape of fix: those categories are
   * written to `document.documentElement.style` by their runtime managers, so a
   * JS-disabled SSG page had ~106 undefined `var()` references — headers in
   * Times serif, zero-padding buttons, no shadows, no focus rings. Serializing
   * them here makes the page paint correctly with no JavaScript, and the runtime
   * managers then write byte-identical values on hydration (both sides go
   * through the same pure formatters), so hydration is a visual no-op.
   *
   * Driven by the whole `designSystem` config rather than plugin-local defaults:
   * emitting defaults while the app configures `bodyFont: 'Inter'` would just
   * trade "undefined until JS" for "wrong until JS".
   *
   * Deliberately NOT JIT-gated: UI Kit component SCSS references these tokens
   * outside any `u-*` utility class, so filtering by detected utility usage
   * would leave those components unstyled. Cost is a fixed ~10 KB raw / ~2 KB
   * gzip per page. A usage gate of the shape the palette's channel variants got
   * is possible here too, but these are one variable per token, not five.
   *
   * Computed once per plugin instance — pure, deterministic, and dependent only
   * on plugin options, never on collector state.
   */
  const tokensCSS = designSystemToCss(resolvedOptions.designSystem, {
    defaultMode,
  });

  /** Palette + non-color tokens, prepended to every virtual-module response. */
  function staticTokens(utilityCSS: string): string {
    return paletteCss(utilityCSS) + '\n' + tokensCSS;
  }

  let config: ResolvedConfig;
  let devServer: ViteDevServer | null = null;
  let collector: Collector;
  /** Channel-variable references found on disk; `null` until `buildStart`. */
  let channelScan: ChannelVarScan | null = null;
  let cachedCSS: string | null = null;
  let lastHash: string = '';
  let fullCSSBytes: number | null = null;

  /**
   * `<resolved ui-kit dir>/registry/`, with the realpath spelling too so an
   * alias onto a symlink and a `transform` id that is the real path both
   * match. `undefined` until first asked; reset in `configResolved`.
   */
  let registryExclusionsCache: RegistryExclusions | undefined;

  /** Latch so the degraded-scan warning prints once per build, not per load. */
  let warnedInactive = false;
  /** Same, for the active-path summary. */
  let announcedActive = false;
  /** Roots the last scan actually read, for that summary. */
  let scannedRoots: string[] = [];

  /** Log debug messages if debug mode is enabled */
  function log(...args: unknown[]): void {
    if (debug) {
      console.log('[pithy-design-system]', ...args);
    }
  }

  /**
   * Resolve the @pithyjs/ui-kit source directory from Vite aliases.
   * Returns the absolute path if found, undefined otherwise.
   *
   * The alias replacement may point to a file (e.g. `.../src/index.ts`)
   * rather than a directory. In that case we normalize to the containing
   * directory so that `walk()` can enumerate the source tree.
   *
   * Matches exact, prefix, subpath and RegExp aliases, in three passes ordered
   * by how strongly each form identifies the package (see the body). A subpath
   * (`@pithyjs/ui-kit/styles`) is peeled back to the package root; one that
   * cannot be peeled is used as-is, last.
   *
   * Hand-rolls Vite's alias semantics, as `aliasReplacement` in
   * channelVars.ts does. #366 proposes replacing both with
   * `config.createResolver()`.
   */
  function resolveUiKitTarget(): UiKitTarget | undefined {
    const aliases = aliasList();
    if (aliases.length === 0) return undefined;

    // The loop takes the first USABLE answer, so a weaker form must not run
    // before a stronger one — order of keys in the alias object would decide
    // the result. 0 NAMES the package, 1 DERIVES a root by stripping the
    // subpath, 2 falls back to the aliased directory.
    for (const pass of [0, 1, 2] as const) {
      for (const alias of aliases) {
        const dir = resolveFromAlias(alias, pass);
        // Pass 2 is a module's PARENT, which is a directory to scan and
        // nothing more. Only passes 0 and 1 identify the package itself, so
        // only they may imply where its registry sits.
        if (dir) return { dir, isPackageRoot: pass !== 2 };
      }
    }

    return undefined;
  }

  function resolveUiKitDir(): string | undefined {
    return resolveUiKitTarget()?.dir;
  }

  /** `config.resolve.alias` as a list; Vite's object form is not supported. */
  function aliasList(): { find: string | RegExp; replacement: string }[] {
    const aliases = config.resolve?.alias;
    return Array.isArray(aliases) ? aliases : [];
  }

  /**
   * One alias entry -> a usable ui-kit directory, or undefined.
   * `pass` selects which alias forms are eligible; see resolveUiKitDir.
   */
  function resolveFromAlias(
    alias: { find: string | RegExp; replacement: string },
    pass: 0 | 1 | 2
  ): string | undefined {
    if (!alias.replacement) return undefined;
    const NAME = UI_KIT_NAME;

    if (typeof alias.find === 'string') {
      // Vite's rule, not exact-only: `=== name`, or a prefix ending at a
      // `/` SEGMENT boundary. Exact-only here meant `{find:'@pithyjs'}`
      // resolved nowhere, so ui-kit's utility classes never reached the
      // collector and its components rendered UNSTYLED in JIT mode.
      if (alias.find === NAME) {
        return pass === 0 ? normalizeToDir(alias.replacement) : undefined;
      }
      if (NAME.startsWith(`${alias.find}/`)) {
        return pass === 0
          ? normalizeToDir(alias.replacement + NAME.slice(alias.find.length))
          : undefined;
      }
      if (alias.find.startsWith(`${NAME}/`)) {
        // A SUBPATH alias (`@pithyjs/ui-kit/styles`) names a directory inside
        // the package, so peel it off to get the root.
        // Neither subpath form may return a path inside the Vite root:
        // `walk(config.root)` covers that tree, and `log()` would report an
        // APP directory as "ui-kit source".
        const sub = alias.find.slice(NAME.length);
        const peeled = peelSubpath(alias.replacement, sub);
        if (peeled !== undefined) {
          if (pass !== 1) return undefined;
          const dir = normalizeToDir(peeled);
          return dir && !isInsideRoot(dir) ? dir : undefined;
        }
        // Unpeelable: the replacement points somewhere else entirely, which is
        // what every app here writes (`.../styles/index.scss`).
        //
        // This is only the directory to SCAN. What to exclude is collected
        // separately, over every alias — see `registryExclusions`.
        if (pass !== 2) return undefined;
        const dir = normalizeToDir(alias.replacement);
        return dir && !isInsideRoot(dir) ? dir : undefined;
      }
      return undefined;
    }

    if (alias.find instanceof RegExp) {
      // A LOCAL CLONE. The alias object is Vite's, and it calls
      // `pattern.test(importee)` on it for every later import. `test` and
      // `[Symbol.replace]` both advance `lastIndex` on /y or /g, so
      // leaving it advanced made the user's alias stop resolving for the
      // rest of the build — a module-resolution failure caused by a CSS
      // plugin. Resetting before the call did not cover that; not touching
      // the object does.
      if (pass !== 0) return undefined;
      const find = new RegExp(alias.find.source, alias.find.flags);
      if (!find.test(NAME)) return undefined;
      find.lastIndex = 0;
      // STRING replacement so `$1` works — the canonical monorepo alias
      // is `/^@pithyjs\/(.*)$/` with `packages/$1/src`.
      // Only accept a usable answer: a broad regex matching first must
      // not shadow a later exact alias that would have worked.
      return normalizeToDir(NAME.replace(find, alias.replacement));
    }

    return undefined;
  }

  /** True when `p` is at or below the Vite root, which `walk()` already covers. */
  function isInsideRoot(p: string): boolean {
    if (!config.root) return false;
    const rel = relative(config.root, p);
    return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
  }

  /**
   * Ensure a path points to a directory. If the path is a file, return
   * its parent directory. Returns undefined if the path doesn't exist.
   */
  /**
   * Every generated-registry path this config can reach.
   *
   * Two independent sources, because one alias cannot answer both questions.
   * The preferred scan root contributes its own `registry/` subtree. Then
   * EVERY explicit `@pithyjs/ui-kit/registry*` alias contributes its own
   * target: an app may point the docs module at one tree and the package at
   * another, and Vite honours both, so deriving the exclusions from the
   * single preferred root let the override's docs through `transform`.
   */
  function registryExclusions(): RegistryExclusions {
    if (registryExclusionsCache) return registryExclusionsCache;
    const dirs = new Set<string>();
    const files = new Set<string>();
    const addDir = (p: string) => {
      for (const q of [p, safeRealpath(p)]) {
        if (q) dirs.add(`${q.replace(/\\/g, '/').replace(/\/+$/, '')}/`);
      }
    };
    const addFile = (p: string) => {
      for (const q of [p, safeRealpath(p)]) {
        if (q) files.add(q.replace(/\\/g, '/'));
      }
    };

    // Where the package's own registry sits — but only from an alias that
    // identified the package. A module's parent directory is not a root.
    const target = resolveUiKitTarget();
    if (target?.isPackageRoot) addDir(join(target.dir, REGISTRY_DIR_NAME));

    // Then every alias that redirects a registry entry point, by the
    // specifier rather than by the alias name, so a pattern alias counts too.
    for (const sub of REGISTRY_SUBPATHS) {
      for (const alias of aliasList()) {
        const replacement = aliasTargetFor(alias, `${UI_KIT_NAME}${sub}`);
        if (!replacement) continue;
        const resolved = resolveReplacement(
          replacement,
          config.resolve?.extensions ?? RESOLVE_EXTENSIONS,
          config.resolve?.mainFields ?? MAIN_FIELDS
        );
        if (!resolved) continue;
        // ALWAYS the file itself, both spellings: a link on the file is not
        // resolved by taking the realpath of its directory, and Vite hands
        // `transform` the real path.
        addFile(resolved);
        const dir = registryDirOf(resolved, sub);
        if (dir) addDir(dir);
      }
    }

    registryExclusionsCache = { dirs: [...dirs], files: [...files] };
    return registryExclusionsCache;
  }

  /**
   * The registry DIRECTORY a file replacement implies, or undefined.
   *
   * Only when the path mirrors the alias name: `<x>/registry/docs.ts` for
   * `/registry/docs` puts the module IN the directory the subpath names, so
   * its generated siblings are covered too.
   *
   * A flat `<x>/registry.ts` ends in `/registry` as well, but that is the
   * file's basename — there the registry is a file, and claiming `<x>` or
   * `<x>/registry/` from it took out a real component. A one-segment subpath
   * claims a directory only through that directory's `index` entry.
   */
  function registryDirOf(replacement: string, sub: string): string | undefined {
    const noExt = replacement.replace(/\\/g, '/').replace(/\.[^./]+$/, '');
    const isIndex = noExt.endsWith('/index');
    const logical = isIndex ? noExt.slice(0, -'/index'.length) : noExt;
    if (!logical.endsWith(sub)) return undefined;
    const drop = sub.split('/').length - 2;
    if (drop === 0) return isIndex ? logical : undefined;
    return logical.split('/').slice(0, -drop).join('/');
  }

  function normalizeToDir(p: string): string | undefined {
    try {
      const stat = statSync(p);
      if (stat.isDirectory()) return p;
      // It's a file — use the parent directory
      return dirname(p);
    } catch {
      return undefined;
    }
  }

  /**
   * Pre-scan source files on disk to populate the collector.
   * Called during buildStart so the virtual CSS module has all
   * utilities available on first load — no timing dependency.
   *
   * Also scans @pithyjs/ui-kit source (via Vite alias) since ui-kit
   * components build utility class names dynamically from maps that
   * the standard app-root walk would miss.
   */
  function scanSourceFiles(): void {
    const files: string[] = [];
    const exclusions = registryExclusions();

    function walk(dir: string): void {
      let entries;
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        if (entry.isDirectory()) {
          if (
            entry.name === 'node_modules' ||
            entry.name === '.git' ||
            entry.name === 'dist'
          )
            continue;
          walk(fullPath);
        } else if (
          entry.isFile() &&
          shouldProcessFile(fullPath, include, exclude, exclusions)
        ) {
          files.push(fullPath);
        }
      }
    }

    // Scan app source files
    walk(config.root);

    // Scan @pithyjs/ui-kit source for dynamic utility class maps
    const uiKitDir = resolveUiKitDir();
    if (uiKitDir) {
      walk(uiKitDir);
      log(`Also scanning ui-kit source: ${uiKitDir}`);
    }

    for (const file of files) {
      try {
        const content = readFileSync(file, 'utf-8');
        collector.updateFile(file, content);
      } catch {
        // Skip unreadable files
      }
    }

    log(
      `Pre-scanned ${files.length} files, found ${collector.getAllUtilities().size} utilities`
    );
  }

  /**
   * Scan every stylesheet reachable from this build for channel-variable usage.
   *
   * Separate from `scanSourceFiles`: that walk is driven by `include`, which
   * lists `.ts`/`.tsx`/`.pithy` and no stylesheet at all, and it stops at the
   * app root plus the aliased ui-kit directory.
   */
  /** Whether two scans would gate identically — same refs, wildcards, degraded. */
  function sameChannelScan(
    a: ChannelVarScan | null,
    b: ChannelVarScan | null
  ): boolean {
    if (a === null || b === null) return a === b;
    const sameSet = (x: Set<string>, y: Set<string>) =>
      x.size === y.size && [...x].every(v => y.has(v));
    return (
      a.degraded === b.degraded &&
      sameSet(a.refs, b.refs) &&
      sameSet(
        a.wildcardSuffixes as Set<string>,
        b.wildcardSuffixes as Set<string>
      )
    );
  }

  function scanChannelVars(): void {
    if (!resolvedOptions.gateChannelVars) return;

    try {
      const plan = resolveChannelScanRoots(
        config.root,
        config.resolve?.alias,
        resolvedOptions.channelVarScanRoots
      );
      // Name the roots. A package outside the Vite root is simply not seen,
      // and the scan cannot report what it never looked at — so the only
      // honest signal is what it DID look at, next to the option that adds
      // more. Without this a sibling workspace package reads as "clean".
      log(
        `Channel-var scan roots (add others with \`channelVarScanRoots\`):\n` +
          plan.roots.map(r => `  - ${r.dir}`).join('\n')
      );
      scannedRoots = plan.roots.map(r => r.dir);
      channelScan = scanChannelVarRefs(plan);
    } catch (err) {
      // An unexpected throw would otherwise escape `buildStart` and fail the
      // build. Uncertainty ships everything; a crash ships nothing.
      channelScan = {
        refs: new Set(),
        wildcardSuffixes: new Set(),
        degraded: true,
        reason: `scan threw: ${String(err)}`,
        filesScanned: 0,
      };
    }
    log(
      `Channel-var scan: ${channelScan.filesScanned} file(s), ` +
        `${channelScan.refs.size} ref(s)` +
        (channelScan.degraded ? ` — DEGRADED: ${channelScan.reason}` : '')
    );
  }

  /**
   * Re-run the channel scan after a dev edit, before the HMR update goes out.
   *
   * The generated CSS is regenerated whenever collector state changes, but the
   * scan is not part of that state: without this, adding `var(--color-info-l)`
   * to a stylesheet regenerates the sheet against the scan taken at startup, the
   * variable is never emitted, and the element is unstyled with no error until
   * the dev server is restarted. Dev and build gate identically so the two
   * produce the same sheet — but do NOT read that as dev surfacing a gate
   * miss. `ThemeManager` writes the channel variables as INLINE styles on
   * `documentElement`, which outrank this `:root` sheet, so any app calling
   * `initDesignSystem()` paints correctly in dev and in a hydrated page even
   * when the gate drops a variable it should have kept. The only place a miss
   * is observable is the JavaScript-disabled static export — which is also
   * the only place it is a bug.
   */
  let rescanTimer: ReturnType<typeof setTimeout> | null = null;
  function rescanChannelVarsSoon(): void {
    if (!resolvedOptions.gateChannelVars) return;
    if (rescanTimer) clearTimeout(rescanTimer);
    rescanTimer = setTimeout(() => {
      rescanTimer = null;
      const before = channelScan;
      scanChannelVars();
      // The scan is a full re-glob, so only pay for the reload when the kept
      // set actually moved. Most edits touch no channel reference at all.
      if (sameChannelScan(before, channelScan)) return;
      cachedCSS = null;
      sendHMRUpdate();
    }, 50);
    rescanTimer.unref?.();
  }

  /**
   * Invalidate the virtual CSS module and send an HMR update.
   * Used for incremental updates during dev (file edits, additions, deletions).
   */
  function sendHMRUpdate(): void {
    if (!devServer) return;
    const module = devServer.moduleGraph.getModuleById(
      RESOLVED_VIRTUAL_MODULE_ID
    );
    if (module) {
      devServer.moduleGraph.invalidateModule(module);
      const updatePath = module.url || VIRTUAL_MODULE_ID;
      devServer.ws.send({
        type: 'update',
        updates: [
          {
            type: 'css-update',
            path: updatePath,
            acceptedPath: updatePath,
            timestamp: Date.now(),
          },
        ],
      });
      log('HMR update sent for changed utilities');
    }
  }

  /**
   * Generate CSS from collected utilities
   */
  function generateAndCacheCSS(): string {
    const utilities = collector.getAllUtilities();
    const currentHash = collector.getHash();

    // Return cached CSS if nothing changed
    if (cachedCSS && currentHash === lastHash) {
      log('Using cached CSS');
      return cachedCSS;
    }

    log(`Generating CSS for ${utilities.size} utilities...`);

    const isJitMode =
      resolvedOptions.jit || (config.command === 'serve' && devMode === 'jit');

    if (isJitMode) {
      const result = generateCSS(utilities, resolvedOptions);
      cachedCSS = staticTokens(result.css) + '\n' + result.css;

      if (debug) {
        const { stats } = result;
        log(
          `Generated: ${stats.matched} matched, ${stats.unknown} unknown`,
          Object.entries(stats.byCategory)
            .map(([cat, n]) => `${cat}:${n}`)
            .join(', ')
        );

        // Compute full CSS size once for comparison
        if (fullCSSBytes === null) {
          const allUtils = enumerateAllUtilities();
          const fullResult = generateCSS(allUtils, resolvedOptions);
          fullCSSBytes = fullResult.stats.cssBytes;
        }

        const pct =
          fullCSSBytes > 0
            ? ((1 - stats.cssBytes / fullCSSBytes) * 100).toFixed(1)
            : '0';
        log(
          `CSS size: ${formatBytes(stats.cssBytes)} (tree-shaken) / ${formatBytes(fullCSSBytes)} (full) — ${pct}% smaller`
        );

        if (result.unknown.size > 0) {
          log('Unknown utilities:', [...result.unknown].slice(0, 10));
          if (result.unknown.size > 10) {
            log(`  ... and ${result.unknown.size - 10} more`);
          }
        }
      }
    } else {
      // Full mode - include all utilities
      const allUtils = enumerateAllUtilities();
      const result = generateCSS(allUtils, resolvedOptions);
      cachedCSS = staticTokens(result.css) + '\n' + result.css;
    }

    lastHash = currentHash;
    return cachedCSS;
  }

  return {
    name: 'pithy-design-system',

    // Read by `@pithyjs/ssr`'s static export, which runs a second,
    // declaration-level purge over the CSS this plugin emits and would
    // otherwise drop the runtime-composed names this safelist protects. There
    // is no import either way between the two packages.
    api: {
      channelVarSafelist: resolvedOptions.channelVarSafelist,
    },

    configResolved(resolvedConfig) {
      config = resolvedConfig;
      registryExclusionsCache = undefined;

      // Initialize collector — pass all enumerated utilities so regex
      // safelist entries (e.g. /^u-text-/) can be expanded correctly.
      collector = createCollector({
        safelist: resolvedOptions.safelist,
        allPossibleUtilities: enumerateAllUtilities(),
      });

      log('Plugin initialized');
      log('Include patterns:', include);
      log('Exclude patterns:', exclude);
      log('JIT mode:', resolvedOptions.jit);
      log('Dev mode:', devMode);
    },

    resolveId(id) {
      if (id === VIRTUAL_MODULE_ID) {
        return RESOLVED_VIRTUAL_MODULE_ID;
      }
      return null;
    },

    load(id) {
      if (id === RESOLVED_VIRTUAL_MODULE_ID) {
        return generateAndCacheCSS();
      }
      return null;
    },

    transform(code, id) {
      // Skip if collector not yet initialized or file doesn't match
      if (
        !collector ||
        !shouldProcessFile(id, include, exclude, registryExclusions())
      ) {
        return null;
      }

      // Extract utilities from the file
      const diff = collector.updateFile(id, code);

      if (diff.hasChanges) {
        // Invalidate cached CSS
        cachedCSS = null;

        if (debug) {
          if (diff.added.size > 0) {
            log(`[${id}] Added:`, [...diff.added]);
          }
          if (diff.removed.size > 0) {
            log(`[${id}] Removed:`, [...diff.removed]);
          }
        }

        // Trigger HMR so the virtual CSS module reloads
        sendHMRUpdate();
      }

      // Don't transform the code, just extract utilities
      return null;
    },

    configureServer(srv: ViteDevServer) {
      devServer = srv;

      for (const event of ['add', 'change', 'unlink'] as const) {
        srv.watcher.on(event, filePath => {
          if (isChannelScanCandidate(filePath)) rescanChannelVarsSoon();
        });
      }

      srv.watcher.on('unlink', filePath => {
        if (
          !shouldProcessFile(filePath, include, exclude, registryExclusions())
        ) {
          return;
        }

        log(`File removed: ${filePath}`);
        collector.removeFile(filePath);
        cachedCSS = null;

        sendHMRUpdate();
      });
    },

    // An in-flight rescan would otherwise fire after the server is disposed,
    // running a full filesystem scan and broadcasting to a closed socket. The
    // SSG export hits this every run: `buildSSG` creates a middleware-mode
    // server whose watcher sees each emitted `.html`, and the last timer lands
    // after `vite.close()`.
    closeBundle() {
      if (rescanTimer) {
        clearTimeout(rescanTimer);
        rescanTimer = null;
      }
      devServer = null;
    },

    buildStart() {
      collector.clear();
      cachedCSS = null;
      lastHash = '';

      // Pre-scan source files so the collector is populated
      // before the virtual CSS module is first loaded
      scanSourceFiles();
      scanChannelVars();

      log('Build started - collector ready');
    },
  };
}

/**
 * Strip a subpath suffix off an alias replacement, yielding the package root.
 * Returns undefined when the replacement does not end with the subpath, or
 * when the peel is not absolute.
 *
 * Separator-insensitive: `sub` comes from an alias `find` and always uses `/`,
 * while `replacement` comes from `path.resolve`. Comparing them raw made the
 * peel never fire on Windows, and CI has no Windows job.
 */
export function peelSubpath(
  replacement: string,
  sub: string
): string | undefined {
  const norm = (x: string) => x.replace(/\\/g, '/');
  if (!norm(replacement).endsWith(norm(sub))) return undefined;
  const peeled = replacement.slice(0, -sub.length);
  // `'./styles'` peels to '.', which made the plugin walk the process CWD.
  // Both platforms, not `isAbsolute`: that follows the host and would reject
  // `C:\...` on a POSIX runner. Also catches '' from a bare `/styles`.
  if (!posix.isAbsolute(norm(peeled)) && !win32.isAbsolute(peeled)) {
    return undefined;
  }
  return peeled;
}
