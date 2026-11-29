/** @codex
{
  "id": "pithy.ssr.build.collect-css",
  "title": "SSG CSS Collector",
  "category": "feature",
  "risk": "critical"
}
*/

/**
 * Collect CSS from a Vite dev server's module graph.
 *
 * Used during static-only SSG (no hydration) to inline all CSS
 * since there's no client build to extract it.
 *
 * In hydrate mode this is skipped — the client build extracts CSS
 * into a separate file linked via <link rel="stylesheet">.
 *
 * @module ssr/build/collect-css
 */

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import type { ViteDevServer } from 'vite';

/**
 * Extract CSS string from a Vite-transformed JS module.
 *
 * Vite wraps CSS as JS exports like:
 *   const __vite__css = "..."
 *   export default "..."
 *   __vite_ssr_export_default__("...")
 *
 * This regex matches the quoted CSS content from any of those forms.
 */
/** @internal Exported for testing */
export const CSS_JS_RE =
  /(?:const __vite__css\s*=\s*|__vite_ssr_export_default__\(|export default\s*)"([\s\S]*?)(?<!\\)"/;

/**
 * Detect whether a string looks like JavaScript rather than CSS.
 * Used to prevent Vite HMR wrapper code from leaking into CSS output.
 *
 * Matches JS keywords only at line start (with optional whitespace) followed
 * by whitespace, so CSS constructs like `var(--x)` and `@import` don't match.
 * @internal Exported for testing
 */
const JS_KEYWORD_LINE_RE = /^\s*(import|export|const|let|var|function)\s+/m;
const IMPORT_META_RE = /\bimport\.meta\b/;
const VITE_WRAPPER_RE =
  /\b(__vite_ssr_export_default__|__vite__css|updateStyle)\b/;

export function looksLikeJs(code: string): boolean {
  return (
    JS_KEYWORD_LINE_RE.test(code) ||
    IMPORT_META_RE.test(code) ||
    VITE_WRAPPER_RE.test(code)
  );
}

/** @internal Exported for testing */
export function unescapeCssString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

/**
 * Extract CSS from a Vite-transformed JS module string.
 * Returns the unescaped CSS or null if no CSS pattern is found.
 * @internal Exported for testing
 */
export function extractCssFromJs(code: string): string | null {
  const match = code.match(CSS_JS_RE);
  if (!match) return null;
  return unescapeCssString(match[1]);
}

/**
 * Normalize a root-relative client entry path to a Vite request URL.
 *
 * `entryClient` arrives as a path relative to the app root (`src/main.ts`),
 * but `transformRequest` expects a root-absolute URL (`/src/main.ts`).
 * @internal Exported for testing
 */
export function entryToUrl(entryClient: string): string {
  const normalized = entryClient.replace(/\\/g, '/').replace(/^\.\//, '');
  return normalized.startsWith('/') ? normalized : `/${normalized}`;
}

/** Matches the stylesheet extensions the collector understands. */
const STYLESHEET_RE = /\.(css|scss|sass|less)($|\?)/;

/**
 * Virtual module id for the design-system CSS, collected explicitly up front.
 *
 * The canonical definition is `VIRTUAL_MODULE_ID` in
 * `packages/vitePlugins/src/designSystemPlugin/types.ts`. It is copied rather
 * than imported on purpose: `@pithyjs/vite-plugin` is a build tool and is
 * deliberately not a dependency of `@pithyjs/ssr`, and taking one on so two
 * modules could share a string would couple the runtime package to the plugin
 * package for nothing. `collect-css.test.ts` asserts the two are equal, so the
 * copy cannot drift.
 *
 * @internal Exported for testing
 */
/** @codexApi {"parent":"pithy.ssr.build.collect-css","name":"DS_VIRTUAL_ID","stability":"experimental","signature":"'virtual:pithy-design-system'"} */
export const DS_VIRTUAL_ID = 'virtual:pithy-design-system';

/**
 * Whether a module URL is the design-system virtual module.
 *
 * Once the client entry is warmed, this module is in the graph with `id` and
 * `file` set to `\0virtual:pithy-design-system.css` — but its `url` is the bare
 * `virtual:pithy-design-system`, with NO `.css`. Keying the walk on `url`
 * therefore failed the stylesheet filter and made the recovery unreachable,
 * so a transient failure of the explicit fetch became a false, non-waivable
 * exit 1 on an otherwise healthy export. Key on {@link moduleKey}. It is
 * already collected explicitly at the top of {@link collectCss}, and emitting
 * it again duplicates the entire design system, palette included.
 * @internal Exported for testing
 */
export function isDesignSystemVirtualModule(url: string): boolean {
  // ANCHORED, not a substring test. This gates the whole verdict below, so a
  // false positive exits 0 on a genuinely token-less export. `includes()` was
  // safe only by accident — it goes wrong the day any prefixed id exists, e.g.
  // `virtual:pithy-design-system-print.css`.
  const bare = url.replace(/\0/g, '').split('?')[0];
  return bare === DS_VIRTUAL_ID || bare === `${DS_VIRTUAL_ID}.css`;
}

/** @internal Exported for testing */
export function isStylesheetUrl(url: string): boolean {
  return STYLESHEET_RE.test(url);
}

/**
 * Collapse the spellings Vite uses for the same module into one key.
 *
 * The same file appears in the graph as both `/@fs/Users/…` and `/@fs//Users/…`
 * depending on how it was resolved. Left unnormalized, each spelling is treated
 * as a distinct module and its CSS is emitted twice.
 *
 * Only the `/@fs/` prefix is collapsed — never repeated slashes elsewhere in the
 * string, which would merge distinct modules whose query values contain a URL
 * (`a.css?url=//cdn/x` vs `a.css?url=/cdn/x`).
 *
 * Prefer {@link moduleKey} where a `ModuleNode` is available.
 * @internal Exported for testing
 */
export function normalizeModuleUrl(url: string): string {
  return url.replace(/^(\/@fs)\/+/, '$1/');
}

/**
 * Key for a module known only by its URL.
 *
 * `/@fs/` is Vite's browser-facing spelling of an absolute path, while the graph
 * keys the same module on `id`/`file`, which carry the bare path. Both have to
 * produce one key: an entry-reached sheet whose module the graph cannot resolve
 * yet is recorded from its URL, and is emitted a second time when the graph walk
 * later finds it under the bare path.
 * @internal Exported for testing
 */
export function moduleKeyFromUrl(url: string): string {
  return normalizeModuleUrl(url).replace(/^\/@fs/, '');
}

/**
 * Stable identity for a module in the graph.
 *
 * Vite already knows what a module *is*, so no regex has to guess at the URL.
 *
 * `id` first, not `file`: `id` is the key `idToModuleMap` itself uses, so it is
 * unique per module by construction. `file` is the query-stripped path, which
 * two genuinely distinct modules can share — `a.css` and `a.css?theme=dark`
 * resolve to one `file`, so keying on it drops one of them and its rules never
 * reach the output.
 * @internal Exported for testing
 */
export function moduleKey(mod: {
  file?: string | null;
  id?: string | null;
  url: string;
}): string {
  return mod.id ?? mod.file ?? moduleKeyFromUrl(mod.url);
}

/**
 * Pull the client entry and everything it imports into the module graph, and
 * report the stylesheets it reaches **in import order**.
 *
 * SSG renders through SSR, which never executes the client entry — so the
 * entry's side-effect CSS imports (`import '@pithyjs/ui-kit/styles'`, an app's
 * own `styles.css`) are absent from the graph and would be silently dropped.
 * Walking the entry's import tree registers them.
 *
 * The returned order matters as much as the registration. In a real client
 * bundle the entry's imports are evaluated before any component's, so
 * `@pithyjs/ui-kit/styles` lands before a component stylesheet that overrides
 * it. The module graph is keyed by insertion, and SSR rendering has already
 * inserted component stylesheets by the time this runs, so iterating the graph
 * alone would emit those overrides *before* the rules they override — every
 * equal-specificity app override would win in `pnpm dev` and lose in the
 * exported HTML. Emitting the entry-reachable sheets in BFS order restores the
 * invariant the bundler used to provide.
 *
 * This is a genuine second compile pass, not a cache hit: the SSG render path
 * uses `ssrLoadModule`, which fills `ModuleNode.ssrTransformResult`, whereas
 * `transformRequest` without `{ ssr: true }` consults and fills the separate
 * client `transformResult`. Nothing here is free. The walk is bounded to
 * modules reachable from the entry, which is the price of knowing the order.
 *
 * Failures are non-fatal — an app may legitimately have no client entry
 * (`pithy.config.ts`-only apps) — but a failure of the **entry itself** is
 * reported, because it means no app CSS at all was registered and the build
 * would otherwise succeed while shipping unstyled HTML.
 *
 * @returns Stylesheets reachable from the entry, in import order, each paired
 *   with the same identity key the graph walk uses so neither can emit a sheet
 *   the other already did.
 */
async function warmClientEntry(
  vite: ViteDevServer,
  entryClient: string
): Promise<Array<{ url: string; key: string }>> {
  const entryUrl = entryToUrl(entryClient);
  const queue: string[] = [entryUrl];
  const visited = new Set<string>();
  const stylesheets: Array<{ url: string; key: string }> = [];

  /**
   * Whether the configured client entry is actually on disk.
   *
   * Defensive on both sides: no root means no answer, and the caller treats an
   * unknown as present so a real failure still surfaces.
   */
  const entryFileExists = (): boolean => {
    const root = vite.config?.root;
    if (!root) return true;
    try {
      return existsSync(resolve(root, entryClient));
    } catch {
      return true;
    }
  };

  /**
   * Report a failure that hit the entry itself.
   *
   * A failure anywhere else costs one subtree; a failure on the entry costs
   * everything, because nothing downstream is ever enqueued. The graph walk
   * then finds no app stylesheets and the build emits styleless HTML and exits
   * 0 — the exact failure this warming exists to prevent, so it must be loud.
   */
  const warnEntryFailure = (stage: string, err: unknown): void => {
    // An app may legitimately have no client entry, and `entryClient` defaults
    // to "src/main.ts" whether or not one exists — so a missing file is the
    // documented case, not a fault, and warning about it is noise no config can
    // silence. Only a file that IS there and still failed indicates the
    // styleless-HTML failure this warning exists for. If the root cannot be
    // determined, warn: a missed warning costs a silently unstyled build.
    if (!entryFileExists()) return;
    console.log(
      `  Warning: could not ${stage} the client entry "${entryUrl}": ` +
        `${err instanceof Error ? err.message : err}\n` +
        `  Static output will be missing every stylesheet the entry imports. ` +
        `Check the \`entryClient\` build option (default "src/main.ts").`
    );
  };

  while (queue.length > 0) {
    const url = queue.shift() as string;
    const key = moduleKeyFromUrl(url);
    if (visited.has(key)) continue;
    visited.add(key);

    try {
      await vite.transformRequest(url);
    } catch (err) {
      if (url === entryUrl) warnEntryFailure('transform', err);
      continue;
    }

    // `getModuleByUrl` resolves through the plugin container, so a plugin that
    // throws on an unusual specifier would reject here. Keep it inside a catch:
    // collection runs after every route has rendered, so an escaping rejection
    // would fail the whole build having written nothing. Collection must only
    // ever mean *missing* CSS, never a failed build.
    let mod;
    try {
      mod = await vite.moduleGraph.getModuleByUrl(url);
    } catch (err) {
      // On the entry this ends the walk before a single import is enqueued
      // (`if (!mod) continue` below), so it carries the same stakes as a failed
      // transform.
      if (url === entryUrl) warnEntryFailure('resolve', err);
      mod = undefined;
    }

    if (isStylesheetUrl(url)) {
      // Record the same identity the graph walk keys on, so a sheet found here
      // is not emitted a second time there.
      stylesheets.push({ url, key: mod ? moduleKey(mod) : key });
      // Do NOT descend into a stylesheet's imports. Sass has already inlined
      // every `@use`d partial into this module's compiled output; the partials
      // remain in the graph only for HMR tracking. Registering them too would
      // make the collector emit the same rules twice — once from the aggregate,
      // once per partial.
      continue;
    }

    // Transforming a module registers its direct imports. Follow them so CSS
    // that sits deeper than the entry (entry -> theme/index.ts -> theme.scss)
    // is reached too.
    if (!mod) continue;
    for (const imported of mod.importedModules) {
      // Same derivation `visited` is keyed with above — `normalizeModuleUrl`
      // keeps the `/@fs/` prefix, so using it here would never match a key that
      // was stored stripped and every `/@fs/` import would be re-enqueued.
      if (imported.url && !visited.has(moduleKeyFromUrl(imported.url))) {
        queue.push(imported.url);
      }
    }
  }

  return stylesheets;
}

/** The subset of a Vite plugin container this module needs. */

/**
 * Diagnostics {@link collectCss} reports rather than throwing.
 */
/** @codexApi {"parent":"pithy.ssr.build.collect-css","name":"CollectCssOptions","stability":"experimental","signature":"interface CollectCssOptions { onDesignSystemFailure?: (error: Error) => void }"} */
export interface CollectCssOptions {
  /**
   * Called once when a **registered** design-system plugin produced no CSS.
   *
   * This is the failure that ships an entire static site unstyled, so the
   * caller is expected to turn it into a build failure. It is reported through
   * a callback rather than a `throw` for a specific reason: `collectCss()` runs
   * before the exporter has written a single page, so throwing would turn a CSS
   * problem into zero output for the whole build — strictly worse than the
   * partial-output behaviour it is meant to improve on.
   *
   * Not called when no design-system plugin is registered at all. That app has
   * no tokens to lose, and failing its build would be failing it for a
   * different, separately-tracked gap.
   */
  onDesignSystemFailure?: (error: Error) => void;
  /**
   * Whether the app DECLARED a design system (`config.designSystem`).
   *
   * The declaration is the right signal, and plugin registration was the wrong
   * one. BUG-028's actual state was: `pithy.config.ts` declared a design system
   * and `vite.config.ts` registered no plugin to serve it — so a
   * registration probe answered "false", took the lenient branch, and shipped
   * five unstyled pages at exit 0. The bug the gate exists to catch was the one
   * case it could not see.
   *
   * Asking the config also removes a probe with side effects: Vite's
   * `resolveId` runs `buildStart()` if the container has not started, which for
   * `designSystemPlugin` means a full source rescan fired from a "cheap
   * read-only check" — and it answers from the client environment on Vite 6 and
   * SSR on Vite 7, so the same code gave opposite verdicts by major version.
   */
  designSystemDeclared?: boolean;
}

/**
 * Collect CSS from:
 * 1. The design system virtual module (utility classes like u-grid, u-flex, etc.)
 * 2. The client entry's import tree (see {@link warmClientEntry})
 * 3. Any .css/.scss modules in Vite's module graph
 *
 * @param vite - Dev server whose module graph is inspected.
 * @param entryClient - Client entry relative to the app root (e.g. `src/main.ts`).
 *   Omit only when the app genuinely has no client entry; omitting it for an app
 *   that has one silently drops every stylesheet the entry imports.
 * @param options - Diagnostic sinks. See {@link CollectCssOptions}.
 * @returns Every stylesheet found, concatenated. Never throws for a
 *   design-system problem — see {@link CollectCssOptions.onDesignSystemFailure}.
 */
/** @codexApi {"parent":"pithy.ssr.build.collect-css","name":"collectCss","stability":"experimental","signature":"(vite: ViteDevServer, entryClient?: string, options?: CollectCssOptions) => Promise<string>"} */
export async function collectCss(
  vite: ViteDevServer,
  entryClient?: string,
  options?: CollectCssOptions
): Promise<string> {
  const chunks: string[] = [];

  // Stylesheets the entry reaches, in import order — emitted before anything
  // discovered by the graph walk so the cascade matches the client bundle.
  const entryStylesheets = entryClient
    ? await warmClientEntry(vite, entryClient)
    : [];

  // --- Design system utility CSS (virtual:pithy-design-system) ---
  // Tracks whether the explicit collection below actually produced a chunk.
  // The graph walk skips this module only when it did — otherwise a failure
  // here (wrapper format change, transient transform error) would be
  // compounded by the walk skipping the one copy that could still be recovered
  // from the graph, and the design system would vanish from the output.
  let collectedDesignSystem = false;

  /**
   * Why the explicit fetch produced nothing, kept for the final report.
   *
   * Recorded rather than reported on the spot: the graph walk below can still
   * recover this module, and announcing a failure the artifact does not have
   * is how a build warning becomes noise everyone scrolls past.
   */
  let designSystemFailure: Error | null = null;

  try {
    const dsResult = await vite.transformRequest(DS_VIRTUAL_ID);
    if (!dsResult?.code) {
      designSystemFailure = new Error(
        `${DS_VIRTUAL_ID} resolved but produced no module content.`
      );
    }
    if (dsResult?.code) {
      const css = extractCssFromJs(dsResult.code);
      if (css !== null && css.trim().length === 0) {
        // The wrapper was found and was EMPTY. Distinct from "no wrapper", and
        // worth saying so: otherwise the report read "produced no CSS: no CSS
        // was produced", which tells the reader nothing they did not already
        // have. Reachable when a third-party plugin claims the id.
        designSystemFailure = new Error(
          `${DS_VIRTUAL_ID} returned an empty stylesheet — ` +
            'a plugin claims this id but emitted no rules.'
        );
      } else if (css && css.trim().length > 0) {
        chunks.push(`/* design-system utilities */\n${css}`);
        collectedDesignSystem = true;
      } else if (css === null && dsResult.code.trim().length > 0) {
        // Only use raw code if it looks like plain CSS, not JS wrapper code.
        // Vite transforms CSS into JS modules with HMR boilerplate — pushing
        // that raw JS as CSS silently breaks styles.
        if (!looksLikeJs(dsResult.code)) {
          chunks.push(`/* design-system utilities */\n${dsResult.code}`);
          collectedDesignSystem = true;
        } else {
          designSystemFailure = new Error(
            `Could not extract CSS from ${DS_VIRTUAL_ID}. ` +
              'The Vite wrapper format may have changed.'
          );
        }
      }
    }
  } catch (err) {
    designSystemFailure = err instanceof Error ? err : new Error(String(err));
  }

  // --- Stylesheets, entry-reachable ones first ---
  //
  // Order is load-bearing: the entry's sheets must precede component sheets so
  // an equal-specificity app override still wins, exactly as it does in the
  // client bundle. The graph walk then picks up anything the entry does not
  // reach — component styles pulled in during SSR rendering, for instance.
  const seen = new Set<string>();

  // `key` is what the module is IDENTIFIED by (`mod.id`, which carries `.css`);
  // `url` is what it is FETCHED by. They differ for virtual modules, and
  // conflating them is what made the design-system recovery unreachable.
  const collectStylesheet = async (url: string, key = url): Promise<void> => {
    if (!isStylesheetUrl(key)) return;
    // Skip only if it was genuinely collected above. If that failed, fall
    // through and take it from the graph rather than emitting nothing.
    if (collectedDesignSystem && isDesignSystemVirtualModule(key)) return;

    try {
      const result = await vite.transformRequest(url);
      if (!result?.code) return;

      const css = extractCssFromJs(result.code);
      if (css && css.trim().length > 0) {
        chunks.push(`/* ${url} */\n${css}`);
        // The explicit fetch above is not the only way this module reaches the
        // output. If the walk recovered it, the artifact has its tokens and
        // there is nothing left to report.
        if (isDesignSystemVirtualModule(key)) collectedDesignSystem = true;
        return;
      }
      if (css !== null || result.code.trim().length === 0) return;

      // No recognized wrapper. If it does not look like JS it *is* CSS — a
      // plugin returning CSS directly, a `?inline`/`?raw` variant — so take it
      // rather than dropping it. Mirrors the design-system branch above.
      if (!looksLikeJs(result.code)) {
        chunks.push(`/* ${url} */\n${result.code}`);
        // Same recovery as the wrapped branch above, and it has to be recorded
        // on BOTH. A design system recovered as unwrapped CSS lands correctly
        // in the artifact; forgetting to say so here reported a build failure —
        // and exited 1 — for an export that was completely fine.
        if (isDesignSystemVirtualModule(key)) collectedDesignSystem = true;
      } else {
        console.log(
          `[collect-css] Could not extract CSS from ${url}. ` +
            'The Vite wrapper format may have changed — CSS from this module will be missing.'
        );
      }
    } catch {
      // Skip modules that can't be transformed
    }
  };

  for (const { url, key } of entryStylesheets) {
    if (seen.has(key)) continue;
    seen.add(key);
    await collectStylesheet(url, key);
  }

  for (const mod of vite.moduleGraph.idToModuleMap.values()) {
    // Key on Vite's own identity for the module: `file`/`id` collapse the
    // `/@fs/` spellings by construction, where a URL regex could merge two
    // genuinely distinct modules whose query values contain a URL.
    const key = moduleKey(mod);
    if (seen.has(key)) continue;
    seen.add(key);
    await collectStylesheet(mod.url, key);
  }

  // --- Design-system verdict, once, with everything known ---
  //
  // Deferred to here rather than reported at the point of failure because the
  // graph walk above is a second chance at the same module. What matters is
  // whether the ARTIFACT ended up with the tokens, not whether one particular
  // fetch of them succeeded.
  if (!collectedDesignSystem) {
    const reason = designSystemFailure?.message ?? 'no CSS was produced';
    if (options?.designSystemDeclared) {
      // The app asked for a design system and did not get one. Every page in
      // this export is about to ship with undefined `var(--color-*)` references
      // and no way to recover — that is a build failure, not a warning.
      console.error(
        `  ERROR: this app declares a design system but ${DS_VIRTUAL_ID} ` +
          `produced no CSS: ${reason}\n` +
          '         Every page would ship with undefined design tokens. ' +
          'This is a build failure.'
      );
      options?.onDesignSystemFailure?.(
        designSystemFailure ??
          new Error(`${DS_VIRTUAL_ID} produced no CSS: ${reason}`)
      );
    } else {
      // Nothing registers the module. The app has no design system — a real
      // choice, and not this build's business to veto. Say so clearly enough
      // that an app which *meant* to have one recognises the omission.
      console.warn(
        `  Warning: no design-system plugin is registered, so ${DS_VIRTUAL_ID} ` +
          'resolved to nothing and no design tokens were inlined.\n' +
          '           Pages will render with whatever CSS the app supplies ' +
          'itself. Add designSystemPlugin() to vite.config.ts if that is not ' +
          'what you wanted.'
      );
    }
  }

  return chunks.join('\n\n');
}
