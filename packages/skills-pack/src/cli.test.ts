import { spawnSync } from 'node:child_process';
import { mkdtempSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PACKAGE_DIR } from './test-support/repo.js';

describe('cli', () => {
  it('runs when its path goes through a symlink', () => {
    const link = join(mkdtempSync(join(tmpdir(), 'pithy-cli-')), 'dist');
    symlinkSync(join(PACKAGE_DIR, 'dist'), link);
    const res = spawnSync('node', [join(link, 'cli.js'), 'bogus'], {
      encoding: 'utf8',
    });
    expect(res.status).toBe(2);
    expect(res.stderr).toContain('usage: cli.js generate | check | zip');
  });
});
