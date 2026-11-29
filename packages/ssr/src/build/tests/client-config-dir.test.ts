/**
 * Client config directory tests
 *
 * `--hydrate` shells out to the app's own `vite` binary with a generated
 * config file. That file `import`s from `'vite'`, and Node resolves a
 * module's imports from the *file's* location — not the cwd of the process
 * that spawned it. Writing the config into `os.tmpdir()` therefore produced
 *
 *   Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'vite' imported from
 *     /var/folders/.../pithy-ssg-XXXX/client.config.mjs.timestamp-....mjs
 *
 * for every app in the repo (BUG-014). The fix is to keep the config inside
 * the project so the upward `node_modules` walk reaches `<root>/node_modules`.
 *
 * The helper tests below pin the location and its cleanup. `buildClientBundle()
 * hands vite an in-project config` is the one that pins the *call site*, and it
 * is the only test here that fails if someone reverts the `mkdtemp` line: a
 * suite that exercises `createClientConfigDir` alone stays entirely green
 * through that revert, which would leave this file guarding nothing.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {
  createClientConfigDir,
  removeClientConfigDir,
  buildClientBundle,
} from '../vite-ssg';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'pithy-ssg-root-'));
  fs.mkdirSync(path.join(root, 'node_modules'), { recursive: true });
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

/**
 * Node's algorithm, run for real: walk up from `from`, and return the first
 * `node_modules` directory that actually exists on disk.
 *
 * The "first that exists" part is what gives this teeth. Merely collecting every
 * candidate path and checking the list contains `<root>/node_modules` is true of
 * any location under `root` and cannot fail; resolving to the *nearest real* one
 * is false for a config outside the project, which is the regression.
 */
function nearestExistingNodeModules(from: string): string | null {
  let cursor = path.dirname(from);
  while (cursor !== path.dirname(cursor)) {
    if (path.basename(cursor) !== 'node_modules') {
      const candidate = path.join(cursor, 'node_modules');
      if (fs.existsSync(candidate)) return fs.realpathSync(candidate);
    }
    cursor = path.dirname(cursor);
  }
  return null;
}

