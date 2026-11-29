import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { packageVersions, packSkills, releaseLine } from './generate.js';
import { PACKAGE_DIR } from './test-support/repo.js';
import { crc32, createZip } from './zip.js';

const hasUnzip = spawnSync('unzip', ['-v']).status === 0;
const tmp = mkdtempSync(join(tmpdir(), 'skills-pack-zip-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const files = [
  { path: 'b/SKILL.md', data: Buffer.from('second\n') },
  { path: 'a/SKILL.md', data: Buffer.from('first ✓\n') },
];

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926);
    expect(crc32(Buffer.alloc(0))).toBe(0);
  });
});

describe('createZip', () => {
  // @codex:example pithy.skills-pack.zip
  it('writes the same bytes whatever the input order', () => {
    const one = createZip(files);
    const two = createZip([...files].reverse());
    expect(one.equals(two)).toBe(true);
    expect(one.readUInt32LE(0)).toBe(0x04034b50);
  });

  it('stores entries sorted, with a fixed 1980-01-01 timestamp', () => {
    const zip = createZip(files);
    expect(zip.readUInt16LE(10)).toBe(0); // time
    expect(zip.readUInt16LE(12)).toBe(0x21); // date: 1980-01-01
    expect(zip.readUInt16LE(8)).toBe(0); // STORE
    expect(zip.subarray(30, 30 + 'a/SKILL.md'.length).toString()).toBe(
      'a/SKILL.md'
    );
  });

  it('rejects duplicate and unsafe paths', () => {
    expect(() => createZip([files[0], files[0]])).toThrow(/duplicate/);
    expect(() => createZip([{ path: '../x', data: Buffer.from('') }])).toThrow(
      /unsafe/
    );
    expect(() => createZip([{ path: '/x', data: Buffer.from('') }])).toThrow(
      /unsafe/
    );
  });

  it.skipIf(!hasUnzip)('passes `unzip -t` and extracts byte-for-byte', () => {
    const zipPath = join(tmp, 'test.zip');
    writeFileSync(zipPath, createZip(files));
    execFileSync('unzip', ['-tq', zipPath]);
    const out = join(tmp, 'out');
    execFileSync('unzip', ['-q', zipPath, '-d', out]);
    for (const f of files) {
      expect(readFileSync(join(out, f.path)).equals(f.data)).toBe(true);
    }
  });
});

describe('packSkills', () => {
  it.skipIf(!hasUnzip)('packs pithy-<name>/SKILL.md at the zip root', () => {
    const zipPath = join(tmp, 'pithyjs-skills.zip');
    writeFileSync(zipPath, packSkills(PACKAGE_DIR));
    const listing = execFileSync('unzip', ['-Z1', zipPath], {
      encoding: 'utf8',
    });
    expect(listing.trim().split('\n')).toEqual([
      'pithy-design-tokens/SKILL.md',
      'pithy-directives/SKILL.md',
      'pithy-router/SKILL.md',
      'pithy-signals/SKILL.md',
      'pithy-ui-kit/SKILL.md',
    ]);
    execFileSync('unzip', ['-tq', zipPath]);
    expect(packSkills(PACKAGE_DIR).equals(readFileSync(zipPath))).toBe(true);
  });
});

describe('the zip names its versions', () => {
  it('names the release line, not the patch or prerelease number', () => {
    expect(releaseLine('0.1.0-beta.23')).toBe('0.1-beta');
    expect(releaseLine('1.2.3')).toBe('1.2');
    expect(() => releaseLine('')).toThrow();
  });

  it.skipIf(!hasUnzip)(
    'records the version of every package the skills import from',
    () => {
      const versions = packageVersions(join(PACKAGE_DIR, '..', '..'));
      expect(Object.keys(versions)).toEqual([
        '@pithyjs/core',
        '@pithyjs/design-system',
        '@pithyjs/router',
        '@pithyjs/signals',
        '@pithyjs/ui-kit',
        '@pithyjs/vite-plugin',
      ]);
      const zipPath = join(tmp, 'versioned.zip');
      writeFileSync(zipPath, packSkills(PACKAGE_DIR, versions));
      const manifest = execFileSync(
        'unzip',
        ['-p', zipPath, 'pithyjs-skills.json'],
        {
          encoding: 'utf8',
        }
      );
      expect(JSON.parse(manifest)).toEqual({ versions });
    }
  );
});
