/**
 * `pithy-ssg` process-termination tests.
 *
 * A static export is finished when the files are written. Before this seam
 * existed the CLI simply fell off the end of its top-level `await`, so Node
 * kept the process alive until the event loop drained — which meant any timer
 * the *application* had scheduled during rendering could still fire, throw, and
 * kill the process with a non-zero exit AFTER a fully successful export. That
 * is exactly what `apps/basic-app`'s error-boundary demo did (BACKLOG #15b).
 *
 * Exit status is a property of a real process, so these tests spawn one. The
 * module under test is transpiled with the `typescript` compiler (a declared
 * devDependency here) into a temp directory rather than imported from `dist/`,
 * so the tests exercise the current source and never a stale build.
 *
 * Every fixture prints a `__READY__` marker before calling into the module.
 * Each assertion requires that marker, so a failure to even load the module can
 * never satisfy an expectation — without it, "expected exit 1" would be
 * satisfied by an `ERR_MODULE_NOT_FOUND` that also exits 1.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const execFileAsync = promisify(execFile);

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = path.resolve(HERE, '../cli-exit.ts');

let tmpDir: string;
let moduleUrl: string;

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pithy-cli-exit-'));

  // Transpile the real source. `transpileModule` does no type-checking and
  // resolves no imports, which is all that is needed for a dependency-free
  // module and keeps the fixture hermetic.
  const source = fs.readFileSync(SOURCE, 'utf-8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: SOURCE,
  });

  const modulePath = path.join(tmpDir, 'cli-exit.mjs');
  fs.writeFileSync(modulePath, outputText, 'utf-8');
  moduleUrl = pathToFileURL(modulePath).href;
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Run an ESM fixture in a real child process and capture its exit status. */
async function runFixture(body: string): Promise<RunResult> {
  const file = path.join(
    tmpDir,
    `fixture-${Math.random().toString(36).slice(2)}.mjs`
  );
  fs.writeFileSync(
    file,
    `import { endCliProcess, guardAppScheduledErrors } from ${JSON.stringify(
      moduleUrl
    )};\n${body}\n`,
    'utf-8'
  );

  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [file], {
      maxBuffer: 64 * 1024 * 1024,
    });
    return { code: 0, stdout, stderr };
  } catch (err) {
    const e = err as { code?: number; stdout?: string; stderr?: string };
    return {
      code: typeof e.code === 'number' ? e.code : 1,
      stdout: e.stdout ?? '',
      stderr: e.stderr ?? '',
    };
  }
}

/** Assert the fixture actually ran, so no assertion can pass on a load error. */
function expectFixtureRan(result: RunResult): void {
  expect(result.stderr).not.toContain('ERR_MODULE_NOT_FOUND');
  expect(result.stdout).toContain('__READY__');
}

