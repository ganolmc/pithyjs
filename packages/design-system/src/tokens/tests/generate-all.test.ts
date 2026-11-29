import { describe, it, expect } from 'vitest';
import { execFile } from 'child_process';
import { resolve } from 'path';

const scriptPath = resolve(__dirname, '../scripts/generate-all.mjs');

function run(
  args: string[] = []
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise(resolve => {
    execFile('node', [scriptPath, ...args], (error, stdout, stderr) => {
      resolve({
        code: error ? (typeof error.code === 'number' ? error.code : 1) : 0,
        stdout,
        stderr,
      });
    });
  });
}

describe('generate-all.mjs orchestrator', () => {
  // @codex:example pithy.design-system.tokens
  it('exits with code 0 on success', async () => {
    const { code } = await run();
    expect(code).toBe(0);
  });

  it('prints module names in output', async () => {
    const { stdout } = await run();
    expect(stdout).toContain('borders');
    expect(stdout).toContain('radius');
    expect(stdout).toContain('shadows');
    expect(stdout).toContain('spacing');
    expect(stdout).toContain('typography');
  });

  it('prints completion message', async () => {
    const { stdout } = await run();
    expect(stdout).toContain('Token generation complete');
  });
});
