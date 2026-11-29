// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  KEYFRAMES,
  KEYFRAME_NAMES,
  injectKeyframes,
  removeKeyframes,
} from '../keyframes';
import { ANIMATION_PATTERNS } from '../_generated/tokens';

describe('KEYFRAME_NAMES', () => {
  it('has an entry for every animation pattern', () => {
    for (const pattern of ANIMATION_PATTERNS) {
      expect(KEYFRAME_NAMES[pattern]).toBeDefined();
      expect(KEYFRAME_NAMES[pattern]).toMatch(/^pithy-/);
    }
  });
});

describe('KEYFRAMES', () => {
  it('has an entry for every animation pattern', () => {
    for (const pattern of ANIMATION_PATTERNS) {
      expect(KEYFRAMES[pattern]).toBeDefined();
    }
  });

  it('each keyframe starts with @keyframes and matches its name', () => {
    for (const pattern of ANIMATION_PATTERNS) {
      const kf = KEYFRAMES[pattern];
      expect(kf).toMatch(/^@keyframes /);
      expect(kf).toContain(KEYFRAME_NAMES[pattern]);
    }
  });

  it('each keyframe has from and to blocks (except continuous animations)', () => {
    const continuous = new Set(['spin']);
    for (const pattern of ANIMATION_PATTERNS) {
      expect(KEYFRAMES[pattern]).toContain('to');
      if (!continuous.has(pattern)) {
        expect(KEYFRAMES[pattern]).toContain('from');
      }
    }
  });

  describe('fade-in', () => {
    it('animates opacity from 0 to 1', () => {
      expect(KEYFRAMES['fade-in']).toContain('opacity: 0');
      expect(KEYFRAMES['fade-in']).toContain('opacity: 1');
    });

    it('does not use transform', () => {
      expect(KEYFRAMES['fade-in']).not.toContain('transform');
    });
  });

  describe('fade-out', () => {
    it('animates opacity from 1 to 0', () => {
      expect(KEYFRAMES['fade-out']).toContain('opacity: 1');
      expect(KEYFRAMES['fade-out']).toContain('opacity: 0');
    });
  });

  describe('fade-scale-in', () => {
    it('references distance and scale tokens', () => {
      expect(KEYFRAMES['fade-scale-in']).toContain(
        'var(--motion-distance-subtle)'
      );
      expect(KEYFRAMES['fade-scale-in']).toContain(
        'var(--motion-scale-subtle)'
      );
    });

    it('uses translateY and scale', () => {
      expect(KEYFRAMES['fade-scale-in']).toContain('translateY');
      expect(KEYFRAMES['fade-scale-in']).toContain('scale(');
    });
  });

  describe('slide-up', () => {
    it('references distance-medium token', () => {
      expect(KEYFRAMES['slide-up']).toContain('var(--motion-distance-medium)');
    });

    it('uses translateY', () => {
      expect(KEYFRAMES['slide-up']).toContain('translateY');
    });
  });

  describe('slide-down', () => {
    it('uses negative translateY', () => {
      expect(KEYFRAMES['slide-down']).toContain(
        'calc(-1 * var(--motion-distance-medium))'
      );
    });
  });

  describe('slide-left', () => {
    it('uses translateX with distance-medium', () => {
      expect(KEYFRAMES['slide-left']).toContain(
        'translateX(var(--motion-distance-medium))'
      );
    });
  });

  describe('slide-right', () => {
    it('uses negative translateX', () => {
      expect(KEYFRAMES['slide-right']).toContain(
        'calc(-1 * var(--motion-distance-medium))'
      );
    });
  });

  describe('spin', () => {
    it('rotates to 360deg', () => {
      expect(KEYFRAMES['spin']).toContain('rotate(360deg)');
    });

    it('only has a to block (continuous animation)', () => {
      expect(KEYFRAMES['spin']).not.toContain('from');
      expect(KEYFRAMES['spin']).toContain('to');
    });
  });
});

describe('injectKeyframes / removeKeyframes', () => {
  beforeEach(() => {
    // Clean up any leftover style elements
    const existing = document.getElementById('pithy-motion-keyframes');
    if (existing) existing.remove();
  });

  afterEach(() => {
    removeKeyframes();
  });

  // @codex:example pithy.design-system.motion
  it('injects a <style> element into <head>', () => {
    const style = injectKeyframes();
    expect(style).not.toBeNull();
    expect(style!.id).toBe('pithy-motion-keyframes');
    expect(document.head.contains(style!)).toBe(true);
  });

  it('contains all keyframe definitions', () => {
    const style = injectKeyframes();
    for (const pattern of ANIMATION_PATTERNS) {
      expect(style!.textContent).toContain(KEYFRAME_NAMES[pattern]);
    }
  });

  it('is idempotent — second call returns existing element', () => {
    const first = injectKeyframes();
    const second = injectKeyframes();
    expect(first).toBe(second);
    expect(document.querySelectorAll('#pithy-motion-keyframes').length).toBe(1);
  });

  it('removeKeyframes removes the style element', () => {
    injectKeyframes();
    expect(document.getElementById('pithy-motion-keyframes')).not.toBeNull();
    removeKeyframes();
    expect(document.getElementById('pithy-motion-keyframes')).toBeNull();
  });

  it('removeKeyframes is safe to call when nothing is injected', () => {
    expect(() => removeKeyframes()).not.toThrow();
  });
});
