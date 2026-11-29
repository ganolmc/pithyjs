import { describe, it, expect } from 'vitest';
import { resolve, join } from 'node:path';
import { validatePath } from './sync-pipeline.js';

const base = resolve('/project');

describe('sync-pipeline', () => {
  describe('validatePath', () => {
    // @codex:example pithy.codex.sync-pipeline
    it('allows paths within the base directory', () => {
      const result = validatePath(base, 'src/file.ts');
      expect(result).toBe(join(base, 'src/file.ts'));
    });

    it('allows nested paths within the base directory', () => {
      const result = validatePath(base, 'src/deep/nested/file.ts');
      expect(result).toBe(join(base, 'src/deep/nested/file.ts'));
    });

    // @codex:example pithy.codex.sync-pipeline
    it('rejects path traversal attempts', () => {
      expect(() => validatePath(base, '../../../etc/passwd')).toThrow(
        'Security error'
      );
    });

    it('rejects absolute paths outside the base', () => {
      expect(() => validatePath(base, resolve('/etc/passwd'))).toThrow(
        'Security error'
      );
    });

    it('allows absolute paths within the base', () => {
      const absInBase = join(base, 'src/file.ts');
      const result = validatePath(base, absInBase);
      expect(result).toBe(absInBase);
    });

    it('normalizes paths with . and .. that stay within base', () => {
      const result = validatePath(base, 'src/../src/file.ts');
      expect(result).toBe(join(base, 'src/file.ts'));
    });
  });
});
