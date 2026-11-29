import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import { consumeValue, parseArgs, validatePath } from './snapshot-cli.js';

// ── parseArgs ───────────────────────────────────────────────────

// @codex:example pithy.codex.snapshot-cli
describe('parseArgs', () => {
  it('defaults to help command with no args', () => {
    const opts = parseArgs([]);
    expect(opts.command).toBe('help');
  });

  it('parses save command with version', () => {
    const opts = parseArgs(['save', '--version', '1.0.0']);
    expect(opts.command).toBe('save');
    expect(opts.version).toBe('1.0.0');
  });

  it('parses diff command with from and to', () => {
    const opts = parseArgs(['diff', '--from', '1.0.0', '--to', '2.0.0']);
    expect(opts.command).toBe('diff');
    expect(opts.fromVersion).toBe('1.0.0');
    expect(opts.toVersion).toBe('2.0.0');
  });

  it('parses list command', () => {
    const opts = parseArgs(['list']);
    expect(opts.command).toBe('list');
  });

  it('parses verbose flag', () => {
    const opts = parseArgs(['save', '-v', '--version', '1.0.0']);
    expect(opts.verbose).toBe(true);
  });

  it('parses --help flag overriding command', () => {
    const opts = parseArgs(['save', '--help']);
    expect(opts.command).toBe('help');
  });

  it('parses custom root and dir', () => {
    const opts = parseArgs([
      'list',
      '--root',
      '/my/project',
      '--dir',
      'versions',
    ]);
    expect(opts.root).toBe('/my/project');
    expect(opts.versionsDir).toBe('versions');
  });

  it('throws when --root has no value', () => {
    expect(() => parseArgs(['list', '--root'])).toThrow(
      /Missing value for --root/
    );
  });

  it('throws when --version value looks like a flag', () => {
    expect(() => parseArgs(['save', '--version', '--from'])).toThrow(
      /Missing value for --version/
    );
  });

  it('throws when --from has no value', () => {
    expect(() => parseArgs(['diff', '--from'])).toThrow(
      /Missing value for --from/
    );
  });

  it('throws when --dir value looks like a flag', () => {
    expect(() => parseArgs(['list', '--dir', '--verbose'])).toThrow(
      /Missing value for --dir/
    );
  });
});

// ── validatePath ────────────────────────────────────────────────

// @codex:example pithy.codex.snapshot-cli
describe('validatePath', () => {
  it('accepts a relative path within the base', () => {
    const result = validatePath('/project', 'codex.versions');
    expect(result).toBe(resolve('/project', 'codex.versions'));
  });

  it('accepts a nested relative path', () => {
    const result = validatePath('/project', 'data/versions');
    expect(result).toBe(resolve('/project', 'data/versions'));
  });

  it('rejects a path that escapes the base via ..', () => {
    expect(() => validatePath('/project', '../../etc/passwd')).toThrow(
      /Security error/
    );
  });

  it('rejects an absolute path outside the base', () => {
    expect(() => validatePath('/project', '/etc/passwd')).toThrow(
      /Security error/
    );
  });

  it('accepts an absolute path within the base', () => {
    const result = validatePath(
      '/project',
      resolve('/project', 'codex.versions')
    );
    expect(result).toBe(resolve('/project', 'codex.versions'));
  });

  it('accepts a directory name starting with .. (e.g. ..foo)', () => {
    const result = validatePath('/project', '..foo');
    expect(result).toBe(resolve('/project', '..foo'));
  });
});

// ── consumeValue ────────────────────────────────────────────────

// @codex:example pithy.codex.snapshot-cli
describe('consumeValue', () => {
  it('returns the value at the given index', () => {
    expect(consumeValue(['--root', '/foo'], 1, '--root')).toBe('/foo');
  });

  it('throws for undefined value (past end of array)', () => {
    expect(() => consumeValue(['--root'], 1, '--root')).toThrow(
      /Missing value/
    );
  });

  it('throws for flag-like value', () => {
    expect(() => consumeValue(['--root', '--dir'], 1, '--root')).toThrow(
      /Missing value/
    );
  });
});
