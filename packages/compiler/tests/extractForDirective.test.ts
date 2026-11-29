import { describe, it, expect } from 'vitest';
import { extractForDirective } from '../src/parse/extractForDirective';

describe('extractForDirective', () => {
  // @codex:example pithy.compiler.for-directive-parser
  it('parses "(item, idx) of rows()" with an index binding', () => {
    expect(extractForDirective('(item, idx) of rows()')).toEqual({
      itemVar: 'item',
      indexVar: 'idx',
      collectionExpr: 'rows()',
    });
  });

  it('parses "item of rows()" without an index binding', () => {
    expect(extractForDirective('item of rows()')).toEqual({
      itemVar: 'item',
      indexVar: undefined,
      collectionExpr: 'rows()',
    });
  });

  it('returns null when there is no "of" clause', () => {
    expect(extractForDirective('rows()')).toBeNull();
  });
});
