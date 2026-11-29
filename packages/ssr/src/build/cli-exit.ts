/** @codex
{
  "id": "pithy.ssr.build.cli-exit",
  "title": "SSG CLI Process Termination",
  "category": "runtime",
  "risk": "medium"
}
*/

/**
 * Deterministic process termination for the `pithy-ssg` CLI.
 *
 * A static export is **finished when the files are written**. Before this
 * seam existed the CLI fell off the end of its top-level `await`, so Node kept
 * the process alive until the event loop drained — handing control to whatever
 * the *application* had scheduled during rendering. A single stray
 * `setTimeout` whose callback threw then became an uncaught exception that
 * killed the process with a non-zero status **after** a complete, correct
 * export (BACKLOG #15b: `apps/basic-app` reported `Rendered: 73/73, Failed: 0`
 * and still exited 1).
 *
 * The fix belongs here, in the CLI, and deliberately **not** in `buildSSG()`:
 * `buildSSG` is a public library export (`@pithyjs/ssr/build`) that a caller
 * may legitimately invoke mid-process and carry on afterwards. Terminating from
 * inside a library function would be a far worse bug than the one being fixed.
 * Process lifetime is the CLI's business alone.
 *
 * {@link guardAppScheduledErrors} covers the same failure DURING the export.
 * That window is not a constant: it grew when the CSS purge landed, and a timer
 * `apps/basic-app` had always scheduled (`AsyncBrokenComponent`, 2s) began
 * firing before the pages were written — killing a build that had rendered
 * every route. Whether an app's stray timer lands inside or outside the export
 * is an accident of build duration, so both windows need the same answer.
 *
 * @module ssr/build/cli-exit
 */

/**
 * Milliseconds to wait for a stdio flush before giving up and exiting anyway.
 *
 * The flush can legitimately never complete — a reader that has gone away
 * leaves the write callback pending forever (`EPIPE`). Hanging the build to
 * protect output nobody is reading is the worse trade, so the wait is bounded.
 */
const FLUSH_TIMEOUT_MS = 2000;

/**
 * Resolve once everything queued on `stream` has been handed to the OS.
 *
 * A zero-length write's callback fires after all previously-queued writes have
 * been processed, which is what makes this a flush rather than a guess. This
 * matters because `process.exit()` **discards** anything still buffered on a
 * pipe or file — the classic way a CI log loses its final lines. On a TTY the
 * writes are already synchronous and this resolves immediately.
 */
function flushStream(stream: NodeJS.WriteStream): Promise<void> {
  if (stream.writableEnded || stream.destroyed) return Promise.resolve();

  return new Promise<void>(resolve => {
    let settled = false;
    const done = (): void => {
      if (settled) return;
      settled = true;
      resolve();
    };

    // `unref()` so this safety net cannot itself hold the process open.
    const timer = setTimeout(done, FLUSH_TIMEOUT_MS);
    timer.unref?.();

    stream.write('', () => {
      clearTimeout(timer);
      done();
    });
  });
}

/**
 * Count timers/immediates still scheduled on the event loop.
 *
 * Reported rather than silently discarded: an app that schedules work during a
 * static export is a real smell, and the next person deserves to see it.
 */
function countPendingTimers(): number {
  if (typeof process.getActiveResourcesInfo !== 'function') return 0;
  return process
    .getActiveResourcesInfo()
    .filter(resource => resource === 'Timeout' || resource === 'Immediate')
    .length;
}

/** Which process event a downgraded error arrived on. */
type OwnerlessErrorKind = 'uncaughtException' | 'unhandledRejection';

/** The message of an unknown throwable, for a one-line warning. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Run `body` with ownerless async errors downgraded to warnings.
 *
 * An error reaches a process-level handler only when nothing on the stack owns
 * it — a `setTimeout` an app component scheduled while rendering, say. Node's
 * default prints a stack and exits 1, which would let such a callback decide
 * the fate of an export it has nothing to do with. Anything `body` itself
 * throws or rejects is owned, and propagates untouched.
 *
 * Both windows the CLI has — the export, and the stdio flush after it — need
 * exactly this, so it lives in one place.
 *
 * @param note - Builds the warning line for one downgraded error.
 * @param body - The work to run.
 * @returns What `body` resolved to, plus how many REJECTIONS were downgraded.
 *   A rejection's origin is not knowable from here — it may be the app's timer
 *   or the export's own unawaited promise — so what it costs is the caller's
 *   call, not this helper's.
 */
