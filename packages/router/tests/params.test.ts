import { describe, expect, it } from 'vitest';
import { parseQueryParams } from '../src/router/core/params';

describe('parseQueryParams', () => {
  it.each([
    ['?f=&f=b', { f: ['', 'b'] }],
    ['?f=&f=', { f: ['', ''] }],
    ['?f=a&f=&f=b', { f: ['a', '', 'b'] }],
    ['?f=', { f: '' }],
    ['?toString=x', { toString: 'x' }],
  ])('keeps every value of %s', (search, query) => {
    expect(Object.entries(parseQueryParams(search))).toEqual(
      Object.entries(query)
    );
  });
});