describe('endCliProcess()', () => {
  // @codex:example pithy.ssr.build.cli-exit
  it('exits 0 despite an app timer that would throw after the export completes', async () => {
    const result = await runFixture(`
      console.log('__READY__');
      // Exactly the shape of apps/basic-app's error-boundary demo: a timer
      // scheduled during rendering whose callback throws after the export.
      setTimeout(() => {
        throw new Error('Async timeout error!');
      }, 50);
      console.log('  Rendered: 73/73');
      await endCliProcess(0);
    `);

    expectFixtureRan(result);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Rendered: 73/73');
    // The timer must never have run — its throw would be an uncaught exception.
    expect(result.stderr).not.toContain('Async timeout error!');
  });

  it('exits 0 when a throwing timer fires DURING a backpressured flush', async () => {
    // The combination the two earlier tests each miss: the throwing-timer case
    // uses tiny output, so the flush resolves without yielding, and the
    // backpressure case has no throwing timer. Awaiting a slow flush hands
    // control back to the event loop, which is the one window where a pending
    // app callback can still run — and, before the guard, take the process down
    // with it after a completed export.
    const lines = 20000;
    const result = await runFixture(`
      console.log('__READY__');
      // Short enough to land inside the flush of the payload below.
      setTimeout(() => {
        throw new Error('Async timeout error!');
      }, 5);
      // Far larger than the pipe buffer, so the flush genuinely awaits.
      for (let i = 0; i < ${lines}; i++) {
        console.log('line ' + i + ' ' + 'x'.repeat(60));
      }
      console.log('  Rendered: 73/73');
      console.log('__TAIL__');
      await endCliProcess(0);
    `);

    expectFixtureRan(result);
    expect(result.code).toBe(0);
    // Both properties at once: the export stayed successful AND kept its output.
    expect(result.stdout).toContain('Rendered: 73/73');
    expect(result.stdout).toContain('__TAIL__');
    expect(result.stdout).toContain(`line ${lines - 1} `);
  });

  // @codex:example pithy.ssr.build.cli-exit
  it('still exits 1 when routes genuinely failed', async () => {
    const result = await runFixture(`
      console.log('__READY__');
      console.log('  Failed:   2');
      await endCliProcess(2);
    `);

    expectFixtureRan(result);
    expect(result.code).toBe(1);
    expect(result.stdout).toContain('Failed:   2');
  });

  it('exits 0 for a clean run with nothing pending', async () => {
    const result = await runFixture(`
      console.log('__READY__');
      await endCliProcess(0);
    `);

    expectFixtureRan(result);
    expect(result.code).toBe(0);
  });

  it('does not truncate buffered stdout when the destination is a pipe', async () => {
    // A bare process.exit() drops whatever is still queued on a pipe — the
    // classic way a CI log loses its last lines. The payload is deliberately
    // far larger than the pipe buffer.
    const lines = 20000;
    const result = await runFixture(`
      console.log('__READY__');
      for (let i = 0; i < ${lines}; i++) {
        console.log('line ' + i + ' ' + 'x'.repeat(60));
      }
      console.log('__TAIL__');
      await endCliProcess(0);
    `);

    expectFixtureRan(result);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('__TAIL__');
    expect(result.stdout).toContain(`line ${lines - 1} `);
  });

  it('does not truncate output when stdout is redirected to a file', async () => {
    const logFile = path.join(tmpDir, 'redirect.log');
    const fixture = path.join(tmpDir, 'redirect-fixture.mjs');
    fs.writeFileSync(
      fixture,
      `import { endCliProcess } from ${JSON.stringify(moduleUrl)};\n` +
        `console.log('__READY__');\n` +
        `for (let i = 0; i < 20000; i++) console.log('line ' + i);\n` +
        `console.log('__TAIL__');\n` +
        `await endCliProcess(0);\n`,
      'utf-8'
    );

    const fd = fs.openSync(logFile, 'w');
    const { spawn } = await import('node:child_process');
    const code = await new Promise<number>(resolve => {
      const child = spawn(process.execPath, [fixture], {
        stdio: ['ignore', fd, 'ignore'],
      });
      child.on('close', c => resolve(c ?? 1));
    });
    fs.closeSync(fd);

    const written = fs.readFileSync(logFile, 'utf-8');
    expect(written).toContain('__READY__');
    expect(code).toBe(0);
    expect(written).toContain('__TAIL__');
  });

  it('notes pending timers in exactly one line, and stays silent when there are none', async () => {
    const withTimer = await runFixture(`
      console.log('__READY__');
      setTimeout(() => {}, 60000);
      await endCliProcess(0);
    `);
    expectFixtureRan(withTimer);
    const combined = withTimer.stdout + withTimer.stderr;
    const noticeLines = combined
      .split('\n')
      .filter(line => line.includes('still pending'));
    expect(noticeLines).toHaveLength(1);

    const withoutTimer = await runFixture(`
      console.log('__READY__');
      await endCliProcess(0);
    `);
    expectFixtureRan(withoutTimer);
    expect(withoutTimer.stdout + withoutTimer.stderr).not.toContain(
      'still pending'
    );
  });

  it('exits 0 with failed routes when the caller allowed a partial export', async () => {
    // `--allow-partial`. The pages that DID render are already on disk by the
    // time this runs, so the only question left is whether the process calls
    // that a success. Locally it is; in CI (no flag) it is not.
    const result = await runFixture(`
      console.log('__READY__');
      await endCliProcess(1, { allowPartial: true });
    `);

    expectFixtureRan(result);
    expect(result.code).toBe(0);
    // Asserted on what the MODULE emits, not on a line the fixture printed
    // itself. A green CI run on a partial export must say why it is green.
    expect(result.stdout).toContain(
      '1 route(s) failed but --allow-partial was passed'
    );
  });

  it('exits 1 with failed routes when partial success was not allowed', async () => {
    // The same input as the test above, one flag apart. Asserted as a pair so a
    // change that made `allowPartial` unconditional could not pass both.
    const result = await runFixture(`
      console.log('__READY__');
      await endCliProcess(1, { allowPartial: false });
    `);

    expectFixtureRan(result);
    expect(result.code).toBe(1);
  });

  it('offers --allow-partial when routes failed, and never once it was passed', async () => {
    // The hint used to live in `buildSSG()`, which is a library API and cannot
    // see the flag — so it printed even when `--allow-partial` HAD been passed,
    // two lines above the note saying the export therefore succeeded. Two
    // messages, one fact, and they contradicted each other.
    const strict = await runFixture(`
      console.log('__READY__');
      await endCliProcess(2);
    `);
    expectFixtureRan(strict);
    expect(strict.stdout).toContain('pass --allow-partial');

    const permissive = await runFixture(`
      console.log('__READY__');
      await endCliProcess(2, { allowPartial: true });
    `);
    expectFixtureRan(permissive);
    expect(permissive.stdout).not.toContain('pass --allow-partial');
  });

  it('does not offer --allow-partial when it would not help', async () => {
    // Two cases where the flag changes nothing: a clean run, and a run whose
    // failure is build-level. Offering it there is advice that does not work.
    const clean = await runFixture(`
      console.log('__READY__');
      await endCliProcess(0);
    `);
    expectFixtureRan(clean);
    expect(clean.stdout).not.toContain('pass --allow-partial');

    const fatal = await runFixture(`
      console.log('__READY__');
      await endCliProcess(1, { fatalCount: 1 });
    `);
    expectFixtureRan(fatal);
    expect(fatal.code).toBe(1);
    expect(fatal.stdout).not.toContain('pass --allow-partial');
  });

  it('exits 0 for a clean run whether or not partial success was allowed', async () => {
    for (const options of [
      '{ allowPartial: true }',
      '{ allowPartial: false }',
    ]) {
      const result = await runFixture(`
        console.log('__READY__');
        await endCliProcess(0, ${options});
      `);

      expectFixtureRan(result);
      expect(result.code).toBe(0);
    }
  });

  // @codex:example pithy.ssr.build.cli-exit
  it('exits 1 on a build-level failure even with --allow-partial', async () => {
    // A route failure affects one page; a build-level failure — the design
    // system's stylesheet failing to load, say — affects every page that was
    // just written. `--allow-partial` is a statement about routes, and must not
    // be readable as permission to ship a site with no styles.
    const result = await runFixture(`
      console.log('__READY__');
      await endCliProcess(0, { allowPartial: true, fatalCount: 1 });
    `);

    expectFixtureRan(result);
    expect(result.code).toBe(1);
  });

  it('exits 1 on a build-level failure with no route failures at all', async () => {
    const result = await runFixture(`
      console.log('__READY__');
      await endCliProcess(0, { fatalCount: 2 });
    `);

    expectFixtureRan(result);
    expect(result.code).toBe(1);
  });

  it('keeps the legacy one-argument call working', async () => {
    // `endCliProcess` is deliberately NOT re-exported from `@pithyjs/ssr/build`
    // (see `index.ts`) — it calls `process.exit()`. This fixture reaches it by
    // path, which is what `cli.ts` does too; a second required
    // parameter would be a breaking change for no reason.
    const failed = await runFixture(`
      console.log('__READY__');
      await endCliProcess(3);
    `);
    expectFixtureRan(failed);
    expect(failed.code).toBe(1);

    const clean = await runFixture(`
      console.log('__READY__');
      await endCliProcess(0);
    `);
    expectFixtureRan(clean);
    expect(clean.code).toBe(0);
  });

  it('does NOT suppress a failure that happens before the export completes', async () => {
    // Only post-completion event-loop work is cut short. Anything that throws
    // while rendering is still in progress must still fail the build.
    const result = await runFixture(`
      console.log('__READY__');
      throw new Error('render blew up');
      // eslint-disable-next-line no-unreachable
      await endCliProcess(0);
    `);

    expectFixtureRan(result);
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain('render blew up');
  });

  it('explains why --allow-partial did not save a build with a fatal failure', async () => {
    // The one combination that used to print nothing: the flag WAS honoured for
    // routes, and the exit is still 1 because a build-level failure is not
    // waivable. Without a line saying so, the operator sees a passed flag, a
    // route-failure list, and an exit status that appears to ignore both.
    const result = await runFixture(`
      console.log('__READY__');
      await endCliProcess(2, { allowPartial: true, fatalCount: 1 });
    `);

    expectFixtureRan(result);
    expect(result.code).toBe(1);
    expect(result.stdout).toContain('--allow-partial');
    expect(result.stdout).toContain('cannot be waived');
  });
});

