import { describe, it, expect } from 'vitest';
import { isSafeHref } from '../src/validation/url';

describe('isSafeHref', () => {
  it.each([
    'https://example.com',
    'http://example.com/a?b=1#c',
    'HTTPS://EXAMPLE.COM',
    'mailto:hi@example.com',
    'tel:+15551234567',
    '/about',
    '/a/b/../c',
    '/%5Cevil.com',
    '#section',
    '?q=1',
    './about',
    '../docs',
    './/evil.com',
    '//cdn.example.com/lib.js',
    '  /about  ',
    '\t/about',
    '  //cdn.example.com/lib.js  ',
    '\t//cdn.example.com',
  ])('accepts %s', href => {
    expect(isSafeHref(href)).toBe(true);
  });

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'java\nscript:alert(1)',
    '\x00java\x7fscript:alert(1)',
    ' \x1fjavascript:alert(1)\t ',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'about',
    '',
    '//',
    '/\\',
    '///',
    '//.',
    '//%5Cevil.com',
    '//?x',
    '//\x00evil.com',
    '//e\x00vil.com',
  ])('rejects %j', href => {
    expect(isSafeHref(href)).toBe(false);
  });

  it.each([
    '/\\evil.com',
    '/\\/evil.com',
    '///evil.com',
    '//\\evil.com',
    '\\\\evil.com/x',
  ])('rejects %s, which resolves off-site', href => {
    expect(new URL(href, 'https://acme.example/page/').host).toBe('evil.com');
    expect(isSafeHref(href)).toBe(false);
  });

  it.each([
    '/\n/evil.com',
    '/\t/evil.com',
    '/\r/evil.com',
    '//\t/evil.com',
    '//\n/evil.com',
  ])(
    'rejects %j, which only becomes //evil.com once control characters are stripped',
    href => {
      expect(new URL(href, 'https://acme.example/page/').host).toBe('evil.com');
      expect(isSafeHref(href)).toBe(false);
    }
  );

  it.each(['/..//evil.com', '../..//evil.com'])(
    'accepts %s, which stays on-origin with a //evil.com path',
    href => {
      const url = new URL(href, 'https://acme.example/page/');
      expect(url.host).toBe('acme.example');
      expect(url.pathname).toBe('//evil.com');
      expect(isSafeHref(href)).toBe(true);
    }
  );

  it('accepts a protocol-relative link with credentials, like any typed //host', () => {
    expect(isSafeHref('//user:pass@evil.com')).toBe(true);
  });

  it.each([undefined, null, 42, {}, ['/x']])(
    'returns false for the non-string %j instead of throwing',
    href => {
      expect(isSafeHref(href)).toBe(false);
    }
  );
});
