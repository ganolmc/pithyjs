#!/usr/bin/env node
/** @codex
{
  "id": "pithy.ssr.build.cli",
  "title": "pithy-ssg CLI Entry",
  "category": "runtime",
  "risk": "medium"
}
*/

/**
 * pithy-ssg CLI
 *
 * Usage:
 *   pithy-ssg                   — static HTML only (no JS)
 *   pithy-ssg --hydrate         — static HTML + client JS (interactive after hydration)
 *   pithy-ssg --allow-partial   — exit 0 even if some routes failed to render
 *   pithy-ssg --help            — print usage and exit
 *
 * This file is an executable script: importing it runs a build. Everything that
 * can be tested without doing that lives in `./cli-args.ts` and `./cli-exit.ts`.
 *
 * @module ssr/build/cli
 */
import { buildSSG } from './vite-ssg.js';
import { endCliProcess, guardAppScheduledErrors } from './cli-exit.js';
import { parseSsgArgs, SSG_USAGE } from './cli-args.js';

const options = parseSsgArgs(process.argv.slice(2));

if (options.help) {
  // Checked before anything else, and before the unknown-argument warning: a
  // reader who typed `--help` wants the usage block, not a static export of
  // whatever directory they happened to be standing in.
  // Through `endCliProcess`, not a bare `process.exit(0)`: pipes are
  // asynchronous on macOS and Linux, so exiting straight after a write can
  // discard it. `pithy-ssg --help | cat`, or `--help` captured by a CI log
  // collector, printed truncated output or nothing at all.
  console.log(SSG_USAGE);
  await endCliProcess(0, { allowPartial: false, fatalCount: 0 });
}

if (options.invalid.length > 0) {
  // Fatal, unlike an unrecognised flag. Every flag here is boolean, so
  // `--hydrate=true` is not a typo that errs toward strictness — it silently
  // produced a static export for an author who asked for a hydrating one.
  console.error(
    `  Error: this CLI takes no --flag=value arguments: ${options.invalid.join(', ')}\n` +
      '         All flags are boolean; pass the flag alone, or omit it.'
  );
  await endCliProcess(0, { allowPartial: false, fatalCount: 1 });
}

if (options.unknown.length > 0) {
  // Not fatal — ignoring extra arguments is the behaviour every existing caller
  // relies on — but never silent: an unrecognised `--allow-partials` would
  // otherwise produce a strict build the author believes is permissive.
  console.warn(
    `  Warning: ignoring unrecognised argument(s): ${options.unknown.join(', ')}`
  );
}

// Guarded, so a throwing export still reports through the one path that owns
// exit status. Unguarded, a plugin error skipped `endCliProcess` entirely:
// `--allow-partial` was silently inert, and stderr carried the raw error object
// — ~89 lines including the full source of the offending module in
// `pluginCode`. The status was already 1; what was missing was the reporting.
let result;
// Ownerless REJECTIONS during the export, which the guard cannot attribute to
// the app rather than to `buildSSG` itself. Counted as build-level failures so
// a framework bug cannot be printed as the app's fault and exit 0 anyway.
let ownerlessRejections = 0;
try {
  // Guarded for the same reason `endCliProcess` guards the flush: a throw from
  // an app's own timer must not decide the fate of an export that is rendering
  // every route correctly. See ./cli-exit.ts.
  const guarded = await guardAppScheduledErrors(() =>
    buildSSG({
      hydrate: options.hydrate,
    })
  );
  result = guarded.value;
  ownerlessRejections = guarded.rejections;
} catch (err) {
  const error = err instanceof Error ? err : new Error(String(err));
  console.error(`\n  Build failed: ${error.message}`);
  if (error.stack)
    console.error(error.stack.split('\n').slice(1, 4).join('\n'));
  await endCliProcess(0, { allowPartial: false, fatalCount: 1 });
  throw error; // unreachable — endCliProcess exits — but keeps `result` defined
}

// The export is complete here — every page has been written. Terminate on that
// fact rather than waiting for the event loop to drain, which would hand the
// build's exit status to whatever timers the app happened to leave behind.
// See ./cli-exit.ts for why this lives in the CLI and not in buildSSG().
//
// `--allow-partial` waives failed ROUTES only. A build-level failure (the
// design system producing no CSS, say) affects every page that was just
// written, so it is counted separately and cannot be waived.
await endCliProcess(result.failed.length, {
  allowPartial: options.allowPartial,
  fatalCount: result.buildFailures.length + ownerlessRejections,
});
