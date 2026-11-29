import { describe, it, expect, beforeEach } from 'vitest';
import {
  registerIconSprite,
  lookupIcon,
  getRegisteredIcons,
  getIconMeta,
  hasIconSprite,
  getSpriteUrl,
  clearIconRegistry,
  type IconMeta,
} from '../src/icons/registry';

beforeEach(() => {
  clearIconRegistry();
});

/* ------------------------------------------------------------------ */
/*  Registration                                                       */
/* ------------------------------------------------------------------ */

describe('registerIconSprite', () => {
  it('registers a sprite URL and icon names', () => {
    registerIconSprite('/assets/sprite.svg', ['search', 'home', 'user']);

    expect(hasIconSprite()).toBe(true);
    expect(getSpriteUrl()).toBe('/assets/sprite.svg');
    expect(getRegisteredIcons()).toEqual(['home', 'search', 'user']);
  });

  it('replaces previous registration', () => {
    registerIconSprite('/old.svg', ['a', 'b']);
    registerIconSprite('/new.svg', ['x', 'y', 'z']);

    expect(getSpriteUrl()).toBe('/new.svg');
    expect(getRegisteredIcons()).toEqual(['x', 'y', 'z']); // already sorted
  });

  it('accepts optional metadata', () => {
    const meta: Record<string, IconMeta> = {
      search: { viewBox: '0 0 24 24', tags: ['find', 'magnify'] },
      home: { viewBox: '0 0 20 20' },
    };

    registerIconSprite('/sprite.svg', ['search', 'home'], meta);

    expect(getIconMeta('search')).toEqual({
      viewBox: '0 0 24 24',
      tags: ['find', 'magnify'],
    });
    expect(getIconMeta('home')).toEqual({ viewBox: '0 0 20 20' });
  });

  it('clears metadata on re-registration', () => {
    registerIconSprite('/a.svg', ['x'], { x: { viewBox: '0 0 24 24' } });
    registerIconSprite('/b.svg', ['x']);

    expect(getIconMeta('x')).toBeUndefined();
  });
});

/* ------------------------------------------------------------------ */
/*  Lookup                                                             */
/* ------------------------------------------------------------------ */

describe('lookupIcon', () => {
  it('returns href for a registered icon', () => {
    registerIconSprite('/sprite.svg', ['search']);

    const result = lookupIcon('search');
    expect(result).toEqual({ href: '/sprite.svg#search', viewBox: undefined });
  });

  it('includes viewBox from metadata', () => {
    registerIconSprite('/sprite.svg', ['search'], {
      search: { viewBox: '0 0 24 24' },
    });

    const result = lookupIcon('search');
    expect(result).toEqual({
      href: '/sprite.svg#search',
      viewBox: '0 0 24 24',
    });
  });

  it('returns null for unregistered name', () => {
    registerIconSprite('/sprite.svg', ['search']);

    expect(lookupIcon('missing')).toBeNull();
  });

  it('returns null when no sprite is registered', () => {
    expect(lookupIcon('search')).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/*  Enumeration                                                        */
/* ------------------------------------------------------------------ */

describe('getRegisteredIcons', () => {
  it('returns empty array when no sprite registered', () => {
    expect(getRegisteredIcons()).toEqual([]);
  });

  it('returns all registered names', () => {
    registerIconSprite('/sprite.svg', ['a', 'b', 'c']);
    expect(getRegisteredIcons()).toEqual(['a', 'b', 'c']);
  });

  it('returns a new array each time (not a reference)', () => {
    registerIconSprite('/sprite.svg', ['a']);
    const first = getRegisteredIcons();
    const second = getRegisteredIcons();
    expect(first).not.toBe(second);
    expect(first).toEqual(second);
  });
});

/* ------------------------------------------------------------------ */
/*  Clear                                                              */
/* ------------------------------------------------------------------ */

describe('clearIconRegistry', () => {
  it('resets all state', () => {
    registerIconSprite('/sprite.svg', ['search'], {
      search: { viewBox: '0 0 24 24' },
    });

    clearIconRegistry();

    expect(hasIconSprite()).toBe(false);
    expect(getSpriteUrl()).toBeNull();
    expect(getRegisteredIcons()).toEqual([]);
    expect(lookupIcon('search')).toBeNull();
    expect(getIconMeta('search')).toBeUndefined();
  });
});

/* ------------------------------------------------------------------ */
/*  Edge cases                                                         */
/* ------------------------------------------------------------------ */

describe('edge cases', () => {
  it('handles empty names array', () => {
    registerIconSprite('/sprite.svg', []);

    expect(hasIconSprite()).toBe(true);
    expect(getRegisteredIcons()).toEqual([]);
    expect(lookupIcon('anything')).toBeNull();
  });

  it('handles duplicate names', () => {
    registerIconSprite('/sprite.svg', ['a', 'a', 'b']);

    // Set deduplicates
    expect(getRegisteredIcons()).toEqual(['a', 'b']);
  });
});
