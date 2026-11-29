/** @codex
{
  "id": "pithy.ssr.build",
  "title": "SSG Build Entry Point",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * @pithyjs/ssr/build - SSG build-time exports
 *
 * Import from '@pithyjs/ssr/build' for build scripts.
 * Requires Vite as a peer dependency.
 *
 * For the low-level generateStaticSite() (no Vite dependency),
 * import from '@pithyjs/ssr/server' instead.
 *
 * @module ssr/build
 */

export {
  buildSSG,
  type BuildSSGOptions,
  planRenderJobs,
  type RenderJob,
  NOT_FOUND_OUTPUT,
  finalizeForOutput,
  type FinalizePageOptions,
  type FinalizePageResult,
} from './vite-ssg.js';
export { collectStaticPaths, findRootCatchAllRoute } from './ssg.js';
export {
  makeLinksRelative,
  type MakeLinksRelativeOptions,
} from './relative-links.js';
// Nothing from `./cli-args.ts` or `./cli-exit.ts` is re-exported. They are the
// CLI's own seams, nothing in the repo imports them from here, and they reach
// for the process itself — `endCliProcess` sets `process.exitCode` and calls
// `process.exit()`, `guardAppScheduledErrors` installs process-wide error
// handlers. Neither is a side effect a library consumer should reach by
// accident. `cli.ts` imports them by relative path; make them public when
// something actually needs them.
export { collectCss, type CollectCssOptions } from './collect-css.js';
