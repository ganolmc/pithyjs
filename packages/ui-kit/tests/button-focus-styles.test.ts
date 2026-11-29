// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import { compileStylesEntry } from './helpers/styles-entry';

interface Rule {
  selectors: string[];
  body: string;
}

function topLevelRules(css: string): Rule[] {
  const rules: Rule[] = [];
  let depth = 0;
  let start = 0;
  let prelude = '';
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === '{') {
      if (depth === 0) {
        prelude = css.slice(start, i).trim();
        start = i + 1;
      }
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        if (!prelude.startsWith('@')) {
          rules.push({
            selectors: prelude.split(',').map(s => s.trim()),
            body: css.slice(start, i),
          });
        }
        start = i + 1;
      }
    } else if (ch === ';' && depth === 0) {
      start = i + 1;
    }
  }
  return rules;
}

const targetsButton = (selector: string) =>
  /\.ui-button(?![-\w])/.test(selector);

describe('@pithyjs/ui-kit/styles: Button focus ring', () => {
  let rules: Rule[];

  beforeAll(async () => {
    rules = topLevelRules(await compileStylesEntry());
  }, 20000);

  const focusRuleIndex = () =>
    rules.findIndex(r => r.selectors.includes('.ui-button:focus-visible'));

  it('draws the ring as an outline on :focus-visible and in always-visible mode', () => {
    const index = focusRuleIndex();
    expect(index).toBeGreaterThan(-1);
    const rule = rules[index];
    expect(rule.selectors).toEqual(
      expect.arrayContaining([
        '.a11y-focus-always .ui-button:focus',
        ':root[data-a11y-focus=always] .ui-button:focus',
      ])
    );
    expect(rule.body).toMatch(
      /outline:\s*var\(--focus-ring-width\) solid var\(--ring-color/
    );
    expect(rule.body).toMatch(/outline-offset:\s*var\(--focus-ring-offset\)/);
  });

  it('is not reset by any later Button rule', () => {
    const later = rules
      .slice(focusRuleIndex() + 1)
      .filter(r => r.selectors.some(targetsButton))
      .filter(r => /(^|[;\s])outline(-style)?\s*:/.test(r.body));
    expect(later).toEqual([]);
  });
});
