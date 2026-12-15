import { describe, it, expect } from 'vitest';
import { isEmailAddress } from '../src/validation/email';

describe('isEmailAddress', () => {
  it.each([
    'owner@firm.test',
    ' owner@firm.test ',
    'first.last+tag@mail.firm-name.co.uk',
    'info@bäckerei.de',
    "o'brien#{team}@firm.test",
    'josé@firm.test',
    'owner@cafe\u0301.fr',
    'संपर्क@उदाहरण.भारत',
  ])('accepts %s', value => {
    expect(isEmailAddress(value)).toBe(true);
  });

  it.each([
    ['empty', ''],
    ['a word', 'tbd'],
    ['a placeholder', '[TBD]'],
    ['no domain dot', 'owner@localhost'],
    ['a double dot', 'owner@firm..test'],
    ['a leading hyphen label', 'owner@-firm.test'],
    ['a trailing hyphen label', 'owner@firm-.test'],
    ['a numeric TLD', 'owner@firm.123'],
    ['two addresses', 'a@b.test, c@d.test'],
    ['two @', 'a@b@c.test'],
    ['a mailto: URL', 'mailto:owner@firm.test'],
    ['a URL', 'https://formsubmit.co/owner@firm.test'],
    ['a space in the local part', 'own er@firm.test'],
    ['a double dot in the local part', 'owner..alerts@firm.test'],
    ['a leading dot in the local part', '.owner@firm.test'],
    ['a trailing dot in the local part', 'owner.@firm.test'],
    ['an angle bracket', '<owner@firm.test'],
    ['a slash in the local part', 'a/b@firm.test'],
    ['a lone surrogate', '\uD800@firm.test'],
    ['a 65-character local part', `${'a'.repeat(65)}@firm.test`],
  ])('rejects %s', (_, value) => {
    expect(isEmailAddress(value)).toBe(false);
  });

  it('rejects a non-string', () => {
    expect(isEmailAddress(42)).toBe(false);
    expect(isEmailAddress(undefined)).toBe(false);
  });
});