describe('createClientConfigDir()', () => {
  it('creates a fresh, empty directory', () => {
    const dir = createClientConfigDir(root);

    expect(fs.statSync(dir).isDirectory()).toBe(true);
    // Fresh: a reused directory would inherit a previous build's
    // .timestamp-*.mjs sidecars and hand vite a stale config.
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('is never a bare child of the OS temp dir', () => {
    const dir = createClientConfigDir(root);

    // The exact regression shape: mkdtemp(join(os.tmpdir(), 'pithy-ssg-')),
    // which has no node_modules chain above it to walk.
    expect(path.dirname(fs.realpathSync(dir))).not.toBe(
      fs.realpathSync(os.tmpdir())
    );
  });

  it('places the config under node_modules/.pithy-ssg', () => {
    const dir = createClientConfigDir(root);

    const rel = path.relative(root, dir).split(path.sep);
    expect(rel[0]).toBe('node_modules');
    expect(rel[1]).toBe('.pithy-ssg');
  });

  it("Node's upward walk from the config file lands on <root>/node_modules", () => {
    const dir = createClientConfigDir(root);
    const configFile = path.join(dir, 'client.config.mjs');
    fs.writeFileSync(configFile, '// placeholder');

    // The property the fix actually turns on: `import ... from 'vite'` inside
    // this file resolves against the app's own install. Under an os.tmpdir()
    // root there is no node_modules anywhere above, so this returns null.
    expect(nearestExistingNodeModules(configFile)).toBe(
      fs.realpathSync(path.join(root, 'node_modules'))
    );
  });

  it('gives each build its own directory', () => {
    const a = createClientConfigDir(root);
    const b = createClientConfigDir(root);

    expect(a).not.toBe(b);
  });

  it('fails loudly when the directory cannot be created', () => {
    // A file where the directory tree should go is the reliable
    // cross-platform way to make mkdir fail. The contract is a clear error,
    // never a silent fallback to a location outside the project.
    fs.writeFileSync(path.join(root, 'blocker'), 'x');

    expect(() => createClientConfigDir(path.join(root, 'blocker'))).toThrow(
      /pithy-ssg/i
    );
  });
});

describe('removeClientConfigDir()', () => {
  it('removes the generated config and its vite timestamp sidecars', () => {
    const dir = createClientConfigDir(root);
    fs.writeFileSync(path.join(dir, 'client.config.mjs'), 'export default {}');
    // Vite rewrites the config into a sidecar next to it; that has to go too.
    fs.writeFileSync(
      path.join(dir, 'client.config.mjs.timestamp-1234-abcd.mjs'),
      'export default {}'
    );

    removeClientConfigDir(dir);

    expect(fs.existsSync(dir)).toBe(false);
  });

  // The shared parent is deliberately KEPT, and this pins that rather than the
  // tidier-looking opposite. Removing it when it looked empty raced with a
  // concurrently starting build: that build can sit between its own
  // `mkdirSync(base)` and `mkdtempSync(base/build-*)`, where the parent really
  // is empty, and deleting it makes that build fail with ENOENT. What survives
  // is one empty directory inside `node_modules` — not user-facing, not
  // version-controlled — which is a better trade than an intermittent failure
  // in an unrelated build.
  it('empties the shared parent but leaves it standing', () => {
    const dir = createClientConfigDir(root);
    removeClientConfigDir(dir);

    const base = path.join(root, 'node_modules', '.pithy-ssg');
    expect(fs.existsSync(dir)).toBe(false);
    expect(fs.existsSync(base)).toBe(true);
    expect(fs.readdirSync(base)).toEqual([]);
  });

  // The race the line above describes, run for real: a second build that has
  // created the parent but not yet its own directory must survive the first
  // build's cleanup.
  it('does not break a build that is mid-creation', () => {
    const first = createClientConfigDir(root);
    const base = path.join(root, 'node_modules', '.pithy-ssg');

    // Second build's state at the vulnerable instant: parent exists, empty.
    fs.rmSync(first, { recursive: true, force: true });
    fs.mkdirSync(base, { recursive: true });

    removeClientConfigDir(first);

    // Its own mkdtemp still succeeds.
    expect(() => createClientConfigDir(root)).not.toThrow();
  });

  it('keeps sibling build directories when one is cleaned up', () => {
    const a = createClientConfigDir(root);
    const b = createClientConfigDir(root);

    removeClientConfigDir(a);

    expect(fs.existsSync(a)).toBe(false);
    expect(fs.existsSync(b)).toBe(true);
  });

  it('is safe to call twice', () => {
    const dir = createClientConfigDir(root);
    removeClientConfigDir(dir);

    expect(() => removeClientConfigDir(dir)).not.toThrow();
  });
});

// =============================================================================
// The call site
// =============================================================================

/**
 * Nothing here is mocked. `node_modules/vite/bin/vite.js` is a real stub that
 * records the argv it was handed and then writes what a real `vite build` would
 * leave behind.
 *
 * That is deliberate: the assertion worth making is about the path a *spawned
 * process* receives, and a stubbed `execFileSync` would let a `cwd`-relative or
 * otherwise unspawnable path pass. The stub also lets the config be inspected
 * from the far side of the spawn, while it is live — the moment that actually
 * matters, since it is deleted immediately afterwards.
 *
 * Runs on every platform. It used to be a `#!/bin/sh` script at
 * `node_modules/.bin/vite` and was skipped on Windows — which is precisely how
 * the Windows break it was meant to guard slipped through: `execFileSync`
 * cannot run a `.cmd` shim without a shell, so hydrate failed there while these
 * tests stayed green by not running. Now that the implementation spawns Vite's
 * JS entry with `process.execPath`, the stub is a Node script and the skip is
 * gone.
 */
describe('buildClientBundle()', () => {
  let outDir: string;
  let argvLog: string;
  let seenConfig: string;

  /**
   * Install the stub at the path `buildClientBundle` resolves.
   *
   * @param exitCode - `1` stands in for a failing `vite build`.
   */
  function installFakeViteBin(exitCode = 0): void {
    const viteDir = path.join(root, 'node_modules', 'vite');
    const binDir = path.join(viteDir, 'bin');
    fs.mkdirSync(binDir, { recursive: true });
    const file = path.join(binDir, 'vite.js');

    // A real manifest, because the implementation resolves Vite through
    // `createRequire(...).resolve('vite/package.json')` rather than a hardcoded
    // path — so the stub has to be discoverable the same way the real thing is.
    // Nearest-node_modules-wins puts this ahead of the monorepo's own Vite under
    // both Node's resolver and vitest's.
    fs.writeFileSync(
      path.join(viteDir, 'package.json'),
      JSON.stringify({
        name: 'vite',
        version: '0.0.0-test',
        bin: { vite: 'bin/vite.js' },
      })
    );

    const manifest = JSON.stringify({
      'src/main.ts': { file: 'assets/main-abc.js', isEntry: true },
    });

    // A Node script rather than a shell script: it is what the implementation
    // now spawns, and it runs identically on every platform.
    fs.writeFileSync(
      file,
      [
        `const fs = require('node:fs');`,
        `const args = process.argv.slice(2);`,
        // argv as the spawned process actually sees it.
        `fs.writeFileSync(${JSON.stringify(argvLog)}, args.join('\\n') + '\\n');`,
        // Whether the generated config exists *at spawn time*, which is the
        // only window in which it does. argv is `build --config <path>`.
        `const cfg = args[2];`,
        `fs.appendFileSync(${JSON.stringify(seenConfig)}, cfg && fs.existsSync(cfg) ? 'yes' : 'no');`,
        `fs.mkdirSync(${JSON.stringify(outDir)} + '/assets', { recursive: true });`,
        `fs.mkdirSync(${JSON.stringify(outDir)} + '/.vite', { recursive: true });`,
        `fs.writeFileSync(${JSON.stringify(outDir)} + '/assets/main-abc.js', 'export {}');`,
        `fs.writeFileSync(${JSON.stringify(outDir)} + '/.vite/manifest.json', ${JSON.stringify(manifest)});`,
        `process.exit(${exitCode});`,
      ].join('\n'),
      'utf-8'
    );
  }

  /** The argv the stub recorded, one element per line. */
  function recordedArgv(): string[] {
    return fs.readFileSync(argvLog, 'utf-8').split('\n').filter(Boolean);
  }

  beforeEach(() => {
    outDir = path.join(root, 'out');
    argvLog = path.join(root, 'argv.log');
    seenConfig = path.join(root, 'seen-config.log');
    installFakeViteBin();
  });

  it('hands vite a --config path inside <root>/node_modules/.pithy-ssg', async () => {
    await buildClientBundle(root, outDir, 'src/main.ts');

    const argv = recordedArgv();
    const configPath = argv[argv.indexOf('--config') + 1];

    // Not "somewhere inside root" — the specific location, because the whole
    // point is having node_modules directly above the config file. This is the
    // assertion that fails if the `mkdtemp` call site is reverted to os.tmpdir();
    // every test above it stays green through that revert.
    expect(
      configPath.startsWith(path.join(root, 'node_modules', '.pithy-ssg'))
    ).toBe(true);
    expect(path.basename(configPath)).toBe('client.config.mjs');
  });

  it('has written the config by the time vite is spawned', async () => {
    await buildClientBundle(root, outDir, 'src/main.ts');

    // Checked by the child process, not by this one: cleanup runs the instant
    // the spawn returns, so from here the file is always already gone.
    expect(fs.readFileSync(seenConfig, 'utf-8')).toBe('yes');
  });

  it('cleans the config out of the project when the build succeeds', async () => {
    await buildClientBundle(root, outDir, 'src/main.ts');

    // The parent stands by design (see the race note above); what must not
    // survive is any generated config inside it.
    const base = path.join(root, 'node_modules', '.pithy-ssg');
    expect(fs.existsSync(base) ? fs.readdirSync(base) : []).toEqual([]);
  });

  it('cleans the config out of the project when vite fails', async () => {
    installFakeViteBin(1);

    await expect(
      buildClientBundle(root, outDir, 'src/main.ts')
    ).rejects.toThrow();

    // The parent stands by design (see the race note above); what must not
    // survive is any generated config inside it.
    const base = path.join(root, 'node_modules', '.pithy-ssg');
    expect(fs.existsSync(base) ? fs.readdirSync(base) : []).toEqual([]);
  });

  // NOT written as "resolution fails". Under plain Node, `createRequire` from a
  // temp root throws MODULE_NOT_FOUND as you would expect — but vitest replaces
  // module resolution, and there it escapes the fake root and finds the
  // monorepo's own Vite, so the throw never happens in this suite. What IS
  // deterministic under both is the second guard: a manifest that resolves to a
  // file which does not exist.
  it('leaves nothing behind when the resolved vite entry is missing', async () => {
    // A manifest that resolves cleanly to an entry that is not there.
    const viteDir = path.join(root, 'node_modules', 'vite');
    fs.rmSync(viteDir, { recursive: true, force: true });
    fs.mkdirSync(viteDir, { recursive: true });
    fs.writeFileSync(
      path.join(viteDir, 'package.json'),
      JSON.stringify({
        name: 'vite',
        version: '0.0.0-test',
        bin: { vite: 'bin/gone.js' },
      })
    );

    await expect(
      buildClientBundle(root, outDir, 'src/main.ts')
    ).rejects.toThrow(/does not exist/);

    // This throw sits outside the try/finally that removes the directory, so
    // creating the directory first stranded client.config.mjs in the user's
    // repo. The check has to happen before anything is written.
    // The parent stands by design (see the race note above); what must not
    // survive is any generated config inside it.
    const base = path.join(root, 'node_modules', '.pithy-ssg');
    expect(fs.existsSync(base) ? fs.readdirSync(base) : []).toEqual([]);
    expect(fs.existsSync(argvLog)).toBe(false);
  });
});