async function withOwnerlessErrorsDowngraded<T>(
  note: (kind: OwnerlessErrorKind, error: unknown) => string,
  body: () => Promise<T>
): Promise<{ value: T; rejections: number }> {
  let rejections = 0;
  const onThrow = (error: unknown): void => {
    console.warn(note('uncaughtException', error));
  };
  const onReject = (error: unknown): void => {
    rejections++;
    console.warn(note('unhandledRejection', error));
  };

  process.on('uncaughtException', onThrow);
  process.on('unhandledRejection', onReject);
  try {
    return { value: await body(), rejections };
  } finally {
    process.off('uncaughtException', onThrow);
    process.off('unhandledRejection', onReject);
  }
}

/**
 * How the caller wants failures translated into an exit status.
 */
/** @codexApi {"parent":"pithy.ssr.build.cli-exit","name":"EndCliProcessOptions","stability":"experimental","signature":"interface EndCliProcessOptions { allowPartial?: boolean; fatalCount?: number }"} */
export interface EndCliProcessOptions {
  /**
   * Treat failed routes as a warning rather than a build failure
   * (`--allow-partial`; default `false`).
   *
   * The pages that rendered were already written before this function runs —
   * the export loop collects a throwing route into `failed` and carries on, and
   * page writing happens afterwards. So this flag changes the exit status and
   * nothing else. It exists because a single unexportable route used to make
   * the whole command exit 1 with no way to say "I know, show me the rest".
   */
  allowPartial?: boolean;
  /**
   * Failures no `--allow-partial` can excuse — the export as a whole, rather
   * than one route.
   *
   * Two shapes, both non-waivable for the same reason. The export RAN and
   * something spoiled every page: a failed design-system stylesheet unstyles
   * all of them, and for a static export "unstyled" is the finished artifact —
   * no JavaScript arrives later to fix it. Or the export never started at all,
   * because the arguments were rejected; there is no partial result to allow.
   *
   * A flag whose name promises a *partial* result must not be readable as
   * permission to ship a whole broken one, nor as permission to ignore a
   * command line the CLI refused.
   */
  fatalCount?: number;
}

/**
 * End the CLI process once the export is complete.
 *
 * Sets an honest exit status, reports any leftover app timers in one line,
 * flushes stdio so nothing is truncated, then terminates rather than waiting
 * for the event loop to drain.
 *
 * **This only cuts short work scheduled after the export finished.** Anything
 * that throws while rendering is still in progress rejects `buildSSG()`'s
 * promise (or is collected into `failed`) and never reaches this function, so
 * genuine build failures are unaffected.
 *
 * @param failedCount - Number of routes that failed to render. Non-zero exits 1
 *   unless `options.allowPartial` is set.
 * @param options - Exit-status policy. Omitted entirely, the behaviour is the
 *   original strict one, so existing callers are unaffected.
 */
