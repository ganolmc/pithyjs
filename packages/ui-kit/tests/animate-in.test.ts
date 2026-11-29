// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { animateIn } from '../src/animation/animate-in';
import {
  ANIMATION_PATTERNS,
  type AnimationPattern,
} from '@pithyjs/design-system';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function createElement(): HTMLDivElement {
  return document.createElement('div');
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('animateIn()', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  // -- Default variant -----------------------------------------------

  // @codex:example pithy.ui-kit.animate-in
  it('adds .u-animate-fade-in by default', () => {
    const el = createElement();
    animateIn(el);
    expect(el.classList.contains('u-animate-fade-in')).toBe(true);
  });

  // -- All animation patterns ----------------------------------------
  // Also serves as a sync guard: if a new pattern is added to
  // ANIMATION_PATTERNS but missing from the internal ANIMATE_CLASS map,
  // the corresponding case here will fail.

  it.each<AnimationPattern>([...ANIMATION_PATTERNS])(
    'adds .u-animate-%s for the given pattern',
    pattern => {
      const el = createElement();
      animateIn(el, pattern);
      expect(el.classList.contains(`u-animate-${pattern}`)).toBe(true);
    }
  );

  // -- Cleanup -------------------------------------------------------

  // @codex:example pithy.ui-kit.animate-in
  it('cleanup removes animation class (default)', () => {
    const el = createElement();
    const cleanup = animateIn(el);
    cleanup();
    expect(el.classList.contains('u-animate-fade-in')).toBe(false);
  });

  it('cleanup removes animation class (slide-up)', () => {
    const el = createElement();
    const cleanup = animateIn(el, 'slide-up');
    cleanup();
    expect(el.classList.contains('u-animate-slide-up')).toBe(false);
  });

  // -- Preserves existing classes ------------------------------------

  it('preserves existing classes on the element', () => {
    const el = createElement();
    el.classList.add('my-component');
    animateIn(el, 'slide-down');
    expect(el.classList.contains('my-component')).toBe(true);
    expect(el.classList.contains('u-animate-slide-down')).toBe(true);
  });

  it('cleanup does not remove unrelated classes', () => {
    const el = createElement();
    el.classList.add('my-component');
    const cleanup = animateIn(el);
    cleanup();
    expect(el.classList.contains('my-component')).toBe(true);
  });

  // -- Invalid pattern fallback --------------------------------------

  // @codex:example pithy.ui-kit.animate-in
  it('falls back to fade-in for invalid pattern', () => {
    const el = createElement();
    animateIn(el, 'bogus' as AnimationPattern);
    expect(el.classList.contains('u-animate-fade-in')).toBe(true);
  });

  it('warns in DEV for invalid pattern', () => {
    const el = createElement();
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    animateIn(el, 'bogus' as AnimationPattern);
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining('[animateIn] Invalid pattern: "bogus"')
    );
    spy.mockRestore();
  });

  // -- Null / undefined element guard --------------------------------

  // @codex:example pithy.ui-kit.animate-in
  it('returns no-op cleanup when el is null', () => {
    const cleanup = animateIn(null as unknown as HTMLElement);
    expect(cleanup).toBeTypeOf('function');
    cleanup(); // should not throw
  });

  it('returns no-op cleanup when el is undefined', () => {
    const cleanup = animateIn(undefined as unknown as HTMLElement);
    expect(cleanup).toBeTypeOf('function');
    cleanup();
  });

  it('warns in DEV when el is null', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    animateIn(null);
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining('[animateIn] Expected an Element')
    );
    spy.mockRestore();
  });

  it('returns no-op cleanup when el is not an HTMLElement', () => {
    const cleanup = animateIn({} as unknown as HTMLElement);
    expect(cleanup).toBeTypeOf('function');
    cleanup();
  });
});
