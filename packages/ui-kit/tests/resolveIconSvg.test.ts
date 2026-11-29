import { describe, it, expect, beforeEach } from 'vitest';
import { resolveIconSvg } from '../src/atoms/content/icon/resolveIconSvg';
import { registerIconSprite, clearIconRegistry } from '../src/icons/registry';

beforeEach(() => {
  clearIconRegistry();
});

describe('resolveIconSvg', () => {
  it('returns null when name is undefined', () => {
    expect(resolveIconSvg(undefined)).toBeNull();
  });

  it('returns null when name is empty string', () => {
    expect(resolveIconSvg('')).toBeNull();
  });

  // Deliberately a name with no sprite AND no built-in: "search" used to serve
  // here, but it is now part of the built-in catalog (<SearchInput> owns the
  // magnifier), so it resolves rather than falling through to the placeholder.
  it('returns missing placeholder when no sprite registered', () => {
    const result = resolveIconSvg('not-a-real-icon');
    expect(result).not.toBeNull();
    expect(result!.missing).toBe(true);
    expect(result!.svg.tagName).toBe('svg');
    expect(result!.svg.getAttribute('aria-hidden')).toBe('true');
    // Placeholder has a dashed circle and "?" text
    expect(result!.svg.querySelector('circle')).not.toBeNull();
    expect(result!.svg.querySelector('text')?.textContent).toBe('?');
  });

  it('returns missing placeholder when name not in registry', () => {
    registerIconSprite('/sprite.svg', ['home']);
    const result = resolveIconSvg('nonexistent');
    expect(result).not.toBeNull();
    expect(result!.missing).toBe(true);
  });

  it('returns svg with use href when name found in registry', () => {
    registerIconSprite('/sprite.svg', ['search'], {
      search: { viewBox: '0 0 24 24', tags: [] },
    });

    const result = resolveIconSvg('search');
    expect(result).not.toBeNull();
    expect(result!.missing).toBe(false);
    expect(result!.svg.getAttribute('aria-hidden')).toBe('true');

    const useEl = result!.svg.querySelector('use');
    expect(useEl).not.toBeNull();
    expect(useEl!.getAttribute('href')).toBe('/sprite.svg#search');
  });

  it('sets viewBox from metadata when available', () => {
    registerIconSprite('/sprite.svg', ['star'], {
      star: { viewBox: '0 0 20 20', tags: [] },
    });

    const result = resolveIconSvg('star');
    expect(result!.svg.getAttribute('viewBox')).toBe('0 0 20 20');
  });

  it('does not set viewBox when metadata has no viewBox', () => {
    registerIconSprite('/sprite.svg', ['star']);

    const result = resolveIconSvg('star');
    expect(result!.svg.getAttribute('viewBox')).toBeNull();
  });
});
