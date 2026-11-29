// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import { compileStylesEntry } from './helpers/styles-entry';

interface Rule {
  media: string | null;
  selectors: string[];
  body: string;
}

/** Style rules at top level and one `@media` level deep, in source order. */
function flatRules(css: string, media: string | null = null): Rule[] {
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
        const body = css.slice(start, i);
        if (prelude.startsWith('@media')) {
          rules.push(...flatRules(body, prelude));
        } else if (!prelude.startsWith('@')) {
          rules.push({
            media,
            selectors: prelude.split(',').map(s => s.trim()),
            body,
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

/** Class/attribute/pseudo-class count — the column `:focus-visible` (0,1,0) sits in. */
function classColumn(selector: string): number {
  const classes = selector.match(/\.[\w-]+/g)?.length ?? 0;
  const attrs = selector.match(/\[[^\]]+\]/g)?.length ?? 0;
  const pseudos =
    selector.replace(/:not\(/g, '(').match(/:(?!:)[\w-]+/g)?.length ?? 0;
  return classes + attrs + pseudos;
}

const GLOBAL_FOCUS = ':focus-visible';

const CONTROLS = [
  {
    name: 'Input',
    selector: '.ui-input:not([data-readonly]) .ui-input-field:focus-visible',
    ring: '.ui-input:not([data-readonly]):focus-within',
  },
  {
    name: 'Textarea',
    selector:
      '.ui-textarea:not([data-readonly]) .ui-textarea-field:focus-visible',
    ring: '.ui-textarea:not([data-readonly]):focus-within',
  },
  {
    name: 'Select',
    selector:
      '.ui-select:not([data-readonly]) .ui-select-trigger:focus-visible',
    ring: '.ui-select:not([data-readonly]) .ui-select-trigger:focus-visible',
  },
] as const;

describe('@pithyjs/ui-kit/styles: form control focus indicator', () => {
  let rules: Rule[];

  beforeAll(async () => {
    rules = flatRules(await compileStylesEntry());
  }, 20000);

  // @codex:example pithy.ui-kit.input
  it.each(CONTROLS)(
    '$name suppresses the global outline with a selector that out-specifies it',
    ({ selector }) => {
      const rule = rules.find(
        r => r.media === null && r.selectors.includes(selector)
      );
      expect(rule).toBeDefined();
      expect(rule!.body).toMatch(/outline:\s*none/);
      expect(classColumn(selector)).toBeGreaterThan(classColumn(GLOBAL_FOCUS));
    }
  );

  it.each(CONTROLS)(
    '$name keeps a focus outline in forced-colors mode',
    ({ selector, ring }) => {
      const suppress = rules.findIndex(
        r => r.media === null && r.selectors.includes(selector)
      );
      const forced = rules.findIndex(
        (r, i) =>
          i > suppress &&
          r.media?.includes('forced-colors') &&
          r.selectors.includes(ring) &&
          /outline:\s*(?!none)/.test(r.body)
      );
      expect(suppress).toBeGreaterThan(-1);
      expect(forced).toBeGreaterThan(suppress);
    }
  );

  it('leaves the native outline on a readonly field (it has no wrapper ring)', () => {
    const suppressing = rules.filter(
      r =>
        r.selectors.some(
          s =>
            /\.ui-(input|textarea)-field:focus-visible/.test(s) &&
            !s.includes(':not([data-readonly])')
        ) && /outline:\s*none/.test(r.body)
    );
    expect(suppressing).toEqual([]);
  });
});
