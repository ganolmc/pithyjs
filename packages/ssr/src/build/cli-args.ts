/** @codex
{
  "id": "pithy.ssr.build.cli-args",
  "title": "SSG CLI Argument Parsing",
  "category": "runtime",
  "risk": "low"
}
*/

/**
 * Argument parsing for the `pithy-ssg` CLI.
 *
 * Split out of `cli.ts` because that file is an executable script: its
 * top-level `await buildSSG()` runs on import, so a test that imported it to
 * check a flag would start a real static export. With the parsing here, the
 * flag surface is an ordinary pure function — which is how it acquired its
 * first tests at all.
 *
 * Deliberately hand-rolled rather than pulled from a library: two boolean flags
 * do not justify a dependency in a package whose whole point is being small.
 * The shape follows `packages/codex/src/extract-cli.ts`'s `parseArgs()` — a
 * typed options object built from defaults — rather than stacking a second
 * `args.includes()` on the first.
 *
 * @module ssr/build/cli-args
 */

/**
 * Everything the `pithy-ssg` CLI reads off the command line.
 */
/** @codexApi {"parent":"pithy.ssr.build.cli-args","name":"SsgCliOptions","stability":"experimental","signature":"interface SsgCliOptions { hydrate: boolean; allowPartial: boolean; help: boolean; unknown: string[] }"} */
export interface SsgCliOptions {
  /** Build client JS and emit a hydrating document (`--hydrate`). */
  hydrate: boolean;
  /**
   * Treat a route that failed to render as a warning rather than a build
   * failure (`--allow-partial`).
   *
   * **Default `false`, and deliberately so.** The pages that rendered are
   * written to disk either way — the flag changes only the exit status. CI
   * wants the strict answer and must not have to remember to ask for it; local
   * iteration on one broken route wants the permissive one and can say so.
   *
   * Scope is routes, and only routes. A build-level failure — the design
   * system's stylesheet failing to load, which unstyles every page at once —
   * is not something `--allow-partial` can excuse. See {@link
   * import('./cli-exit.js').EndCliProcessOptions.fatalCount}.
   */
  allowPartial: boolean;
  /**
   * Print usage and exit without building (`--help` / `-h`).
   *
   * A flag rather than a `process.exit()` inside the parser, so the parser
   * stays a pure function and the exit stays the CLI's business. Before it
   * existed, `pithy-ssg --help` fell through to `unknown`, warned about an
   * unrecognised argument, and then ran a full static export.
   */
  help: boolean;
  /**
   * Arguments of the form `--flag=value`, which this CLI never accepts.
   *
   * Separate from {@link SsgCliOptions.unknown} because the right response
   * differs: an unrecognised flag is ignored with a warning, while an assigned
   * value means the author asked for something specific and would otherwise
   * receive a different artifact without being told. The CLI exits non-zero.
   */
  invalid: string[];
  /**
   * Arguments that matched no known flag, in the order given.
   *
   * Collected rather than rejected: ignoring extra arguments is what every
   * existing caller already relies on, and throwing would be a breaking change
   * for a typo. Collected rather than dropped, because silently ignoring
   * `--allow-partials` is how someone ends up believing a strict build was
   * permissive. The CLI prints them; it does not fail on them.
   */
  unknown: string[];
}

/**
 * Parse `pithy-ssg` command-line arguments into a typed options object.
 *
 * Flags are order-independent and idempotent — repeating one is the same as
 * passing it once. Empty-string arguments are ignored rather than reported as
 * unknown, because a shell wrapper can introduce one and it is noise, not a
 * mistyped flag.
 *
 * @param args - Raw arguments, i.e. `process.argv.slice(2)`.
 * @returns A fresh options object; callers cannot mutate the defaults.
 *
 * @example
 * ```ts
 * parseSsgArgs(['--hydrate', '--allow-partial']);
 * // → { hydrate: true, allowPartial: true, unknown: [] }
 * ```
 */
/** @codexApi {"parent":"pithy.ssr.build.cli-args","name":"parseSsgArgs","stability":"experimental","signature":"(args: string[]) => SsgCliOptions"} */
export function parseSsgArgs(args: string[]): SsgCliOptions {
  const options: SsgCliOptions = {
    hydrate: false,
    allowPartial: false,
    help: false,
    unknown: [],
    invalid: [],
  };

  for (const arg of args) {
    switch (arg) {
      case '--hydrate':
        options.hydrate = true;
        break;
      case '--allow-partial':
        options.allowPartial = true;
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      case '':
        break;
      default:
        options.unknown.push(arg);
    }
  }

  // `--flag=value` is REJECTED, not collected as unknown and shrugged off.
  //
  // Every flag here is boolean, so `--hydrate=true` is a spelling no one meant
  // as "off" — and treating it as unrecognised produced a *silently different
  // artifact*: a static, script-less export from an author who asked for a
  // hydrating one, at exit 0. That is worse than the `--allow-partials` typo
  // the unknown list was designed for, which at least errs toward strictness.
  // `--help=1` was the same shape: it fell through and ran a full export.
  const isAssignment = (arg: string) => /^--?[a-z][\w-]*=/i.test(arg);
  options.invalid = options.unknown.filter(isAssignment);
  // Exclusive: reported once, as the more specific of the two.
  options.unknown = options.unknown.filter(arg => !isAssignment(arg));

  return options;
}

/**
 * The `pithy-ssg` usage block, as printed by `--help`.
 *
 * A constant rather than a `console.log` so a test can assert every flag the
 * parser understands is documented — the cheapest way to stop the two drifting.
 */
/** @codexApi {"parent":"pithy.ssr.build.cli-args","name":"SSG_USAGE","stability":"experimental","signature":"string"} */
export const SSG_USAGE = `
Usage: pithy-ssg [options]

Prerender every static route of the app in the current directory.

Options:
  --hydrate        Also build the client bundle, so pages are interactive
                   after hydration. Output requires a static file server.
  --allow-partial  Exit 0 even if some routes failed to render. The pages
                   that rendered are written either way; this changes only
                   the exit status. Does NOT waive a build-level failure,
                   such as the design system producing no CSS.
  -h, --help       Print this message and exit.
`.trimStart();