describe('guardAppScheduledErrors()', () => {
  // @codex:example pithy.ssr.build.cli-exit
  it('survives an app timer that throws while the export is still running', async () => {
    // `apps/basic-app` schedules exactly this (`AsyncBrokenComponent`, 2s). It
    // only began landing INSIDE the export when the CSS purge made the build
    // long enough to still be running at 2s — a build that rendered every
    // route died with a stack trace and no output.
    const result = await runFixture(`
      console.log('__READY__');
      const { value, rejections } = await guardAppScheduledErrors(async () => {
        setTimeout(() => { throw new Error('app timer exploded'); }, 10);
        await new Promise(r => setTimeout(r, 60));
        return 'export finished';
      });
      console.log('RESULT:' + value + ' rejections:' + rejections);
      await endCliProcess(0, { fatalCount: rejections });
    `);
    expectFixtureRan(result);
    expect(result.stdout).toContain('RESULT:export finished rejections:0');
    expect(result.stderr).toContain('a callback threw during the export');
    expect(result.stderr).toContain('app timer exploded');
    expect(result.code).toBe(0);
  });

  it('reports an ownerless REJECTION so the build cannot pass on a framework bug', async () => {
    // Not the same risk as the timer above. An unawaited rejection inside the
    // export — a `collectCss` path, sprite loading, an `fs` promise — has no
    // attributable owner, so blaming the app and exiting 0 would ship whatever
    // was written as a success. Downgraded (the pages that rendered are still
    // written) but counted, and `cli.ts` adds it to `fatalCount`.
    const result = await runFixture(`
      console.log('__READY__');
      const { value, rejections } = await guardAppScheduledErrors(async () => {
        Promise.reject(new Error('collectCss never awaited'));
        await new Promise(r => setTimeout(r, 60));
        return 'pages written';
      });
      console.log('RESULT:' + value + ' rejections:' + rejections);
      await endCliProcess(0, { allowPartial: true, fatalCount: rejections });
    `);
    expectFixtureRan(result);
    expect(result.stdout).toContain('RESULT:pages written rejections:1');
    expect(result.stderr).toContain('a promise rejected with no owner');
    expect(result.stderr).not.toContain('an app callback threw during');
    expect(result.code).toBe(1);
  });

  it("does not swallow the export's own failure", async () => {
    // The guard covers ownerless async throws only. A rejecting build must
    // still reach the CLI's own handler and exit 1.
    const result = await runFixture(`
      console.log('__READY__');
      try {
        await guardAppScheduledErrors(async () => {
          throw new Error('vite plugin blew up');
        });
        console.log('NOT_REACHED');
      } catch (err) {
        console.log('CAUGHT:' + err.message);
      }
      await endCliProcess(1);
    `);
    expectFixtureRan(result);
    expect(result.stdout).toContain('CAUGHT:vite plugin blew up');
    expect(result.stdout).not.toContain('NOT_REACHED');
    expect(result.code).toBe(1);
  });

  it('stops guarding once the export returns', async () => {
    // A permanent handler would mask every later uncaught error in the process
    // — including ones the CLI has no business hiding.
    const result = await runFixture(`
      console.log('__READY__');
      await guardAppScheduledErrors(async () => 'done');
      setTimeout(() => { throw new Error('after the guard'); }, 10);
      await new Promise(r => setTimeout(r, 200));
      console.log('NOT_REACHED');
    `);
    expectFixtureRan(result);
    expect(result.stdout).not.toContain('NOT_REACHED');
    expect(result.stderr).toContain('after the guard');
    expect(result.code).not.toBe(0);
  });
});
