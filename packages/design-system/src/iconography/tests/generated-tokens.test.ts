import { describe, expect, it } from 'vitest';
import {
  type IconButtonLevel,
  type IconButtonSizes,
  type IconSizeLevel,
  type IconSizes,
  type IconStrokeLevel,
  type IconStrokes,
  type IconWeights,
  type IconographyPreset,
  BUTTON_LEVELS,
  CSS_PREFIX,
  PRESET_NAMES,
  SIZE_LEVELS,
  STROKE_LEVELS,
  defaultButtonSizes,
  defaultPreset,
  defaultSizes,
  defaultStrokes,
  defaultWeights,
  iconographyPresets,
} from '../_generated/tokens';

describe('generated tokens', () => {
  describe('level arrays', () => {
    // @codex:example pithy.design-system.iconography
    it('SIZE_LEVELS contains all expected levels', () => {
      expect(SIZE_LEVELS).toContain('xs');
      expect(SIZE_LEVELS).toContain('sm');
      expect(SIZE_LEVELS).toContain('md');
      expect(SIZE_LEVELS).toContain('lg');
      expect(SIZE_LEVELS).toContain('xl');
      expect(SIZE_LEVELS).toContain('xxl');
      expect(SIZE_LEVELS).toHaveLength(6);
    });

    it('BUTTON_LEVELS contains all expected levels', () => {
      expect(BUTTON_LEVELS).toContain('sm');
      expect(BUTTON_LEVELS).toContain('md');
      expect(BUTTON_LEVELS).toContain('lg');
      expect(BUTTON_LEVELS).toHaveLength(3);
    });

    it('STROKE_LEVELS contains all expected levels', () => {
      expect(STROKE_LEVELS).toContain('thin');
      expect(STROKE_LEVELS).toContain('regular');
      expect(STROKE_LEVELS).toContain('medium');
      expect(STROKE_LEVELS).toContain('bold');
      expect(STROKE_LEVELS).toHaveLength(4);
    });

    it('PRESET_NAMES contains all expected presets', () => {
      expect(PRESET_NAMES).toContain('compact');
      expect(PRESET_NAMES).toContain('comfortable');
      expect(PRESET_NAMES).toContain('spacious');
      expect(PRESET_NAMES).toHaveLength(3);
    });
  });

  describe('default sizes', () => {
    it('has all size levels', () => {
      for (const level of SIZE_LEVELS) {
        expect(defaultSizes[level]).toBeDefined();
        expect(typeof defaultSizes[level]).toBe('number');
      }
    });

    it('has expected default values', () => {
      expect(defaultSizes.xs).toBe(12);
      expect(defaultSizes.sm).toBe(16);
      expect(defaultSizes.md).toBe(20);
      expect(defaultSizes.lg).toBe(24);
      expect(defaultSizes.xl).toBe(32);
      expect(defaultSizes.xxl).toBe(48);
    });

    it('values are positive integers', () => {
      for (const level of SIZE_LEVELS) {
        expect(defaultSizes[level]).toBeGreaterThan(0);
        expect(Number.isInteger(defaultSizes[level])).toBe(true);
      }
    });
  });

  describe('default weights', () => {
    it('has all size levels', () => {
      for (const level of SIZE_LEVELS) {
        expect(defaultWeights[level]).toBeDefined();
        expect(typeof defaultWeights[level]).toBe('number');
      }
    });

    it('has expected default values', () => {
      expect(defaultWeights.xs).toBe(300);
      expect(defaultWeights.sm).toBe(300);
      expect(defaultWeights.md).toBe(400);
      expect(defaultWeights.lg).toBe(400);
      expect(defaultWeights.xl).toBe(400);
      expect(defaultWeights.xxl).toBe(400);
    });

    it('values are valid font weights', () => {
      for (const level of SIZE_LEVELS) {
        expect(defaultWeights[level]).toBeGreaterThanOrEqual(100);
        expect(defaultWeights[level]).toBeLessThanOrEqual(900);
      }
    });
  });

  describe('default button sizes', () => {
    it('has all button levels', () => {
      for (const level of BUTTON_LEVELS) {
        expect(defaultButtonSizes[level]).toBeDefined();
        expect(typeof defaultButtonSizes[level]).toBe('number');
      }
    });

    it('has expected default values', () => {
      expect(defaultButtonSizes.sm).toBe(32);
      expect(defaultButtonSizes.md).toBe(40);
      expect(defaultButtonSizes.lg).toBe(48);
    });

    it('button sizes are larger than corresponding icon sizes', () => {
      expect(defaultButtonSizes.sm).toBeGreaterThan(defaultSizes.sm);
      expect(defaultButtonSizes.md).toBeGreaterThan(defaultSizes.md);
      expect(defaultButtonSizes.lg).toBeGreaterThan(defaultSizes.lg);
    });
  });

  describe('default strokes', () => {
    it('has all stroke levels', () => {
      for (const level of STROKE_LEVELS) {
        expect(defaultStrokes[level]).toBeDefined();
        expect(typeof defaultStrokes[level]).toBe('number');
      }
    });

    it('has expected default values', () => {
      expect(defaultStrokes.thin).toBe(1);
      expect(defaultStrokes.regular).toBe(1.5);
      expect(defaultStrokes.medium).toBe(2);
      expect(defaultStrokes.bold).toBe(2.5);
    });

    it('values are positive', () => {
      for (const level of STROKE_LEVELS) {
        expect(defaultStrokes[level]).toBeGreaterThan(0);
      }
    });
  });

  describe('presets', () => {
    it('has all preset names', () => {
      for (const name of PRESET_NAMES) {
        expect(iconographyPresets[name]).toBeDefined();
      }
    });

    it('each preset has scaleFactor', () => {
      for (const name of PRESET_NAMES) {
        expect(iconographyPresets[name].scaleFactor).toBeDefined();
        expect(typeof iconographyPresets[name].scaleFactor).toBe('number');
      }
    });

    it('has expected scale factors', () => {
      expect(iconographyPresets.compact.scaleFactor).toBe(0.875);
      expect(iconographyPresets.comfortable.scaleFactor).toBe(1);
      expect(iconographyPresets.spacious.scaleFactor).toBe(1.125);
    });

    it('comfortable is the default preset', () => {
      expect(defaultPreset).toBe('comfortable');
    });

    it('scale factors are ordered correctly', () => {
      expect(iconographyPresets.compact.scaleFactor).toBeLessThan(
        iconographyPresets.comfortable.scaleFactor
      );
      expect(iconographyPresets.comfortable.scaleFactor).toBeLessThan(
        iconographyPresets.spacious.scaleFactor
      );
    });
  });

  describe('CSS prefixes', () => {
    it('size prefix is correct', () => {
      expect(CSS_PREFIX.size).toBe('--icon-size-');
    });

    it('weight prefix is correct', () => {
      expect(CSS_PREFIX.weight).toBe('--icon-weight-');
    });

    it('button prefix is correct', () => {
      expect(CSS_PREFIX.button).toBe('--icon-button-');
    });

    it('stroke prefix is correct', () => {
      expect(CSS_PREFIX.stroke).toBe('--icon-stroke-');
    });

    it('scale factor prefix is correct', () => {
      expect(CSS_PREFIX.scaleFactor).toBe('--icon-scale-factor');
    });
  });

  describe('type safety', () => {
    it('IconSizeLevel type matches SIZE_LEVELS', () => {
      const levels: IconSizeLevel[] = [...SIZE_LEVELS];
      expect(levels).toHaveLength(6);
    });

    it('IconButtonLevel type matches BUTTON_LEVELS', () => {
      const levels: IconButtonLevel[] = [...BUTTON_LEVELS];
      expect(levels).toHaveLength(3);
    });

    it('IconStrokeLevel type matches STROKE_LEVELS', () => {
      const levels: IconStrokeLevel[] = [...STROKE_LEVELS];
      expect(levels).toHaveLength(4);
    });

    it('IconographyPreset type matches PRESET_NAMES', () => {
      const presets: IconographyPreset[] = [...PRESET_NAMES];
      expect(presets).toHaveLength(3);
    });

    it('IconSizes type is compatible with defaultSizes', () => {
      const sizes: IconSizes = { ...defaultSizes };
      expect(Object.keys(sizes)).toHaveLength(6);
    });

    it('IconWeights type is compatible with defaultWeights', () => {
      const weights: IconWeights = { ...defaultWeights };
      expect(Object.keys(weights)).toHaveLength(6);
    });

    it('IconButtonSizes type is compatible with defaultButtonSizes', () => {
      const buttonSizes: IconButtonSizes = { ...defaultButtonSizes };
      expect(Object.keys(buttonSizes)).toHaveLength(3);
    });

    it('IconStrokes type is compatible with defaultStrokes', () => {
      const strokes: IconStrokes = { ...defaultStrokes };
      expect(Object.keys(strokes)).toHaveLength(4);
    });
  });
});
