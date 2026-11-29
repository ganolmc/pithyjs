import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { copyPublicAssets } from '../vite-ssg';

let dir: string;
let publicDir: string;
let outDir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pithy-public-'));
  publicDir = path.join(dir, 'public');
  outDir = path.join(dir, 'out');
  fs.mkdirSync(publicDir, { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('copyPublicAssets', () => {
  it('copies the favicon a carried link points at', () => {
    // The gap this closes: static mode runs no client build, so it emitted a
    // document referencing a favicon it never shipped. Hydrate mode gets the
    // copy from `vite build` itself.
    fs.writeFileSync(path.join(publicDir, 'favicon.svg'), '<svg/>');

    expect(copyPublicAssets(publicDir, outDir)).toEqual(['favicon.svg']);
    expect(fs.existsSync(path.join(outDir, 'favicon.svg'))).toBe(true);
  });

  it('copies nested directories', () => {
    fs.mkdirSync(path.join(publicDir, 'img'), { recursive: true });
    fs.writeFileSync(path.join(publicDir, 'img', 'logo.png'), 'x');

    expect(copyPublicAssets(publicDir, outDir)).toEqual(['img/logo.png']);
    expect(fs.existsSync(path.join(outDir, 'img', 'logo.png'))).toBe(true);
  });

  it('is a no-op when publicDir is disabled or absent', () => {
    expect(copyPublicAssets(false, outDir)).toEqual([]);
    expect(copyPublicAssets(undefined, outDir)).toEqual([]);
    expect(copyPublicAssets(path.join(dir, 'nope'), outDir)).toEqual([]);
  });

  it('follows a symlinked asset, which a Dirent reports as neither file nor dir', () => {
    // The parity break this closes: `vite build` copies through `statSync`, so
    // a symlinked asset ships. Skipping it reproduces the defect this module
    // exists to fix — a document referencing a file the artifact never wrote.
    fs.writeFileSync(path.join(dir, 'real.svg'), '<svg/>');
    fs.symlinkSync(
      path.join(dir, 'real.svg'),
      path.join(publicDir, 'link.svg')
    );

    expect(copyPublicAssets(publicDir, outDir)).toEqual(['link.svg']);
    expect(fs.readFileSync(path.join(outDir, 'link.svg'), 'utf-8')).toBe(
      '<svg/>'
    );
  });

  it('follows a symlinked directory', () => {
    fs.mkdirSync(path.join(dir, 'assets'));
    fs.writeFileSync(path.join(dir, 'assets', 'a.txt'), 'a');
    fs.symlinkSync(path.join(dir, 'assets'), path.join(publicDir, 'img'));

    expect(copyPublicAssets(publicDir, outDir)).toEqual(['img/a.txt']);
  });

  it('skips an outDir nested inside publicDir rather than copying it into itself', () => {
    const nested = path.join(publicDir, 'out');
    fs.mkdirSync(nested, { recursive: true });
    fs.writeFileSync(path.join(nested, 'stale.html'), 'OLD');
    fs.writeFileSync(path.join(publicDir, 'favicon.svg'), '<svg/>');

    expect(copyPublicAssets(publicDir, nested)).toEqual(['favicon.svg']);
    expect(fs.existsSync(path.join(nested, 'out'))).toBe(false);
  });

  it('ends a symlink cycle instead of recursing until the filesystem refuses', () => {
    // Following directory symlinks is what makes this reachable: `public/loop`
    // pointing at its own parent is an unbounded walk without the guard.
    fs.writeFileSync(path.join(publicDir, 'favicon.svg'), '<svg/>');
    fs.symlinkSync(publicDir, path.join(publicDir, 'loop'));

    expect(copyPublicAssets(publicDir, outDir)).toEqual(['favicon.svg']);
    expect(fs.existsSync(path.join(outDir, 'loop'))).toBe(false);
  });

  it('rejects an outDir reached through a symlink, not just by path', () => {
    // The textual comparison this replaces was blind to a link: `public/out`
    // pointing at the output tree copied the growing output into itself.
    fs.writeFileSync(path.join(publicDir, 'favicon.svg'), '<svg/>');
    fs.writeFileSync(path.join(outDir, 'stale.html'), 'OLD');
    fs.symlinkSync(outDir, path.join(publicDir, 'out-link'));

    expect(copyPublicAssets(publicDir, outDir)).toEqual(['favicon.svg']);
    expect(fs.existsSync(path.join(outDir, 'out-link'))).toBe(false);
  });

  it('copies a directory linked from two places, which is content not a cycle', () => {
    fs.mkdirSync(path.join(dir, 'shared'));
    fs.writeFileSync(path.join(dir, 'shared', 'a.txt'), 'a');
    fs.symlinkSync(path.join(dir, 'shared'), path.join(publicDir, 'one'));
    fs.symlinkSync(path.join(dir, 'shared'), path.join(publicDir, 'two'));

    expect(copyPublicAssets(publicDir, outDir).sort()).toEqual([
      'one/a.txt',
      'two/a.txt',
    ]);
  });

  it('leaves the rendered page to win over a public file of the same name', () => {
    // Documented ordering: the copy runs BEFORE pages are written, so a
    // public/index.html cannot mask the page the build renders.
    fs.writeFileSync(path.join(publicDir, 'index.html'), 'RAW');
    copyPublicAssets(publicDir, outDir);
    fs.writeFileSync(path.join(outDir, 'index.html'), 'RENDERED');

    expect(fs.readFileSync(path.join(outDir, 'index.html'), 'utf-8')).toBe(
      'RENDERED'
    );
  });
});
