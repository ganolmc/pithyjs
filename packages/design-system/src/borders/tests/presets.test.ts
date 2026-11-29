import { describe, it, expect } from 'vitest';
import { DEFAULT_PRESET, getPresetConfig } from '../presets';
import { type BorderPreset, BORDER_PRESETS, SEMANTIC_BORDERS } from '../types';

describe('Border Presets', () => {
  // ============================================
  // DEFAULT_PRESET
  // ============================================

  describe('DEFAULT_PRESET', () => {
    // @codex:example pithy.design-system.borders
    it("should be 'standard'", () => {
      expect(DEFAULT_PRESET).toBe('standard');
    });

    it('should be a valid preset', () => {
      expect(BORDER_PRESETS).toContain(DEFAULT_PRESET);
    });
  });

  // ============================================
  // getPresetConfig
  // ============================================

  describe('getPresetConfig', () => {
    it.each(BORDER_PRESETS)("should return config for '%s' preset", preset => {
      const config = getPresetConfig(preset);

      expect(config).toBeDefined();
      expect(typeof config).toBe('object');

      // Should contain all semantic borders
      for (const semantic of SEMANTIC_BORDERS) {
        expect(config).toHaveProperty(semantic);
      }
    });

    it('should return a copy, not the original', () => {
      const config1 = getPresetConfig('standard');
      const config2 = getPresetConfig('standard');

      expect(config1).not.toBe(config2);
      expect(config1).toEqual(config2);
    });

    it('should not allow mutation of original presets', () => {
      const config = getPresetConfig('standard');
      const originalCard = { ...config.card };

      // Mutate the returned config
      config.card.width = 'thick';

      // Get a fresh copy
      const freshConfig = getPresetConfig('standard');

      expect(freshConfig.card).toEqual(originalCard);
    });
  });

  // ============================================
  // Preset-Specific Tests
  // ============================================

  describe('minimal preset', () => {
    const config = getPresetConfig('minimal');

    it('should have no visible divider', () => {
      expect(config.divider.width).toBe('none');
    });

    it('should have no visible card border', () => {
      expect(config.card.width).toBe('none');
    });

    it('should have hairline control border', () => {
      expect(config.control.width).toBe('hairline');
    });

    it('should still have visible focus ring for accessibility', () => {
      expect(config['focus-ring'].width).toBe('medium');
      expect(config['focus-ring'].style).toBe('solid');
    });
  });

  describe('subtle preset', () => {
    const config = getPresetConfig('subtle');

    it('should have hairline divider', () => {
      expect(config.divider.width).toBe('hairline');
    });

    it('should have hairline card border', () => {
      expect(config.card.width).toBe('hairline');
    });

    it('should have hairline control border', () => {
      expect(config.control.width).toBe('hairline');
    });

    it('should have hairline state borders', () => {
      expect(config.error.width).toBe('hairline');
      expect(config.success.width).toBe('hairline');
    });
  });

  describe('standard preset', () => {
    const config = getPresetConfig('standard');

    it('should have thin divider', () => {
      expect(config.divider.width).toBe('thin');
    });

    it('should have thin card border', () => {
      expect(config.card.width).toBe('thin');
    });

    it('should have thin control border', () => {
      expect(config.control.width).toBe('thin');
    });

    it('should have medium focus ring', () => {
      expect(config['focus-ring'].width).toBe('medium');
    });
  });

  describe('strong preset', () => {
    const config = getPresetConfig('strong');

    it('should have thin divider', () => {
      expect(config.divider.width).toBe('thin');
    });

    it('should have medium card border', () => {
      expect(config.card.width).toBe('medium');
    });

    it('should have medium control border', () => {
      expect(config.control.width).toBe('medium');
    });

    it('should have thick focus ring', () => {
      expect(config['focus-ring'].width).toBe('thick');
    });

    it('should have medium state borders', () => {
      expect(config.error.width).toBe('medium');
      expect(config.success.width).toBe('medium');
    });
  });

  // ============================================
  // Color Variable References
  // ============================================

  describe('color variable references', () => {
    const presets: BorderPreset[] = ['minimal', 'subtle', 'standard', 'strong'];

    it.each(presets)("'%s' preset should use correct color vars", preset => {
      const config = getPresetConfig(preset);

      // Divider should use divider color
      expect(config.divider.colorVar).toBe('var(--color-divider)');

      // Card and control should use border color
      expect(config.card.colorVar).toBe('var(--color-border)');
      expect(config.control.colorVar).toBe('var(--color-border)');

      // Focus ring should use focus-ring color
      expect(config['focus-ring'].colorVar).toBe('var(--color-focus-ring)');

      // States should use status colors
      expect(config.error.colorVar).toBe('var(--color-danger)');
      expect(config.success.colorVar).toBe('var(--color-success)');
      expect(config.warning.colorVar).toBe('var(--color-warning)');
      expect(config.info.colorVar).toBe('var(--color-info)');
    });

    it.each(presets)(
      "'%s' preset control-hover should use primary color",
      preset => {
        const config = getPresetConfig(preset);
        expect(config['control-hover'].colorVar).toBe('var(--color-primary)');
      }
    );

    it.each(presets)(
      "'%s' preset control-focus should use focus-ring color",
      preset => {
        const config = getPresetConfig(preset);
        expect(config['control-focus'].colorVar).toBe(
          'var(--color-focus-ring)'
        );
      }
    );
  });

  // ============================================
  // Style Consistency
  // ============================================

  describe('style consistency', () => {
    it('all visible borders should use solid style by default', () => {
      for (const preset of BORDER_PRESETS) {
        const config = getPresetConfig(preset);

        for (const semantic of SEMANTIC_BORDERS) {
          const def = config[semantic];
          // If border is visible (not 'none'), style should be 'solid'
          if (def.width !== 'none') {
            expect(def.style).toBe('solid');
          }
        }
      }
    });
  });
});
