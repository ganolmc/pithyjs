import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { livesIn } from '../scripts/build-lock.mjs';

let proc: string | undefined;
afterEach(() => {
  if (proc) rmSync(proc, { recursive: true, force: true });
  proc = undefined;
});

// A /proc of `pid: stat` lines, in Linux's format.
function fakeProc(stats: Record<number, string>): string {
  proc = mkdtempSync(join(tmpdir(), 'proc-'));
  for (const [pid, stat] of Object.entries(stats)) {
    mkdirSync(join(proc, pid));
    writeFileSync(join(proc, pid, 'stat'), `${stat}\n`);
  }
  mkdirSync(join(proc, 'self'));
  return proc;
}

describe('livesIn', () => {
  it('counts a group holding only exited processes as gone', () => {
    const dir = fakeProc({
      500: '500 (node) Z 1 500 500 0',
      501: '501 (sh) Z 1 500 500 0',
      600: '600 (other) S 1 600 600 0',
    });
    expect(livesIn(500, { group: true, proc: dir })).toBe(false);
  });

  it('keeps a group whose member was forked during the first listing', () => {
    const dir = fakeProc({ 500: '500 (node) Z 1 500 500 0' });
    const fork = () => {
      mkdirSync(join(dir, '503'));
      writeFileSync(join(dir, '503/stat'), '503 (node) S 500 500 500 0\n');
    };
    expect(livesIn(500, { group: true, proc: dir, between: fork })).toBe(true);
  });

  it('keeps a group whose listings differ, though none is running', () => {
    const dir = fakeProc({ 500: '500 (node) Z 1 500 500 0' });
    const forkAndExit = () => {
      mkdirSync(join(dir, '504'));
      writeFileSync(join(dir, '504/stat'), '504 (sh) Z 500 500 500 0\n');
    };
    expect(livesIn(500, { group: true, proc: dir, between: forkAndExit })).toBe(
      true
    );
  });

  it('keeps a group with a running member, whatever its name holds', () => {
    const dir = fakeProc({
      500: '500 (node) Z 1 500 500 0',
      502: '502 (a) Z 1) S 1 500 500 0',
    });
    expect(livesIn(500, { group: true, proc: dir })).toBe(true);
  });

  it('counts an exited or missing process as gone', () => {
    const dir = fakeProc({ 700: '700 (node) Z 1 700 700 0' });
    expect(livesIn(700, { proc: dir })).toBe(false);
    expect(livesIn(701, { proc: dir })).toBe(false);
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'counts a process whose status it cannot read as running',
    () => {
      const dir = fakeProc({ 500: '500 (node) S 1 500 500 0' });
      chmodSync(join(dir, '500/stat'), 0);
      expect(livesIn(500, { group: true, proc: dir })).toBe(true);
      expect(livesIn(500, { proc: dir })).toBe(true);
    }
  );

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'reports an unreadable process instead of waiting on an exited group',
    () => {
      const dir = fakeProc({
        500: '500 (node) Z 1 500 500 0',
        600: '600 (other) S 1 600 600 0',
      });
      chmodSync(join(dir, '600/stat'), 0);
      expect(() => livesIn(500, { group: true, proc: dir })).toThrow(
        /group has exited: .*600\/stat: EACCES/
      );
      // A running member settles it without the unreadable one.
      writeFileSync(join(dir, '500/stat'), '500 (node) S 1 500 500 0\n');
      expect(livesIn(500, { group: true, proc: dir })).toBe(true);
    }
  );

  it('assumes alive without a /proc', () => {
    expect(
      livesIn(1, { group: true, proc: join(tmpdir(), 'no-such-proc') })
    ).toBe(true);
  });
});
