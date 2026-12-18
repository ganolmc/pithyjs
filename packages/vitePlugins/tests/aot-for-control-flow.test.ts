import { describe, it, expect, vi, afterEach } from 'vitest';
import { parseFragment } from 'parse5';
import { parseTemplate } from '../../compiler/src/parse/parseTemplate';
import { generateDomFactory } from '../../template-transform/src/aotCodegen/generateDomFactory';

describe('AOT: @for with control flow on the same element (BUG-070, BUG-095)', () => {
  afterEach(() => vi.restoreAllMocks());

  const warnings = (src: string) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    generateDomFactory(parseTemplate(src, parseFragment).nodes, 'h');
    return warn.mock.calls.map(c => String(c[0]));
  };

  it('warns that the loop ignores @if, and drops the orphaned @else', () => {
    expect(
      warnings(`<ul><li @for="x of xs()" @if="on()"></li><li @else>n</li></ul>`)
    ).toEqual([
      '[pithy:aot] <li> ignores @if: it cannot share an element with @for. Put @if on an element that wraps the loop, or on one inside it',
      '[pithy:aot] @else has no @if directly before it; <li> is dropped',
    ]);
  });

  it('warns that the loop ignores @case when its switch drops it', () => {
    expect(
      warnings(`<ul @switch="m()"><li @case="1" @for="x of xs()"></li></ul>`)
    ).toEqual([
      '[pithy:aot] <li> ignores @case: it cannot share an element with @for. Put @case on an element that wraps the loop, or on one inside it',
      '[pithy:aot] @switch renders only its @case/@default children; <li> is dropped',
    ]);
  });

  it('says nothing for a loop inside a case', () => {
    expect(
      warnings(
        `<ul @switch="m()"><li @case="1"><b @for="x of xs()"></b></li></ul>`
      )
    ).toEqual([]);
  });
});
