/**
 * `buildClientBundle()` reports the `base` and `public/` settings the
 * PRODUCTION client build resolved: an SPA shell's URLs carry that base, and
 * the authored-file guards ask that build what it copied. A real `vite build`
 * runs here, because serve mode resolves all three differently.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildClientBundle,
  publicCopySource,
  type ClientBuildResult,
} from '../vite-ssg';

const viteDir = path.dirname(
  createRequire(import.meta.url).resolve('vite/package.json')
);

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'pithy-ssg-base-'));
  fs.mkdirSync(path.join(root, 'node_modules'), { recursive: true });
  const link = process.platform === 'win32' ? 'junction' : 'dir';
  fs.symlinkSync(viteDir, path.join(root, 'node_modules', 'vite'), link);
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, 'src', 'main.js'), 'console.log(1);\n');
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

async function build(config: string): Promise<ClientBuildResult> {
  fs.writeFileSync(path.join(root, 'vite.config.mjs'), config);
  return buildClientBundle(root, path.join(root, 'out'), 'src/main.js');
}

async function buildWith(config: string): Promise<string | undefined> {
  return (await build(config)).base;
}

describe('buildClientBundle() base', () => {
  it('keeps the origin of a CDN base', async () => {
    const base = await buildWith(
      `export default { base: 'https://cdn.example/app/', logLevel: 'silent' };`
    );

    expect(base).toBe('https://cdn.example/app/');
  }, 60_000);

  it('reports the build-only base, not the serve one', async () => {
    const base = await buildWith(
      `export default ({ command }) => ({
        base: command === 'build' ? '/production/' : '/',
        logLevel: 'silent',
      });`
    );

    expect(base).toBe('/production/');
  }, 60_000);
});

describe('buildClientBundle() public settings', () => {
  it('reports a build-only copyPublicDir: false', async () => {
    const result = await build(
      `export default ({ command }) => ({
        build: { copyPublicDir: command !== 'build' },
        logLevel: 'silent',
      });`
    );

    expect(result.copyPublicDir).toBe(false);
  }, 60_000);

  it('reports a build-only publicDir', async () => {
    fs.mkdirSync(path.join(root, 'production-public'));
    const result = await build(
      `export default ({ command }) => ({
        publicDir: command === 'build' ? 'production-public' : false,
        logLevel: 'silent',
      });`
    );

    expect(fs.realpathSync(result.publicDir ?? '')).toBe(
      fs.realpathSync(path.join(root, 'production-public'))
    );
    expect(result.copyPublicDir).toBe(true);
  }, 60_000);
});

describe('publicCopySource()', () => {
  const serve = { publicDir: '/app/public', copyPublicDir: true };

  it('uses the client build under --hydrate', () => {
    const built = { publicDir: '/app/prod', copyPublicDir: false };

    expect(publicCopySource(true, built, serve)).toEqual(built);
  });

  it("maps the build's disabled publicDir ('') to false", () => {
    expect(
      publicCopySource(true, { publicDir: '', copyPublicDir: true }, serve)
        .publicDir
    ).toBe(false);
  });

  it('uses the serve config without a client build', () => {
    expect(publicCopySource(false, {}, serve)).toEqual(serve);
  });
});
