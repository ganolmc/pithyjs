// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import { compileStylesEntry } from './helpers/styles-entry';

const SELECTORS = [
  '.ui-page > [data-root-band]',
  '.ui-page > .ui-page-content > [data-root-band]',
];

describe('root-band rhythm rule (compiled)', () => {
  let rules: { selectors: string[]; body: string }[];

  beforeAll(async () => {
    const css = await compileStylesEntry();
    rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({
      selectors: m[1].split(',').map(s => s.trim()),
      body: m[2],
    }));
  }, 60_000);

  it('gives both page shapes section-scale margin-block, not padding', () => {
    const rule = rules.find(r => SELECTORS.every(s => r.selectors.includes(s)));
    expect(rule).toBeDefined();
    expect(rule!.body).toMatch(/margin-block:\s*var\(--space-section,/);
    expect(rule!.body).not.toMatch(/padding/);
  });
});
