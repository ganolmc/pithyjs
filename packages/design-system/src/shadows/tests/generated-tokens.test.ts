import { describe, expect, it } from 'vitest';
// Imported from their definition, not through the manager: a manager that
// re-exports a builder's symbols makes two import paths for one thing.
import { getModeBase, getPresetRatios } from '../shadow-vars';
import {
  SHADOW_PRESETS,
  DEFAULT_PRESET,
  defaultBase,
  shadowPresets,
  type ShadowPreset,
} from '../_generated/tokens';

// Helper for validation (mirrors removed isValidPreset)
function isValidPreset(value: string): value is ShadowPreset {
  return (SHADOW_PRESETS as readonly string[]).includes(value);
}
describe('Generated Shadow Tokens', () => {
  describe('shadowPresets', () => {
    // @codex:example pithy.design-system.shadows
    it('contains all four presets', () => {
      expect(shadowPresets).toHaveProperty('flat');
      expect(shadowPresets).toHaveProperty('soft');
      expect(shadowPresets).toHaveProperty('elevated');
      expect(shadowPresets).toHaveProperty('dramatic');
    });

    it('flat preset has low values', () => {
      const flat = shadowPresets.flat;
      expect(flat.depthRatio).toBe(0.3);
      expect(flat.softnessRatio).toBe(0.4);
      expect(flat.spreadRatio).toBe(0.0);
      expect(flat.contrastRatio).toBe(0.5);
    });

    it('soft preset has high softness', () => {
      const soft = shadowPresets.soft;
      expect(soft.softnessRatio).toBe(2.0);
      expect(soft.spreadRatio).toBe(0.3);
    });

    it('elevated preset has default ratios', () => {
      const elevated = shadowPresets.elevated;
      expect(elevated.depthRatio).toBe(1.0);
      expect(elevated.softnessRatio).toBe(1.0);
      expect(elevated.spreadRatio).toBe(0.0);
      expect(elevated.contrastRatio).toBe(1.0);
    });

    it('dramatic preset has high values', () => {
      const dramatic = shadowPresets.dramatic;
      expect(dramatic.depthRatio).toBe(2.0);
      expect(dramatic.softnessRatio).toBe(1.5);
      expect(dramatic.contrastRatio).toBe(2.0);
    });

    it('all presets have required properties', () => {
      const requiredProps = [
        'depthRatio',
        'softnessRatio',
        'spreadRatio',
        'contrastRatio',
      ];

      for (const preset of Object.values(shadowPresets)) {
        for (const prop of requiredProps) {
          expect(preset).toHaveProperty(prop);
          expect(typeof preset[prop as keyof typeof preset]).toBe('number');
        }
      }
    });
  });

  describe('defaultBase', () => {
    it('has light and dark modes', () => {
      expect(defaultBase).toHaveProperty('light');
      expect(defaultBase).toHaveProperty('dark');
    });

    it('light mode uses black color', () => {
      expect(defaultBase.light.color).toEqual([0, 0, 0]);
    });

    it('dark mode uses white color for glow effect', () => {
      expect(defaultBase.dark.color).toEqual([255, 255, 255]);
    });

    it('dark mode has same base opacity as light mode for visible glow', () => {
      expect(defaultBase.dark.opacity).toBe(defaultBase.light.opacity);
    });

    it('both modes have required properties', () => {
      const requiredProps = [
        'color',
        'blur',
        'offsetY',
        'offsetX',
        'spread',
        'opacity',
      ];

      for (const mode of ['light', 'dark'] as const) {
        for (const prop of requiredProps) {
          expect(defaultBase[mode]).toHaveProperty(prop);
        }
      }
    });

    it('blur values are positive', () => {
      expect(defaultBase.light.blur).toBeGreaterThan(0);
      expect(defaultBase.dark.blur).toBeGreaterThan(0);
    });

    it('light mode has vertical offset for directional shadow', () => {
      expect(defaultBase.light.offsetY).toBeGreaterThan(0);
    });

    it('dark mode has zero offset for centered glow', () => {
      expect(defaultBase.dark.offsetY).toBe(0);
    });
  });

  describe('DEFAULT_PRESET', () => {
    it('is elevated', () => {
      expect(DEFAULT_PRESET).toBe('elevated');
    });

    it('exists in shadowPresets', () => {
      expect(shadowPresets[DEFAULT_PRESET]).toBeDefined();
    });
  });

  describe('getPresetRatios', () => {
    it('returns a copy of preset ratios', () => {
      const ratios = getPresetRatios('soft');

      expect(ratios).toEqual(shadowPresets.soft);
      expect(ratios).not.toBe(shadowPresets.soft); // Should be a copy
    });

    it('works for all presets', () => {
      const presets: ShadowPreset[] = ['flat', 'soft', 'elevated', 'dramatic'];

      for (const preset of presets) {
        const ratios = getPresetRatios(preset);
        expect(ratios).toEqual(shadowPresets[preset]);
      }
    });

    it('returns independent copies', () => {
      const ratios1 = getPresetRatios('soft');
      const ratios2 = getPresetRatios('soft');

      ratios1.depthRatio = 999;
      expect(ratios2.depthRatio).toBe(0.7); // Original value
    });
  });

  describe('getModeBase', () => {
    it('returns a copy of mode base', () => {
      const base = getModeBase('light');

      expect(base).toEqual(defaultBase.light);
      expect(base).not.toBe(defaultBase.light); // Should be a copy
    });

    it('works for both modes', () => {
      const lightBase = getModeBase('light');
      const darkBase = getModeBase('dark');

      expect(lightBase).toEqual(defaultBase.light);
      expect(darkBase).toEqual(defaultBase.dark);
    });

    it('returns independent copies', () => {
      const base1 = getModeBase('light');
      const base2 = getModeBase('light');

      base1.blur = 999;
      expect(base2.blur).toBe(4); // Original value
    });
  });

  describe('isValidPreset', () => {
    it('returns true for valid presets', () => {
      expect(isValidPreset('flat')).toBe(true);
      expect(isValidPreset('soft')).toBe(true);
      expect(isValidPreset('elevated')).toBe(true);
      expect(isValidPreset('dramatic')).toBe(true);
    });

    it('returns false for invalid presets', () => {
      expect(isValidPreset('invalid')).toBe(false);
      expect(isValidPreset('')).toBe(false);
      expect(isValidPreset('FLAT')).toBe(false); // Case sensitive
      expect(isValidPreset('custom')).toBe(false);
    });
  });
});
