import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Vitest always sets DEV, so only a real Node process has no import.meta.env.
function warningsInNode(call: string): number {
  const script = `
    import { parseFragment } from 'parse5';
    import { parseTemplate } from './dist/parse/parseTemplate.js';
    import { rewriteAttrInterpolations } from './dist/parse/attrInterpolation.js';
    let count = 0;
    console.warn = () => { count++; };
    const template = '<p hidden="{{ o() }}">t</p>';
    ${call}
    console.log(count);
  `;
  return Number(
    execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      encoding: 'utf8',
    })
  );
}

describe('attribute interpolation warnings in plain Node', () => {
  it('warn in a build', () => {
    expect(warningsInNode('parseTemplate(template, parseFragment);')).toBe(1);
  });

  it('stay silent in a runtime parse', () => {
    expect(
      warningsInNode(
        `rewriteAttrInterpolations('p', false, { hidden: '{{ o() }}' });`
      )
    ).toBe(0);
  });

  it('stay silent for an editor', () => {
    expect(
      warningsInNode('parseTemplate(template, parseFragment, { quiet: true });')
    ).toBe(0);
  });
});
