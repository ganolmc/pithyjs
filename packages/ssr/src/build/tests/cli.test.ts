/**
 * `pithy-ssg` command-line argument tests.
 *
 * The parser lives in `../cli-args.ts` rather than in `cli.ts` itself: `cli.ts`
 * is an executable script whose top-level `await buildSSG()` runs on import, so
 * importing it from a test would start a real static export. Splitting the
 * argument surface out is what makes it addressable at all — before this file
 * there were no tests for CLI parsing of any kind, and `--hydrate` was a bare
 * `args.includes()` with nothing asserting it.
 *
 * The flag that matters here is `--allow-partial`. It is the difference between
 * "one route failed, so the whole export is a failure" (CI's answer) and "one
 * route failed, tell me and keep the other nineteen" (a local iteration's
 * answer). Default OFF, because a build tool that quietly succeeds on a partial
 * result is a worse default than one that is loud.
 */
import { describe, it, expect } from 'vitest';

import { parseSsgArgs, SSG_USAGE } from '../cli-args.js';

describe('parseSsgArgs()', () => {
  // @codex:example pithy.ssr.build.cli
  it('defaults to a strict, non-hydrating build when given no arguments', () => {
    const options = parseSsgArgs([]);

    expect(options.hydrate).toBe(false);
    // Strict by default: CI must not have to remember to ask for it.
    expect(options.allowPartial).toBe(false);
    expect(options.help).toBe(false);
    expect(options.unknown).toEqual([]);
  });

  it('enables partial success only when --allow-partial is present', () => {
    expect(parseSsgArgs(['--allow-partial']).allowPartial).toBe(true);
    expect(parseSsgArgs(['--hydrate']).allowPartial).toBe(false);
  });

  it('enables hydration only when --hydrate is present', () => {
    expect(parseSsgArgs(['--hydrate']).hydrate).toBe(true);
    expect(parseSsgArgs(['--allow-partial']).hydrate).toBe(false);
  });

  it('combines --hydrate and --allow-partial in either order', () => {
    for (const args of [
      ['--hydrate', '--allow-partial'],
      ['--allow-partial', '--hydrate'],
    ]) {
      const options = parseSsgArgs(args);
      expect(options.hydrate).toBe(true);
      expect(options.allowPartial).toBe(true);
      expect(options.unknown).toEqual([]);
    }
  });

  it('treats a repeated flag as the same as a single one', () => {
    const options = parseSsgArgs([
      '--allow-partial',
      '--allow-partial',
      '--hydrate',
      '--hydrate',
    ]);

    expect(options.allowPartial).toBe(true);
    expect(options.hydrate).toBe(true);
    // A repeat is not a typo — it must not be reported as an unknown flag.
    expect(options.unknown).toEqual([]);
  });

  it('collects unrecognised flags instead of silently swallowing them', () => {
    // Silently ignoring an unknown flag is how `--allow-partials` (plural)
    // becomes a strict build that the author believes is permissive. Collect
    // them so the CLI can say so; do not throw, because ignoring extra
    // arguments is the behaviour every existing caller already relies on.
    const options = parseSsgArgs(['--allow-partial', '--allow-partials']);

    expect(options.allowPartial).toBe(true);
    expect(options.unknown).toEqual(['--allow-partials']);
  });

  it('does not treat a near-miss as the real flag', () => {
    const options = parseSsgArgs(['--allowpartial', '--allow_partial']);

    expect(options.allowPartial).toBe(false);
    expect(options.unknown).toEqual(['--allowpartial', '--allow_partial']);
  });

  it('ignores an empty-string argument rather than reporting it as unknown', () => {
    // `process.argv` can carry an empty argument through a shell wrapper; it is
    // noise, not a mistyped flag.
    expect(parseSsgArgs(['', '--hydrate'])).toEqual({
      hydrate: true,
      allowPartial: false,
      help: false,
      unknown: [],
      invalid: [],
    });
  });

  it('recognises --help and -h instead of treating them as unknown', () => {
    // Before this existed, `pithy-ssg --help` warned about an unrecognised
    // argument and then ran a full static export of whatever directory the
    // reader happened to be standing in.
    for (const flag of ['--help', '-h']) {
      const options = parseSsgArgs([flag]);
      expect(options.help).toBe(true);
      expect(options.unknown).toEqual([]);
    }
  });

  it('sets help even when other flags are present, so usage still wins', () => {
    const options = parseSsgArgs(['--hydrate', '--help', '--allow-partial']);

    expect(options.help).toBe(true);
    // The other flags are still parsed; the CLI simply never gets that far.
    expect(options.hydrate).toBe(true);
    expect(options.allowPartial).toBe(true);
  });

  it('returns a fresh object each call, so callers cannot corrupt defaults', () => {
    const first = parseSsgArgs(['--hydrate']);
    const second = parseSsgArgs([]);

    expect(first.hydrate).toBe(true);
    expect(second.hydrate).toBe(false);
    expect(first).not.toBe(second);
  });
});

describe('SSG_USAGE', () => {
  it('documents every flag the parser understands', () => {
    // The cheap guard against the two drifting: a flag added to the switch and
    // forgotten in the usage block is a flag nobody discovers.
    for (const flag of ['--hydrate', '--allow-partial', '--help']) {
      expect(SSG_USAGE).toContain(flag);
    }
    // `-h` needs its own assertion: `'--hydrate'.includes('-h')` is true, so a
    // plain `toContain('-h')` was satisfied by the --hydrate line and would
    // have stayed green with `-h, --help` deleted outright.
    expect(SSG_USAGE).toMatch(/(^|\s)-h\b/m);
  });

  it('says what --allow-partial does NOT waive', () => {
    // The one thing a reader can get dangerously wrong: reading a flag named
    // "allow partial" as permission to ship a site with no design tokens.
    expect(SSG_USAGE).toMatch(/does not waive a build-level failure/i);
  });

  // --- `--flag=value` is rejected, not shrugged off ------------------------
  //
  // Strictly worse than the `--allow-partials` typo `unknown` exists for. That
  // one gets you a STRICTER answer than you asked for; this one got you a
  // DIFFERENT ARTIFACT: `--hydrate=true` warned about an unrecognised argument
  // and then produced a static, script-less export at exit 0, for an author who
  // had just asked for a hydrating one.
  describe('--flag=value forms', () => {
    it.each([
      ['--hydrate=true'],
      ['--hydrate=false'],
      ['--allow-partial=1'],
      ['--help=1'],
      ['-h=1'],
    ])('reports %s as invalid rather than unknown', arg => {
      const options = parseSsgArgs([arg]);

      expect(options.invalid).toEqual([arg]);
      expect(options.unknown).toEqual([]);
    });

    it('does not set the flag the assignment names', () => {
      // The whole point: `--hydrate=true` must not quietly mean "not hydrate".
      expect(parseSsgArgs(['--hydrate=true']).hydrate).toBe(false);
      expect(parseSsgArgs(['--help=1']).help).toBe(false);
    });

    it('still treats a plain unrecognised flag as unknown, not invalid', () => {
      const options = parseSsgArgs(['--allow-partials']);

      expect(options.unknown).toEqual(['--allow-partials']);
      expect(options.invalid).toEqual([]);
    });

    it('does not mistake a bare value for an assignment', () => {
      const options = parseSsgArgs(['some/path=with=equals']);

      expect(options.invalid).toEqual([]);
      expect(options.unknown).toEqual(['some/path=with=equals']);
    });
  });
});
