import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PACKAGE_DIR } from './test-support/repo.js';

// A stub `claude`: a valid answer with one violation without the pack, and
// the given failure with it.
function stubCli(withPack: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'pithy-eval-stub-'));
  const bin = join(dir, 'claude');
  writeFileSync(
    bin,
    `#!/usr/bin/env node
const { existsSync } = require('node:fs');
if (process.argv[2] === '--version') { console.log('stub 1.0'); process.exit(0); }
if (!existsSync('.claude/skills')) {
  console.log(JSON.stringify({ result: 'margin-left: 0;', is_error: false }));
  process.exit(0);
}
${withPack}
`
  );
  chmodSync(bin, 0o755);
  return dir;
}

function runEval(stubDir: string) {
  const out = join(mkdtempSync(join(tmpdir(), 'pithy-eval-out-')), 'r.json');
  const res = spawnSync('node', [join(PACKAGE_DIR, 'eval', 'run-eval.mjs')], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${stubDir}:${process.env.PATH}`,
      PITHY_EVAL_OUT: out,
    },
  });
  return {
    status: res.status,
    report: JSON.parse(readFileSync(out, 'utf8')) as {
      totals: { without: number; with: number };
      invalid: string[];
    },
  };
}

describe('run-eval', () => {
  it.each([
    [
      'an error result',
      `console.log(JSON.stringify({ result: 'Invalid API key', is_error: true }));`,
    ],
    [
      'an error with an empty message',
      `console.log(JSON.stringify({ result: '', is_error: true }));`,
    ],
    ['a non-zero exit', `process.exit(1);`],
    ['malformed output', `console.log('not json');`],
    [
      'an empty answer',
      `console.log(JSON.stringify({ result: '', is_error: false }));`,
    ],
  ])(
    'does not score a pair whose call failed with %s, and exits 1',
    (_label, failure) => {
      const { status, report } = runEval(stubCli(failure));
      expect(status).toBe(1);
      expect(report.totals).toEqual({ without: 0, with: 0 });
      expect(report.invalid).toHaveLength(6);
    }
  );

  it('scores every pair when every call succeeds', () => {
    const { status, report } = runEval(
      stubCli(
        `console.log(JSON.stringify({ result: 'margin-inline-start: 0;', is_error: false }));`
      )
    );
    expect(status).toBe(0);
    expect(report.totals).toEqual({ without: 6, with: 0 });
    expect(report.invalid).toEqual([]);
  });
});
