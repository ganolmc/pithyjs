import { describe, it, expect } from 'vitest';
import { execFileSync } from 'child_process';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';

const srcDir = resolve(__dirname, '../..');
const generateAllScript = resolve(__dirname, '../scripts/generate-all.mjs');

// Run generation once before all tests
execFileSync('node', [generateAllScript], { stdio: 'pipe' });

const MODULES = [
  'borders',
  'colors',
  'motion',
  'radius',
  'shadows',
  'spacing',
  'typography',
] as const;

describe.each(MODULES)('%s token generation', mod => {
  const generatedDir = resolve(srcDir, mod, '_generated');

  // @codex:example pithy.design-system.tokens
  it('tokens.ts matches snapshot', () => {
    const content = readFileSync(resolve(generatedDir, 'tokens.ts'), 'utf-8');
    expect(content).toMatchSnapshot();
  });

  it('_tokens.scss matches snapshot', () => {
    const content = readFileSync(
      resolve(generatedDir, '_tokens.scss'),
      'utf-8'
    );
    expect(content).toMatchSnapshot();
  });

  it('_css-variables.scss matches snapshot (if generated)', () => {
    const cssVarsPath = resolve(generatedDir, '_css-variables.scss');
    if (!existsSync(cssVarsPath)) return;
    const content = readFileSync(cssVarsPath, 'utf-8');
    expect(content).toMatchSnapshot();
  });
});