/** @codexApi {"parent":"pithy.ssr.build.cli-exit","name":"endCliProcess","stability":"experimental","signature":"(failedCount: number, options?: EndCliProcessOptions) => Promise<void>"} */
export async function endCliProcess(
  failedCount: number,
  options?: EndCliProcessOptions
): Promise<void> {
  const allowPartial = options?.allowPartial ?? false;
  const fatalCount = options?.fatalCount ?? 0;

  // Two independent reasons to fail, and only the first is waivable.
  const routesFailedTheBuild = failedCount > 0 && !allowPartial;
  const code = routesFailedTheBuild || fatalCount > 0 ? 1 : 0;

  // The two halves of the same fact, and never both. `buildSSG()` cannot print
  // either — it is a library API that cannot see whether the flag was passed,
  // and an unconditional "pass --allow-partial" hint contradicted the note
  // below whenever it HAD been passed.
  if (failedCount > 0 && allowPartial && fatalCount === 0) {
    // Said out loud so a green CI run on a partial export is never a surprise:
    // the flag was passed, and it is why this is a success.
    console.log(
      `  Note: ${failedCount} route(s) failed but --allow-partial was passed — ` +
        `exiting 0. The pages that rendered are written; the ones that failed are not.`
    );
  } else if (routesFailedTheBuild && fatalCount === 0) {
    // Offered only where it would actually change the outcome. Suppressed when
    // a build-level failure is also present, because the flag would not help.
    console.log(
      '  (pass --allow-partial to exit 0 with the pages that did render)'
    );
  } else if (failedCount > 0 && allowPartial && fatalCount > 0) {
    // The combination whose exit status is easiest to misread, and the one that
    // used to get no line at all: the author passed the flag, watched the route
    // failures scroll past, and got exit 1 with nothing saying why the flag did
    // not apply. It was honoured — for routes. A build-level failure is not
    // waivable because it affects every page, not one.
    console.log(
      `  Note: --allow-partial waived ${failedCount} route failure(s), but ` +
        `${fatalCount} build-level failure(s) cannot be waived — exiting 1. ` +
        'A build-level failure affects every page that was written.'
    );
  }

  // Set before exiting so the status is already correct if anything below
  // throws, and so a `process.exit()` with no argument would still be honest.
  process.exitCode = code;

  const pending = countPendingTimers();
  if (pending > 0) {
    // Printed before the flush so it cannot be the thing that gets truncated.
    console.log(
      `  Note: ${pending} timer(s) still pending at exit — the export is complete and unaffected, but an app scheduling timers during static export is worth a look.`
    );
  }

  // Awaiting the flush hands control back to the event loop, so a pending app
  // timer can fire *inside* this window. If it throws, Node's default handler
  // would print a stack and exit 1 — turning a completed export into a failure
  // at the last possible moment, and only when output is slow enough to make
  // the flush actually yield. The decision is already made by this point, so
  // for the duration of the flush nothing is allowed to change it — a rejection
  // included, which is why the count this returns is discarded here and not in
  // {@link guardAppScheduledErrors}.
  await withOwnerlessErrorsDowngraded(
    (_kind, error) =>
      `  Note: an app callback threw after the export completed — ignored, exit status unchanged (${messageOf(
        error
      )})`,
    async () => {
      await flushStream(process.stdout);
      await flushStream(process.stderr);
    }
  );

  process.exit(code);
}

/**
 * Run an export with ownerless async errors downgraded, so a stray callback
 * cannot kill a build that is rendering every route correctly.
 *
 * The two events are treated differently, and this is a POLICY CHOICE rather
 * than something derived — neither event carries its origin:
 *
 * - An **uncaught throw** is the timer case this guard exists for
 *   (`apps/basic-app`'s `AsyncBrokenComponent`). The export is unaffected, and
 *   so is the exit status.
 * - A **rejection** is counted, so the build does not get to pass. Still
 *   downgraded, so the pages that rendered are written.
 *
 * The honest asymmetry: a throw is ALSO unattributable. One raised inside a
 * framework-owned `fs` callback reaches the same handler and exits 0, so a
 * framework bug shows up only as the warning above. Making throws fatal would
 * fail every build of an app that schedules a timer — the case this exists for
 * — so the trade was taken deliberately, not deduced. Two known costs, tracked
 * as BACKLOG #62 rather than settled here: that blind spot, and the fact that
 * handling `uncaughtException` suspends Node's crash-on-error for the export
 * window, so a throw inside `buildSSG`'s own async flow can leave its promise
 * unsettled and hang where it used to crash.
 *
 * Only the CLI may install this. A library caller has its own handlers and its
 * own view of which errors matter; {@link endCliProcess} carries the same
 * reasoning for process lifetime.
 *
 * @param body - The export to run.
 * @returns What `body` resolved to, and how many rejections were downgraded.
 */
/** @codexApi {"parent":"pithy.ssr.build.cli-exit","name":"guardAppScheduledErrors","stability":"experimental","signature":"<T>(body: () => Promise<T>) => Promise<{ value: T; rejections: number }>"} */
export async function guardAppScheduledErrors<T>(
  body: () => Promise<T>
): Promise<{ value: T; rejections: number }> {
  return withOwnerlessErrorsDowngraded(
    (kind, error) =>
      kind === 'uncaughtException'
        ? `  Note: a callback threw during the export — ignored, and the exit status is unchanged (${messageOf(
            error
          )}). Usually a component scheduling timers during a static export, which is worth a look; it can also be a framework bug, and this note is the only sign of one.`
        : `  Note: a promise rejected with no owner during the export (${messageOf(
            error
          )}). The export carries on, but this counts as a build-level failure — ` +
          "it may be the app's, or the export's own unawaited promise, and nothing here can tell.",
    body
  );
}
