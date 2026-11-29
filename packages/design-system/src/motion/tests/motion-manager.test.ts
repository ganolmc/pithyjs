// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Mock window.matchMedia (not implemented in jsdom)
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});
import {
  MotionManager,
  initMotion,
  getMotionManager,
  destroyMotion,
} from '../motion-manager';
import {
  motionPresets,
  defaultDurations,
  defaultEasings,
  MOTION_PRESETS,
  DURATION_LEVELS,
  EASING_NAMES,
  MAGNITUDE_LEVELS,
} from '../_generated/tokens';

describe('MotionManager', () => {
  let manager: MotionManager;

  beforeEach(() => {
    // Clean up any global state
    destroyMotion();
  });

  afterEach(() => {
    if (manager) {
      manager.destroy();
    }
    destroyMotion();
  });

  describe('constructor', () => {
    // @codex:example pithy.design-system.motion
    it('initializes with default preset (smooth)', () => {
      manager = new MotionManager();
      expect(manager.getPreset()).toBe('smooth');
      expect(manager.getIntensity()).toBe(1.0);
    });

    it('accepts preset option', () => {
      manager = new MotionManager({ preset: 'snappy' });
      expect(manager.getPreset()).toBe('snappy');
      expect(manager.getIntensity()).toBe(motionPresets.snappy.intensity);
    });

    it('accepts intensity option', () => {
      manager = new MotionManager({ intensity: 0.8 });
      expect(manager.getIntensity()).toBe(0.8);
      expect(manager.getPreset()).toBe('custom');
    });

    it('accepts custom duration overrides', () => {
      manager = new MotionManager({ durations: { fast: 50 } });
      expect(manager.getDuration('fast')).toBe(50);
      expect(manager.getDuration('normal')).toBe(defaultDurations.normal);
    });

    it('accepts custom easing overrides', () => {
      const customEasing = 'cubic-bezier(0.5, 0, 0.5, 1)';
      manager = new MotionManager({ easings: { standard: customEasing } });
      expect(manager.getEasing('standard')).toBe(customEasing);
    });

    it('injects keyframes on construction', () => {
      manager = new MotionManager();
      const style = document.getElementById('pithy-motion-keyframes');
      expect(style).not.toBeNull();
    });

    it('applies CSS variables to documentElement by default', () => {
      manager = new MotionManager();
      const root = document.documentElement;
      expect(root.style.getPropertyValue('--motion-intensity')).toBe('1');
      expect(root.style.getPropertyValue('--motion-duration-fast')).toBe(
        '100ms'
      );
    });

    it('accepts custom target element', () => {
      const div = document.createElement('div');
      document.body.appendChild(div);
      manager = new MotionManager({ target: div });
      expect(div.style.getPropertyValue('--motion-intensity')).toBe('1');
      document.body.removeChild(div);
    });
  });

  describe('setPreset / getPreset', () => {
    beforeEach(() => {
      manager = new MotionManager();
    });

    it('changes preset and updates intensity', () => {
      manager.setPreset('calm');
      expect(manager.getPreset()).toBe('calm');
      expect(manager.getIntensity()).toBe(motionPresets.calm.intensity);
    });

    it('updates CSS variables when preset changes', () => {
      manager.setPreset('snappy');
      const root = document.documentElement;
      // snappy intensity is 0.7, so fast (100ms) becomes 70ms
      expect(root.style.getPropertyValue('--motion-duration-fast')).toBe(
        '70ms'
      );
    });

    it('works for all presets', () => {
      for (const preset of MOTION_PRESETS) {
        manager.setPreset(preset);
        expect(manager.getPreset()).toBe(preset);
        expect(manager.getIntensity()).toBe(motionPresets[preset].intensity);
      }
    });
  });

  describe('setIntensity / getIntensity', () => {
    beforeEach(() => {
      manager = new MotionManager();
    });

    it('sets intensity and marks preset as custom', () => {
      manager.setIntensity(0.5);
      expect(manager.getIntensity()).toBe(0.5);
      expect(manager.getPreset()).toBe('custom');
    });

    it('clamps intensity to minimum 0', () => {
      manager.setIntensity(-1);
      expect(manager.getIntensity()).toBe(0);
    });

    it('allows intensity > 1', () => {
      manager.setIntensity(1.5);
      expect(manager.getIntensity()).toBe(1.5);
    });

    it('updates CSS variables', () => {
      manager.setIntensity(0.5);
      const root = document.documentElement;
      // fast (100ms) * 0.5 = 50ms
      expect(root.style.getPropertyValue('--motion-duration-fast')).toBe(
        '50ms'
      );
    });
  });

  describe('duration methods', () => {
    beforeEach(() => {
      manager = new MotionManager();
    });

    it('getDuration returns base duration', () => {
      expect(manager.getDuration('fast')).toBe(100);
      expect(manager.getDuration('normal')).toBe(150);
    });

    it('setDuration updates base and marks custom', () => {
      manager.setDuration('fast', 80);
      expect(manager.getDuration('fast')).toBe(80);
      expect(manager.getPreset()).toBe('custom');
    });

    it('getEffectiveDuration returns base × intensity', () => {
      manager.setIntensity(0.7);
      expect(manager.getEffectiveDuration('fast')).toBe(70);
      expect(manager.getEffectiveDuration('normal')).toBe(105);
    });

    it('getEffectiveDuration returns 0 for instant regardless of intensity', () => {
      manager.setIntensity(2.0);
      expect(manager.getEffectiveDuration('instant')).toBe(0);
    });
  });

  describe('easing methods', () => {
    beforeEach(() => {
      manager = new MotionManager();
    });

    it('getEasing returns easing value', () => {
      expect(manager.getEasing('standard')).toBe(defaultEasings.standard);
    });

    it('setEasing updates value and marks custom', () => {
      const custom = 'cubic-bezier(0.1, 0.2, 0.3, 0.4)';
      manager.setEasing('standard', custom);
      expect(manager.getEasing('standard')).toBe(custom);
      expect(manager.getPreset()).toBe('custom');
    });
  });

  describe('distance methods', () => {
    beforeEach(() => {
      manager = new MotionManager();
    });

    it('getDistance returns distance value', () => {
      expect(manager.getDistance('subtle')).toBe(4);
      expect(manager.getDistance('medium')).toBe(12);
    });

    it('setDistance updates value', () => {
      manager.setDistance('medium', 16);
      expect(manager.getDistance('medium')).toBe(16);
    });
  });

  describe('scale methods', () => {
    beforeEach(() => {
      manager = new MotionManager();
    });

    it('getScale returns scale value', () => {
      expect(manager.getScale('subtle')).toBe(0.97);
    });

    it('setScale clamps to 0-1 range', () => {
      manager.setScale('subtle', 1.5);
      expect(manager.getScale('subtle')).toBe(1);
      manager.setScale('subtle', -0.5);
      expect(manager.getScale('subtle')).toBe(0);
    });
  });

  describe('onIntensityChange', () => {
    beforeEach(() => {
      manager = new MotionManager();
    });

    it('calls listener when intensity changes', () => {
      const listener = vi.fn();
      manager.onIntensityChange(listener);
      manager.setIntensity(0.5);
      expect(listener).toHaveBeenCalledWith(0.5);
    });

    it('calls listener when preset changes', () => {
      const listener = vi.fn();
      manager.onIntensityChange(listener);
      manager.setPreset('snappy');
      expect(listener).toHaveBeenCalledWith(motionPresets.snappy.intensity);
    });

    it('returns unsubscribe function', () => {
      const listener = vi.fn();
      const unsubscribe = manager.onIntensityChange(listener);
      unsubscribe();
      manager.setIntensity(0.5);
      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe('getVariables', () => {
    it('returns all CSS variables', () => {
      manager = new MotionManager();
      const vars = manager.getVariables();

      expect(vars['--motion-intensity']).toBeDefined();
      for (const level of DURATION_LEVELS) {
        expect(vars[`--motion-duration-${level}`]).toBeDefined();
      }
      for (const name of EASING_NAMES) {
        expect(vars[`--motion-easing-${name}`]).toBeDefined();
      }
      for (const level of MAGNITUDE_LEVELS) {
        expect(vars[`--motion-distance-${level}`]).toBeDefined();
        expect(vars[`--motion-scale-${level}`]).toBeDefined();
      }
    });
  });

  describe('applyToElement', () => {
    it('applies variables to a specific element', () => {
      manager = new MotionManager();
      const div = document.createElement('div');
      manager.applyToElement(div);
      expect(div.style.getPropertyValue('--motion-intensity')).toBe('1');
      expect(div.style.getPropertyValue('--motion-duration-fast')).toBe(
        '100ms'
      );
    });
  });

  describe('reset', () => {
    it('resets to default preset', () => {
      manager = new MotionManager({ preset: 'snappy' });
      manager.setIntensity(0.3);
      manager.setDuration('fast', 50);

      manager.reset();

      expect(manager.getPreset()).toBe('smooth');
      expect(manager.getIntensity()).toBe(1.0);
      expect(manager.getDuration('fast')).toBe(100);
    });
  });

  describe('export / import', () => {
    it('export returns current config', () => {
      manager = new MotionManager({ preset: 'snappy' });
      const config = manager.export();

      expect(config.preset).toBe('snappy');
      expect(config.intensity).toBe(motionPresets.snappy.intensity);
      expect(config.durations).toEqual(defaultDurations);
    });

    it('import restores config', () => {
      manager = new MotionManager();
      manager.import({
        preset: 'calm',
        durations: { fast: 80 },
      });

      expect(manager.getPreset()).toBe('calm');
      expect(manager.getIntensity()).toBe(motionPresets.calm.intensity);
      expect(manager.getDuration('fast')).toBe(80);
    });
  });

  describe('destroy', () => {
    it('removes CSS variables from target', () => {
      manager = new MotionManager();
      const root = document.documentElement;
      expect(root.style.getPropertyValue('--motion-intensity')).toBe('1');

      manager.destroy();
      expect(root.style.getPropertyValue('--motion-intensity')).toBe('');
    });

    it('removes keyframes', () => {
      manager = new MotionManager();
      expect(document.getElementById('pithy-motion-keyframes')).not.toBeNull();

      manager.destroy();
      expect(document.getElementById('pithy-motion-keyframes')).toBeNull();
    });

    it('clears listeners', () => {
      manager = new MotionManager();
      const listener = vi.fn();
      manager.onIntensityChange(listener);

      manager.destroy();
      // Can't trigger listener after destroy, but we can verify no errors
      expect(() => manager.setIntensity(0.5)).not.toThrow();
      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe('reduced motion accessibility', () => {
    let changeListeners: Array<() => void>;
    let mockMatches: boolean;

    beforeEach(() => {
      changeListeners = [];
      mockMatches = false;

      // Reset matchMedia mock with controllable matches value
      (window.matchMedia as ReturnType<typeof vi.fn>).mockImplementation(
        (query: string) => ({
          matches: mockMatches,
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn((event: string, listener: () => void) => {
            if (event === 'change') {
              changeListeners.push(listener);
            }
          }),
          removeEventListener: vi.fn((event: string, listener: () => void) => {
            if (event === 'change') {
              const index = changeListeners.indexOf(listener);
              if (index > -1) {
                changeListeners.splice(index, 1);
              }
            }
          }),
          dispatchEvent: vi.fn(),
        })
      );
    });

    afterEach(() => {
      // Reset to default mock behavior
      (window.matchMedia as ReturnType<typeof vi.fn>).mockImplementation(
        (query: string) => ({
          matches: false,
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        })
      );
    });

    describe('isRespectingReducedMotion', () => {
      it('returns true by default (respecting reduced motion is enabled)', () => {
        manager = new MotionManager();
        expect(manager.isRespectingReducedMotion()).toBe(true);
      });

      it('returns false when initialized with respectReducedMotion: false', () => {
        manager = new MotionManager({ respectReducedMotion: false });
        expect(manager.isRespectingReducedMotion()).toBe(false);
      });

      it('reflects state after calling respectReducedMotion()', () => {
        manager = new MotionManager();
        expect(manager.isRespectingReducedMotion()).toBe(true);

        manager.respectReducedMotion(false);
        expect(manager.isRespectingReducedMotion()).toBe(false);

        manager.respectReducedMotion(true);
        expect(manager.isRespectingReducedMotion()).toBe(true);
      });
    });

    describe('prefersReducedMotion', () => {
      it('returns false when user has no reduced motion preference', () => {
        mockMatches = false;
        manager = new MotionManager();
        expect(manager.prefersReducedMotion()).toBe(false);
      });

      it('returns true when user prefers reduced motion', () => {
        mockMatches = true;
        manager = new MotionManager();
        expect(manager.prefersReducedMotion()).toBe(true);
      });

      it('returns false when respectReducedMotion is disabled (no media query)', () => {
        mockMatches = true;
        manager = new MotionManager({ respectReducedMotion: false });
        // Query is not set up, so prefersReducedMotion returns false
        expect(manager.prefersReducedMotion()).toBe(false);
      });
    });

    describe('respectReducedMotion', () => {
      it('enables reduced motion detection when called with true', () => {
        manager = new MotionManager({ respectReducedMotion: false });
        expect(manager.isRespectingReducedMotion()).toBe(false);
        expect(manager.prefersReducedMotion()).toBe(false);

        // Now enable it
        manager.respectReducedMotion(true);
        expect(manager.isRespectingReducedMotion()).toBe(true);
      });

      it('disables reduced motion detection when called with false', () => {
        manager = new MotionManager();
        expect(manager.isRespectingReducedMotion()).toBe(true);

        manager.respectReducedMotion(false);
        expect(manager.isRespectingReducedMotion()).toBe(false);
        // Media query listener should be removed, so prefersReducedMotion returns false
        expect(manager.prefersReducedMotion()).toBe(false);
      });

      it('sets intensity to 0 when enabled and user prefers reduced motion', () => {
        mockMatches = true;
        manager = new MotionManager({ respectReducedMotion: false });
        manager.setIntensity(1.0);
        expect(manager.getIntensity()).toBe(1.0);

        // Enable reduced motion detection - should set intensity to 0
        manager.respectReducedMotion(true);
        expect(manager.getIntensity()).toBe(0);
      });

      it('does not change intensity when enabled but user does not prefer reduced motion', () => {
        mockMatches = false;
        manager = new MotionManager({ respectReducedMotion: false });
        manager.setIntensity(0.8);
        expect(manager.getIntensity()).toBe(0.8);

        manager.respectReducedMotion(true);
        // Intensity should remain unchanged
        expect(manager.getIntensity()).toBe(0.8);
      });

      it('is idempotent - calling with same value has no effect', () => {
        manager = new MotionManager();
        const initialState = manager.isRespectingReducedMotion();

        manager.respectReducedMotion(true);
        expect(manager.isRespectingReducedMotion()).toBe(initialState);

        manager.respectReducedMotion(false);
        manager.respectReducedMotion(false);
        expect(manager.isRespectingReducedMotion()).toBe(false);
      });
    });

    describe('media query change handling', () => {
      let mediaQueryObject: { matches: boolean };

      beforeEach(() => {
        changeListeners = [];
        mediaQueryObject = { matches: false };

        // Create a mock that returns a shared object with mutable matches
        (window.matchMedia as ReturnType<typeof vi.fn>).mockImplementation(
          (query: string) => ({
            get matches() {
              return mediaQueryObject.matches;
            },
            media: query,
            onchange: null,
            addListener: vi.fn(),
            removeListener: vi.fn(),
            addEventListener: vi.fn((event: string, listener: () => void) => {
              if (event === 'change') {
                changeListeners.push(listener);
              }
            }),
            removeEventListener: vi.fn(
              (event: string, listener: () => void) => {
                if (event === 'change') {
                  const index = changeListeners.indexOf(listener);
                  if (index > -1) {
                    changeListeners.splice(index, 1);
                  }
                }
              }
            ),
            dispatchEvent: vi.fn(),
          })
        );
      });

      it('sets intensity to 0 when user enables reduced motion', () => {
        mediaQueryObject.matches = false;
        manager = new MotionManager();
        expect(manager.getIntensity()).toBe(1.0);

        // Simulate user enabling reduced motion
        mediaQueryObject.matches = true;
        // Trigger change event
        changeListeners.forEach(listener => listener());

        expect(manager.getIntensity()).toBe(0);
      });

      it('restores intensity when user disables reduced motion', () => {
        mediaQueryObject.matches = true;
        manager = new MotionManager({ preset: 'snappy' });
        expect(manager.getIntensity()).toBe(0); // Reduced motion detected

        // Simulate user disabling reduced motion
        mediaQueryObject.matches = false;
        changeListeners.forEach(listener => listener());

        // Should restore to preset default intensity (snappy = 0.7)
        expect(manager.getIntensity()).toBe(motionPresets.snappy.intensity);
      });

      it('fires intensity listeners when reduced motion changes', () => {
        mediaQueryObject.matches = false;
        manager = new MotionManager();
        const listener = vi.fn();
        manager.onIntensityChange(listener);

        // Simulate user enabling reduced motion
        mediaQueryObject.matches = true;
        changeListeners.forEach(l => l());

        expect(listener).toHaveBeenCalledWith(0);
      });
    });
  });
});

describe('Global instance functions', () => {
  afterEach(() => {
    destroyMotion();
  });

  describe('initMotion', () => {
    it('creates global manager', () => {
      const manager = initMotion();
      expect(manager).toBeInstanceOf(MotionManager);
      expect(getMotionManager()).toBe(manager);
    });

    it('accepts options', () => {
      const manager = initMotion({ preset: 'snappy' });
      expect(manager.getPreset()).toBe('snappy');
    });

    it('destroys previous manager on re-init', () => {
      const first = initMotion();
      const destroySpy = vi.spyOn(first, 'destroy');

      initMotion({ preset: 'calm' });
      expect(destroySpy).toHaveBeenCalled();
    });
  });

  describe('getMotionManager', () => {
    it('returns null before init', () => {
      expect(getMotionManager()).toBeNull();
    });

    it('returns manager after init', () => {
      initMotion();
      expect(getMotionManager()).not.toBeNull();
    });
  });

  describe('destroyMotion', () => {
    it('destroys and nullifies global manager', () => {
      initMotion();
      expect(getMotionManager()).not.toBeNull();

      destroyMotion();
      expect(getMotionManager()).toBeNull();
    });

    it('is safe to call when not initialized', () => {
      expect(() => destroyMotion()).not.toThrow();
    });
  });
});
