/**
 * Entry Path Tests
 *
 * Naming rules for static export sinks: `pithy-ssg` writing a file and the
 * studio writing a zip entry.
 */

import { describe, it, expect } from 'vitest';
import { escapeEntrySegment, entryCollisionKey } from '../entry-path';

describe('escapeEntrySegment()', () => {
  it('leaves an ordinary segment untouched', () => {
    expect(escapeEntrySegment('blog-post-1')).toBe('blog-post-1');
  });

  it('keeps non-ASCII text raw so the decoded URL finds the entry', () => {
    expect(escapeEntrySegment('日本語')).toBe('日本語');
  });

  it('escapes punctuation a Windows path or a URL parser cannot take', () => {
    expect(escapeEntrySegment('a:b')).toBe('a~3ab');
    expect(escapeEntrySegment('a?b')).toBe('a~3fb');
    expect(escapeEntrySegment('a#b')).toBe('a~23b');
    expect(escapeEntrySegment('a%b')).toBe('a~25b');
  });

  it('escapes the escape marker so the mapping stays one-to-one', () => {
    expect(escapeEntrySegment('~3a')).toBe('~7e3a');
  });

  it('escapes control characters and space by code point', () => {
    expect(escapeEntrySegment('a b')).toBe('a~20b');
    expect(escapeEntrySegment('a\u007fb')).toBe('a~7fb');
  });

  it('escapes a trailing dot run whole, so a segment cannot become "." or ".."', () => {
    expect(escapeEntrySegment('.')).toBe('~2e');
    expect(escapeEntrySegment('..')).toBe('~2e~2e');
    expect(escapeEntrySegment('日本語.')).toBe('日本語~2e');
  });

  it('leaves dots inside a segment alone', () => {
    expect(escapeEntrySegment('v1.0.0')).toBe('v1.0.0');
  });
});

describe('entryCollisionKey()', () => {
  it('folds case', () => {
    expect(entryCollisionKey('About/index.html')).toBe(
      entryCollisionKey('about/index.html')
    );
  });

  it('folds case outside ASCII', () => {
    expect(entryCollisionKey('ÉÉÉ/index.html')).toBe(
      entryCollisionKey('ééé/index.html')
    );
  });

  it('folds Unicode normalization forms', () => {
    expect(entryCollisionKey('\u1112\u1161\u11ab/index.html')).toBe(
      entryCollisionKey('\ud55c/index.html')
    );
  });

  it('folds a trailing dot, which Win32 drops from a path component', () => {
    expect(entryCollisionKey('foo./index.html')).toBe(
      entryCollisionKey('foo/index.html')
    );
  });

  it('folds a trailing space, which Win32 drops too', () => {
    expect(entryCollisionKey('foo /index.html')).toBe(
      entryCollisionKey('foo/index.html')
    );
  });

  it('drops a component the trim empties, which Win32 removes from the path', () => {
    expect(entryCollisionKey('.../index.html')).toBe(
      entryCollisionKey('index.html')
    );
  });

  it('reads a backslash as a separator, the way Win32 resolves one', () => {
    expect(entryCollisionKey('foo\\bar/index.html')).toBe(
      entryCollisionKey('foo/bar/index.html')
    );
  });

  it('case-folds beyond lowercasing, so Greek final sigma folds', () => {
    expect(entryCollisionKey('\u03c2/index.html')).toBe(
      entryCollisionKey('\u03c3/index.html')
    );
  });

  it('leaves a dot inside a segment alone', () => {
    expect(entryCollisionKey('v1.0/index.html')).not.toBe(
      entryCollisionKey('v10/index.html')
    );
  });

  it('keeps genuinely different entries apart', () => {
    expect(entryCollisionKey('about/index.html')).not.toBe(
      entryCollisionKey('contact/index.html')
    );
  });
});
