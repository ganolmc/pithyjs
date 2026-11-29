/** @codex
{
  "id": "pithy.ssr.browser",
  "title": "SSR Browser-Safe Exports",
  "category": "runtime"
}
*/

/**
 * @pithyjs/ssr/browser - Browser-safe SSG helpers
 *
 * A deliberately tiny, dependency-light surface for code that runs in the
 * browser (e.g. the studio's client-side SSG export). It re-exports ONLY pure,
 * leaf-level helpers and imports them from their leaf modules — never from the
 * `./server` or `./build` barrels, which statically pull in Node-only modules
 * (`worker_threads`, `node:fs`, `node:async_hooks`, and Vite → fsevents). Those
 * barrels crash a real `vite build` for the browser; this subpath does not.
 *
 * Exposed surface:
 * - {@link htmlShell} — pure string → HTML5 document generator.
 * - {@link makeLinksRelative} — pure absolute → relative link rewriter.
 * - {@link escapeEntrySegment}, {@link entryCollisionKey} — entry-naming rules,
 *   so a browser sink names and detects collisions the way the build does.
 * - {@link NOT_FOUND_OUTPUT} — the not-found document's identity, so a browser
 *   sink emits its 404 at the same filename, and with the same `linkBase: null`
 *   "no fixed depth" rule, as the build does.
 * - {@link isSelectorUsed}, {@link atRuleName}, {@link isRecursiveAtRule},
 *   {@link holdsCascadeSlot} — the CSS-purge decisions, so a browser sink keeps
 *   and drops exactly what the build does. Only the decisions: finding the
 *   rules stays each side's own.
 * - Supporting types so consumers keep full typing without touching the barrels.
 */

export { htmlShell } from './server/html-shell.js';
export type { ShellOptions, HeadState } from './shared/types.js';
export {
  makeLinksRelative,
  type MakeLinksRelativeOptions,
} from './build/relative-links.js';
export { escapeEntrySegment, entryCollisionKey } from './shared/entry-path.js';
export {
  isSelectorUsed,
  atRuleName,
  isRecursiveAtRule,
  holdsCascadeSlot,
  type SelectorMatchRoot,
} from './shared/css-purge.js';
// A leaf, not the `./build` barrel: `not-found.ts` has zero imports of its own
// (it is a bare object literal), so re-exporting it drags no Node-only module
// across the browser seam.
export { NOT_FOUND_OUTPUT } from './build/not-found.js';
