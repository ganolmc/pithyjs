import { describe, expect, it } from 'vitest';

import { parseJSDocComment } from './jsdoc-parser';

const at = { file: 'x.ts', line: 1 };

describe('parseJSDocComment', () => {
  it('keeps the whole @returns text; it has no name to take', () => {
    const doc = parseJSDocComment(
      '* @returns HTMLElement or null if extraction failed',
      at
    );
    expect(doc.returns?.description).toBe(
      'HTMLElement or null if extraction failed'
    );
  });

  it('keeps a hyphen inside the first word of @returns', () => {
    const doc = parseJSDocComment('* @returns HTML-safe string', at);
    expect(doc.returns?.description).toBe('HTML-safe string');
  });

  it('drops the separator dash after an unnamed tag', () => {
    const doc = parseJSDocComment('* @returns - The value', at);
    expect(doc.returns?.description).toBe('The value');
  });

  it('keeps @returns text after a type', () => {
    const doc = parseJSDocComment('* @returns {string} The escaped text', at);
    expect(doc.returns).toEqual({
      type: 'string',
      description: 'The escaped text',
    });
  });

  it('keeps the whole text of the other unnamed tags', () => {
    const doc = parseJSDocComment(
      [
        '* @throws Error when the path is empty',
        '* @see Router docs',
        '* @deprecated Use navigate instead',
        '* @since 0.1.0',
      ].join('\n'),
      at
    );
    expect(doc.throws).toEqual(['Error when the path is empty']);
    expect(doc.see).toEqual(['Router docs']);
    expect(doc.deprecated).toBe('Use navigate instead');
    expect(doc.since).toBe('0.1.0');
  });

  it('still splits @param into name and description', () => {
    const doc = parseJSDocComment(
      '* @param {string} path - The route path\n* @param [opts] Options',
      at
    );
    expect(doc.params).toEqual([
      expect.objectContaining({
        name: 'path',
        type: 'string',
        description: 'The route path',
      }),
      expect.objectContaining({
        name: 'opts',
        optional: true,
        description: 'Options',
      }),
    ]);
  });
});
