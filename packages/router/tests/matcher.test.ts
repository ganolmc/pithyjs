import { describe, it, expect } from 'vitest';
import { findBestMatch, matchRoute } from '../src/router/core/matcher';

describe('matcher — catch-all vs index precedence', () => {
  const patterns = ['/', '/preview', '/[...slug]'];

  it('index route wins over a top-level catch-all at "/"', () => {
    expect(findBestMatch('/', patterns)?.pattern).toBe('/');
  });

  it('static route wins over the catch-all', () => {
    expect(findBestMatch('/preview', patterns)?.pattern).toBe('/preview');
  });

  it('catch-all handles unknown single- and multi-segment paths', () => {
    expect(findBestMatch('/nope', patterns)?.pattern).toBe('/[...slug]');
    expect(findBestMatch('/deep/unknown/path', patterns)?.pattern).toBe(
      '/[...slug]'
    );
    expect(findBestMatch('/a/b', patterns)?.params.slug).toEqual(['a', 'b']);
  });

  it('decodes params, and keeps a malformed escape as written', () => {
    const slug = (path: string) => findBestMatch(path, patterns)?.params.slug;
    expect(slug('/docs/broken%20path')).toEqual(['docs', 'broken path']);
    expect(slug('/100%')).toEqual(['100%']);
    expect(slug('/docs/%E0/a%20b')).toEqual(['docs', '%E0', 'a b']);
    expect(matchRoute('/u/100%', '/u/[id]')?.params.id).toBe('100%');
    expect(matchRoute('/u/a%20b', '/u/[id]')?.params.id).toBe('a b');
  });

  it('a bare catch-all does not match the root', () => {
    expect(matchRoute('/', '/[...slug]')).toBeNull();
  });

  it('a nested catch-all does not match its parent path', () => {
    expect(matchRoute('/admin', '/admin/[...slug]')).toBeNull();
    expect(matchRoute('/admin/users', '/admin/[...slug]')?.params.slug).toEqual(
      ['users']
    );
  });
});
